import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/features/appointments/components/agenda-views";
import { AppointmentForm, RescheduleForm, StatusActions } from "@/features/appointments/components/appointment-forms";
import { loadGuardiansAndConsents, loadSchedulingOptions } from "@/features/appointments/data";
import {
  categoryLabel,
  CHANNEL_LABELS,
  describeChangedFields,
  formatLongDay,
  OPEN_STATUSES,
  STATUS_LABELS,
  statusActions,
} from "@/features/appointments/model";
import { logRecordAccess } from "@/features/patients/record-access";
import { schedulingFacilityIds } from "@/lib/auth/access";
import { requireStaff } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { minutesBetween, safeTimeZone, zonedParts } from "@/lib/time/zone";

export const metadata: Metadata = { title: "Rendez-vous" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AppointmentPage({ params }: { params: Promise<{ id: string }> }) {
  const snapshot = await requireStaff();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const supabase = await createSupabaseServerClient();

  // Rattachement au dossier d'abord, pour journaliser l'accès AVANT de lire le reste.
  const { data: link } = await supabase.from("appointments").select("patient_id").eq("id", id).maybeSingle();
  if (!link) notFound();
  await logRecordAccess(supabase, link.patient_id, snapshot.userId);

  const [{ data: a }, { data: events }, { data: successors }] = await Promise.all([
    supabase
      .from("appointments")
      .select(
        "*, patient:patients(id, last_name, first_name, patient_number, facility_id, facilities(name, timezone)), professional:profiles!appointments_professional_id_fkey(display_name), service:services(name), guardian:guardians!appointments_reminder_guardian_id_fkey(last_name, first_name)",
      )
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("appointment_events")
      .select("id, event, old_status, new_status, old_start_at, new_start_at, occurred_at, actor_id, changed_fields")
      .eq("appointment_id", id)
      .order("occurred_at"),
    supabase.from("appointments").select("id, start_at").eq("rescheduled_from", id),
  ]);
  if (!a || !a.patient) notFound();
  const patient = a.patient;
  const tz = safeTimeZone(patient.facilities?.timezone);
  const start = zonedParts(a.start_at, tz);
  const end = zonedParts(a.end_at, tz);
  const durationMin = minutesBetween(a.start_at, a.end_at);
  const started = Date.parse(a.start_at) <= new Date().getTime();
  const canSchedule = schedulingFacilityIds(snapshot.roles).includes(patient.facility_id);
  const open = OPEN_STATUSES.includes(a.status);

  const actorIds = [...new Set((events ?? []).map((e) => e.actor_id).filter((v): v is string => Boolean(v)))];
  const [actors, options, contacts, origin] = await Promise.all([
    actorIds.length > 0
      ? supabase.from("profiles").select("id, display_name").in("id", actorIds)
      : Promise.resolve({ data: [] as { id: string; display_name: string }[] }),
    canSchedule && open ? loadSchedulingOptions(supabase, patient.facility_id) : Promise.resolve(null),
    canSchedule && open ? loadGuardiansAndConsents(supabase, patient.id) : Promise.resolve(null),
    a.rescheduled_from
      ? supabase.from("appointments").select("id, start_at").eq("id", a.rescheduled_from).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const actorName = new Map((actors.data ?? []).map((p) => [p.id, p.display_name]));
  const at = (iso: string) => {
    const p = zonedParts(iso, tz);
    return `${formatLongDay(p.date)} à ${p.time}`;
  };
  const reminderStillConsented =
    a.reminder_channel === "aucun" ||
    contacts === null ||
    contacts.guardians.some(
      (g) => g.id === a.reminder_guardian_id && g.consented.includes(a.reminder_channel as "email" | "sms"),
    );

  return (
    <>
      <PageHeader
        title={`Rendez-vous du ${formatLongDay(start.date)}`}
        description={`${patient.last_name.toUpperCase()} ${patient.first_name ?? ""} · dossier ${patient.patient_number}`}
        actions={
          <span className="flex flex-wrap items-center gap-3">
            <StatusBadge status={a.status} />
            <Link
              href={`/patients/${patient.id}/rendez-vous`}
              className="text-primary text-sm underline underline-offset-4 hover:no-underline"
            >
              Rendez-vous du patient
            </Link>
            <Link href="/rendez-vous" className="text-primary text-sm underline underline-offset-4 hover:no-underline">
              Agenda
            </Link>
          </span>
        }
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Détails">
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[11rem_1fr]">
            <Row term="Horaire">
              {start.time}–{end.time} ({durationMin} min) · heure de l&apos;établissement ({tz})
            </Row>
            <Row term="Établissement">{patient.facilities?.name ?? "—"}</Row>
            <Row term="Service">{a.service?.name ?? "—"}</Row>
            <Row term="Professionnel">{a.professional?.display_name ?? "Non attribué"}</Row>
            <Row term="Type">{categoryLabel(a.category)}</Row>
            <Row term="Motif (interne)">{a.reason ?? "—"}</Row>
            <Row term="Notes internes">{a.internal_notes ?? "—"}</Row>
            <Row term="Statut">{STATUS_LABELS[a.status]}</Row>
            {a.cancel_reason ? <Row term="Motif d'annulation">{a.cancel_reason}</Row> : null}
            {a.backdated_reason ? <Row term="Saisie a posteriori">{a.backdated_reason}</Row> : null}
            <Row term="Rappel">
              {a.reminder_channel === "aucun"
                ? "Aucun rappel"
                : `${CHANNEL_LABELS[a.reminder_channel]} à ${
                    a.guardian ? `${a.guardian.last_name.toUpperCase()} ${a.guardian.first_name ?? ""}` : "—"
                  }`}
            </Row>
            {origin.data ? (
              <Row term="Report de">
                <Link href={`/rendez-vous/${origin.data.id}`} className="text-primary underline underline-offset-4">
                  {at(origin.data.start_at)}
                </Link>
              </Row>
            ) : null}
            {(successors ?? []).map((s) => (
              <Row key={s.id} term="Reporté au">
                <Link href={`/rendez-vous/${s.id}`} className="text-primary underline underline-offset-4">
                  {at(s.start_at)}
                </Link>
              </Row>
            ))}
          </dl>
          {!reminderStillConsented ? (
            <Alert className="mt-4">
              <AlertDescription>
                Le consentement au rappel pour ce canal a été retiré : aucun rappel ne sera envoyé. Modifiez le canal si
                besoin.
              </AlertDescription>
            </Alert>
          ) : null}
        </Section>

        <Section title="Historique des changements">
          <ol className="grid gap-3 text-sm">
            {(events ?? []).map((e) => (
              <li key={e.id} className="border-b pb-2">
                <p className="text-muted-foreground text-xs">
                  {at(e.occurred_at)} · {e.actor_id ? (actorName.get(e.actor_id) ?? "membre du personnel") : "système"}
                </p>
                <p>
                  {e.event === "cree"
                    ? `Créé (${e.new_status ? STATUS_LABELS[e.new_status] : "—"})`
                    : e.event === "statut"
                      ? `Statut : ${e.old_status ? STATUS_LABELS[e.old_status] : "—"} → ${
                          e.new_status ? STATUS_LABELS[e.new_status] : "—"
                        }`
                      : "Modifié"}
                  {e.event !== "cree" && e.old_start_at && e.new_start_at && e.old_start_at !== e.new_start_at
                    ? ` · horaire : ${at(e.old_start_at)} → ${at(e.new_start_at)}`
                    : ""}
                </p>
                {e.changed_fields && e.changed_fields.length > 0 ? (
                  <p className="text-muted-foreground text-xs">Champs : {describeChangedFields(e.changed_fields)}</p>
                ) : null}
              </li>
            ))}
          </ol>
        </Section>

        {canSchedule && (statusActions(a.status, started).length > 0 || open) ? (
          <Section title="Actions" className="lg:col-span-2">
            <div className="grid gap-6">
              <StatusActions patientId={patient.id} appointmentId={a.id} actions={statusActions(a.status, started)} />
              {open && options ? (
                <>
                  <details className="rounded-md border p-4">
                    <summary className="cursor-pointer font-medium">Reporter</summary>
                    <div className="mt-4">
                      <RescheduleForm
                        patientId={patient.id}
                        appointmentId={a.id}
                        defaults={{ date: start.date, time: start.time, durationMin }}
                        professionals={options.professionals}
                        timezone={tz}
                      />
                    </div>
                  </details>
                  <details className="rounded-md border p-4">
                    <summary className="cursor-pointer font-medium">Modifier</summary>
                    <div className="mt-4">
                      <AppointmentForm
                        patientId={patient.id}
                        appointmentId={a.id}
                        defaults={{
                          date: start.date,
                          time: start.time,
                          durationMin,
                          professionalId: a.professional_id,
                          serviceId: a.service_id,
                          category: a.category,
                          reason: a.reason,
                          internalNotes: a.internal_notes,
                          status: a.status === "confirme" ? "confirme" : "planifie",
                          reminderChannel: a.reminder_channel,
                          reminderGuardianId: a.reminder_guardian_id,
                        }}
                        professionals={options.professionals}
                        services={options.services}
                        guardians={contacts?.guardians ?? []}
                        timezone={tz}
                        submitLabel="Enregistrer les modifications"
                      />
                    </div>
                  </details>
                </>
              ) : null}
            </div>
          </Section>
        ) : null}
      </div>
      <p className="text-muted-foreground mt-6 text-xs">
        Cette consultation est enregistrée dans le journal d&apos;audit.
      </p>
    </>
  );
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="contents">
      <dt className="text-muted-foreground">{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Section({ title, className, children }: { title: string; className?: string; children: ReactNode }) {
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>
          <h2>{title}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}
