import "server-only";
import { notFound } from "next/navigation";
import { errorCode, logger } from "@/lib/security/logger";
import type { createSupabaseServerClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Journalise l'ouverture d'un dossier AVANT toute lecture (REQ-SEC-017).
 * Dossier absent, interdit ou identifiant invalide : page « introuvable », sans distinction.
 * Échec de journalisation : erreur, rien n'est affiché.
 */
export async function logRecordAccess(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  patientId: string,
  userId: string,
): Promise<void> {
  if (!UUID.test(patientId)) notFound();
  const { error } = await supabase.rpc("log_access", { p_patient_id: patientId, p_action: "read_record" });
  if (!error) return;
  const code = errorCode(error);
  if (code === "42501") notFound();
  logger.error({ event: "patients.read_log_failed", userId, errorCode: code });
  throw new Error("Journalisation de la consultation impossible : dossier non affiché.");
}
