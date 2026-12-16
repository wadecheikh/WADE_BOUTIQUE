"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/features/auth/schemas";
import {
  appointmentSchema,
  consentSchema,
  rescheduleSchema,
  statusChangeSchema,
  withdrawConsentSchema,
} from "@/features/appointments/schemas";
import { fieldErrorsOf } from "@/features/clinical/schemas";
import { identityWriterFacilityIds, schedulingFacilityIds } from "@/lib/auth/access";
import { requireStaff, type SignedInSnapshot } from "@/lib/auth/session";
import { errorCode, logger } from "@/lib/security/logger";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { safeTimeZone, zonedToIso } from "@/lib/time/zone";

export type AppointmentState = FormState & {
  fieldErrors?: Record<string, string>;
  /** Le patient a déjà un rendez-vous sur ce créneau : confirmation demandée. */
  overlap?: boolean;
};

type Supabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

async function patientContext(
  patientId: string,
  allowed: (snapshot: SignedInSnapshot) => string[],
): Promise<
  | { ok: true; snapshot: SignedInSnapshot; supabase: Supabase; tz: string; facilityId: string }
  | { ok: false; error: string }
> {
  const snapshot = await requireStaff();
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("patients")
    .select("facility_id, facilities(timezone)")
    .eq("id", patientId)
    .maybeSingle();
  if (!data || !allowed(snapshot).includes(data.facility_id)) {
    return { ok: false, error: "Votre rôle ne permet pas cette action pour ce dossier." };
  }
  return { ok: true, snapshot, supabase, tz: safeTimeZone(data.facilities?.timezone), facilityId: data.facility_id };
}

const scheduling = (s: SignedInSnapshot) => schedulingFacilityIds(s.roles);
const consentWriting = (s: SignedInSnapshot) => identityWriterFacilityIds(s.roles);

/** Message lisible : ceux de la base (français, sans donnée) ou un message générique. */
function failure(event: string, userId: string, error: unknown): AppointmentState {
  const code = errorCode(error);
  logger.warn({ event, userId, errorCode: code });
  const message = error && typeof error === "object" && "message" in error ? String(error.message) : "";
  const readable = message.length > 0 && message.length < 200 && !/violates|constraint|relation|syntax/i.test(message);
  if (code === "23P01") {
    return {
      error: "Conflit d'horaire : le professionnel a déjà un rendez-vous sur ce créneau.",
      fieldErrors: { time: "Créneau déjà occupé pour ce professionnel." },
    };
  }
  if (code === "WBWRN") return { overlap: true, error: "Le patient a déjà un rendez-vous sur ce créneau." };
  if (code === "42501") return { error: readable ? message : "Action refusée : droits insuffisants." };
  if (code === "23514" || code === "23502" || code === "22023") {
    return { error: readable ? message : "Certaines informations sont incohérentes. Vérifiez la saisie." };
  }
  return { error: "L'enregistrement n'a pas pu aboutir. Réessayez." };
}

function refresh(patientId: string, appointmentId?: string) {
  revalidatePath("/rendez-vous");
  revalidatePath(`/patients/${patientId}`);
  revalidatePath(`/patients/${patientId}/rendez-vous`);
  if (appointmentId) revalidatePath(`/rendez-vous/${appointmentId}`);
}

function addMinutes(iso: string, minutes: number): string {
  return new Date(Date.parse(iso) + minutes * 60_000).toISOString();
}

// -----------------------------------------------------------------------------
// Création et modification
// -----------------------------------------------------------------------------
export async function saveAppointment(_prev: AppointmentState, formData: FormData): Promise<AppointmentState> {
  const parsed = appointmentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Vérifiez la saisie.", fieldErrors: fieldErrorsOf(parsed.error) };
  const v = parsed.data;
  const ctx = await patientContext(v.patientId, scheduling);
  if (!ctx.ok) return { error: ctx.error };
  const startIso = zonedToIso(v.date, v.time, ctx.tz);
  if (!startIso) return { error: "Vérifiez la saisie.", fieldErrors: { time: "Heure inexistante ce jour-là." } };

  const { data, error } = await ctx.supabase.rpc("save_appointment", {
    p_patient_id: v.patientId,
    p_start_at: startIso,
    p_end_at: addMinutes(startIso, v.durationMin),
    ...(v.appointmentId ? { p_appointment_id: v.appointmentId } : {}),
    ...(v.professionalId ? { p_professional_id: v.professionalId } : {}),
    ...(v.serviceId ? { p_service_id: v.serviceId } : {}),
    p_category: v.category,
    ...(v.reason ? { p_reason: v.reason } : {}),
    ...(v.internalNotes ? { p_internal_notes: v.internalNotes } : {}),
    p_reminder_channel: v.reminderChannel,
    ...(v.reminderChannel !== "aucun" && v.reminderGuardianId ? { p_reminder_guardian_id: v.reminderGuardianId } : {}),
    ...(v.backdatedReason ? { p_backdated_reason: v.backdatedReason } : {}),
    p_status: v.status,
    p_confirm_patient_overlap: v.confirmOverlap,
  });
  if (error || !data) return failure("appointments.save_failed", ctx.snapshot.userId, error);
  logger.info({
    event: v.appointmentId ? "appointments.updated" : "appointments.created",
    userId: ctx.snapshot.userId,
    route: v.consultationId ? "consultation" : "agenda",
  });
  refresh(v.patientId, data);
  redirect(`/rendez-vous/${data}`);
}

// -----------------------------------------------------------------------------
// Report
// -----------------------------------------------------------------------------
export async function rescheduleAppointment(_prev: AppointmentState, formData: FormData): Promise<AppointmentState> {
  const parsed = rescheduleSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Vérifiez la saisie.", fieldErrors: fieldErrorsOf(parsed.error) };
  const v = parsed.data;
  const ctx = await patientContext(v.patientId, scheduling);
  if (!ctx.ok) return { error: ctx.error };
  const startIso = zonedToIso(v.date, v.time, ctx.tz);
  if (!startIso) return { error: "Vérifiez la saisie.", fieldErrors: { time: "Heure inexistante ce jour-là." } };
  const { data, error } = await ctx.supabase.rpc("reschedule_appointment", {
    p_appointment_id: v.appointmentId,
    p_start_at: startIso,
    p_end_at: addMinutes(startIso, v.durationMin),
    p_keep_professional: v.keepProfessional,
    ...(!v.keepProfessional && v.professionalId ? { p_professional_id: v.professionalId } : {}),
    p_confirm_patient_overlap: v.confirmOverlap,
  });
  if (error || !data) return failure("appointments.reschedule_failed", ctx.snapshot.userId, error);
  logger.info({ event: "appointments.rescheduled", userId: ctx.snapshot.userId });
  refresh(v.patientId, v.appointmentId);
  redirect(`/rendez-vous/${data}`);
}

// -----------------------------------------------------------------------------
// Statut : confirmation, réalisation, absence, annulation
// -----------------------------------------------------------------------------
export async function changeAppointmentStatus(_prev: AppointmentState, formData: FormData): Promise<AppointmentState> {
  const parsed = statusChangeSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Vérifiez la saisie.", fieldErrors: fieldErrorsOf(parsed.error) };
  const v = parsed.data;
  const ctx = await patientContext(v.patientId, scheduling);
  if (!ctx.ok) return { error: ctx.error };
  const { data, error } = await ctx.supabase
    .from("appointments")
    .update({ status: v.status, ...(v.status === "annule" ? { cancel_reason: v.cancelReason } : {}) })
    .eq("id", v.appointmentId)
    .eq("patient_id", v.patientId)
    .select("id");
  if (error) return failure("appointments.status_failed", ctx.snapshot.userId, error);
  if (!data || data.length === 0) return { error: "Rendez-vous introuvable." };
  logger.info({ event: "appointments.status_changed", userId: ctx.snapshot.userId, status: v.status });
  refresh(v.patientId, v.appointmentId);
  return { info: "Statut enregistré." };
}

// -----------------------------------------------------------------------------
// Consentement au rappel
// -----------------------------------------------------------------------------
export async function recordReminderConsent(_prev: AppointmentState, formData: FormData): Promise<AppointmentState> {
  const parsed = consentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Vérifiez la saisie.", fieldErrors: fieldErrorsOf(parsed.error) };
  const v = parsed.data;
  const ctx = await patientContext(v.patientId, consentWriting);
  if (!ctx.ok) return { error: ctx.error };
  const { error } = await ctx.supabase.from("reminder_consents").insert({
    patient_id: v.patientId,
    facility_id: ctx.facilityId,
    guardian_id: v.guardianId,
    channel: v.channel,
    collection_method: v.collectionMethod,
  });
  if (error) {
    if (errorCode(error) === "23505")
      return { error: "Un consentement actif existe déjà pour ce responsable et ce canal." };
    return failure("reminder_consents.record_failed", ctx.snapshot.userId, error);
  }
  logger.info({ event: "reminder_consents.recorded", userId: ctx.snapshot.userId, channel: v.channel });
  refresh(v.patientId);
  return { info: "Consentement enregistré." };
}

export async function withdrawReminderConsent(_prev: AppointmentState, formData: FormData): Promise<AppointmentState> {
  const parsed = withdrawConsentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Vérifiez la saisie.", fieldErrors: fieldErrorsOf(parsed.error) };
  const v = parsed.data;
  if (!v.confirmCritical)
    return { error: "Cochez la case pour confirmer le retrait.", fieldErrors: { confirmCritical: "Requis." } };
  const ctx = await patientContext(v.patientId, consentWriting);
  if (!ctx.ok) return { error: ctx.error };
  const { data, error } = await ctx.supabase
    .from("reminder_consents")
    .update({ withdrawn_at: new Date().toISOString() })
    .eq("id", v.consentId)
    .eq("patient_id", v.patientId)
    .is("withdrawn_at", null)
    .select("id");
  if (error) return failure("reminder_consents.withdraw_failed", ctx.snapshot.userId, error);
  if (!data || data.length === 0) return { error: "Consentement introuvable ou déjà retiré." };
  logger.info({ event: "reminder_consents.withdrawn", userId: ctx.snapshot.userId });
  refresh(v.patientId);
  return { info: "Consentement retiré. Aucun rappel ne sera envoyé sur ce canal." };
}
