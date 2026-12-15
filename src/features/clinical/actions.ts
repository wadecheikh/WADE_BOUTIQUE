"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/features/auth/schemas";
import { MEASUREMENT_LABELS } from "@/features/clinical/labels";
import { checkDocument, sha256Hex } from "@/features/clinical/document-file";
import {
  archiveConsultationSchema,
  birthMeasurementsSchema,
  consultationSchema,
  deliverySchema,
  endFollowupSchema,
  fieldErrorsOf,
  followupEventSchema,
  hospitalizationSchema,
  parseDangerSigns,
  prenatalSchema,
  startFollowupSchema,
} from "@/features/clinical/schemas";
import { clinicalWriterFacilityIds, physicianFacilityIds } from "@/lib/auth/access";
import { requireStaff, type SignedInSnapshot } from "@/lib/auth/session";
import { errorCode, logger } from "@/lib/security/logger";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type ClinicalState = FormState & {
  fieldErrors?: Record<string, string>;
  /** Grandeurs hors des limites d'alerte de l'établissement : confirmation demandée. */
  unusual?: string[];
  /** Grandeurs hors des limites bloquantes : refusées. */
  blocked?: string[];
};

type Supabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/**
 * Contexte commun : personnel autorisé à la saisie clinique dans l'établissement
 * du patient. La RLS revérifie tout ; ce contrôle donne seulement un message clair.
 */
async function writerContext(
  patientId: string,
): Promise<
  { ok: true; snapshot: SignedInSnapshot; supabase: Supabase; facilityId: string } | { ok: false; error: string }
> {
  const snapshot = await requireStaff();
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("patients").select("facility_id").eq("id", patientId).maybeSingle();
  if (!data || !clinicalWriterFacilityIds(snapshot.roles).includes(data.facility_id)) {
    return { ok: false, error: "Votre rôle ne permet pas de saisir des données cliniques pour ce dossier." };
  }
  return { ok: true, snapshot, supabase, facilityId: data.facility_id };
}

function failure(event: string, userId: string, error: unknown): ClinicalState {
  const code = errorCode(error);
  logger.warn({ event, userId, errorCode: code });
  if (code === "42501") return { error: "Enregistrement refusé : droits insuffisants." };
  if (code === "23514" || code === "23502" || code === "22023") {
    return { error: "Certaines informations sont incohérentes. Vérifiez la saisie." };
  }
  return { error: "L'enregistrement n'a pas pu aboutir. Réessayez." };
}

function refresh(patientId: string) {
  revalidatePath(`/patients/${patientId}`);
  revalidatePath(`/patients/${patientId}/naissance`);
  revalidatePath(`/patients/${patientId}/kangourou`);
  revalidatePath(`/patients/${patientId}/consultations`, "layout");
}

// -----------------------------------------------------------------------------
// C. Traitement anténatal
// -----------------------------------------------------------------------------
export async function savePrenatal(_prev: ClinicalState, formData: FormData): Promise<ClinicalState> {
  const parsed = prenatalSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Vérifiez la saisie.", fieldErrors: fieldErrorsOf(parsed.error) };
  const v = parsed.data;
  const ctx = await writerContext(v.patientId);
  if (!ctx.ok) return { error: ctx.error };
  const { error } = await ctx.supabase.from("prenatal_treatments").upsert(
    {
      patient_id: v.patientId,
      facility_id: ctx.facilityId,
      antenatal_corticosteroids: v.antenatalCorticosteroids,
      magnesium_sulfate: v.magnesiumSulfate,
      antibiotics: v.antibiotics,
      other_treatments: v.otherTreatments,
      notes: v.notes,
    },
    { onConflict: "patient_id" },
  );
  if (error) return failure("clinical.prenatal_failed", ctx.snapshot.userId, error);
  refresh(v.patientId);
  return { info: "Traitement anténatal enregistré." };
}

// -----------------------------------------------------------------------------
// D. Accouchement
// -----------------------------------------------------------------------------
export async function saveDelivery(_prev: ClinicalState, formData: FormData): Promise<ClinicalState> {
  const parsed = deliverySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Vérifiez la saisie.", fieldErrors: fieldErrorsOf(parsed.error) };
  const v = parsed.data;
  const ctx = await writerContext(v.patientId);
  if (!ctx.ok) return { error: ctx.error };
  const { error } = await ctx.supabase.from("deliveries").upsert(
    {
      patient_id: v.patientId,
      facility_id: ctx.facilityId,
      onset: v.onset,
      mode: v.mode,
      resuscitation_performed: v.resuscitationPerformed,
      resuscitation_details: v.resuscitationDetails,
      gestational_age_weeks: v.gestationalAgeWeeks,
      gestational_age_days: v.gestationalAgeDays,
      gestational_age_method: v.gestationalAgeMethod,
      is_multiple_birth: v.isMultipleBirth,
      birth_order: v.birthOrder,
      hospitalized_after_birth: v.hospitalizedAfterBirth,
      notes: v.notes,
    },
    { onConflict: "patient_id" },
  );
  if (error) return failure("clinical.delivery_failed", ctx.snapshot.userId, error);
  refresh(v.patientId);
  return { info: "Accouchement enregistré." };
}

// -----------------------------------------------------------------------------
// E. Mensurations à la naissance (règles de plausibilité appliquées par la base)
// -----------------------------------------------------------------------------
function kindsFromDetails(details: unknown): string[] {
  if (typeof details !== "string") return [];
  return details
    .split(",")
    .map((k) => k.trim())
    .filter((k): k is keyof typeof MEASUREMENT_LABELS => k in MEASUREMENT_LABELS);
}

export async function saveBirthMeasurements(_prev: ClinicalState, formData: FormData): Promise<ClinicalState> {
  const parsed = birthMeasurementsSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Vérifiez la saisie.", fieldErrors: fieldErrorsOf(parsed.error) };
  const v = parsed.data;
  const ctx = await writerContext(v.patientId);
  if (!ctx.ok) return { error: ctx.error };
  const { data, error } = await ctx.supabase.rpc("save_birth_measurements", {
    p_patient_id: v.patientId,
    p_weight_g: v.weightG ?? undefined,
    p_length_cm: v.lengthCm ?? undefined,
    p_head_circumference_cm: v.headCircumferenceCm ?? undefined,
    p_muac_cm: v.muacCm ?? undefined,
    p_chest_circumference_cm: v.chestCircumferenceCm ?? undefined,
    p_temperature_celsius: v.temperatureCelsius ?? undefined,
    p_apgar_1: v.apgar1 ?? undefined,
    p_apgar_5: v.apgar5 ?? undefined,
    p_apgar_10: v.apgar10 ?? undefined,
    p_confirm_unusual: v.confirmUnusual,
  });
  if (error) {
    const code = errorCode(error);
    if (code === "WBBLK") {
      return {
        error: "Valeur hors des limites fixées par l'établissement : vérifiez la saisie et l'unité.",
        blocked: kindsFromDetails(error.details),
      };
    }
    if (code === "WBWRN") {
      return {
        error:
          "Valeur inhabituelle selon les règles de l'établissement. Vérifiez-la, puis confirmez pour l'enregistrer.",
        unusual: kindsFromDetails(error.details),
      };
    }
    return failure("clinical.birth_measurements_failed", ctx.snapshot.userId, error);
  }
  refresh(v.patientId);
  const flagged = (data ?? []).filter((row) => row.flagged).length;
  return {
    info:
      flagged > 0
        ? "Mensurations enregistrées. Les valeurs inhabituelles confirmées sont signalées pour revue."
        : "Mensurations enregistrées.",
  };
}

// -----------------------------------------------------------------------------
// F. Signes de danger
// -----------------------------------------------------------------------------
export async function recordDangerSigns(_prev: ClinicalState, formData: FormData): Promise<ClinicalState> {
  const patientId = String(formData.get("patientId") ?? "");
  const ctx = await writerContext(patientId);
  if (!ctx.ok) return { error: ctx.error };
  const { data: catalog } = await ctx.supabase
    .from("danger_signs")
    .select("id")
    .eq("is_active", true)
    .or(`facility_id.is.null,facility_id.eq.${ctx.facilityId}`);
  const parsed = parseDangerSigns(
    formData,
    (catalog ?? []).map((s) => s.id),
  );
  if (!parsed.ok) return { error: parsed.error, fieldErrors: parsed.fieldErrors };
  const { error } = await ctx.supabase.rpc("record_danger_signs", {
    p_patient_id: parsed.patientId,
    p_observed_at: parsed.observedAt,
    p_items: parsed.items,
  });
  if (error) return failure("clinical.danger_signs_failed", ctx.snapshot.userId, error);
  refresh(parsed.patientId);
  return { info: "Évaluation des signes de danger enregistrée." };
}

// -----------------------------------------------------------------------------
// G. Hospitalisation
// -----------------------------------------------------------------------------
export async function saveHospitalization(_prev: ClinicalState, formData: FormData): Promise<ClinicalState> {
  const parsed = hospitalizationSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Vérifiez la saisie.", fieldErrors: fieldErrorsOf(parsed.error) };
  const v = parsed.data;
  const ctx = await writerContext(v.patientId);
  if (!ctx.ok) return { error: ctx.error };
  const isPhysician = physicianFacilityIds(ctx.snapshot.roles).includes(ctx.facilityId);

  const values = {
    hospital_name: v.hospitalName,
    admitted_at: v.admittedAt,
    discharged_at: v.dischargedAt,
    reason: v.reason,
    discharge_mode: v.dischargeMode,
    discharge_notes: v.dischargeNotes,
    // Le diagnostic n'est envoyé que par un médecin (la base le revérifie).
    ...(isPhysician ? { clinical_diagnosis: v.clinicalDiagnosis } : {}),
  };
  const { error } = v.hospitalizationId
    ? await ctx.supabase
        .from("hospitalizations")
        .update(values)
        .eq("id", v.hospitalizationId)
        .eq("patient_id", v.patientId)
    : await ctx.supabase
        .from("hospitalizations")
        .insert({ ...values, patient_id: v.patientId, facility_id: ctx.facilityId });
  if (error) return failure("clinical.hospitalization_failed", ctx.snapshot.userId, error);
  refresh(v.patientId);
  return { info: v.hospitalizationId ? "Hospitalisation mise à jour." : "Hospitalisation enregistrée." };
}

// -----------------------------------------------------------------------------
// Suivi du faible poids de naissance et méthode kangourou (§6)
// -----------------------------------------------------------------------------
export async function startLbwFollowup(_prev: ClinicalState, formData: FormData): Promise<ClinicalState> {
  const now = new Date();
  const parsed = startFollowupSchema(now.toISOString().slice(0, 10), now).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Vérifiez la saisie.", fieldErrors: fieldErrorsOf(parsed.error) };
  const v = parsed.data;
  const ctx = await writerContext(v.patientId);
  if (!ctx.ok) return { error: ctx.error };
  const { error } = await ctx.supabase.rpc("start_lbw_followup", {
    p_patient_id: v.patientId,
    p_kind: v.kind,
    p_started_on: v.startedOn,
    p_initial_weight_g: v.initialWeightG ?? undefined,
    p_weighed_at: v.weighedAt ?? undefined,
    p_notes: v.notes ?? undefined,
    p_confirm_unusual: v.confirmUnusual,
  });
  if (error) {
    const code = errorCode(error);
    if (code === "WBBLK") {
      return {
        error: "Poids hors des limites fixées par l'établissement : vérifiez la saisie et l'unité (grammes).",
        blocked: ["weight"],
      };
    }
    if (code === "WBWRN") {
      return {
        error: "Poids inhabituel selon les règles de l'établissement. Vérifiez-le, puis confirmez pour l'enregistrer.",
        unusual: ["weight"],
      };
    }
    if (code === "23505") return { error: "Un suivi de ce type est déjà en cours pour ce patient." };
    if (code === "23514") {
      logger.warn({ event: "clinical.lbw_start_rejected", userId: ctx.snapshot.userId, errorCode: code });
      return { error: "Dates incohérentes : le suivi et la pesée doivent être postérieurs à la naissance." };
    }
    return failure("clinical.lbw_start_failed", ctx.snapshot.userId, error);
  }
  refresh(v.patientId);
  return { info: "Suivi ouvert." };
}

export async function addLbwFollowupEvent(_prev: ClinicalState, formData: FormData): Promise<ClinicalState> {
  const parsed = followupEventSchema(new Date()).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Vérifiez la saisie.", fieldErrors: fieldErrorsOf(parsed.error) };
  const v = parsed.data;
  const ctx = await writerContext(v.patientId);
  if (!ctx.ok) return { error: ctx.error };
  const { error } = await ctx.supabase.from("lbw_followup_events").insert({
    followup_id: v.followupId,
    patient_id: v.patientId,
    facility_id: ctx.facilityId,
    occurred_at: v.occurredAt,
    category: v.category,
    event_type: v.category,
    kmc_status: v.kmcStatus,
    kmc_daily_minutes: v.kmcDailyMinutes,
    kmc_practitioner: v.kmcPractitioner,
    kmc_practitioner_details: v.kmcPractitionerDetails,
    difficulties: v.difficulties,
    advice_given: v.adviceGiven,
    notes: v.notes,
  });
  if (error) {
    if (errorCode(error) === "23514") {
      logger.warn({ event: "clinical.lbw_event_rejected", userId: ctx.snapshot.userId, errorCode: "23514" });
      return {
        error: "Date hors de la période du suivi, ou informations incohérentes. Vérifiez la saisie.",
        fieldErrors: { occurredAt: "Vérifiez la date." },
      };
    }
    return failure("clinical.lbw_event_failed", ctx.snapshot.userId, error);
  }
  refresh(v.patientId);
  return { info: "Étape du suivi enregistrée." };
}

export async function endLbwFollowup(_prev: ClinicalState, formData: FormData): Promise<ClinicalState> {
  const parsed = endFollowupSchema(new Date().toISOString().slice(0, 10)).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Vérifiez la saisie.", fieldErrors: fieldErrorsOf(parsed.error) };
  const v = parsed.data;
  const ctx = await writerContext(v.patientId);
  if (!ctx.ok) return { error: ctx.error };
  const { data, error } = await ctx.supabase
    .from("lbw_followups")
    .update({ ended_on: v.endedOn, end_reason: v.endReason, end_reason_details: v.endReasonDetails })
    .eq("id", v.followupId)
    .eq("patient_id", v.patientId)
    .is("ended_on", null)
    .select("id");
  if (error) {
    if (errorCode(error) === "23514") {
      logger.warn({ event: "clinical.lbw_end_rejected", userId: ctx.snapshot.userId, errorCode: "23514" });
      return {
        error: "Date d'arrêt invalide : elle doit suivre le début du suivi et ses étapes enregistrées.",
        fieldErrors: { endedOn: "Vérifiez la date." },
      };
    }
    return failure("clinical.lbw_end_failed", ctx.snapshot.userId, error);
  }
  if (!data || data.length === 0) return { error: "Ce suivi est introuvable ou déjà arrêté." };
  refresh(v.patientId);
  return { info: "Suivi arrêté." };
}

// -----------------------------------------------------------------------------
// Consultations (§7)
// -----------------------------------------------------------------------------
export type ConsultationState = ClinicalState & { consultationId?: string };

export async function saveConsultation(_prev: ConsultationState, formData: FormData): Promise<ConsultationState> {
  const parsed = consultationSchema(new Date()).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Vérifiez la saisie.", fieldErrors: fieldErrorsOf(parsed.error) };
  const v = parsed.data;
  const ctx = await writerContext(v.patientId);
  if (!ctx.ok) return { error: ctx.error };
  const isPhysician = physicianFacilityIds(ctx.snapshot.roles).includes(ctx.facilityId);
  const { data, error } = await ctx.supabase.rpc("save_consultation", {
    p_patient_id: v.patientId,
    p_consulted_at: v.consultedAt,
    p_consultation_type: v.consultationType,
    p_consultation_id: v.consultationId ?? undefined,
    p_practitioner_id: v.practitionerId ?? undefined,
    p_reason: v.reason ?? undefined,
    p_temperature_celsius: v.temperatureCelsius ?? undefined,
    p_respiratory_rate: v.respiratoryRate ?? undefined,
    p_heart_rate: v.heartRate ?? undefined,
    p_oxygen_saturation: v.oxygenSaturation ?? undefined,
    p_weight_g: v.weightG ?? undefined,
    p_length_cm: v.lengthCm ?? undefined,
    p_length_position: v.lengthPosition,
    p_head_circumference_cm: v.headCircumferenceCm ?? undefined,
    p_muac_cm: v.muacCm ?? undefined,
    p_feeding_mode: v.feedingMode ?? undefined,
    p_feeding_notes: v.feedingNotes ?? undefined,
    p_clinical_notes: v.clinicalNotes ?? undefined,
    p_problems_observed: v.problemsObserved ?? undefined,
    p_management_plan: v.managementPlan ?? undefined,
    p_next_appointment_on: v.nextAppointmentOn ?? undefined,
    // Diagnostic et prescription : envoyés seulement par un médecin (la base le revérifie).
    p_set_physician_fields: isPhysician,
    p_diagnosis: isPhysician ? (v.diagnosis ?? undefined) : undefined,
    p_prescription: isPhysician ? (v.prescription ?? undefined) : undefined,
    p_confirm_unusual: v.confirmUnusual,
  });
  if (error) {
    const code = errorCode(error);
    if (code === "WBBLK") {
      return {
        error: "Valeur hors des limites fixées par l'établissement : vérifiez la saisie et l'unité.",
        blocked: kindsFromDetails(error.details),
      };
    }
    if (code === "WBWRN") {
      return {
        error:
          "Valeur inhabituelle selon les règles de l'établissement. Vérifiez-la, puis confirmez pour l'enregistrer.",
        unusual: kindsFromDetails(error.details),
      };
    }
    if (code === "23514") {
      logger.warn({ event: "clinical.consultation_rejected", userId: ctx.snapshot.userId, errorCode: code });
      return {
        error: "Dates incohérentes : la consultation suit la naissance et précède le prochain rendez-vous.",
        fieldErrors: { consultedAt: "Vérifiez la date." },
      };
    }
    return failure("clinical.consultation_failed", ctx.snapshot.userId, error);
  }
  refresh(v.patientId);
  return {
    info: v.consultationId ? "Consultation mise à jour." : "Consultation enregistrée.",
    consultationId: data ?? undefined,
  };
}

/** Annulation d'une saisie erronée : la consultation est archivée avec un motif, jamais supprimée. */
export async function archiveConsultation(_prev: ClinicalState, formData: FormData): Promise<ClinicalState> {
  const parsed = archiveConsultationSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Vérifiez la saisie.", fieldErrors: fieldErrorsOf(parsed.error) };
  const v = parsed.data;
  const ctx = await writerContext(v.patientId);
  if (!ctx.ok) return { error: ctx.error };
  const { data, error } = await ctx.supabase
    .from("consultations")
    .update({ archived_at: new Date().toISOString(), archive_reason: v.archiveReason })
    .eq("id", v.consultationId)
    .eq("patient_id", v.patientId)
    .is("archived_at", null)
    .select("id");
  if (error) return failure("clinical.consultation_archive_failed", ctx.snapshot.userId, error);
  if (!data || data.length === 0) return { error: "Consultation introuvable ou déjà annulée." };
  refresh(v.patientId);
  return { info: "Consultation annulée. Elle reste visible dans l'historique." };
}

/**
 * Document joint à une consultation. Le serveur vérifie le contenu (signature,
 * taille), calcule l'empreinte, crée la ligne puis dépose le fichier sous RLS
 * (stockage privé). En cas d'échec du dépôt, la ligne est archivée.
 */
export async function uploadConsultationDocument(_prev: ClinicalState, formData: FormData): Promise<ClinicalState> {
  const patientId = String(formData.get("patientId") ?? "");
  const consultationId = String(formData.get("consultationId") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const file = formData.get("file");
  if (title.length < 2 || title.length > 200) {
    return { error: "Vérifiez la saisie.", fieldErrors: { title: "Titre de 2 à 200 caractères." } };
  }
  if (!/^[0-9a-f-]{36}$/i.test(consultationId)) return { error: "Consultation invalide." };
  if (!(file instanceof File)) return { error: "Choisissez un fichier.", fieldErrors: { file: "Fichier manquant." } };
  const ctx = await writerContext(patientId);
  if (!ctx.ok) return { error: ctx.error };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const check = checkDocument(bytes);
  if (!check.ok) return { error: check.error, fieldErrors: { file: check.error } };

  const { data: row, error } = await ctx.supabase
    .from("clinical_documents")
    .insert({
      patient_id: patientId,
      facility_id: ctx.facilityId,
      consultation_id: consultationId,
      // Chemin recalculé par la base ({établissement}/{patient}/{document}) : jamais fourni par le client.
      storage_path: "",
      mime_type: check.mime,
      size_bytes: bytes.byteLength,
      sha256: await sha256Hex(bytes),
      title,
    })
    .select("id, storage_path")
    .single();
  if (error || !row) return failure("clinical.document_insert_failed", ctx.snapshot.userId, error);

  const upload = await ctx.supabase.storage
    .from("clinical-documents")
    .upload(row.storage_path, bytes, { contentType: check.mime, upsert: false });
  if (upload.error) {
    await ctx.supabase.from("clinical_documents").update({ archived_at: new Date().toISOString() }).eq("id", row.id);
    logger.warn({ event: "clinical.document_upload_failed", userId: ctx.snapshot.userId, errorCode: "storage" });
    return { error: "Le dépôt du fichier a échoué. Réessayez." };
  }
  refresh(patientId);
  return { info: "Document joint." };
}

/** Impression d'une fiche : motif obligatoire, journalisée AVANT l'impression (traçabilité des sorties). */
/** Documents imprimables (motif obligatoire, impression journalisée). */
const PRINTABLE_DOCUMENTS = ["fiche_consultation", "courbes_croissance"] as const;

export async function logRecordPrint(_prev: ClinicalState, formData: FormData): Promise<ClinicalState> {
  const snapshot = await requireStaff();
  const patientId = String(formData.get("patientId") ?? "");
  const document = String(formData.get("document") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!(PRINTABLE_DOCUMENTS as readonly string[]).includes(document)) {
    return { error: "Document à imprimer inconnu." };
  }
  if (reason.length < 5 || reason.length > 300) {
    return { error: "Indiquez le motif de l'impression.", fieldErrors: { reason: "Motif de 5 à 300 caractères." } };
  }
  const contextId = String(formData.get("contextId") ?? "");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("log_access", {
    p_patient_id: patientId,
    p_action: "print",
    p_reason: reason,
    p_context: document === "fiche_consultation" ? { document, consultation_id: contextId } : { document },
  });
  if (error) return failure("clinical.print_log_failed", snapshot.userId, error);
  return { info: "Impression enregistrée dans le journal." };
}
