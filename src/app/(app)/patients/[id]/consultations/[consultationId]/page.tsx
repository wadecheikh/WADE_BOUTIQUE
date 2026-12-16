import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ArchiveConsultationForm,
  ConsultationForm,
  DocumentUploadForm,
} from "@/features/clinical/components/consultation-sections";
import { PrintRecord } from "@/features/clinical/components/print-record";
import { loadClinicians, measuresOf, type MeasureRow } from "@/features/clinical/consultation-data";
import { DOCUMENT_MIME_LABELS, type DocumentMime } from "@/features/clinical/document-file";
import { formatCm, formatDateTime, formatGrams } from "@/features/clinical/format";
import { FEEDING_MODE_LABELS, formatGestationalAge } from "@/features/clinical/labels";
import { ageAtDate, formatAgeDays } from "@/features/clinical/lbw-timeline";
import { formatDate, SEX_LABELS } from "@/features/patients/labels";
import { logRecordAccess } from "@/features/patients/record-access";
import {
  clinicalReaderFacilityIds,
  clinicalWriterFacilityIds,
  physicianFacilityIds,
  schedulingFacilityIds,
} from "@/lib/auth/access";
import { requireStaff } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Fiche de consultation" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ConsultationPage({
  params,
}: {
  params: Promise<{ id: string; consultationId: string }>;
}) {
  const snapshot = await requireStaff();
  const { id, consultationId } = await params;
  if (!UUID.test(consultationId)) notFound();
  const supabase = await createSupabaseServerClient();
  await logRecordAccess(supabase, id, snapshot.userId);

  const { data: patient } = await supabase
    .from("patients")
    .select("id, facility_id, patient_number, last_name, first_name, birth_date, sex, facilities(name)")
    .eq("id", id)
    .maybeSingle();
  if (!patient) notFound();
  const memberHere = snapshot.roles.some((r) => r.facilityId === patient.facility_id);
  if (memberHere && !clinicalReaderFacilityIds(snapshot.roles).includes(patient.facility_id)) {
    return (
      <Alert>
        <AlertDescription>
          Les données cliniques sont réservées aux soignants et aux comptes en lecture.
        </AlertDescription>
      </Alert>
    );
  }

  const { data: c } = await supabase
    .from("consultations")
    .select("*, practitioner:profiles!consultations_practitioner_id_fkey(display_name, job_title)")
    .eq("id", consultationId)
    .eq("patient_id", id)
    .maybeSingle();
  if (!c) notFound();

  const canWrite = clinicalWriterFacilityIds(snapshot.roles).includes(patient.facility_id) && !c.archived_at;
  const isPhysician = physicianFacilityIds(snapshot.roles).includes(patient.facility_id);
  const canSchedule = schedulingFacilityIds(snapshot.roles).includes(patient.facility_id) && !c.archived_at;
  const [delivery, measures, documents, rules, clinicians] = await Promise.all([
    supabase
      .from("deliveries")
      .select("gestational_age_weeks, gestational_age_days")
      .eq("patient_id", id)
      .maybeSingle(),
    supabase.from("measurements").select("consultation_id, kind, raw_value, position").eq("consultation_id", c.id),
    supabase
      .from("clinical_documents")
      .select("id, title, mime_type, size_bytes, created_at")
      .eq("consultation_id", c.id)
      .is("archived_at", null)
      .order("created_at"),
    supabase
      .from("validation_rules")
      .select("id", { count: "exact", head: true })
      .eq("facility_id", patient.facility_id)
      .eq("is_active", true),
    canWrite ? loadClinicians(supabase, patient.facility_id) : Promise.resolve([]),
  ]);

  const ga = delivery.data
    ? { weeks: delivery.data.gestational_age_weeks, days: delivery.data.gestational_age_days }
    : null;
  const age = ageAtDate(patient.birth_date, c.consulted_at.slice(0, 10), ga);
  const m = measuresOf(
    (measures.data ?? []).map((r) => ({ ...r, raw_value: Number(r.raw_value) })) as MeasureRow[],
    c.id,
  );
  const dash = "—";

  return (
    <>
      <PageHeader
        title={`Consultation du ${formatDateTime(c.consulted_at)}`}
        description={`${patient.last_name.toUpperCase()} ${patient.first_name ?? ""} · dossier ${patient.patient_number}`}
        actions={
          <span className="flex flex-wrap items-center gap-3 print:hidden">
            {c.archived_at ? <Badge variant="outline">Annulée</Badge> : null}
            <Link
              href={`/patients/${id}/consultations`}
              className="text-primary text-sm underline underline-offset-4 hover:no-underline"
            >
              Toutes les consultations
            </Link>
          </span>
        }
      />
      {c.archived_at ? (
        <Alert className="mb-6">
          <AlertDescription>
            Consultation annulée le {formatDateTime(c.archived_at)} : {c.archive_reason}
          </AlertDescription>
        </Alert>
      ) : null}

      <article className="grid gap-6 print:gap-3 print:text-sm">
        <Block title="Patient et visite">
          <Rows
            rows={[
              ["Établissement", patient.facilities?.name ?? dash],
              ["Sexe", SEX_LABELS[patient.sex]],
              ["Date de naissance", formatDate(patient.birth_date)],
              ["Terme à la naissance", formatGestationalAge(ga?.weeks ?? null, ga?.days ?? null)],
              ["Type de consultation", c.consultation_type],
              ["Professionnel", c.practitioner?.display_name ?? dash],
              ["Âge chronologique", formatAgeDays(age.chronologicalDays)],
              [
                "Âge corrigé",
                age.correctedDays === null
                  ? "Terme non renseigné"
                  : `${formatAgeDays(age.correctedDays)} (terme de référence 40 SA)`,
              ],
              ["Motif", c.reason ?? dash],
            ]}
          />
        </Block>

        <Block title="Mensurations et constantes">
          <Rows
            rows={[
              ["Poids", m.weightG !== null ? formatGrams(m.weightG) : dash],
              [
                m.lengthPosition === "standing" ? "Taille (debout)" : "Longueur (couché)",
                m.lengthCm !== null ? formatCm(m.lengthCm) : dash,
              ],
              ["Périmètre crânien", m.headCircumferenceCm !== null ? formatCm(m.headCircumferenceCm) : dash],
              ["Périmètre brachial", m.muacCm !== null ? formatCm(m.muacCm) : dash],
              [
                "Température",
                c.temperature_celsius !== null ? `${String(c.temperature_celsius).replace(".", ",")} °C` : dash,
              ],
              ["Fréquence respiratoire", c.respiratory_rate !== null ? `${c.respiratory_rate} /min` : dash],
              ["Fréquence cardiaque", c.heart_rate !== null ? `${c.heart_rate} /min` : dash],
              ["Saturation en oxygène", c.oxygen_saturation !== null ? `${c.oxygen_saturation} %` : dash],
            ]}
          />
        </Block>

        <Block title="Examen et conduite à tenir">
          <Rows
            rows={[
              [
                "Alimentation",
                [c.feeding_mode ? FEEDING_MODE_LABELS[c.feeding_mode] : null, c.feeding_notes]
                  .filter(Boolean)
                  .join(" · ") || dash,
              ],
              ["Examen clinique", c.clinical_notes ?? dash],
              ["Problèmes observés", c.problems_observed ?? dash],
              ["Conduite à tenir", c.management_plan ?? dash],
              ["Diagnostic", c.diagnosis ?? dash],
              ["Prescription", c.prescription ?? dash],
              ["Prochain rendez-vous", c.next_appointment_on ? formatDate(c.next_appointment_on) : dash],
            ]}
          />
        </Block>

        <Block title="Documents joints">
          {(documents.data ?? []).length === 0 ? (
            <p className="text-muted-foreground text-sm">Aucun document joint.</p>
          ) : (
            <ul className="grid gap-1 text-sm">
              {(documents.data ?? []).map((d) => (
                <li key={d.id}>
                  <a
                    href={`/patients/${id}/documents/${d.id}`}
                    className="text-primary underline underline-offset-4 hover:no-underline"
                  >
                    {d.title}
                  </a>{" "}
                  <span className="text-muted-foreground">
                    ({DOCUMENT_MIME_LABELS[d.mime_type as DocumentMime] ?? d.mime_type},{" "}
                    {new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(d.size_bytes / 1024 / 1024)}{" "}
                    Mo)
                  </span>
                </li>
              ))}
            </ul>
          )}
          {canWrite ? (
            <details className="mt-4 rounded-md border p-4 print:hidden">
              <summary className="cursor-pointer font-medium">Joindre un document</summary>
              <div className="mt-4">
                <DocumentUploadForm key={`doc-${(documents.data ?? []).length}`} patientId={id} consultationId={c.id} />
              </div>
            </details>
          ) : null}
        </Block>

        <p className="text-muted-foreground hidden text-xs print:block">
          Fiche imprimée le {formatDateTime(new Date().toISOString())}. Document confidentiel : données de santé.
        </p>
      </article>

      <div className="mt-6 grid gap-6 print:hidden">
        <Card>
          <CardContent className="flex flex-wrap items-center gap-4 pt-6">
            <PrintRecord patientId={id} document="fiche_consultation" contextId={c.id} label="Imprimer la fiche" />
            {canSchedule ? (
              <Link
                href={`/rendez-vous/nouveau?patient=${id}&consultation=${c.id}`}
                className="text-primary text-sm underline underline-offset-4 hover:no-underline"
              >
                {c.next_appointment_on
                  ? `Programmer le prochain rendez-vous (${formatDate(c.next_appointment_on)})`
                  : "Programmer un rendez-vous"}
              </Link>
            ) : null}
          </CardContent>
        </Card>
        {canWrite ? (
          <>
            <Card>
              <CardHeader>
                <CardTitle>
                  <h2>Corriger la consultation</h2>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <details className="rounded-md border p-4">
                  <summary className="cursor-pointer font-medium">Ouvrir le formulaire de correction</summary>
                  <div className="mt-4">
                    <ConsultationForm
                      key={c.updated_at}
                      patientId={id}
                      data={c}
                      measures={m}
                      clinicians={clinicians}
                      isPhysician={isPhysician}
                      nowLocal={new Date().toISOString().slice(0, 16)}
                      minLocal={`${patient.birth_date}T00:00`}
                      hasActiveRules={(rules.count ?? 0) > 0}
                    />
                  </div>
                </details>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>
                  <h2>Annuler une saisie erronée</h2>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <details className="rounded-md border p-4">
                  <summary className="cursor-pointer font-medium">Annuler cette consultation</summary>
                  <div className="mt-4">
                    <ArchiveConsultationForm patientId={id} consultationId={c.id} />
                  </div>
                </details>
              </CardContent>
            </Card>
          </>
        ) : null}
      </div>
    </>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="print:border-0 print:shadow-none">
      <CardHeader className="print:px-0">
        <CardTitle>
          <h2>{title}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="print:px-0">{children}</CardContent>
    </Card>
  );
}

function Rows({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[minmax(10rem,auto)_1fr]">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="whitespace-pre-line">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
