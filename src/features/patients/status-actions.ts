"use server";

import { revalidatePath } from "next/cache";
import type { ClinicalState } from "@/features/clinical/actions";
import { fieldErrorsOf } from "@/features/clinical/schemas";
import { todayIso } from "@/features/patients/schemas";
import { patientStatusSchema, statusFormInput } from "@/features/patients/status";
import { requireStaff } from "@/lib/auth/session";
import { errorCode, logger } from "@/lib/security/logger";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Changement du statut de suivi. La base vérifie les droits (soignants ; décès
 * réservé au médecin), la date, le motif et la confirmation, garde l'historique
 * et annule les rendez-vous à venir en cas de décès. Le motif n'est jamais journalisé ici.
 */
export async function changePatientStatus(_prev: ClinicalState, formData: FormData): Promise<ClinicalState> {
  const snapshot = await requireStaff();
  const parsed = patientStatusSchema(todayIso()).safeParse(statusFormInput(formData));
  if (!parsed.success) {
    return { error: "Vérifiez les champs signalés.", fieldErrors: fieldErrorsOf(parsed.error) };
  }
  const { patientId, status, occurredOn, reason, confirm } = parsed.data;

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("change_patient_status", {
    p_patient_id: patientId,
    p_status: status,
    p_occurred_on: occurredOn,
    p_reason: reason,
    p_confirm: confirm,
  });
  if (error) {
    const code = errorCode(error);
    logger.warn({ event: "patients.status_change_failed", userId: snapshot.userId, errorCode: code });
    const message = typeof error.message === "string" ? error.message : "";
    const readable =
      message.length > 0 && message.length < 200 && !/violates|constraint|relation|syntax/i.test(message);
    if (code === "WBWRN") {
      return { error: "Confirmation requise.", fieldErrors: { confirm: "Cochez la case pour confirmer le décès." } };
    }
    if (code === "42501") return { error: readable ? message : "Action refusée : droits insuffisants." };
    if (code === "23514" || code === "22023") return { error: readable ? message : "Saisie incohérente." };
    return { error: "Le statut n'a pas pu être enregistré. Réessayez." };
  }

  logger.info({ event: "patients.status_changed", userId: snapshot.userId });
  revalidatePath(`/patients/${patientId}`);
  revalidatePath("/patients");
  revalidatePath("/rendez-vous");
  return { info: "Statut enregistré." };
}
