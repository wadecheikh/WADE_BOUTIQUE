import { z } from "zod";
import { Constants } from "@/types/database";

export const ROLE_LABELS = {
  admin: "Administrateur",
  medecin: "Médecin",
  sage_femme_infirmier: "Sage-femme / infirmier",
  agent_saisie: "Agent de saisie",
  lecture_seule: "Lecture seule",
} as const satisfies Record<(typeof Constants.public.Enums.app_role)[number], string>;

const checkbox = z.preprocess((v) => v === "on" || v === true || v === "true", z.boolean());

export const inviteMemberSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, "Saisissez l'adresse e-mail.")
    .max(254)
    .email("Adresse e-mail invalide."),
  displayName: z.string().trim().min(2, "Au moins 2 caractères.").max(120, "120 caractères au plus."),
  jobTitle: z.string().trim().max(120, "120 caractères au plus.").optional().or(z.literal("")),
  facilityId: z.string().uuid("Choisissez un établissement."),
  role: z.enum(Constants.public.Enums.app_role, { message: "Choisissez un rôle." }),
  canSchedule: checkbox,
  canExport: checkbox,
});
export type InviteMemberInput = z.input<typeof inviteMemberSchema>;
