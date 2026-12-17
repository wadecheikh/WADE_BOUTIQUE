import { describe, expect, it } from "vitest";
import { patientStatusSchema, statusChoices } from "@/features/patients/status";

const today = "2026-12-17";
const valid = {
  patientId: "11111111-1111-4111-8111-111111111111",
  status: "sorti",
  occurredOn: "2026-12-01",
  reason: "Fin du programme (fictif)",
  confirm: false,
};

describe("REQ-PAT-005 Changement du statut de suivi", () => {
  it("statuts proposés : jamais l'actuel ; décès réservé au médecin", () => {
    expect(Object.keys(statusChoices("actif", false))).toEqual(["transfere", "perdu_de_vue", "sorti"]);
    expect(Object.keys(statusChoices("actif", true))).toEqual(["transfere", "perdu_de_vue", "sorti", "decede"]);
    expect(Object.keys(statusChoices("sorti", false))).toEqual(["actif", "transfere", "perdu_de_vue"]);
  });

  it("saisie valide acceptée", () => {
    expect(patientStatusSchema(today).safeParse(valid).success).toBe(true);
  });

  it("@critique motif et date obligatoires, date future refusée", () => {
    const s = patientStatusSchema(today);
    expect(s.safeParse({ ...valid, reason: "   " }).success).toBe(false);
    expect(s.safeParse({ ...valid, occurredOn: "" }).success).toBe(false);
    expect(s.safeParse({ ...valid, occurredOn: "2026-12-18" }).success).toBe(false);
  });

  it("@critique décès : confirmation explicite exigée", () => {
    const s = patientStatusSchema(today);
    const r = s.safeParse({ ...valid, status: "decede" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(["confirm"]);
    expect(s.safeParse({ ...valid, status: "decede", confirm: true }).success).toBe(true);
  });
});
