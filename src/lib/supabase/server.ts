import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getServerEnv } from "@/lib/env.server";
import {
  assertSupabaseEnvironment,
  readSupabasePublicConfig,
  sessionCookieOptions,
  SupabaseNotConfiguredError,
} from "@/lib/supabase/config";
import type { Database } from "@/types/database";

/**
 * Client Supabase lié à l'utilisateur courant (clé anon + JWT de session).
 * Toutes les lectures et écritures métier passent par ce client : la RLS s'applique.
 * À créer à chaque requête, jamais partagé.
 */
export async function createSupabaseServerClient() {
  const env = getServerEnv();
  const config = readSupabasePublicConfig();
  if (!config) throw new SupabaseNotConfiguredError();
  assertSupabaseEnvironment(env.APP_ENV, config.url, env.SUPABASE_PRODUCTION_PROJECT_REF);

  const cookieStore = await cookies();
  return createServerClient<Database>(config.url, config.anonKey, {
    cookieOptions: sessionCookieOptions(env.APP_ENV),
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Appel depuis un Server Component : les cookies ne peuvent pas y être écrits.
          // Le proxy (src/proxy.ts) se charge du rafraîchissement de session.
        }
      },
    },
  });
}
