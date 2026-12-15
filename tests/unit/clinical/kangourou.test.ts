import { describe, expect, it } from "vitest";
import { formatDailyMinutes } from "@/features/clinical/labels";
import { ageAtDate, formatAgeDays, sortTimeline, type TimelineItem } from "@/features/clinical/lbw-timeline";
import { endFollowupSchema, followupEventSchema, startFollowupSchema } from "@/features/clinical/schemas";

// Identifiants, dates et valeurs fictifs.
const PATIENT = "11111111-1111-4111-8111-111111111111";
const FOLLOWUP = "22222222-2222-4222-8222-222222222222";
const NOW = new Date("2026-06-10T12:00:00Z");
const TODAY = "2026-06-10";

describe("REQ-CLI-004 Ouverture et arrêt d'un suivi du faible poids de naissance", () => {
  const start = startFollowupSchema(TODAY, NOW);

  it("@critique accepte un suivi avec pesée initiale datée", () => {
    const r = start.safeParse({
      patientId: PATIENT,
      kind: "methode_kangourou",
      startedOn: "2026-06-01",
      initialWeightG: "1500",
      weighedAt: "2026-06-01T09:30",
    });
    expect(r.success).toBe(true);
    expect(r.data?.initialWeightG).toBe(1500);
    expect(r.data?.weighedAt).toBe("2026-06-01T09:30:00.000Z");
    expect(r.data?.confirmUnusual).toBe(false);
  });

  it("exige la date de la pesée avec le poids, et le poids avec la date", () => {
    const sansDate = start.safeParse({
      patientId: PATIENT,
      kind: "autre",
      startedOn: "2026-06-01",
      initialWeightG: "1500",
    });
    expect(sansDate.error?.issues[0]?.path).toEqual(["weighedAt"]);
    const sansPoids = start.safeParse({
      patientId: PATIENT,
      kind: "autre",
      startedOn: "2026-06-01",
      weighedAt: "2026-06-01T09:30",
    });
    expect(sansPoids.error?.issues[0]?.path).toEqual(["initialWeightG"]);
  });

  it("refuse une date future, une date inexistante, un poids non entier", () => {
    const base = { patientId: PATIENT, kind: "autre" };
    expect(start.safeParse({ ...base, startedOn: "2026-06-11" }).success).toBe(false);
    expect(start.safeParse({ ...base, startedOn: "2026-02-30" }).success).toBe(false);
    expect(
      start.safeParse({ ...base, startedOn: "2026-06-01", initialWeightG: "1500,5", weighedAt: "2026-06-01T09:00" })
        .success,
    ).toBe(false);
    expect(
      start.safeParse({ ...base, startedOn: "2026-06-01", initialWeightG: "1500", weighedAt: "2026-06-11T09:00" })
        .success,
    ).toBe(false);
  });

  it("n'ouvre jamais un suivi sans type choisi", () => {
    expect(start.safeParse({ patientId: PATIENT, kind: "", startedOn: "2026-06-01" }).success).toBe(false);
  });

  it("@critique l'arrêt exige une date non future et un motif", () => {
    const end = endFollowupSchema(TODAY);
    expect(
      end.safeParse({ patientId: PATIENT, followupId: FOLLOWUP, endedOn: "2026-06-05", endReason: "transfert" })
        .success,
    ).toBe(true);
    expect(
      end.safeParse({ patientId: PATIENT, followupId: FOLLOWUP, endedOn: "2026-06-05", endReason: "" }).success,
    ).toBe(false);
    expect(
      end.safeParse({ patientId: PATIENT, followupId: FOLLOWUP, endedOn: "2026-06-11", endReason: "transfert" })
        .success,
    ).toBe(false);
  });
});

describe("REQ-CLI-005 Observations de la méthode kangourou", () => {
  const event = followupEventSchema(NOW);
  const base = { patientId: PATIENT, followupId: FOLLOWUP, occurredAt: "2026-06-05T10:00" };

  it("@critique convertit la durée quotidienne estimée en minutes", () => {
    const r = event.safeParse({
      ...base,
      category: "observation_kangourou",
      kmcStatus: "intermittente",
      kmcDailyHours: "6,5",
      kmcPractitioner: "mere",
    });
    expect(r.success).toBe(true);
    expect(r.data?.kmcDailyMinutes).toBe(390);
  });

  it("exige le statut pour une observation kangourou et le réserve à elle", () => {
    expect(event.safeParse({ ...base, category: "observation_kangourou" }).success).toBe(false);
    expect(event.safeParse({ ...base, category: "probleme", kmcStatus: "continue" }).success).toBe(false);
    expect(event.safeParse({ ...base, category: "probleme", difficulties: "Problème fictif" }).success).toBe(true);
  });

  it("refuse durée et personne si la méthode n'a pas commencé", () => {
    const r = event.safeParse({
      ...base,
      category: "observation_kangourou",
      kmcStatus: "non_commencee",
      kmcDailyHours: "2",
      kmcPractitioner: "pere",
    });
    const paths = r.error?.issues.map((i) => i.path[0]);
    expect(paths).toContain("kmcDailyHours");
    expect(paths).toContain("kmcPractitioner");
  });

  it("refuse une durée de plus de 24 heures et une date future", () => {
    expect(
      event.safeParse({ ...base, category: "observation_kangourou", kmcStatus: "continue", kmcDailyHours: "25" })
        .success,
    ).toBe(false);
    expect(event.safeParse({ ...base, occurredAt: "2026-06-11T10:00", category: "conseil" }).success).toBe(false);
  });

  it("affiche la durée en heures et minutes", () => {
    expect(formatDailyMinutes(390)).toBe("6 h 30");
    expect(formatDailyMinutes(60)).toBe("1 h");
    expect(formatDailyMinutes(5)).toBe("0 h 05");
    expect(formatDailyMinutes(null)).toBe("Non renseignée");
  });
});

describe("REQ-CLI-004 Âge au début du suivi et frise chronologique", () => {
  it("@critique calcule l'âge chronologique et l'âge corrigé (terme de référence 40 SA)", () => {
    // Né à 32+0 SA : 56 jours avant le terme de référence.
    expect(ageAtDate("2026-01-15", "2026-01-25", { weeks: 32, days: 0 })).toEqual({
      chronologicalDays: 10,
      correctedDays: -46,
    });
    expect(ageAtDate("2026-01-15", "2026-01-25", null)).toEqual({ chronologicalDays: 10, correctedDays: null });
    expect(ageAtDate("2026-01-15", "2026-01-25", { weeks: null, days: null }).correctedDays).toBeNull();
  });

  it("refuse une date antérieure à la naissance (jamais de troncature silencieuse)", () => {
    expect(() => ageAtDate("2026-01-15", "2026-01-14", null)).toThrow(RangeError);
  });

  it("formate les âges en jours puis en semaines", () => {
    expect(formatAgeDays(0)).toBe("0 jour");
    expect(formatAgeDays(1)).toBe("1 jour");
    expect(formatAgeDays(27)).toBe("27 jours");
    expect(formatAgeDays(45)).toBe("6 semaines et 3 jours");
    expect(formatAgeDays(-46)).toBe("−6 semaines et 4 jours");
  });

  it("trie la frise par date ; l'arrêt d'un suivi vient après les étapes du même jour", () => {
    const item = (key: string, kind: TimelineItem["kind"], at: string, hasTime: boolean): TimelineItem => ({
      key,
      kind,
      at,
      hasTime,
      title: key,
      details: [],
    });
    const sorted = sortTimeline([
      item("fin", "suivi_fin", "2026-02-01", false),
      item("etape", "suivi_evenement", "2026-02-01T15:00:00Z", true),
      item("debut", "suivi_debut", "2026-01-16", false),
      item("naissance", "naissance", "2026-01-15", false),
      item("entree", "hospitalisation_entree", "2026-01-15T10:00:00Z", true),
    ]);
    expect(sorted.map((i) => i.key)).toEqual(["naissance", "entree", "debut", "etape", "fin"]);
  });
});
