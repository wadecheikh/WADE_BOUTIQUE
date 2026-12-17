import "server-only";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { decideAccess, pathForDecision, type AuthSnapshot, type StaffRole } from "@/lib/auth/access";
import { readSupabasePublicConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type SignedInSnapshot = Extract<AuthSnapshot, { signedIn: true }>;

export function isAuthConfigured(): boolean {
  return readSupabasePublicConfig() !== null;
}

/**
 * État de connexion de l'utilisateur courant, lu une seule fois par requête.
 * Le jeton est vérifié par Supabase (getClaims) ; le profil et les rôles sont lus
 * avec le client de l'utilisateur, donc sous RLS (ses propres lignes uniquement).
 */
export const getAuthSnapshot = cache(async (): Promise<AuthSnapshot> => {
  if (!isAuthConfigured()) return { signedIn: false };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return { signedIn: false };

  const userId = claims.sub;
  const [factors, mfaRequired, profile, roles] = await Promise.all([
    supabase.auth.mfa.listFactors(),
    supabase.rpc("is_mfa_required"),
    supabase.from("profiles").select("is_active").eq("id", userId).maybeSingle(),
    supabase
      .from("user_roles")
      .select("facility_id, role, can_schedule, can_export, expires_at")
      .eq("user_id", userId)
      .is("revoked_at", null),
  ]);

  const now = Date.now();
  const activeRoles: StaffRole[] = (roles.data ?? [])
    .filter((r) => r.expires_at === null || Date.parse(r.expires_at) > now)
    .map((r) => ({ facilityId: r.facility_id, role: r.role, canSchedule: r.can_schedule, canExport: r.can_export }));

  return {
    signedIn: true,
    userId,
    aal: claims.aal === "aal2" ? "aal2" : "aal1",
    hasVerifiedFactor: (factors.data?.totp ?? []).some((f) => f.status === "verified"),
    // En cas d'erreur de lecture, valeur sûre : exigée.
    mfaRequired: mfaRequired.error ? true : mfaRequired.data !== false,
    profileActive: profile.data?.is_active === true,
    roles: activeRoles,
  };
});

/** Chemin de la page demandée, posé par le proxy (chemin seul, jamais la requête). */
async function currentPath(): Promise<string | undefined> {
  return (await headers()).get("x-pathname") ?? undefined;
}

/**
 * Exige un membre du personnel connecté (en double authentification si elle est exigée), avec un compte
 * actif et au moins un rôle. Sinon, redirige vers l'étape manquante.
 * À appeler dans chaque page et chaque action serveur de l'espace authentifié :
 * une mise en page (layout) ne protège pas les actions serveur.
 */
export async function requireStaff(): Promise<SignedInSnapshot> {
  const snapshot = await getAuthSnapshot();
  const decision = decideAccess(snapshot);
  if (decision.kind !== "ok" || !snapshot.signedIn) {
    redirect(pathForDecision(decision, await currentPath()) ?? "/connexion");
  }
  return snapshot;
}

/** Exige un administrateur ; la page n'existe pas pour les autres. */
export async function requireAdmin(): Promise<SignedInSnapshot> {
  const snapshot = await requireStaff();
  if (!snapshot.roles.some((r) => r.role === "admin")) notFound();
  return snapshot;
}

/** Exige une session (aal1 suffit) : étapes de double authentification et de mot de passe. */
export async function requireSession(): Promise<SignedInSnapshot> {
  const snapshot = await getAuthSnapshot();
  if (!snapshot.signedIn) redirect("/connexion");
  return snapshot;
}
