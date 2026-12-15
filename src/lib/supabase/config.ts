import type { CookieOptionsWithName } from "@supabase/ssr";
import type { AppEnv } from "@/lib/env";

/**
 * Configuration Supabase commune aux clients serveur et au proxy.
 * Aucun client Supabase n'est créé dans le navigateur (ADR-004) : la session est
 * portée par des cookies httpOnly et toutes les requêtes passent par le serveur.
 */

export class SupabaseNotConfiguredError extends Error {
  constructor() {
    super("Supabase n'est pas configuré pour cet environnement.");
    this.name = "SupabaseNotConfiguredError";
  }
}

export class EnvironmentMismatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EnvironmentMismatchError";
  }
}

export type SupabasePublicConfig = { url: string; anonKey: string };

export function readSupabasePublicConfig(
  source: Record<string, string | undefined> = process.env,
): SupabasePublicConfig | null {
  const url = source.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = source.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

/** "https://abcd.supabase.co" → "abcd" */
export function projectRefFromUrl(url: string): string {
  const host = new URL(url).hostname;
  return host.split(".")[0] ?? host;
}

/**
 * Garde-fou entre environnements (§13) :
 * - hors production, interdiction d'utiliser le projet Supabase de production ;
 * - en production, obligation d'utiliser exactement ce projet.
 * `SUPABASE_PRODUCTION_PROJECT_REF` n'est pas un secret : c'est l'identifiant public du projet.
 */
export function assertSupabaseEnvironment(appEnv: AppEnv, supabaseUrl: string, productionRef: string | undefined) {
  const ref = projectRefFromUrl(supabaseUrl);
  if (appEnv === "production") {
    if (!productionRef) {
      throw new EnvironmentMismatchError("SUPABASE_PRODUCTION_PROJECT_REF est obligatoire en production.");
    }
    if (ref !== productionRef) {
      throw new EnvironmentMismatchError("La production doit utiliser le projet Supabase de production.");
    }
    return;
  }
  if (productionRef && ref === productionRef) {
    throw new EnvironmentMismatchError(
      `L'environnement « ${appEnv} » ne doit jamais utiliser le projet Supabase de production.`,
    );
  }
}

/** Cookies de session : inaccessibles au JavaScript, envoyés seulement en HTTPS hors développement. */
export function sessionCookieOptions(appEnv: AppEnv): CookieOptionsWithName {
  return {
    httpOnly: true,
    secure: appEnv !== "development",
    sameSite: "lax",
    path: "/",
  };
}
