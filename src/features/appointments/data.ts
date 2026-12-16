import "server-only";
import { toAgendaItem, type AgendaItem, type AgendaQuery, type AgendaRange } from "@/features/appointments/model";
import { safeTimeZone } from "@/lib/time/zone";
import type { createSupabaseServerClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export async function loadFacility(supabase: Supabase, facilityId: string) {
  const { data } = await supabase.from("facilities").select("id, name, timezone").eq("id", facilityId).maybeSingle();
  return data ? { id: data.id, name: data.name, timezone: safeTimeZone(data.timezone) } : null;
}

const AGENDA_COLUMNS =
  "id, patient_id, start_at, end_at, status, category, patient:patients(last_name, first_name, patient_number), professional:profiles!appointments_professional_id_fkey(display_name), service:services(name)";

/** Rendez-vous d'un établissement chevauchant la période, filtrés. */
export async function loadAgenda(
  supabase: Supabase,
  facilityId: string,
  query: AgendaQuery,
  range: AgendaRange,
  tz: string,
): Promise<{ items: AgendaItem[]; truncated: boolean }> {
  const LIMIT = 1000;
  let request = supabase
    .from("appointments")
    .select(AGENDA_COLUMNS)
    .eq("facility_id", facilityId)
    .lt("start_at", range.toIso)
    .gt("end_at", range.fromIso)
    .order("start_at")
    .limit(LIMIT + 1);
  if (query.professionalId) request = request.eq("professional_id", query.professionalId);
  if (query.serviceId) request = request.eq("service_id", query.serviceId);
  if (query.status) request = request.eq("status", query.status);
  const { data, error } = await request;
  if (error) throw error;
  const rows = data ?? [];
  return { items: rows.slice(0, LIMIT).map((r) => toAgendaItem(r, tz)), truncated: rows.length > LIMIT };
}

/** Rendez-vous d'un patient, du plus récent au plus ancien. */
export async function loadPatientAppointments(
  supabase: Supabase,
  patientId: string,
  tz: string,
): Promise<AgendaItem[]> {
  const { data, error } = await supabase
    .from("appointments")
    .select(AGENDA_COLUMNS)
    .eq("patient_id", patientId)
    .order("start_at", { ascending: false })
    .limit(300);
  if (error) throw error;
  return (data ?? []).map((r) => toAgendaItem(r, tz));
}

export type Option = { id: string; label: string };

/** Professionnels (soignants actifs) et services actifs proposés dans les formulaires et filtres. */
export async function loadSchedulingOptions(
  supabase: Supabase,
  facilityId: string,
): Promise<{ professionals: Option[]; services: Option[] }> {
  const [professionals, services] = await Promise.all([
    supabase.rpc("list_appointment_professionals", { p_facility_id: facilityId }),
    supabase.from("services").select("id, name").eq("facility_id", facilityId).eq("is_active", true).order("name"),
  ]);
  return {
    professionals: (professionals.data ?? []).map((p) => ({
      id: p.id,
      label: `${p.display_name} (${p.role === "medecin" ? "médecin" : "sage-femme / infirmier"})`,
    })),
    services: (services.data ?? []).map((s) => ({ id: s.id, label: s.name })),
  };
}

export type GuardianContact = {
  id: string;
  label: string;
  hasEmail: boolean;
  hasPhone: boolean;
  /** Canaux avec un consentement actif. */
  consented: ("email" | "sms")[];
};

export type ConsentRow = {
  id: string;
  guardianId: string;
  channel: "email" | "sms";
  collectionMethod: string;
  grantedAt: string;
  withdrawnAt: string | null;
};

/** Responsables du patient, joignabilité par canal (sans afficher la coordonnée) et consentements. */
export async function loadGuardiansAndConsents(
  supabase: Supabase,
  patientId: string,
): Promise<{ guardians: GuardianContact[]; consents: ConsentRow[] }> {
  const [guardians, consents] = await Promise.all([
    supabase
      .from("guardians")
      .select("id, relationship, last_name, first_name, phone_e164, email, is_primary")
      .eq("patient_id", patientId)
      .is("archived_at", null)
      .order("is_primary", { ascending: false }),
    supabase
      .from("reminder_consents")
      .select("id, guardian_id, channel, collection_method, granted_at, withdrawn_at")
      .eq("patient_id", patientId)
      .order("granted_at", { ascending: false }),
  ]);
  const consentRows: ConsentRow[] = (consents.data ?? [])
    .filter((c) => c.channel === "email" || c.channel === "sms")
    .map((c) => ({
      id: c.id,
      guardianId: c.guardian_id,
      channel: c.channel as "email" | "sms",
      collectionMethod: c.collection_method,
      grantedAt: c.granted_at,
      withdrawnAt: c.withdrawn_at,
    }));
  return {
    guardians: (guardians.data ?? []).map((g) => ({
      id: g.id,
      label: `${g.last_name.toUpperCase()} ${g.first_name ?? ""}`.trim(),
      hasEmail: Boolean(g.email),
      hasPhone: Boolean(g.phone_e164),
      consented: consentRows.filter((c) => c.guardianId === g.id && !c.withdrawnAt).map((c) => c.channel),
    })),
    consents: consentRows,
  };
}
