import { describe, expect, it } from "vitest";
import { classifyBirthWeight, CLASSIFICATION_NOTICE } from "@/features/clinical/birth-weight";
import { formatGestationalAge } from "@/features/clinical/labels";
import {
  birthMeasurementsSchema,
  deliverySchema,
  hospitalizationSchema,
  isoToLocalDateTime,
  localDateTimeToIso,
  parseDangerSigns,
  prenatalSchema,
} from "@/features/clinical/schemas";
import {
  clinicalReaderFacilityIds,
  clinicalWriterFacilityIds,
  physicianFacilityIds,
  type StaffRole,
} from "@/lib/auth/access";

// Identifiants et valeurs fictifs. Les seuils de classification sont passés en
// paramètre (ceux de l'établissement) : les valeurs ci-dessous servent de jeu d'essai.
const PATIENT = "11111111-1111-4111-8111-111111111111";
const SIGN_A = "22222222-2222-4222-8222-222222222222";
const SIGN_B = "33333333-3333-4333-8333-333333333333";
const THRESHOLDS = { lbwG: 2500, vlbwG: 1500, elbwG: 1000 };

describe("REQ-CALC-001 Catégories de poids de naissance selon les seuils de l'établissement", () => {
  it("@critique classe selon des seuils stricts (inférieur à)", () => {
    expect(classifyBirthWeight(999, THRESHOLDS).category).toBe("extremement_faible");
    expect(classifyBirthWeight(1000, THRESHOLDS).category).toBe("tres_faible");
    expect(classifyBirthWeight(1499, THRESHOLDS).category).toBe("tres_faible");
    expect(classifyBirthWeight(1500, THRESHOLDS).category).toBe("faible");
    expect(classifyBirthWeight(2499, THRESHOLDS).category).toBe("faible");
    expect(classifyBirthWeight(2500, THRESHOLDS).category).toBe("au_dessus_des_seuils");
  });

  it("utilise les seuils configurés, sans valeur codée", () => {
    const custom = { lbwG: 2000, vlbwG: 1200, elbwG: 800 };
    expect(classifyBirthWeight(2100, custom).category).toBe("au_dessus_des_seuils");
    expect(classifyBirthWeight(1900, custom).rule).toBe("poids < 2 000 g");
  });

  it("refuse des seuils incohérents ou un poids invalide", () => {
    expect(() => classifyBirthWeight(1200, { lbwG: 1500, vlbwG: 2500, elbwG: 1000 })).toThrow(RangeError);
    expect(() => classifyBirthWeight(0, THRESHOLDS)).toThrow(RangeError);
    expect(() => classifyBirthWeight(Number.NaN, THRESHOLDS)).toThrow(RangeError);
  });

  it("présentée comme une règle de classification, jamais comme un diagnostic", () => {
    expect(CLASSIFICATION_NOTICE).toMatch(/pas un diagnostic/);
    expect(classifyBirthWeight(2600, THRESHOLDS).label).not.toMatch(/normal/i);
  });
});

describe("REQ-CLI-001 Saisie de la naissance : contrôles de forme", () => {
  it("traitement anténatal : oui / non / non renseigné", () => {
    const v = prenatalSchema.parse({ patientId: PATIENT, antenatalCorticosteroids: "oui", magnesiumSulfate: "non" });
    expect(v.antenatalCorticosteroids).toBe(true);
    expect(v.magnesiumSulfate).toBe(false);
    expect(v.antibiotics).toBeNull();
  });

  it("accouchement : terme 22–45 SA et 0–6 jours, cohérences", () => {
    expect(
      deliverySchema.parse({ patientId: PATIENT, gestationalAgeWeeks: "32", gestationalAgeDays: "4" }),
    ).toMatchObject({
      gestationalAgeWeeks: 32,
      gestationalAgeDays: 4,
      mode: "inconnu",
    });
    expect(deliverySchema.safeParse({ patientId: PATIENT, gestationalAgeWeeks: "21" }).success).toBe(false);
    expect(
      deliverySchema.safeParse({ patientId: PATIENT, gestationalAgeWeeks: "32", gestationalAgeDays: "7" }).success,
    ).toBe(false);
    expect(deliverySchema.safeParse({ patientId: PATIENT, gestationalAgeDays: "3" }).success).toBe(false);
    expect(deliverySchema.safeParse({ patientId: PATIENT, resuscitationDetails: "Détail fictif" }).success).toBe(false);
    expect(
      deliverySchema.safeParse({
        patientId: PATIENT,
        resuscitationPerformed: "oui",
        resuscitationDetails: "Détail fictif",
      }).success,
    ).toBe(true);
    expect(deliverySchema.safeParse({ patientId: PATIENT, birthOrder: "2" }).success).toBe(false);
  });

  it("mensurations : grammes entiers, une décimale pour les centimètres, Apgar 0–10", () => {
    const v = birthMeasurementsSchema.parse({ patientId: PATIENT, weightG: "1450", lengthCm: "40,5", apgar5: "8" });
    expect(v).toMatchObject({ weightG: 1450, lengthCm: 40.5, apgar5: 8, confirmUnusual: false });
    expect(birthMeasurementsSchema.safeParse({ patientId: PATIENT, weightG: "1.45" }).success).toBe(false);
    expect(birthMeasurementsSchema.safeParse({ patientId: PATIENT, lengthCm: "40.25" }).success).toBe(false);
    expect(birthMeasurementsSchema.safeParse({ patientId: PATIENT, apgar1: "11" }).success).toBe(false);
    expect(birthMeasurementsSchema.safeParse({ patientId: PATIENT, weightG: "-5" }).success).toBe(false);
    expect(birthMeasurementsSchema.safeParse({ patientId: PATIENT }).success).toBe(false);
  });

  it("hospitalisation : sortie après l'entrée, mode de sortie avec une date", () => {
    expect(hospitalizationSchema.safeParse({ patientId: PATIENT, admittedAt: "2026-02-20T08:00" }).success).toBe(true);
    expect(
      hospitalizationSchema.safeParse({
        patientId: PATIENT,
        admittedAt: "2026-02-20T08:00",
        dischargedAt: "2026-02-19T08:00",
      }).success,
    ).toBe(false);
    expect(
      hospitalizationSchema.safeParse({ patientId: PATIENT, admittedAt: "2026-02-20T08:00", dischargeMode: "domicile" })
        .success,
    ).toBe(false);
  });

  it("dates et heures saisies en UTC (heure du Sénégal)", () => {
    expect(localDateTimeToIso("2026-02-20T08:30")).toBe("2026-02-20T08:30:00.000Z");
    expect(localDateTimeToIso("2026-02-30T08:30")).toBeNull();
    expect(localDateTimeToIso("20/02/2026")).toBeNull();
    expect(isoToLocalDateTime("2026-02-20T08:30:00+00:00")).toBe("2026-02-20T08:30");
    expect(formatGestationalAge(32, 4)).toBe("32+4 SA");
    expect(formatGestationalAge(null, null)).toBe("Non renseigné");
  });
});

describe("REQ-CLI-003 Signes de danger : présent ou absent, gravité, action", () => {
  const NOW = new Date("2026-02-21T10:00:00Z");
  const form = (entries: Record<string, string>) => {
    const fd = new FormData();
    fd.set("patientId", PATIENT);
    for (const [k, v] of Object.entries(entries)) fd.set(k, v);
    return fd;
  };

  it("n'enregistre que les signes évalués ; pas de gravité ni d'action pour un signe absent", () => {
    const r = parseDangerSigns(
      form({
        observedAt: "2026-02-21T08:00",
        [`sign_${SIGN_A}`]: "present",
        [`severity_${SIGN_A}`]: "moderee",
        [`action_${SIGN_A}`]: "Action fictive",
        [`sign_${SIGN_B}`]: "absent",
        [`severity_${SIGN_B}`]: "severe",
        [`action_${SIGN_B}`]: "ignorée",
      }),
      [SIGN_A, SIGN_B, "44444444-4444-4444-8444-444444444444"],
      NOW,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.items).toEqual([
      { sign_id: SIGN_A, present: true, severity: "moderee", notes: null, action_taken: "Action fictive" },
      { sign_id: SIGN_B, present: false, severity: null, notes: null, action_taken: null },
    ]);
  });

  it("refuse une évaluation vide, future ou un signe hors catalogue", () => {
    expect(parseDangerSigns(form({ observedAt: "2026-02-21T08:00" }), [SIGN_A], NOW).ok).toBe(false);
    expect(
      parseDangerSigns(form({ observedAt: "2026-02-22T08:00", [`sign_${SIGN_A}`]: "present" }), [SIGN_A], NOW).ok,
    ).toBe(false);
    expect(
      parseDangerSigns(form({ observedAt: "2026-02-21T08:00", [`sign_${SIGN_B}`]: "present" }), [SIGN_A], NOW).ok,
    ).toBe(false);
  });
});

describe("REQ-SEC-002 Droits cliniques alignés sur la RLS", () => {
  const role = (r: StaffRole["role"]): StaffRole => ({
    facilityId: PATIENT,
    role: r,
    canSchedule: false,
    canExport: false,
  });
  it("agent de saisie : ni lecture ni saisie clinique ; lecture seule : lecture ; médecin : diagnostic", () => {
    expect(clinicalReaderFacilityIds([role("agent_saisie")])).toEqual([]);
    expect(clinicalWriterFacilityIds([role("agent_saisie")])).toEqual([]);
    expect(clinicalReaderFacilityIds([role("lecture_seule")])).toEqual([PATIENT]);
    expect(clinicalWriterFacilityIds([role("lecture_seule")])).toEqual([]);
    expect(clinicalWriterFacilityIds([role("sage_femme_infirmier")])).toEqual([PATIENT]);
    expect(physicianFacilityIds([role("sage_femme_infirmier")])).toEqual([]);
    expect(physicianFacilityIds([role("medecin")])).toEqual([PATIENT]);
    expect(clinicalWriterFacilityIds([role("admin")])).toEqual([]);
  });
});
