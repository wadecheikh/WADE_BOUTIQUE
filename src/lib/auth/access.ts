/**
 * Décisions d'accès de l'application, en fonctions pures (testées dans
 * tests/unit/auth/access.test.ts).
 *
 * Ces décisions servent à orienter l'utilisateur (connexion, double authentification,
 * accès en attente) et à filtrer la navigation. Elles ne remplacent pas l'autorisation :
 * la base refuse d'elle-même toute donnée médicale sans rôle actif, et hors session aal2
 * quand la double authentification est exigée (RLS, migrations 20261217000100 et 20261224000100).
 */
import type { Database } from "@/types/database";

export type AppRole = Database["public"]["Enums"]["app_role"];
export type Aal = "aal1" | "aal2";

export type StaffRole = {
  facilityId: string;
  role: AppRole;
  canSchedule: boolean;
  canExport: boolean;
};

export type AuthSnapshot =
  | { signedIn: false }
  | {
      signedIn: true;
      userId: string;
      aal: Aal;
      /** Un facteur TOTP vérifié existe pour ce compte. */
      hasVerifiedFactor: boolean;
      /** Double authentification exigée (réglage global de la base, ADR-017). */
      mfaRequired: boolean;
      /** Profil présent et actif. */
      profileActive: boolean;
      /** Rôles actifs (non révoqués, non expirés). */
      roles: StaffRole[];
    };

export type AccessDecision =
  { kind: "login" } | { kind: "mfa-enroll" } | { kind: "mfa-verify" } | { kind: "pending" } | { kind: "ok" };

/**
 * Ordre des contrôles : session → second facteur → compte actif avec au moins un rôle.
 * Le second facteur passe avant le reste : quand il est exigé, la base ne confirme
 * aucun accès en aal1. Quand il ne l'est pas (ADR-017), un compte qui l'a activé
 * volontairement doit tout de même saisir son code.
 */
export function decideAccess(snapshot: AuthSnapshot): AccessDecision {
  if (!snapshot.signedIn) return { kind: "login" };
  if (snapshot.aal !== "aal2") {
    if (snapshot.hasVerifiedFactor) return { kind: "mfa-verify" };
    if (snapshot.mfaRequired) return { kind: "mfa-enroll" };
  }
  if (!snapshot.profileActive || snapshot.roles.length === 0) return { kind: "pending" };
  return { kind: "ok" };
}

export const DEFAULT_AFTER_LOGIN = "/tableau-de-bord";

/** Chemins vers lesquels une décision redirige. */
export const AUTH_PATHS = {
  login: "/connexion",
  mfaEnroll: "/connexion/activer-double-authentification",
  mfaVerify: "/connexion/double-authentification",
  pending: "/acces-en-attente",
  newPassword: "/nouveau-mot-de-passe",
} as const;

/**
 * Chemin de retour après connexion, limité à un chemin interne de l'application
 * (pas d'URL absolue, pas de « // », pas de barre oblique inverse) : empêche toute
 * redirection ouverte vers un autre site. Les chemins d'authentification sont exclus.
 */
export function sanitizeNextPath(next: unknown): string {
  if (typeof next !== "string" || next.length === 0 || next.length > 200) return DEFAULT_AFTER_LOGIN;
  if (!/^\/[A-Za-z0-9\-._~/]*$/.test(next) || next.startsWith("//")) return DEFAULT_AFTER_LOGIN;
  if (next.includes("/..") || next === "/") return DEFAULT_AFTER_LOGIN;
  const authPrefixes = [AUTH_PATHS.login, AUTH_PATHS.pending, "/auth/", "/mot-de-passe-oublie"];
  if (authPrefixes.some((p) => next.startsWith(p))) return DEFAULT_AFTER_LOGIN;
  return next;
}

/** URL d'une décision, avec le chemin de retour quand il a un sens. */
export function pathForDecision(decision: AccessDecision, next?: string): string | null {
  const withNext = (path: string) => {
    const safe = sanitizeNextPath(next);
    return safe === DEFAULT_AFTER_LOGIN ? path : `${path}?suite=${encodeURIComponent(safe)}`;
  };
  switch (decision.kind) {
    case "login":
      return withNext(AUTH_PATHS.login);
    case "mfa-enroll":
      return withNext(AUTH_PATHS.mfaEnroll);
    case "mfa-verify":
      return withNext(AUTH_PATHS.mfaVerify);
    case "pending":
      return AUTH_PATHS.pending;
    case "ok":
      return null;
  }
}

export function hasRole(roles: readonly StaffRole[], wanted: readonly AppRole[]): boolean {
  return roles.some((r) => wanted.includes(r.role));
}

/** Établissements où l'utilisateur est administrateur. */
export function adminFacilityIds(roles: readonly StaffRole[]): string[] {
  return [...new Set(roles.filter((r) => r.role === "admin").map((r) => r.facilityId))];
}

/** Rôles autorisés à créer et modifier l'identité d'un patient (politique RLS patients_insert). */
export const IDENTITY_WRITER_ROLES: readonly AppRole[] = ["admin", "medecin", "sage_femme_infirmier", "agent_saisie"];

/** Établissements où l'utilisateur peut créer un dossier patient. */
export function identityWriterFacilityIds(roles: readonly StaffRole[]): string[] {
  return [...new Set(roles.filter((r) => IDENTITY_WRITER_ROLES.includes(r.role)).map((r) => r.facilityId))];
}

/** Rôles qui lisent les données cliniques (private.clinical_reader_facilities). */
export const CLINICAL_READER_ROLES: readonly AppRole[] = ["medecin", "sage_femme_infirmier", "lecture_seule"];
/** Rôles qui saisissent les données cliniques (private.clinical_writer_facilities). */
export const CLINICAL_WRITER_ROLES: readonly AppRole[] = ["medecin", "sage_femme_infirmier"];

function facilitiesWith(roles: readonly StaffRole[], wanted: readonly AppRole[]): string[] {
  return [...new Set(roles.filter((r) => wanted.includes(r.role)).map((r) => r.facilityId))];
}

export function clinicalReaderFacilityIds(roles: readonly StaffRole[]): string[] {
  return facilitiesWith(roles, CLINICAL_READER_ROLES);
}

export function clinicalWriterFacilityIds(roles: readonly StaffRole[]): string[] {
  return facilitiesWith(roles, CLINICAL_WRITER_ROLES);
}

/** Établissements où l'utilisateur est médecin (diagnostic, prescription). */
export function physicianFacilityIds(roles: readonly StaffRole[]): string[] {
  return facilitiesWith(roles, ["medecin"]);
}

/** Établissements où l'utilisateur lit l'agenda (private.appointment_reader_facilities). */
export function appointmentReaderFacilityIds(roles: readonly StaffRole[]): string[] {
  return [
    ...new Set(
      roles
        .filter((r) => ["medecin", "sage_femme_infirmier", "lecture_seule"].includes(r.role) || schedules(r))
        .map((r) => r.facilityId),
    ),
  ];
}

function schedules(r: StaffRole): boolean {
  return r.role === "medecin" || (["sage_femme_infirmier", "agent_saisie"].includes(r.role) && r.canSchedule);
}

/** Établissements où l'utilisateur planifie (private.scheduling_facilities). */
export function schedulingFacilityIds(roles: readonly StaffRole[]): string[] {
  return [...new Set(roles.filter(schedules).map((r) => r.facilityId))];
}
