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

/** Premier message d'erreur par champ (affiché sous chaque champ). */
export function fieldErrorsOf(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "");
    if (key && !out[key]) out[key] = issue.message;
  }
  return out;
}
