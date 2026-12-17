import { describe, expect, it } from "vitest";
import {
  adminFacilityIds,
  decideAccess,
  pathForDecision,
  sanitizeNextPath,
  type AuthSnapshot,
  type StaffRole,
} from "@/lib/auth/access";
import { visibleNavHrefs } from "@/config/navigation";

const role = (r: Partial<StaffRole> = {}): StaffRole => ({
  facilityId: "11111111-1111-4111-8111-111111111111",
  role: "medecin",
  canSchedule: false,
  canExport: false,
  ...r,
});

const signedIn = (s: Partial<Extract<AuthSnapshot, { signedIn: true }>> = {}): AuthSnapshot => ({
  signedIn: true,
  userId: "22222222-2222-4222-8222-222222222222",
  aal: "aal2",
  hasVerifiedFactor: true,
  mfaRequired: true,
  profileActive: true,
  roles: [role()],
  ...s,
});

describe("REQ-SEC-007 Double authentification exigée pour tout le personnel", () => {
  it("@critique sans session : connexion", () => {
    expect(decideAccess({ signedIn: false })).toEqual({ kind: "login" });
  });

  it("@critique aal1 sans facteur : activation obligatoire, quel que soit le rôle", () => {
    for (const r of ["admin", "medecin", "sage_femme_infirmier", "agent_saisie", "lecture_seule"] as const) {
      expect(decideAccess(signedIn({ aal: "aal1", hasVerifiedFactor: false, roles: [role({ role: r })] }))).toEqual({
        kind: "mfa-enroll",
      });
    }
  });

  it("@critique aal1 avec facteur : vérification du code", () => {
    expect(decideAccess(signedIn({ aal: "aal1" }))).toEqual({ kind: "mfa-verify" });
  });

  it("le second facteur passe avant le contrôle du compte (rien n'est révélé en aal1)", () => {
    expect(decideAccess(signedIn({ aal: "aal1", profileActive: false, roles: [] }))).toEqual({ kind: "mfa-verify" });
  });

  it("aal2 sans rôle actif ou compte désactivé : accès en attente", () => {
    expect(decideAccess(signedIn({ roles: [] }))).toEqual({ kind: "pending" });
    expect(decideAccess(signedIn({ profileActive: false }))).toEqual({ kind: "pending" });
  });

  it("aal2, compte actif avec un rôle : accès", () => {
    expect(decideAccess(signedIn())).toEqual({ kind: "ok" });
  });
});

describe("REQ-SEC-015 Retour après connexion limité aux chemins internes", () => {
  it("@critique refuse toute redirection vers un autre site", () => {
    for (const evil of [
      "https://exemple.invalid",
      "//exemple.invalid",
      "/\\exemple.invalid",
      "/%2F%2Fexemple.invalid",
      "javascript:alert(1)",
      " /patients",
      "/patients?x=1",
      "/patients#x",
      "/../connexion",
      "/a".repeat(150),
    ]) {
      expect(sanitizeNextPath(evil)).toBe("/tableau-de-bord");
    }
  });

  it("refuse les valeurs non textuelles et les chemins d'authentification (pas de boucle)", () => {
    for (const v of [
      undefined,
      null,
      42,
      ["/patients"],
      "",
      "/",
      "/connexion",
      "/connexion/double-authentification",
      "/auth/confirmer",
      "/acces-en-attente",
    ]) {
      expect(sanitizeNextPath(v)).toBe("/tableau-de-bord");
    }
  });

  it("accepte un chemin interne de l'application", () => {
    expect(sanitizeNextPath("/patients")).toBe("/patients");
    expect(sanitizeNextPath("/rendez-vous")).toBe("/rendez-vous");
    expect(sanitizeNextPath("/nouveau-mot-de-passe")).toBe("/nouveau-mot-de-passe");
  });

  it("transmet le chemin de retour assaini à l'étape suivante", () => {
    expect(pathForDecision({ kind: "login" }, "/patients")).toBe("/connexion?suite=%2Fpatients");
    expect(pathForDecision({ kind: "mfa-verify" }, "https://exemple.invalid")).toBe(
      "/connexion/double-authentification",
    );
    expect(pathForDecision({ kind: "mfa-enroll" })).toBe("/connexion/activer-double-authentification");
    expect(pathForDecision({ kind: "pending" }, "/patients")).toBe("/acces-en-attente");
    expect(pathForDecision({ kind: "ok" })).toBeNull();
  });
});

describe("REQ-SEC-002 Navigation alignée sur la matrice RLS", () => {
  it("administration réservée aux administrateurs", () => {
    expect(visibleNavHrefs([role({ role: "admin" })])).toContain("/administration");
    expect(visibleNavHrefs([role({ role: "medecin" })])).not.toContain("/administration");
  });

  it("rendez-vous : soignants et lecture seule, ou saisie avec can_schedule", () => {
    expect(visibleNavHrefs([role({ role: "lecture_seule" })])).toContain("/rendez-vous");
    expect(visibleNavHrefs([role({ role: "agent_saisie" })])).not.toContain("/rendez-vous");
    expect(visibleNavHrefs([role({ role: "agent_saisie", canSchedule: true })])).toContain("/rendez-vous");
  });

  it("liste les établissements administrés sans doublon", () => {
    const f = "33333333-3333-4333-8333-333333333333";
    expect(
      adminFacilityIds([role({ role: "admin", facilityId: f }), role({ role: "admin", facilityId: f }), role()]),
    ).toEqual([f]);
  });
});

describe("REQ-SEC-007 Double authentification non exigée (ADR-017, RA-48)", () => {
  it("@critique aal1 sans facteur : accès avec le mot de passe seul", () => {
    expect(decideAccess(signedIn({ aal: "aal1", hasVerifiedFactor: false, mfaRequired: false }))).toEqual({
      kind: "ok",
    });
  });

  it("@critique aal1 avec un facteur activé volontairement : le code reste demandé", () => {
    expect(decideAccess(signedIn({ aal: "aal1", mfaRequired: false }))).toEqual({ kind: "mfa-verify" });
  });

  it("sans rôle actif : accès en attente, même sans second facteur", () => {
    expect(decideAccess(signedIn({ aal: "aal1", hasVerifiedFactor: false, mfaRequired: false, roles: [] }))).toEqual({
      kind: "pending",
    });
  });
});
