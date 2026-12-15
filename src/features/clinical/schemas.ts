import { z } from "zod";
import { GA_METHOD_LABELS } from "@/features/clinical/labels";
import { Constants } from "@/types/database";

/**
 * Schémas des étapes C à G (naissance), validés côté serveur. Les bornes sont des
 * contrôles de saisie (format, unité, ordre des dates) et reprennent les contraintes
 * de la base ; aucune limite clinique n'est codée ici : la plausibilité relève des
 * règles validées de l'établissement (validation_rules), appliquées par la base.
 */

const Enums = Constants.public.Enums;

/** Champ facultatif « Oui / Non / non renseigné ». */
const triState = z
  .enum(["oui", "non", ""])
  .optional()
  .transform((v) => (v === "oui" ? true : v === "non" ? false : null));

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `${max} caractères au plus.`)
    .optional()
    .transform((v) => (v ? v : null));

const optionalEnum = <T extends readonly [string, ...string[]]>(values: T) =>
  z
    .union([z.enum(values), z.literal("")])
    .optional()
    .transform((v) => (v ? v : null));

type NumberRule = { integer?: boolean; decimals?: number; min?: number; max?: number; positive?: boolean };

/** Nombre facultatif saisi en texte (virgule ou point décimal). */
export function optionalNumber(rule: NumberRule) {
  return z
    .string()
    .trim()
    .optional()
    .transform((raw, ctx) => {
      if (!raw) return null;
      const text = raw.replace(",", ".");
      if (!/^-?\d+(\.\d+)?$/.test(text)) {
        ctx.addIssue({ code: "custom", message: "Nombre invalide." });
        return z.NEVER;
      }
      const value = Number(text);
      const decimals = text.includes(".") ? (text.split(".")[1]?.length ?? 0) : 0;
      if (rule.integer && decimals > 0) {
        ctx.addIssue({ code: "custom", message: "Nombre entier attendu." });
        return z.NEVER;
      }
      if (rule.decimals !== undefined && decimals > rule.decimals) {
        ctx.addIssue({ code: "custom", message: `${rule.decimals} décimale(s) au plus.` });
        return z.NEVER;
      }
      if (rule.positive && value <= 0) {
        ctx.addIssue({ code: "custom", message: "La valeur doit être positive." });
        return z.NEVER;
      }
      if ((rule.min !== undefined && value < rule.min) || (rule.max !== undefined && value > rule.max)) {
        ctx.addIssue({ code: "custom", message: `Valeur attendue entre ${rule.min} et ${rule.max}.` });
        return z.NEVER;
      }
      return value;
    });
}

/** « 2026-02-20T08:30 » (heure locale du Sénégal, UTC) → ISO 8601 UTC. */
export function localDateTimeToIso(value: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!m) return null;
  const date = new Date(`${value}:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 16) !== value) return null;
  return date.toISOString();
}

/** ISO 8601 → valeur d'un champ datetime-local (UTC). */
export function isoToLocalDateTime(iso: string | null | undefined): string {
  return iso ? new Date(iso).toISOString().slice(0, 16) : "";
}

const requiredDateTime = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const iso = localDateTimeToIso(v);
    if (!iso) {
      ctx.addIssue({ code: "custom", message: "Date et heure invalides." });
      return z.NEVER;
    }
    return iso;
  });

const optionalDateTime = z
  .string()
  .trim()
  .optional()
  .transform((v, ctx) => {
    if (!v) return null;
    const iso = localDateTimeToIso(v);
    if (!iso) {
      ctx.addIssue({ code: "custom", message: "Date et heure invalides." });
      return z.NEVER;
    }
    return iso;
  });

const patientId = z.string().uuid("Dossier invalide.");

// -----------------------------------------------------------------------------
// C. Traitement anténatal
// -----------------------------------------------------------------------------
export const prenatalSchema = z.object({
  patientId,
  antenatalCorticosteroids: triState,
  magnesiumSulfate: triState,
  antibiotics: triState,
  otherTreatments: optionalText(1000),
  notes: optionalText(4000),
});

// -----------------------------------------------------------------------------
// D. Accouchement
// -----------------------------------------------------------------------------
const GA_METHODS = Object.keys(GA_METHOD_LABELS) as [
  keyof typeof GA_METHOD_LABELS,
  ...(keyof typeof GA_METHOD_LABELS)[],
];

export const deliverySchema = z
  .object({
    patientId,
    onset: optionalEnum(Enums.delivery_onset),
    mode: z
      .union([z.enum(Enums.delivery_mode), z.literal("")])
      .optional()
      .transform((v) => v || "inconnu"),
    resuscitationPerformed: triState,
    resuscitationDetails: optionalText(2000),
    gestationalAgeWeeks: optionalNumber({ integer: true, min: 22, max: 45 }),
    gestationalAgeDays: optionalNumber({ integer: true, min: 0, max: 6 }),
    gestationalAgeMethod: optionalEnum(GA_METHODS),
    isMultipleBirth: triState,
    birthOrder: optionalNumber({ integer: true, min: 1, max: 8 }),
    hospitalizedAfterBirth: triState,
    notes: optionalText(4000),
  })
  .superRefine((v, ctx) => {
    if (v.resuscitationDetails && v.resuscitationPerformed !== true) {
      ctx.addIssue({
        code: "custom",
        path: ["resuscitationDetails"],
        message: "Détails possibles seulement si une réanimation a été pratiquée.",
      });
    }
    if (v.gestationalAgeDays !== null && v.gestationalAgeWeeks === null) {
      ctx.addIssue({ code: "custom", path: ["gestationalAgeWeeks"], message: "Indiquez d'abord les semaines." });
    }
    if (v.birthOrder !== null && v.isMultipleBirth !== true) {
      ctx.addIssue({
        code: "custom",
        path: ["birthOrder"],
        message: "Rang de naissance réservé aux grossesses multiples.",
      });
    }
  });

// -----------------------------------------------------------------------------
// E. Mensurations à la naissance
// -----------------------------------------------------------------------------
const checkbox = z.preprocess((v) => v === "on" || v === true || v === "true", z.boolean());
const cm = optionalNumber({ positive: true, decimals: 1 });
const apgar = optionalNumber({ integer: true, min: 0, max: 10 });

export const birthMeasurementsSchema = z
  .object({
    patientId,
    weightG: optionalNumber({ positive: true, integer: true }),
    lengthCm: cm,
    headCircumferenceCm: cm,
    muacCm: cm,
    chestCircumferenceCm: cm,
    temperatureCelsius: optionalNumber({ positive: true, decimals: 1 }),
    apgar1: apgar,
    apgar5: apgar,
    apgar10: apgar,
    confirmUnusual: checkbox,
  })
  .superRefine((v, ctx) => {
    const values = [v.weightG, v.lengthCm, v.headCircumferenceCm, v.muacCm, v.chestCircumferenceCm];
    const others = [v.temperatureCelsius, v.apgar1, v.apgar5, v.apgar10];
    if ([...values, ...others].every((x) => x === null)) {
      ctx.addIssue({ code: "custom", path: ["weightG"], message: "Saisissez au moins une valeur." });
    }
  });

/** Correspondance entre les grandeurs de la base et les champs du formulaire. */
export const BIRTH_FIELD_BY_KIND = {
  weight: "weightG",
  length: "lengthCm",
  head_circumference: "headCircumferenceCm",
  mid_upper_arm_circumference: "muacCm",
  chest_circumference: "chestCircumferenceCm",
} as const;

// -----------------------------------------------------------------------------
// F. Signes de danger : un groupe de champs par signe du catalogue.
// -----------------------------------------------------------------------------
export type DangerSignItem = {
  sign_id: string;
  present: boolean;
  severity: (typeof Enums.danger_sign_severity)[number] | null;
  notes: string | null;
  action_taken: string | null;
};

export type DangerSignsParse =
  | { ok: true; patientId: string; observedAt: string; items: DangerSignItem[] }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

export function parseDangerSigns(
  formData: FormData,
  catalogIds: readonly string[],
  now = new Date(),
): DangerSignsParse {
  const pid = patientId.safeParse(formData.get("patientId"));
  if (!pid.success) return { ok: false, error: "Dossier invalide." };
  const observedAt = localDateTimeToIso(String(formData.get("observedAt") ?? ""));
  if (!observedAt)
    return { ok: false, error: "Indiquez la date et l'heure.", fieldErrors: { observedAt: "Date invalide." } };
  if (Date.parse(observedAt) > now.getTime() + 5 * 60_000) {
    return { ok: false, error: "La date ne peut pas être future.", fieldErrors: { observedAt: "Date future." } };
  }
  const items: DangerSignItem[] = [];
  const fieldErrors: Record<string, string> = {};
  for (const id of catalogIds) {
    const answer = formData.get(`sign_${id}`);
    if (answer !== "present" && answer !== "absent") continue;
    const present = answer === "present";
    const severityRaw = formData.get(`severity_${id}`);
    const severity =
      present &&
      typeof severityRaw === "string" &&
      (Enums.danger_sign_severity as readonly string[]).includes(severityRaw)
        ? (severityRaw as DangerSignItem["severity"])
        : null;
    const notes = String(formData.get(`notes_${id}`) ?? "").trim();
    const action = String(formData.get(`action_${id}`) ?? "").trim();
    if (notes.length > 2000) fieldErrors[`notes_${id}`] = "2000 caractères au plus.";
    if (action.length > 2000) fieldErrors[`action_${id}`] = "2000 caractères au plus.";
    items.push({
      sign_id: id,
      present,
      severity,
      notes: notes || null,
      action_taken: present && action ? action : null,
    });
  }
  if (Object.keys(fieldErrors).length > 0)
    return { ok: false, error: "Certains commentaires sont trop longs.", fieldErrors };
  if (items.length === 0) return { ok: false, error: "Indiquez au moins un signe présent ou absent." };
  return { ok: true, patientId: pid.data, observedAt, items };
}

// -----------------------------------------------------------------------------
// G. Hospitalisation
// -----------------------------------------------------------------------------
export const hospitalizationSchema = z
  .object({
    patientId,
    hospitalizationId: z
      .union([z.string().uuid(), z.literal("")])
      .optional()
      .transform((v) => v || null),
    hospitalName: optionalText(200),
    admittedAt: requiredDateTime,
    dischargedAt: optionalDateTime,
    reason: optionalText(2000),
    clinicalDiagnosis: optionalText(4000),
    dischargeMode: optionalEnum(Enums.discharge_mode),
    dischargeNotes: optionalText(4000),
  })
  .superRefine((v, ctx) => {
    if (v.dischargedAt && Date.parse(v.dischargedAt) < Date.parse(v.admittedAt)) {
      ctx.addIssue({ code: "custom", path: ["dischargedAt"], message: "La sortie précède l'entrée." });
    }
    if (v.dischargeMode && !v.dischargedAt) {
      ctx.addIssue({ code: "custom", path: ["dischargeMode"], message: "Indiquez la date de sortie." });
    }
    if (v.hospitalName && v.hospitalName.length < 2) {
      ctx.addIssue({ code: "custom", path: ["hospitalName"], message: "Nom trop court." });
    }
  });

// -----------------------------------------------------------------------------
// Suivi du faible poids de naissance et méthode kangourou (§6)
// -----------------------------------------------------------------------------
const requiredDate = z
  .string()
  .trim()
  .refine((v) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }, "Date invalide.");

const uuidField = z.string().uuid("Identifiant invalide.");
const FUTURE_TOLERANCE_MS = 5 * 60_000;

/** Ouverture d'un suivi. `today` (AAAA-MM-JJ, UTC) et `now` sont fournis par le serveur. */
export function startFollowupSchema(today: string, now: Date) {
  return z
    .object({
      patientId,
      kind: z.enum(Enums.lbw_followup_kind, "Choisissez le type de suivi."),
      startedOn: requiredDate,
      initialWeightG: optionalNumber({ positive: true, integer: true }),
      weighedAt: optionalDateTime,
      notes: optionalText(4000),
      confirmUnusual: checkbox,
    })
    .superRefine((v, ctx) => {
      if (v.startedOn > today) {
        ctx.addIssue({ code: "custom", path: ["startedOn"], message: "La date ne peut pas être future." });
      }
      if (v.initialWeightG !== null && !v.weighedAt) {
        ctx.addIssue({ code: "custom", path: ["weighedAt"], message: "Indiquez la date et l'heure de la pesée." });
      }
      if (v.weighedAt && v.initialWeightG === null) {
        ctx.addIssue({ code: "custom", path: ["initialWeightG"], message: "Indiquez le poids ou effacez la date." });
      }
      if (v.weighedAt && Date.parse(v.weighedAt) > now.getTime() + FUTURE_TOLERANCE_MS) {
        ctx.addIssue({ code: "custom", path: ["weighedAt"], message: "La date ne peut pas être future." });
      }
    });
}

/** Étape du suivi : observation kangourou, problème, conseil ou autre. */
export function followupEventSchema(now: Date) {
  return z
    .object({
      patientId,
      followupId: uuidField,
      occurredAt: requiredDateTime,
      category: z.enum(Enums.lbw_event_category, "Choisissez le type d'étape."),
      kmcStatus: optionalEnum(Enums.kmc_status),
      kmcDailyHours: optionalNumber({ min: 0, max: 24, decimals: 2 }),
      kmcPractitioner: optionalEnum(Enums.kmc_practitioner),
      kmcPractitionerDetails: optionalText(200),
      difficulties: optionalText(2000),
      adviceGiven: optionalText(2000),
      notes: optionalText(2000),
    })
    .superRefine((v, ctx) => {
      if (Date.parse(v.occurredAt) > now.getTime() + FUTURE_TOLERANCE_MS) {
        ctx.addIssue({ code: "custom", path: ["occurredAt"], message: "La date ne peut pas être future." });
      }
      const kmc = v.category === "observation_kangourou";
      if (kmc && !v.kmcStatus) {
        ctx.addIssue({ code: "custom", path: ["kmcStatus"], message: "Indiquez où en est la méthode kangourou." });
      }
      const started = kmc && v.kmcStatus !== null && v.kmcStatus !== "non_commencee";
      if (!started && v.kmcDailyHours !== null) {
        ctx.addIssue({
          code: "custom",
          path: ["kmcDailyHours"],
          message: "Durée possible seulement si la méthode est pratiquée.",
        });
      }
      if (!started && v.kmcPractitioner !== null) {
        ctx.addIssue({
          code: "custom",
          path: ["kmcPractitioner"],
          message: "Personne possible seulement si la méthode est pratiquée.",
        });
      }
      if (v.kmcPractitionerDetails && v.kmcPractitioner === null) {
        ctx.addIssue({ code: "custom", path: ["kmcPractitionerDetails"], message: "Choisissez d'abord la personne." });
      }
      if (!kmc && v.kmcStatus !== null) {
        ctx.addIssue({ code: "custom", path: ["kmcStatus"], message: "Réservé aux observations kangourou." });
      }
    })
    .transform(({ kmcDailyHours, ...v }) => ({
      ...v,
      kmcDailyMinutes: kmcDailyHours === null ? null : Math.round(kmcDailyHours * 60),
    }));
}

/** Arrêt d'un suivi : date et motif obligatoires. */
export function endFollowupSchema(today: string) {
  return z
    .object({
      patientId,
      followupId: uuidField,
      endedOn: requiredDate,
      endReason: z.enum(Enums.lbw_followup_end_reason, "Choisissez le motif d'arrêt."),
      endReasonDetails: optionalText(1000),
    })
    .superRefine((v, ctx) => {
      if (v.endedOn > today) {
        ctx.addIssue({ code: "custom", path: ["endedOn"], message: "La date ne peut pas être future." });
      }
    });
}

// -----------------------------------------------------------------------------
// Consultations (§7)
// -----------------------------------------------------------------------------
const optionalDate = z
  .string()
  .trim()
  .optional()
  .transform((v, ctx) => {
    if (!v) return null;
    const ok = /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
    if (!ok) {
      ctx.addIssue({ code: "custom", message: "Date invalide." });
      return z.NEVER;
    }
    return v;
  });

const optionalUuid = z
  .union([z.string().uuid("Identifiant invalide."), z.literal("")])
  .optional()
  .transform((v) => v || null);

/**
 * Consultation : contrôles de format et d'ordre des dates. Aucune limite clinique :
 * la plausibilité des mensurations relève des règles validées de l'établissement,
 * celle des constantes du jugement du soignant (pas de règle configurée à ce jour).
 */
export function consultationSchema(now: Date) {
  return z
    .object({
      patientId,
      consultationId: optionalUuid,
      consultedAt: requiredDateTime,
      consultationType: z.string().trim().min(2, "Indiquez le type de consultation.").max(80, "80 caractères au plus."),
      practitionerId: optionalUuid,
      reason: optionalText(2000),
      temperatureCelsius: optionalNumber({ positive: true, decimals: 1, max: 99.9 }),
      respiratoryRate: optionalNumber({ positive: true, integer: true }),
      heartRate: optionalNumber({ positive: true, integer: true }),
      oxygenSaturation: optionalNumber({ integer: true, min: 0, max: 100 }),
      weightG: optionalNumber({ positive: true, integer: true }),
      lengthCm: cm,
      lengthPosition: z.enum(Enums.measurement_position).optional().default("recumbent"),
      headCircumferenceCm: cm,
      muacCm: cm,
      feedingMode: optionalEnum(Enums.feeding_mode),
      feedingNotes: optionalText(1000),
      clinicalNotes: optionalText(10000),
      problemsObserved: optionalText(4000),
      managementPlan: optionalText(4000),
      diagnosis: optionalText(4000),
      prescription: optionalText(4000),
      nextAppointmentOn: optionalDate,
      confirmUnusual: checkbox,
    })
    .superRefine((v, ctx) => {
      if (Date.parse(v.consultedAt) > now.getTime() + FUTURE_TOLERANCE_MS) {
        ctx.addIssue({ code: "custom", path: ["consultedAt"], message: "La date ne peut pas être future." });
      }
      if (v.nextAppointmentOn && v.nextAppointmentOn < v.consultedAt.slice(0, 10)) {
        ctx.addIssue({
          code: "custom",
          path: ["nextAppointmentOn"],
          message: "Le prochain rendez-vous ne peut pas précéder la consultation.",
        });
      }
    });
}

export const archiveConsultationSchema = z.object({
  patientId,
  consultationId: uuidField,
  archiveReason: z.string().trim().min(5, "Motif de 5 caractères au moins.").max(500, "500 caractères au plus."),
});

/** Premier message d'erreur par champ (affiché sous chaque champ). */
export function fieldErrorsOf(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "");
    if (key && !out[key]) out[key] = issue.message;
  }
  return out;
}
