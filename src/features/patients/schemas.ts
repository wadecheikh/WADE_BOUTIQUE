import { z } from "zod";
import { normalizePhone } from "@/features/patients/phone";
import { Constants } from "@/types/database";

/**
 * Schémas du registre, partagés entre le navigateur (React Hook Form) et les
 * actions serveur, qui revalident toujours. La base revérifie à son tour
 * (contraintes, déclencheurs, RLS).
 */

/** Âge maximal suivi par l'application : 228 mois (19 ans), fin des références OMS 2007. */
export const MAX_AGE_YEARS = 19;

/** Date civile du jour au format AAAA-MM-JJ (UTC, fuseau du Sénégal). */
export function todayIso(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function yearsBefore(dateIso: string, years: number): string {
  const [y, m, d] = dateIso.split("-");
  return `${Number(y) - years}-${m}-${d}`;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isRealDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `${max} caractères au plus.`)
    .optional()
    .transform((v) => (v ? v : undefined));

const requiredName = (label: string) =>
  z.string().trim().min(1, `Saisissez ${label}.`).max(100, "100 caractères au plus.");

const phone = z
  .string()
  .trim()
  .max(30, "Numéro trop long.")
  .optional()
  .refine((v) => !v || normalizePhone(v) !== null, "Numéro invalide : 9 chiffres (Sénégal) ou format international +…")
  .transform((v) => normalizePhone(v) ?? undefined);

const checkbox = z.preprocess((v) => v === "on" || v === true || v === "true", z.boolean());

// -----------------------------------------------------------------------------
// Recherche (envoyée en POST : aucun nom dans l'URL, REQ-SEC-010)
// -----------------------------------------------------------------------------
export const searchSchema = z.object({
  query: z.string().trim().min(2, "Au moins 2 caractères.").max(100, "100 caractères au plus."),
  status: z
    .union([z.enum(Constants.public.Enums.patient_status), z.literal("")])
    .optional()
    .transform((v) => (v ? v : undefined)),
  includeArchived: checkbox,
});
export type SearchInput = z.input<typeof searchSchema>;

// -----------------------------------------------------------------------------
// Création d'un dossier
// -----------------------------------------------------------------------------
const patientFields = z.object({
  draftId: z
    .union([z.string().uuid(), z.literal("")])
    .optional()
    .transform((v) => (v ? v : undefined)),

  // Étape A : identité de l'enfant
  facilityId: z.string().uuid("Choisissez un établissement."),
  lastName: requiredName("le nom de l'enfant"),
  firstName: optionalText(100),
  sex: z.enum(Constants.public.Enums.patient_sex, { message: "Choisissez le sexe." }),
  birthDate: z.string().trim().refine(isRealDate, "Date de naissance invalide."),
  birthTime: z
    .union([z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Heure invalide (HH:MM)."), z.literal("")])
    .optional()
    .transform((v) => (v ? v : undefined)),
  birthPlace: optionalText(200),

  // Étape B : mère ou responsable légal principal
  guardianRelationship: z.enum(Constants.public.Enums.guardian_relationship, { message: "Choisissez le lien." }),
  guardianRelationshipDetail: optionalText(100),
  guardianLastName: requiredName("le nom du responsable"),
  guardianFirstName: optionalText(100),
  guardianPhone: phone,
  guardianPhoneSecondary: phone,
  guardianEmail: z
    .union([z.string().trim().toLowerCase().max(254).email("Adresse e-mail invalide."), z.literal("")])
    .optional()
    .transform((v) => (v ? v : undefined)),
  guardianAddress: optionalText(300),

  // Notice d'information : case jamais cochée par défaut
  noticeDelivered: checkbox,
  noticeDocumentId: z
    .union([z.string().uuid(), z.literal("")])
    .optional()
    .transform((v) => (v ? v : undefined)),
  noticeDeliveredOn: z
    .union([z.string().trim().refine(isRealDate, "Date invalide."), z.literal("")])
    .optional()
    .transform((v) => (v ? v : undefined)),

  // Confirmation explicite après l'avertissement « dossier proche »
  duplicatesAcknowledged: checkbox,
});

export function createPatientSchema(today: string = todayIso()) {
  return patientFields.superRefine((v, ctx) => {
    if (isRealDate(v.birthDate)) {
      if (v.birthDate > today) {
        ctx.addIssue({ code: "custom", path: ["birthDate"], message: "La date de naissance ne peut pas être future." });
      } else if (v.birthDate < yearsBefore(today, MAX_AGE_YEARS)) {
        ctx.addIssue({
          code: "custom",
          path: ["birthDate"],
          message: `L'application suit les enfants jusqu'à ${MAX_AGE_YEARS} ans.`,
        });
      }
    }
    if (v.guardianRelationship === "autre" && !v.guardianRelationshipDetail) {
      ctx.addIssue({ code: "custom", path: ["guardianRelationshipDetail"], message: "Précisez le lien." });
    }
    if (v.noticeDelivered) {
      if (!v.noticeDocumentId) {
        ctx.addIssue({ code: "custom", path: ["noticeDelivered"], message: "Aucune notice approuvée à enregistrer." });
      }
      if (!v.noticeDeliveredOn) {
        ctx.addIssue({ code: "custom", path: ["noticeDeliveredOn"], message: "Indiquez la date de remise." });
      } else if (v.noticeDeliveredOn > today) {
        ctx.addIssue({ code: "custom", path: ["noticeDeliveredOn"], message: "La date ne peut pas être future." });
      }
    }
  });
}
export type CreatePatientInput = z.input<typeof patientFields>;
export type CreatePatientValues = z.output<typeof patientFields>;

/** Champs vérifiés avant de passer à l'étape suivante du parcours. */
export const STEP_FIELDS = {
  identite: ["facilityId", "lastName", "firstName", "sex", "birthDate", "birthTime", "birthPlace"],
  responsable: [
    "guardianRelationship",
    "guardianRelationshipDetail",
    "guardianLastName",
    "guardianFirstName",
    "guardianPhone",
    "guardianPhoneSecondary",
    "guardianEmail",
    "guardianAddress",
  ],
  notice: ["noticeDelivered", "noticeDocumentId", "noticeDeliveredOn"],
} as const satisfies Record<string, readonly (keyof CreatePatientInput)[]>;

export const WIZARD_STEPS = ["identite", "responsable", "notice", "verification"] as const;
export type WizardStep = (typeof WIZARD_STEPS)[number];

// -----------------------------------------------------------------------------
// Brouillon : uniquement des champs connus, en texte borné (64 Ko au plus en base).
// Les cases à cocher (notice, doublon) ne sont jamais enregistrées dans un brouillon.
// -----------------------------------------------------------------------------
export const DRAFT_FIELDS = [...STEP_FIELDS.identite, ...STEP_FIELDS.responsable] as const;
export type DraftField = (typeof DRAFT_FIELDS)[number];

export const draftSchema = z.object({
  step: z.enum(WIZARD_STEPS).catch("identite"),
  values: z.partialRecord(z.enum(DRAFT_FIELDS), z.string().max(300)).catch({}),
});
export type DraftPayload = z.output<typeof draftSchema>;

/** Extrait les champs d'un brouillon depuis un formulaire envoyé (valeurs non validées, bornées). */
export function draftFromFormData(formData: FormData, step: string): DraftPayload {
  const values: Record<string, string> = {};
  for (const field of DRAFT_FIELDS) {
    const value = formData.get(field);
    if (typeof value === "string" && value.trim() !== "") values[field] = value.slice(0, 300);
  }
  return draftSchema.parse({ step, values });
}
