import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { appEnvSchema } from "@/lib/env";
import { assertSupabaseEnvironment, readSupabasePublicConfig, sessionCookieOptions } from "@/lib/supabase/config";
import type { Database } from "@/types/database";

/**
 * Rafraîchit la session Supabase dans le proxy et écrit les cookies renouvelés.
 *
 * - Les en-têtes de requête fournis (nonce, CSP) sont conservés à chaque recréation
 *   de la réponse.
 * - Ce rafraîchissement n'est PAS un contrôle d'accès : l'autorisation est vérifiée
 *   côté serveur et par la RLS.
 * - Si Supabase n'est pas configuré (phase 1, tests), la requête passe telle quelle.
 */
export async function refreshSupabaseSession(request: NextRequest, requestHeaders: Headers): Promise<NextResponse> {
  let response = NextResponse.next({ request: { headers: requestHeaders } });
  const config = readSupabasePublicConfig();
  if (!config) return response;

  const appEnv = appEnvSchema.catch("development").parse(process.env.APP_ENV);
  assertSupabaseEnvironment(appEnv, config.url, process.env.SUPABASE_PRODUCTION_PROJECT_REF);

  const supabase = createServerClient<Database>(config.url, config.anonKey, {
    cookieOptions: sessionCookieOptions(appEnv),
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet, headers) => {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        // La recréation doit reprendre les en-têtes (nonce, CSP) ET les cookies mis à jour.
        const updated = new Headers(requestHeaders);
        updated.set("cookie", request.headers.get("cookie") ?? "");
        response = NextResponse.next({ request: { headers: updated } });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
      },
    },
  });

  // Vérifie et, si nécessaire, renouvelle le jeton. Une erreur réseau ne bloque pas la page :
  // l'accès aux données reste refusé par la RLS sans session valide.
  try {
    await supabase.auth.getClaims();
  } catch {
    // Volontairement silencieux : aucune donnée de session ne doit être journalisée.
  }
  return response;
}
