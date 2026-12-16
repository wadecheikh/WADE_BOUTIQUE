import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ListView } from "@/features/appointments/components/agenda-views";
import { ConsentForm, WithdrawConsentForm } from "@/features/appointments/components/appointment-forms";
import { loadGuardiansAndConsents, loadPatientAppointments } from "@/features/appointments/data";
import {
  CHANNEL_LABELS,
  CONSENT_METHOD_LABELS,
  formatZonedDateTime,
  OPEN_STATUSES,
} from "@/features/appointments/model";
import { logRecordAccess } from "@/features/patients/record-access";
import { appointmentReaderFacilityIds, identityWriterFacilityIds, schedulingFacilityIds } from "@/lib/auth/access";
import { requireStaff } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { safeTimeZone } from "@/lib/time/zone";

export const metadata: Metadata = { title: "Rendez-vous du patient" };

export default async function PatientAppointmentsPage({ params }: { params: Promise<{ id: string }> }) {
  const snapshot = await requireStaff();
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  await logRecordAccess(supabase, id, snapshot.userId);

  const { data: patient } = await supabase
    .from("patients")
    .select("id, facility_id, patient_number, last_name, first_name, archived_at, facilities(timezone)")
    .eq("id", id)
    .maybeSingle();
  if (!patient) notFound();
  const tz = safeTimeZone(patient.facilities?.timezone);
  const canRead = appointmentReaderFacilityIds(snapshot.roles).includes(patient.facility_id);
  const canSchedule = schedulingFacilityIds(snapshot.roles).includes(patient.facility_id) && !patient.archived_at;
  const memberHere = snapshot.roles.some((r) => r.facilityId === patient.facility_id);
  const canWriteConsent = identityWriterFacilityIds(snapshot.roles).includes(patient.facility_id);

  const [appointments, contacts] = await Promise.all([
    canRead ? loadPatientAppointments(supabase, id, tz) : Promise.resolve([]),
    memberHere ? loadGuardiansAndConsents(supabase, id) : Promise.resolve(null),
  ]);
  const now = new Date().getTime();
  const upcoming = appointments
    .filter((a) => Date.parse(a.endIso) >= now && OPEN_STATUSES.includes(a.status))
    .sort((a, b) => a.startIso.localeCompare(b.startIso));
  const past = appointments.filter((a) => !upcoming.includes(a));

  return (
    <>
      <PageHeader
        title="Rendez-vous"
        description={`${patient.last_name.toUpperCase()} ${patient.first_name ?? ""} · dossier ${patient.patient_number}`}
        actions={
          <span className="flex flex-wrap items-center gap-3">
            {canSchedule ? (
              <Button asChild>
                <Link href={`/rendez-vous/nouveau?patient=${id}`}>Nouveau rendez-vous</Link>
              </Button>
            ) : null}
            <Link
              href={`/patients/${id}`}
              className="text-primary text-sm underline underline-offset-4 hover:no-underline"
            >
              Retour au dossier
            </Link>
          </span>
        }
      />
      <div className="grid gap-6">
        {canRead ? (
          <>
            <Section title="À venir">
              <ListView items={upcoming} />
            </Section>
            <Section title="Passés, annulés et reportés">
              <ListView items={past} />
            </Section>
          </>
        ) : (
          <Alert>
            <AlertDescription>
              L&apos;agenda est réservé aux soignants, aux comptes en lecture et aux personnes autorisées à planifier.
            </AlertDescription>
          </Alert>
        )}

        {contacts ? (
          <Section
            title="Consentement aux rappels"
            description="Par responsable et par canal. Sans consentement actif, aucun rappel ne peut être programmé. Le retrait prend effet immédiatement."
          >
            {contacts.guardians.length === 0 ? (
              <p className="text-muted-foreground text-sm">Aucun responsable enregistré dans le dossier.</p>
            ) : (
              <ul className="grid gap-4">
                {contacts.guardians.map((g) => {
                  const rows = contacts.consents.filter((c) => c.guardianId === g.id);
                  return (
                    <li key={g.id} className="rounded-md border p-4">
                      <p className="font-medium">{g.label}</p>
                      <p className="text-muted-foreground text-xs">
                        Courriel {g.hasEmail ? "renseigné" : "non renseigné"} · téléphone{" "}
                        {g.hasPhone ? "renseigné" : "non renseigné"}
                      </p>
                      {rows.length === 0 ? (
                        <p className="mt-2 text-sm">Aucun consentement enregistré.</p>
                      ) : (
                        <ul className="mt-2 grid gap-2 text-sm">
                          {rows.map((c) => (
                            <li key={c.id} className="grid gap-2">
                              <span className="flex flex-wrap items-center gap-2">
                                <Badge variant={c.withdrawnAt ? "outline" : "secondary"}>
                                  {CHANNEL_LABELS[c.channel]} · {c.withdrawnAt ? "retiré" : "actif"}
                                </Badge>
                                <span>
                                  {CONSENT_METHOD_LABELS[c.collectionMethod] ?? c.collectionMethod}, le{" "}
                                  {formatZonedDateTime(c.grantedAt, tz)}
                                  {c.withdrawnAt ? ` · retiré le ${formatZonedDateTime(c.withdrawnAt, tz)}` : ""}
                                </span>
                              </span>
                              {!c.withdrawnAt && canWriteConsent ? (
                                <WithdrawConsentForm patientId={id} consentId={c.id} />
                              ) : null}
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {canWriteConsent && contacts.guardians.length > 0 && !patient.archived_at ? (
              <details className="mt-4 rounded-md border p-4">
                <summary className="cursor-pointer font-medium">Recueillir un consentement</summary>
                <div className="mt-4">
                  <ConsentForm patientId={id} guardians={contacts.guardians} />
                </div>
              </details>
            ) : null}
            {contacts.guardians.length > 0 ? (
              <p className="text-muted-foreground mt-4 text-xs">
                Les coordonnées ne sont pas affichées ici : elles restent dans la fiche du responsable. Les rappels ne
                contiendront ni motif, ni information médicale, ni nom complet de l&apos;enfant.
              </p>
            ) : null}
          </Section>
        ) : null}
      </div>
      <p className="text-muted-foreground mt-6 text-xs">
        Cette consultation est enregistrée dans le journal d&apos;audit.
      </p>
    </>
  );
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{title}</h2>
        </CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}
