import type { NextRequest } from "next/server";
import { buildCsp, createNonce } from "@/lib/security/csp";
import { refreshSupabaseSession } from "@/lib/supabase/proxy-session";

/**
 * Proxy (anciennement « middleware »), exécuté avant chaque page :
 * 1. pose une CSP à nonce unique par requête ;
 * 2. rafraîchit la session Supabase (cookies httpOnly).
 * Le proxy ne fait jamais d'autorisation : celle-ci est assurée côté serveur et par la RLS.
 */
export async function proxy(request: NextRequest) {
  const nonce = createNonce();
  // Le navigateur ne contacte jamais Supabase directement (ADR-004) : connect-src reste 'self'.
  const csp = buildCsp({ nonce, isDev: process.env.NODE_ENV === "development" });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  // Chemin seul (jamais les paramètres) : sert de « suite » après la connexion.
  requestHeaders.set("x-pathname", request.nextUrl.pathname);

  const response = await refreshSupabaseSession(request, requestHeaders);
  response.headers.set("Content-Security-Policy", csp);
  // Aucune page de l'application ne doit être conservée en cache partagé.
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!api|_next/static|_next/image|favicon.ico|robots.txt).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
