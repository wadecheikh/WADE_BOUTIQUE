import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PrintRecord } from "@/features/clinical/components/print-record";
import { GrowthChart } from "@/features/growth/components/growth-chart";
import { RecordGrowthForm } from "@/features/growth/components/record-growth-form";
import { loadGrowthData } from "@/features/growth/data";
import { buildChart, CHARTS, recordOf, sameAsStored } from "@/features/growth/model";
import { SEX_LABELS } from "@/features/patients/labels";
import { logRecordAccess } from "@/features/patients/record-access";
import { clinicalReaderFacilityIds, clinicalWriterFacilityIds } from "@/lib/auth/access";
import { requireStaff } from "@/lib/auth/session";
import { CLINICAL_DISCLAIMER, formatGestationalAge } from "@/lib/growth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Croissance" };

export default async function GrowthPage({ params }: { params: Promise<{ id: string }> }) {
  const snapshot = await requireStaff();
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  await logRecordAccess(supabase, id, snapshot.userId);

  const { data: patient } = await supabase
    .from("patients")
    .select("id, facility_id, patient_number, last_name, first_name, birth_date, sex")
    .eq("id", id)
    .maybeSingle();
  if (!patient) notFound();

  const header = (
    <PageHeader
      title="Croissance"
      description={`${patient.last_name.toUpperCase()} ${patient.first_name ?? ""} · dossier ${patient.patient_number}`}
      actions={
        <Link
          href={`/patients/${id}`}
          className="text-primary text-sm underline underline-offset-4 hover:no-underline print:hidden"
        >
          Retour au dossier
        </Link>
      }
    />
  );
  const memberHere = snapshot.roles.some((r) => r.facilityId === patient.facility_id);
  if (memberHere && !clinicalReaderFacilityIds(snapshot.roles).includes(patient.facility_id)) {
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

  const data = await loadGrowthData(supabase, patient);
  const charts = CHARTS.map((chart) => buildChart(chart, data));
  const withData = charts.filter((c) => c.pointCount > 0);
  const empty = charts.filter((c) => c.pointCount === 0);
  const references = [...new Set(charts.flatMap((c) => c.references))];

  // Calculs à enregistrer : une fois par (mesure, indicateur).
  const pendingKeys = new Set<string>();
  for (const e of data.evaluated) {
    const record = recordOf(e);
    if (!record) continue;
    const stored = data.stored.find(
      (s) => s.measurementId === record.measurementId && s.indicator === record.indicator,
    );
    if (!sameAsStored(record, stored)) pendingKeys.add(`${record.measurementId}/${record.indicator}`);
  }
  const canWrite = clinicalWriterFacilityIds(snapshot.roles).includes(patient.facility_id);
  const ga = data.patient.gaBirthDays;

  return (
    <>
      {header}
      <div className="grid gap-6">
        <Alert>
          <AlertDescription>{CLINICAL_DISCLAIMER}</AlertDescription>
        </Alert>

        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Références et calculs</h2>
            </CardTitle>
            <CardDescription>
              {SEX_LABELS[patient.sex]} · terme à la naissance : {ga === null ? "inconnu" : formatGestationalAge(ga)} SA
              {ga === null ? " (âge corrigé non calculable)" : ""}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm">
            {references.length > 0 ? (
              <ul className="grid gap-1">
                {references.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            ) : (
              <p>
                Aucun référentiel de croissance validé ne s&apos;applique à ces mesures : elles sont affichées sans
                z-score, sans percentile et sans lignes de référence. Les tables officielles (OMS, INTERGROWTH-21st)
                doivent d&apos;abord être importées, contrôlées puis validées cliniquement.
              </p>
            )}
            <p className="text-muted-foreground">
              Le choix du référentiel suit les règles validées de l&apos;établissement ; chaque résultat enregistré
              conserve la référence, sa version et la version du moteur de calcul. Une valeur inhabituelle est signalée
              pour vérification, jamais supprimée ni interprétée.
            </p>
            {data.excludedCount > 0 ? (
              <p className="text-muted-foreground">
                {data.excludedCount} mesure{data.excludedCount > 1 ? "s" : ""} de consultations annulées non tracée
                {data.excludedCount > 1 ? "s" : ""}.
              </p>
            ) : null}
            {pendingKeys.size > 0 && canWrite ? <RecordGrowthForm patientId={id} pending={pendingKeys.size} /> : null}
            {pendingKeys.size > 0 && !canWrite ? (
              <p>
                Certains calculs affichés ne sont pas encore enregistrés : ils le seront par un soignant de
                l&apos;établissement.
              </p>
            ) : null}
            <div className="max-w-xl">
              <PrintRecord patientId={id} document="courbes_croissance" label="Imprimer les courbes" />
            </div>
          </CardContent>
        </Card>

        {withData.length > 1 ? (
          <nav aria-label="Courbes" className="print:hidden">
            <ul className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
              {withData.map((c) => (
                <li key={c.id}>
                  <a href={`#courbe-${c.id}`} className="text-primary underline underline-offset-4 hover:no-underline">
                    {c.title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}

        {withData.length === 0 ? (
          <p className="text-sm">Aucune mesure anthropométrique enregistrée pour ce dossier.</p>
        ) : null}

        {withData.map((chart) => (
          <Card key={chart.id} id={`courbe-${chart.id}`} className="scroll-mt-20 break-inside-avoid-page">
            <CardHeader>
              <CardTitle>
                <h2>{chart.title}</h2>
              </CardTitle>
              {chart.references.length > 0 ? (
                <CardDescription>{chart.references.join(" · ")}</CardDescription>
              ) : (
                <CardDescription>Sans référentiel applicable : mesures du patient seulement.</CardDescription>
              )}
            </CardHeader>
            <CardContent>
              <GrowthChart model={chart} />
            </CardContent>
          </Card>
        ))}

        {empty.length > 0 && withData.length > 0 ? (
          <p className="text-muted-foreground text-sm">
            Sans mesure pour l&apos;instant : {empty.map((c) => c.title.toLowerCase()).join(", ")}.
          </p>
        ) : null}
      </div>
    </>
  );
}
