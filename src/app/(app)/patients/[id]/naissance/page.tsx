import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { classifyBirthWeight, CLASSIFICATION_NOTICE } from "@/features/clinical/birth-weight";
import {
  BirthMeasurementsForm,
  DangerSignsForm,
  DeliveryForm,
  HospitalizationForm,
  PrenatalForm,
  type BirthMeasurementsData,
  type HospitalizationData,
} from "@/features/clinical/components/birth-sections";
import { DISCHARGE_MODE_LABELS, formatGestationalAge, SEVERITY_LABELS } from "@/features/clinical/labels";
import { formatDate } from "@/features/patients/labels";
import { logRecordAccess } from "@/features/patients/record-access";
import { clinicalReaderFacilityIds, clinicalWriterFacilityIds, physicianFacilityIds } from "@/lib/auth/access";
import { requireStaff } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Naissance" };

const SECTIONS = [
  ["antenatal", "Traitement anténatal"],
  ["accouchement", "Accouchement"],
  ["mensurations", "Mensurations à la naissance"],
  ["signes-de-danger", "Signes de danger"],
  ["hospitalisation", "Hospitalisation"],
] as const;

function formatDateTime(iso: string): string {
  const d = new Date(iso).toISOString();
  return `${formatDate(d.slice(0, 10))} ${d.slice(11, 16)}`;
}

export default async function BirthPage({ params }: { params: Promise<{ id: string }> }) {
  const snapshot = await requireStaff();
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  await logRecordAccess(supabase, id, snapshot.userId);

  const { data: patient } = await supabase
    .from("patients")
    .select("id, facility_id, patient_number, last_name, first_name, birth_date, birth_time, facilities(name)")
    .eq("id", id)
    .maybeSingle();
  if (!patient) notFound();

  const memberHere = snapshot.roles.some((r) => r.facilityId === patient.facility_id);
  const readerHere = clinicalReaderFacilityIds(snapshot.roles).includes(patient.facility_id);
  const header = (
    <PageHeader
      title="Naissance"
      description={`${patient.last_name.toUpperCase()} ${patient.first_name ?? ""} · dossier ${patient.patient_number}`}
      actions={
        <Link href={`/patients/${id}`} className="text-primary text-sm underline underline-offset-4 hover:no-underline">
          Retour au dossier
        </Link>
      }
    />
  );
  if (memberHere && !readerHere) {
    return (
      <>
        {header}
        <Alert>
          <AlertDescription>
            Les données cliniques sont réservées aux soignants et aux comptes en lecture.
          </AlertDescription>
        </Alert>
      </>
    );
  }
  const canWrite = clinicalWriterFacilityIds(snapshot.roles).includes(patient.facility_id);
  const isPhysician = physicianFacilityIds(snapshot.roles).includes(patient.facility_id);

  const [prenatal, delivery, birthExtra, measures, catalog, signs, hospitalizations, settings, rules] =
    await Promise.all([
      supabase.from("prenatal_treatments").select("*").eq("patient_id", id).maybeSingle(),
      supabase.from("deliveries").select("*").eq("patient_id", id).maybeSingle(),
      supabase.from("birth_measurements").select("*").eq("patient_id", id).maybeSingle(),
      supabase.from("measurements").select("kind, raw_value").eq("patient_id", id).eq("context", "birth"),
      supabase
        .from("danger_signs")
        .select("id, label, facility_id")
        .eq("is_active", true)
        .or(`facility_id.is.null,facility_id.eq.${patient.facility_id}`)
        .order("facility_id", { ascending: true, nullsFirst: true })
        .order("label"),
      supabase
        .from("patient_danger_signs")
        .select("id, observed_at, is_present, severity, notes, action_taken, danger_signs(label)")
        .eq("patient_id", id)
        .order("observed_at", { ascending: false })
        .limit(100),
      supabase
        .from("hospitalizations")
        .select(
          "id, hospital_name, admitted_at, discharged_at, reason, clinical_diagnosis, discharge_mode, discharge_notes",
        )
        .eq("patient_id", id)
        .order("admitted_at", { ascending: false }),
      supabase
        .from("facility_settings")
        .select("lbw_threshold_g, vlbw_threshold_g, elbw_threshold_g")
        .eq("facility_id", patient.facility_id)
        .maybeSingle(),
      supabase
        .from("validation_rules")
        .select("id", { count: "exact", head: true })
        .eq("facility_id", patient.facility_id)
        .eq("is_active", true),
    ]);

  const byKind = new Map((measures.data ?? []).map((m) => [m.kind, Number(m.raw_value)]));
  const birthData: BirthMeasurementsData = {
    weightG: byKind.get("weight") ?? null,
    lengthCm: byKind.get("length") ?? null,
    headCircumferenceCm: byKind.get("head_circumference") ?? null,
    muacCm: byKind.get("mid_upper_arm_circumference") ?? null,
    chestCircumferenceCm: byKind.get("chest_circumference") ?? null,
    temperatureCelsius: birthExtra.data?.temperature_celsius ?? null,
    apgar1: birthExtra.data?.apgar_1 ?? null,
    apgar5: birthExtra.data?.apgar_5 ?? null,
    apgar10: birthExtra.data?.apgar_10 ?? null,
  };
  const classification =
    birthData.weightG !== null && settings.data
      ? classifyBirthWeight(birthData.weightG, {
          lbwG: settings.data.lbw_threshold_g,
          vlbwG: settings.data.vlbw_threshold_g,
          elbwG: settings.data.elbw_threshold_g,
        })
      : null;

  const birthLabel = `${formatDate(patient.birth_date)}${patient.birth_time ? ` à ${patient.birth_time.slice(0, 5)}` : ""}`;
  const facilityName = patient.facilities?.name ?? "Établissement du dossier";
  const nowLocal = new Date().toISOString().slice(0, 16);
  const hospitalizationRows: HospitalizationData[] = hospitalizations.data ?? [];

  return (
    <>
      {header}
      <nav aria-label="Sections de la naissance" className="mb-6">
        <ol className="flex flex-wrap gap-2 text-sm">
          {SECTIONS.map(([anchor, title], i) => (
            <li key={anchor}>
              <a
                href={`#${anchor}`}
                className="text-primary rounded-md border px-3 py-2 underline-offset-4 hover:underline"
              >
                {String.fromCharCode(67 + i)}. {title}
              </a>
            </li>
          ))}
        </ol>
      </nav>
      {!canWrite ? (
        <p className="text-muted-foreground mb-4 text-sm">
          Consultation seule : la saisie est réservée au médecin et à la sage-femme ou l&apos;infirmier.
        </p>
      ) : null}

      <div className="grid gap-6">
        <Section anchor="antenatal" title="C. Traitement anténatal">
          <PrenatalForm
            key={prenatal.data?.updated_at ?? "vide"}
            patientId={id}
            readOnly={!canWrite}
            data={prenatal.data}
          />
        </Section>

        <Section
          anchor="accouchement"
          title="D. Accouchement"
          description={`Terme : ${formatGestationalAge(delivery.data?.gestational_age_weeks ?? null, delivery.data?.gestational_age_days ?? null)}`}
        >
          <DeliveryForm
            key={delivery.data?.updated_at ?? "vide"}
            patientId={id}
            readOnly={!canWrite}
            data={delivery.data}
            birthLabel={birthLabel}
          />
        </Section>

        <Section anchor="mensurations" title="E. Mensurations à la naissance">
          {classification ? (
            <div className="bg-muted/50 mb-4 grid gap-1 rounded-md p-3 text-sm">
              <p>
                Catégorie de poids : <strong>{classification.label}</strong> ({classification.rule})
              </p>
              <p className="text-muted-foreground">{CLASSIFICATION_NOTICE}</p>
            </div>
          ) : null}
          <BirthMeasurementsForm
            key={JSON.stringify(birthData)}
            patientId={id}
            readOnly={!canWrite}
            data={birthData}
            hasActiveRules={(rules.count ?? 0) > 0}
          />
        </Section>

        <Section anchor="signes-de-danger" title="F. Signes de danger">
          <DangerSignsForm
            patientId={id}
            readOnly={!canWrite}
            catalog={(catalog.data ?? []).map((s) => ({ id: s.id, label: s.label }))}
            nowLocal={nowLocal}
          />
          <h3 className="mt-6 mb-2 font-medium">Évaluations enregistrées</h3>
          {(signs.data ?? []).length === 0 ? (
            <p className="text-muted-foreground text-sm">Aucune évaluation enregistrée.</p>
          ) : (
            <ul className="grid gap-1 text-sm">
              {(signs.data ?? []).map((s) => (
                <li key={s.id}>
                  <span className="text-muted-foreground">{formatDateTime(s.observed_at)}</span> —{" "}
                  {s.danger_signs?.label ?? "Signe"} : <strong>{s.is_present ? "présent" : "absent"}</strong>
                  {s.severity ? ` (${SEVERITY_LABELS[s.severity].toLowerCase()})` : ""}
                  {s.action_taken ? ` · action : ${s.action_taken}` : ""}
                  {s.notes ? ` · ${s.notes}` : ""}
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section
          anchor="hospitalisation"
          title="G. Hospitalisation"
          description={
            delivery.data?.hospitalized_after_birth === false && hospitalizationRows.length === 0
              ? "Pas d'hospitalisation après la naissance (section Accouchement)."
              : undefined
          }
        >
          <div className="grid gap-6">
            {hospitalizationRows.map((h) => (
              <div key={h.id} className="grid gap-3 rounded-md border p-4">
                <p className="text-sm font-medium">
                  Entrée le {formatDateTime(h.admitted_at)}
                  {h.discharged_at ? ` · sortie le ${formatDateTime(h.discharged_at)}` : " · en cours"}
                  {h.discharge_mode ? ` · ${DISCHARGE_MODE_LABELS[h.discharge_mode]}` : ""}
                </p>
                <HospitalizationForm
                  key={JSON.stringify(h)}
                  patientId={id}
                  readOnly={!canWrite}
                  data={h}
                  isPhysician={isPhysician}
                  facilityName={facilityName}
                />
              </div>
            ))}
            {canWrite ? (
              <details className="rounded-md border p-4" open={hospitalizationRows.length === 0}>
                <summary className="cursor-pointer font-medium">Ajouter une hospitalisation</summary>
                <div className="mt-4">
                  <HospitalizationForm
                    key={`nouvelle-${hospitalizationRows.length}`}
                    patientId={id}
                    readOnly={false}
                    isPhysician={isPhysician}
                    facilityName={facilityName}
                  />
                </div>
              </details>
            ) : hospitalizationRows.length === 0 ? (
              <p className="text-muted-foreground text-sm">Aucune hospitalisation enregistrée.</p>
            ) : null}
          </div>
        </Section>
      </div>
    </>
  );
}

function Section({
  anchor,
  title,
  description,
  children,
}: {
  anchor: string;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Card id={anchor} className="scroll-mt-20">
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
