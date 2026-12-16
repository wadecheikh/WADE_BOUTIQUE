import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { AppointmentForm } from "@/features/appointments/components/appointment-forms";
import { loadGuardiansAndConsents, loadSchedulingOptions } from "@/features/appointments/data";
import { logRecordAccess } from "@/features/patients/record-access";
import { clinicalReaderFacilityIds, schedulingFacilityIds } from "@/lib/auth/access";
import { requireStaff } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { addDays, safeTimeZone, zonedParts } from "@/lib/time/zone";

export const metadata: Metadata = { title: "Nouveau rendez-vous" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Nouveau rendez-vous pour un dossier : depuis la page Rendez-vous du patient,
 * ou ajout rapide depuis une consultation (date du prochain rendez-vous et
 * professionnel repris de la consultation).
 */
export default async function NewAppointmentPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const snapshot = await requireStaff();
  const params = await searchParams;
  const patientId = typeof params.patient === "string" ? params.patient : "";
  const consultationId =
    typeof params.consultation === "string" && UUID.test(params.consultation) ? params.consultation : null;
  if (!patientId) {
    return (
      <>
        <PageHeader title="Nouveau rendez-vous" />
        <Alert>
          <AlertDescription>
            Ouvrez d&apos;abord le dossier du patient depuis le{" "}
            <Link href="/patients" className="underline underline-offset-4">
              registre
            </Link>
            , puis « Rendez-vous ».
          </AlertDescription>
        </Alert>
      </>
    );
  }
  const supabase = await createSupabaseServerClient();
  await logRecordAccess(supabase, patientId, snapshot.userId);

  const { data: patient } = await supabase
    .from("patients")
    .select("id, facility_id, patient_number, last_name, first_name, archived_at, facilities(timezone)")
    .eq("id", patientId)
    .maybeSingle();
  if (!patient) notFound();
  const header = (
    <PageHeader
      title="Nouveau rendez-vous"
      description={`${patient.last_name.toUpperCase()} ${patient.first_name ?? ""} · dossier ${patient.patient_number}`}
      actions={
        <Link
          href={`/patients/${patient.id}/rendez-vous`}
          className="text-primary text-sm underline underline-offset-4 hover:no-underline"
        >
          Rendez-vous du patient
        </Link>
      }
    />
  );
  if (!schedulingFacilityIds(snapshot.roles).includes(patient.facility_id) || patient.archived_at) {
    return (
      <>
        {header}
        <Alert>
          <AlertDescription>
            {patient.archived_at
              ? "Dossier archivé : aucun nouveau rendez-vous."
              : "La planification est réservée au médecin et aux personnes autorisées à planifier."}
          </AlertDescription>
        </Alert>
      </>
    );
  }

  const tz = safeTimeZone(patient.facilities?.timezone);
  const today = zonedParts(new Date(), tz).date;
  const canReadClinical = clinicalReaderFacilityIds(snapshot.roles).includes(patient.facility_id);
  const [options, contacts, consultation] = await Promise.all([
    loadSchedulingOptions(supabase, patient.facility_id),
    loadGuardiansAndConsents(supabase, patient.id),
    consultationId && canReadClinical
      ? supabase
          .from("consultations")
          .select("id, next_appointment_on, practitioner_id")
          .eq("id", consultationId)
          .eq("patient_id", patient.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const c = consultation.data;
  const suggestedDate =
    c?.next_appointment_on && c.next_appointment_on >= today ? c.next_appointment_on : addDays(today, 1);
  const practitioner =
    c?.practitioner_id && options.professionals.some((p) => p.id === c.practitioner_id) ? c.practitioner_id : null;

  return (
    <>
      {header}
      {c ? (
        <Alert className="mb-4">
          <AlertDescription>
            Ajout depuis une consultation : date du prochain rendez-vous et professionnel repris quand ils sont
            renseignés. Vérifiez avant d&apos;enregistrer.
          </AlertDescription>
        </Alert>
      ) : null}
      <Card>
        <CardContent>
          <AppointmentForm
            patientId={patient.id}
            {...(c ? { consultationId: c.id } : {})}
            defaults={{
              date: suggestedDate,
              time: "09:00",
              durationMin: 30,
              professionalId: practitioner,
              serviceId: null,
              category: "suivi",
              reason: null,
              internalNotes: null,
              status: "planifie",
              reminderChannel: "aucun",
              reminderGuardianId: null,
            }}
            professionals={options.professionals}
            services={options.services}
            guardians={contacts.guardians}
            timezone={tz}
            submitLabel="Créer le rendez-vous"
          />
        </CardContent>
      </Card>
    </>
  );
}
