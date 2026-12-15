"use server";

import type { FormState } from "@/features/auth/schemas";
import { inviteMemberSchema } from "@/features/members/schemas";
import { adminFacilityIds } from "@/lib/auth/access";
import { requireStaff } from "@/lib/auth/session";
import { errorCode, logger } from "@/lib/security/logger";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { SupabaseNotConfiguredError } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Invitation d'un membre du personnel par un administrateur de l'établissement (aal2).
 *
 * 1. Compte Auth créé et e-mail d'invitation envoyé : clé service_role, usage déclaré
 *    « user-invitation » (ADR-004). Aucune donnée n'est placée dans les métadonnées Auth.
 * 2. Profil créé avec la même clé (aucune politique d'insertion n'existe pour les profils).
 * 3. Rôle attribué avec le client de l'ADMINISTRATEUR : la RLS vérifie qu'il administre
 *    l'établissement, et le journal d'audit l'enregistre comme auteur.
 */
export async function inviteMember(_prev: FormState, formData: FormData): Promise<FormState> {
  const snapshot = await requireStaff();
  const parsed = inviteMemberSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Formulaire invalide." };
  const input = parsed.data;
  if (!adminFacilityIds(snapshot.roles).includes(input.facilityId)) {
    return { error: "Vous n'administrez pas cet établissement." };
  }

  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try {
    admin = createSupabaseAdminClient("user-invitation");
  } catch (error) {
    if (error instanceof SupabaseNotConfiguredError) {
      return { error: "Invitations indisponibles : la clé de service n'est pas configurée sur cet environnement." };
    }
    throw error;
  }

  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(input.email);
  if (inviteError || !invited.user) {
    const code = errorCode(inviteError);
    logger.warn({ event: "members.invite_failed", userId: snapshot.userId, errorCode: code });
    if (code === "email_exists" || code === "user_already_exists") {
      return {
        error:
          "Cette adresse a déjà un compte. L'attribution d'un rôle à un compte existant arrivera avec l'écran de gestion des membres.",
      };
    }
    return { error: "L'invitation n'a pas pu être envoyée. Réessayez plus tard." };
  }
  const newUserId = invited.user.id;

  const { error: profileError } = await admin
    .from("profiles")
    .insert({ id: newUserId, display_name: input.displayName, job_title: input.jobTitle || null });
  if (profileError) {
    logger.error({
      event: "members.profile_insert_failed",
      userId: snapshot.userId,
      errorCode: errorCode(profileError),
    });
    return {
      error: "Le compte a été créé mais son profil n'a pas pu être enregistré. Contactez le support technique.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const { error: roleError } = await supabase.from("user_roles").insert({
    user_id: newUserId,
    facility_id: input.facilityId,
    role: input.role,
    can_schedule: input.canSchedule,
    can_export: input.canExport,
  });
  if (roleError) {
    logger.error({ event: "members.role_insert_failed", userId: snapshot.userId, errorCode: errorCode(roleError) });
    return {
      error:
        "L'invitation est partie mais le rôle n'a pas pu être attribué : la personne verra « accès en attente ». Contactez le support technique.",
    };
  }

  logger.info({ event: "members.invited", userId: snapshot.userId, facilityId: input.facilityId });
  return { info: "Invitation envoyée. Le lien reçu par e-mail est valable pour une durée limitée." };
}
