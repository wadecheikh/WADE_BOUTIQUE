import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getServerEnv } from "@/lib/env.server";
import { assertSupabaseEnvironment, readSupabasePublicConfig, SupabaseNotConfiguredError } from "@/lib/supabase/config";
import type { Database } from "@/types/database";

/**
 * Client « service_role » : contourne la RLS.
 *
 * Usage STRICTEMENT réservé aux tâches système listées ici :
 *  - traitement des rappels (route cron) ;
 *  - invitations d'utilisateurs ;
 *  - import des référentiels de croissance.
 * Il ne doit jamais servir à lire ou modifier un dossier pour le compte d'un utilisateur.
 * Toute nouvelle utilisation doit être justifiée en revue de code.
 */
export type AdminPurpose = "notifications-cron" | "user-invitation" | "growth-reference-import";

export function createSupabaseAdminClient(purpose: AdminPurpose) {
  const env = getServerEnv();
  const config = readSupabasePublicConfig();
  if (!config || !env.SUPABASE_SERVICE_ROLE_KEY) throw new SupabaseNotConfiguredError();
  assertSupabaseEnvironment(env.APP_ENV, config.url, env.SUPABASE_PRODUCTION_PROJECT_REF);

  return createClient<Database>(config.url, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { "x-app-admin-purpose": purpose } },
  });
}
