import { z } from "zod";
import { Constants } from "@/types/database";
import { STATUS_LABELS } from "@/features/patients/labels";

export type PatientStatus = (typeof Constants.public.Enums.patient_status)[number];

/** Explication de chaque statut, affichée sous le choix. */
export const STATUS_HELP: Record<PatientStatus, string> = {
  actif: "L'enfant est suivi par l'établissement.",
  transfere: "Le suivi continue dans un autre établissement.",
  perdu_de_vue: "L'enfant ne vient plus et la famille n'a pas pu être recontactée.",
  sorti: "Le suivi est terminé normalement.",
  decede: "Réservé au médecin ; les rendez-vous à venir seront annulés.",
};

/** Statuts proposés : tous sauf l'actuel ; le décès seulement pour un médecin. */
export function statusChoices(current: PatientStatus, isPhysician: boolean): Partial<Record<PatientStatus, string>> {
  const out: Partial<Record<PatientStatus, string>> = {};
  for (const s of Constants.public.Enums.patient_status) {
    if (s === current) continue;
    if (s === "decede" && !isPhysician) continue;
    out[s] = STATUS_LABELS[s];
  }
  return out;
}

export function patientStatusSchema(today: string) {
  return z
    .object({
      patientId: z.uuid("Dossier invalide."),
      status: z.enum(Constants.public.Enums.patient_status, { error: "Choisissez le nouveau statut." }),
      occurredOn: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Indiquez la date.")
        .refine((d) => d <= today, "La date ne peut pas être dans le futur."),
      reason: z
        .string()
        .trim()
        .min(5, "Indiquez le motif (5 caractères au moins).")
        .max(500, "Motif trop long (500 caractères au plus)."),
      confirm: z.boolean(),
    })
    .refine((v) => v.status !== "decede" || v.confirm, {
      path: ["confirm"],
      message: "Cochez la case pour confirmer le décès.",
    });
}

export function statusFormInput(formData: FormData) {
  return {
    patientId: formData.get("patientId"),
    status: formData.get("status"),
    occurredOn: formData.get("occurredOn"),
    reason: formData.get("reason"),
    confirm: formData.get("confirm") === "on",
  };
}
