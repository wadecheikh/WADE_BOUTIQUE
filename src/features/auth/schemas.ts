import { z } from "zod";

/**
 * Schémas des formulaires d'authentification, partagés entre le navigateur
 * (React Hook Form) et les actions serveur, qui revalident toujours.
 */

export const PASSWORD_MIN_LENGTH = 12;
/** Limite de l'algorithme de hachage utilisé par Supabase Auth (bcrypt : 72 octets). */
export const PASSWORD_MAX_BYTES = 72;

const email = z
  .string()
  .trim()
  .min(1, "Saisissez votre adresse e-mail.")
  .max(254, "Adresse e-mail trop longue.")
  .email("Adresse e-mail invalide.");

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Saisissez votre mot de passe.").max(200),
});
export type LoginValues = z.infer<typeof loginSchema>;

export const totpCodeSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Le code comporte 6 chiffres."),
});
export type TotpCodeValues = z.infer<typeof totpCodeSchema>;

export const enrollConfirmSchema = totpCodeSchema.extend({
  factorId: z.string().uuid(),
});

export const passwordResetRequestSchema = z.object({ email });
export type PasswordResetRequestValues = z.infer<typeof passwordResetRequestSchema>;

export const newPasswordSchema = z
  .object({
    password: z
      .string()
      .min(PASSWORD_MIN_LENGTH, `Au moins ${PASSWORD_MIN_LENGTH} caractères.`)
      .refine(
        (v) => new TextEncoder().encode(v).length <= PASSWORD_MAX_BYTES,
        "Mot de passe trop long (72 octets au plus).",
      )
      .refine((v) => v.trim().length === v.length, "Pas d'espace au début ni à la fin."),
    confirmation: z.string(),
  })
  .refine((v) => v.password === v.confirmation, {
    path: ["confirmation"],
    message: "Les deux mots de passe ne correspondent pas.",
  });
export type NewPasswordValues = z.infer<typeof newPasswordSchema>;

/** Liens envoyés par e-mail que l'application accepte. */
export const EMAIL_LINK_TYPES = ["invite", "recovery"] as const;
export type EmailLinkType = (typeof EMAIL_LINK_TYPES)[number];

export const emailLinkSchema = z.object({
  token_hash: z.string().regex(/^[A-Za-z0-9_-]{10,200}$/),
  type: z.enum(EMAIL_LINK_TYPES),
});

/** État renvoyé par une action de formulaire : message général, jamais de donnée saisie. */
export type FormState = { error?: string; info?: string };
export const INITIAL_FORM_STATE: FormState = {};
