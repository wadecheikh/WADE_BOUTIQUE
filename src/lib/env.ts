import { z } from "zod";

/**
 * Variables d'environnement, validées par Zod.
 * - `publicEnv` : uniquement les variables NEXT_PUBLIC_* (exposables au navigateur).
 * - `getServerEnv()` : à n'appeler que depuis du code serveur (voir src/lib/env.server.ts).
 *
 * En phase 1, les variables Supabase et fournisseurs sont facultatives ; elles
 * deviendront obligatoires dans les phases qui les utilisent (2, 10).
 */

export const appEnvSchema = z.enum(["development", "preprod", "production"]);
export type AppEnv = z.infer<typeof appEnvSchema>;

const optionalUrl = z.string().url().optional();

export const publicEnvSchema = z.object({
  NEXT_PUBLIC_APP_URL: optionalUrl,
  NEXT_PUBLIC_SUPABASE_URL: optionalUrl,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1).optional(),
  WEB_PUSH_VAPID_PUBLIC_KEY: z.string().min(1).optional(),
});

export const serverEnvSchema = publicEnvSchema.extend({
  APP_ENV: appEnvSchema.default("development"),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  /** Identifiant public du projet Supabase de production (garde-fou entre environnements). */
  SUPABASE_PRODUCTION_PROJECT_REF: z
    .string()
    .regex(/^[a-z0-9]{20}$/)
    .optional(),
  CRON_SECRET: z.string().min(32, "CRON_SECRET doit contenir au moins 32 caractères").optional(),
  NOTIFICATION_PROVIDER: z.string().optional(),
  NOTIFICATION_WEBHOOK_SECRET: z.string().min(32).optional(),
  NOTIFICATION_HASH_SECRET: z.string().min(32).optional(),
  ORANGE_SMS_CLIENT_ID: z.string().optional(),
  ORANGE_SMS_CLIENT_SECRET: z.string().optional(),
  ORANGE_SMS_SENDER_NAME: z.string().optional(),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_PHONE_NUMBER: z.string().optional(),
  TWILIO_WHATSAPP_NUMBER: z.string().optional(),
  WEB_PUSH_VAPID_PRIVATE_KEY: z.string().optional(),
  WEB_PUSH_SUBJECT: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  RESEND_FROM_EMAIL: z.string().email().optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/** Noms des variables qui ne doivent jamais apparaître dans le code client. */
export const SECRET_ENV_NAMES = [
  "SUPABASE_SERVICE_ROLE_KEY",
  "CRON_SECRET",
  "NOTIFICATION_WEBHOOK_SECRET",
  "NOTIFICATION_HASH_SECRET",
  "ORANGE_SMS_CLIENT_SECRET",
  "TWILIO_AUTH_TOKEN",
  "WEB_PUSH_VAPID_PRIVATE_KEY",
  "RESEND_API_KEY",
] as const;

export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
  const result = serverEnvSchema.safeParse(source);
  if (!result.success) {
    // Ne jamais afficher les valeurs : seulement les noms des variables en erreur.
    const names = [...new Set(result.error.issues.map((i) => i.path.join(".")))].join(", ");
    throw new Error(`Configuration invalide : ${names}`);
  }
  return result.data;
}
