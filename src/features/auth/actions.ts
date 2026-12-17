"use server";

import { redirect } from "next/navigation";
import { APP_NAME } from "@/config/app";
import {
  emailLinkSchema,
  enrollConfirmSchema,
  loginSchema,
  newPasswordSchema,
  passwordResetRequestSchema,
  totpCodeSchema,
  type FormState,
} from "@/features/auth/schemas";
import { AUTH_PATHS, DEFAULT_AFTER_LOGIN, pathForDecision, sanitizeNextPath } from "@/lib/auth/access";
import { getAuthSnapshot, requireSession } from "@/lib/auth/session";
import { errorCode, logger } from "@/lib/security/logger";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/*
 * Règles communes :
 * - messages d'erreur génériques : ils ne révèlent jamais si un compte existe ;
 * - aucune donnée saisie (adresse, mot de passe, code) n'est journalisée ni renvoyée ;
 * - le chemin de retour (« suite ») est toujours assaini (pas de redirection ouverte).
 */

const GENERIC_LOGIN_ERROR = "Adresse e-mail ou mot de passe incorrect.";
const GENERIC_CODE_ERROR = "Code incorrect ou expiré. Vérifiez l'heure de votre téléphone et réessayez.";
const TOO_MANY = "Trop de tentatives. Patientez quelques minutes avant de réessayer.";

function isRateLimited(error: unknown): boolean {
  const code = errorCode(error);
  return code === "over_request_rate_limit" || code === "over_email_send_rate_limit" || code === "too_many_requests";
}

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return { error: GENERIC_LOGIN_ERROR };
  const suite = sanitizeNextPath(formData.get("suite"));

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    logger.warn({ event: "auth.sign_in_failed", errorCode: errorCode(error) });
    return { error: isRateLimited(error) ? TOO_MANY : GENERIC_LOGIN_ERROR };
  }

  const [{ data: aal }, mfaRequired] = await Promise.all([
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    supabase.rpc("is_mfa_required"),
  ]);
  if (aal?.nextLevel === "aal2") redirect(pathForDecision({ kind: "mfa-verify" }, suite) ?? AUTH_PATHS.mfaVerify);
  if (mfaRequired.error || mfaRequired.data !== false) {
    redirect(pathForDecision({ kind: "mfa-enroll" }, suite) ?? AUTH_PATHS.mfaEnroll);
  }
  redirect(suite);
}

async function endSession(reason: "inactivite" | "deconnexion"): Promise<never> {
  const snapshot = await getAuthSnapshot();
  if (snapshot.signedIn) {
    const supabase = await createSupabaseServerClient();
    // Portée « local » : révoque cette session côté serveur (la base refuse aussitôt le jeton).
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) logger.warn({ event: "auth.sign_out_failed", errorCode: errorCode(error) });
  }
  redirect(`${AUTH_PATHS.login}?raison=${reason}`);
}

/** Déconnexion demandée par l'utilisateur. */
export async function signOut(): Promise<never> {
  return endSession("deconnexion");
}

/** Déconnexion automatique après la durée d'inactivité de l'établissement. */
export async function signOutForInactivity(): Promise<never> {
  return endSession("inactivite");
}

export type EnrollmentState = FormState & { factorId?: string; qrCode?: string; secret?: string };

/** Prépare un nouveau facteur TOTP (QR code et clé à saisir à la main). */
export async function startEnrollment(): Promise<EnrollmentState> {
  const snapshot = await requireSession();
  if (snapshot.hasVerifiedFactor) {
    return { error: "La double authentification est déjà activée sur ce compte." };
  }
  const supabase = await createSupabaseServerClient();
  // Les facteurs non vérifiés d'une tentative précédente sont abandonnés.
  const { data: factors } = await supabase.auth.mfa.listFactors();
  for (const factor of factors?.all ?? []) {
    if (factor.factor_type === "totp" && factor.status !== "verified") {
      await supabase.auth.mfa.unenroll({ factorId: factor.id });
    }
  }
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: "Application d'authentification",
    issuer: APP_NAME,
  });
  if (error || !data) {
    logger.warn({ event: "auth.mfa_enroll_failed", errorCode: errorCode(error) });
    return { error: "Impossible de préparer la double authentification. Réessayez." };
  }
  return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
}

export async function confirmEnrollment(_prev: FormState, formData: FormData): Promise<FormState> {
  const snapshot = await requireSession();
  const parsed = enrollConfirmSchema.safeParse({ code: formData.get("code"), factorId: formData.get("factorId") });
  if (!parsed.success) return { error: GENERIC_CODE_ERROR };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify(parsed.data);
  if (error) {
    logger.warn({ event: "auth.mfa_enroll_verify_failed", errorCode: errorCode(error) });
    return { error: isRateLimited(error) ? TOO_MANY : GENERIC_CODE_ERROR };
  }
  logger.info({ event: "auth.mfa_enrolled", userId: snapshot.userId });
  redirect(sanitizeNextPath(formData.get("suite")));
}

export async function verifyCode(_prev: FormState, formData: FormData): Promise<FormState> {
  const snapshot = await requireSession();
  const parsed = totpCodeSchema.safeParse({ code: formData.get("code") });
  if (!parsed.success) return { error: GENERIC_CODE_ERROR };
  if (!snapshot.hasVerifiedFactor) redirect(AUTH_PATHS.mfaEnroll);

  const supabase = await createSupabaseServerClient();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const factor = factors?.totp[0];
  if (!factor) redirect(AUTH_PATHS.mfaEnroll);
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: parsed.data.code });
  if (error) {
    logger.warn({ event: "auth.mfa_verify_failed", errorCode: errorCode(error) });
    return { error: isRateLimited(error) ? TOO_MANY : GENERIC_CODE_ERROR };
  }
  redirect(sanitizeNextPath(formData.get("suite")));
}

export async function requestPasswordReset(_prev: FormState, formData: FormData): Promise<FormState> {
  // Même réponse dans tous les cas : on ne révèle jamais si l'adresse a un compte.
  const sameAnswer: FormState = {
    info: "Si un compte correspond à cette adresse, un e-mail contenant un lien de réinitialisation vient d'être envoyé. Le lien est valable une heure.",
  };
  const parsed = passwordResetRequestSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) return { error: "Adresse e-mail invalide." };

  const supabase = await createSupabaseServerClient();
  // Le lien est construit par le modèle d'e-mail Supabase :
  // {{ .SiteURL }}/auth/confirmer?token_hash={{ .TokenHash }}&type=recovery (docs/exploitation/authentification.md).
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email);
  if (error) logger.warn({ event: "auth.password_reset_request_failed", errorCode: errorCode(error) });
  return sameAnswer;
}

export async function setNewPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const snapshot = await requireSession();
  // Un compte protégé par un second facteur doit le valider avant de changer de mot de passe.
  if (snapshot.hasVerifiedFactor && snapshot.aal !== "aal2") {
    redirect(pathForDecision({ kind: "mfa-verify" }, AUTH_PATHS.newPassword) ?? AUTH_PATHS.mfaVerify);
  }
  const parsed = newPasswordSchema.safeParse({
    password: formData.get("password"),
    confirmation: formData.get("confirmation"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Mot de passe invalide." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    const code = errorCode(error);
    logger.warn({ event: "auth.password_update_failed", errorCode: code });
    if (code === "same_password") return { error: "Choisissez un mot de passe différent de l'ancien." };
    if (code === "weak_password") {
      return { error: "Mot de passe refusé : trop faible ou déjà apparu dans une fuite de données connue." };
    }
    return { error: isRateLimited(error) ? TOO_MANY : "Le mot de passe n'a pas pu être modifié. Réessayez." };
  }
  redirect(snapshot.hasVerifiedFactor || !snapshot.mfaRequired ? DEFAULT_AFTER_LOGIN : AUTH_PATHS.mfaEnroll);
}

/** Ouvre la session d'un lien d'invitation ou de réinitialisation, après clic explicite. */
export async function confirmEmailLink(formData: FormData): Promise<never> {
  const parsed = emailLinkSchema.safeParse({ token_hash: formData.get("token_hash"), type: formData.get("type") });
  if (!parsed.success) redirect(`${AUTH_PATHS.login}?raison=lien-invalide`);
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({ token_hash: parsed.data.token_hash, type: parsed.data.type });
  if (error) {
    logger.warn({ event: "auth.email_link_failed", errorCode: errorCode(error) });
    redirect(`${AUTH_PATHS.login}?raison=lien-invalide`);
  }
  redirect(AUTH_PATHS.newPassword);
}
