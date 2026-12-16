import { z } from "zod";
import { CATEGORY_LABELS } from "@/features/appointments/model";
import { isPlainDate } from "@/lib/time/zone";

/**
 * Schémas des formulaires de rendez-vous, validés côté serveur. La base
 * revérifie tout (conflits, transitions, consentement, droits).
 */

const uuid = z.string().uuid("Identifiant invalide.");
const optionalUuid = z
  .union([z.string().uuid("Identifiant invalide."), z.literal("")])
  .optional()
  .transform((v) => v || null);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `${max} caractères au plus.`)
    .optional()
    .transform((v) => (v ? v : null));
/** Case à cocher : seule la valeur « on » envoyée par le navigateur vaut accord. */
const checkbox = z
  .string()
  .optional()
  .transform((v) => v === "on");

const plainDate = z.string().trim().refine(isPlainDate, "Date invalide.");
const time = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Heure invalide.");

export const appointmentSchema = z
  .object({
    patientId: uuid,
    appointmentId: optionalUuid,
    date: plainDate,
    time,
    durationMin: z.coerce
      .number({ message: "Durée invalide." })
      .int("Durée invalide.")
      .min(5, "5 minutes au moins.")
      .max(720, "12 heures au plus."),
    professionalId: optionalUuid,
    serviceId: optionalUuid,
    category: z.enum(Object.keys(CATEGORY_LABELS) as [string, ...string[]], { message: "Type invalide." }),
    reason: optionalText(500),
    internalNotes: optionalText(2000),
    status: z
      .union([z.enum(["planifie", "confirme"]), z.literal("")])
      .optional()
      .transform((v) => v || "planifie"),
    reminderChannel: z.enum(["aucun", "email", "sms"]).optional().default("aucun"),
    reminderGuardianId: optionalUuid,
    backdatedReason: optionalText(500),
    confirmOverlap: checkbox,
    consultationId: optionalUuid,
  })
  .superRefine((v, ctx) => {
    if (v.reminderChannel !== "aucun" && !v.reminderGuardianId) {
      ctx.addIssue({
        code: "custom",
        path: ["reminderGuardianId"],
        message: "Choisissez le responsable destinataire.",
      });
    }
    if (v.reason !== null && v.reason.length < 2) {
      ctx.addIssue({ code: "custom", path: ["reason"], message: "2 caractères au moins." });
    }
    if (v.backdatedReason !== null && v.backdatedReason.length < 5) {
      ctx.addIssue({ code: "custom", path: ["backdatedReason"], message: "5 caractères au moins." });
    }
  });

export const rescheduleSchema = z.object({
  patientId: uuid,
  appointmentId: uuid,
  date: plainDate,
  time,
  durationMin: z.coerce.number({ message: "Durée invalide." }).int().min(5).max(720),
  professionalId: optionalUuid,
  keepProfessional: checkbox,
  confirmOverlap: checkbox,
});

export const statusChangeSchema = z
  .object({
    patientId: uuid,
    appointmentId: uuid,
    status: z.enum(["planifie", "confirme", "realise", "absent", "annule"]),
    cancelReason: optionalText(500),
    confirmCritical: checkbox,
  })
  .superRefine((v, ctx) => {
    if (v.status === "annule" && (v.cancelReason === null || v.cancelReason.length < 5)) {
      ctx.addIssue({ code: "custom", path: ["cancelReason"], message: "Motif d'annulation de 5 caractères au moins." });
    }
    if ((v.status === "annule" || v.status === "absent") && !v.confirmCritical) {
      ctx.addIssue({ code: "custom", path: ["confirmCritical"], message: "Cochez la case pour confirmer." });
    }
  });

export const consentSchema = z
  .object({
    patientId: uuid,
    guardianId: uuid,
    channel: z.enum(["email", "sms"], { message: "Choisissez un canal." }),
    collectionMethod: z.enum(["oral", "ecrit", "formulaire"], {
      message: "Indiquez comment l'accord a été recueilli.",
    }),
    // Jamais coché par défaut : l'accord doit être affirmé par la personne qui saisit.
    attestation: checkbox,
  })
  .superRefine((v, ctx) => {
    if (!v.attestation) {
      ctx.addIssue({
        code: "custom",
        path: ["attestation"],
        message: "Le consentement ne peut être enregistré que si le responsable l'a donné.",
      });
    }
  });

export const withdrawConsentSchema = z.object({
  patientId: uuid,
  consentId: uuid,
  confirmCritical: checkbox,
});
