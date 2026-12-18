import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConsultationForm } from "@/features/clinical/components/consultation-sections";
import { loadClinicians, measuresOf, type MeasureRow } from "@/features/clinical/consultation-data";
import { formatCm, formatDateTime, formatGrams } from "@/features/clinical/format";
import { ageAtDate, formatAgeDays } from "@/features/clinical/lbw-timeline";
import { formatDate } from "@/features/patients/labels";
import { logRecordAccess } from "@/features/patients/record-access";
import { clinicalReaderFacilityIds, clinicalWriterFacilityIds, physicianFacilityIds } from "@/lib/auth/access";
import { requireStaff } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Consultations" };

export default async function ConsultationsPage({ params }: { params: Promise<{ id: string }> }) {
  const snapshot = await requireStaff();
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  await logRecordAccess(supabase, id, snapshot.userId);

  const { data: patient } = await supabase
    .from("patients")
    .select("id, facility_id, patient_number, last_name, first_name, birth_date")
    .eq("id", id)
    .maybeSingle();
  if (!patient) notFound();

  const memberHere = snapshot.roles.some((r) => r.facilityId === patient.facility_id);
  const readerHere = clinicalReaderFacilityIds(snapshot.roles).includes(patient.facility_id);
  const header = (
    <PageHeader
      title="Consultations"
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

  const [delivery, consultations, measures, rules, clinicians] = await Promise.all([
    supabase
      .from("deliveries")
      .select("gestational_age_weeks, gestational_age_days")
      .eq("patient_id", id)
      .maybeSingle(),
    supabase
      .from("consultations")
      .select(
        "id, consulted_at, consultation_type, next_appointment_on, problems_observed, management_plan, archived_at, archive_reason, practitioner:profiles!consultations_practitioner_id_fkey(display_name)",
      )
      .eq("patient_id", id)
      .order("consulted_at", { ascending: false })
      .limit(200),
    supabase
      .from("measurements")
      .select("consultation_id, kind, raw_value, position")
      .eq("patient_id", id)
      .eq("context", "consultation"),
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
  const rows = consultations.data ?? [];
  const measureRows: MeasureRow[] = (measures.data ?? []).map((m) => ({ ...m, raw_value: Number(m.raw_value) }));
  const nowLocal = new Date().toISOString().slice(0, 16);
  const ageAt = (iso: string) => {
    const age = ageAtDate(patient.birth_date, iso.slice(0, 10), ga);
    return {
      chronological: formatAgeDays(age.chronologicalDays),
      corrected: age.correctedDays === null ? null : formatAgeDays(age.correctedDays),
    };
  };

  return (
    <>
      {header}
      <div className="grid gap-6">
        <Section title="Tableau chronologique" description="Les consultations annulées restent visibles, barrées.">
          {rows.length === 0 ? (
            <p className="text-muted-foreground text-sm">Aucune consultation enregistrée.</p>
          ) : (
            <div className="overflow-x-auto">
              <p className="text-muted-foreground mb-2 text-xs sm:hidden" aria-hidden>
                Faites glisser le tableau vers la gauche pour voir toutes les colonnes.
              </p>
              <table className="w-full min-w-[720px] text-left text-sm">
                <caption className="sr-only">Consultations, de la plus récente à la plus ancienne</caption>
                <thead className="text-muted-foreground border-b">
                  <tr>
                    <th scope="col" className="bg-card sticky left-0 py-2 pr-3 font-medium">
                      Date
                    </th>
                    <th scope="col" className="py-2 pr-3 font-medium">
                      Type
                    </th>
                    <th scope="col" className="py-2 pr-3 font-medium">
                      Âge (corrigé)
                    </th>
                    <th scope="col" className="py-2 pr-3 font-medium">
                      Poids
                    </th>
                    <th scope="col" className="py-2 pr-3 font-medium">
                      Taille
                    </th>
                    <th scope="col" className="py-2 pr-3 font-medium">
                      PC
                    </th>
                    <th scope="col" className="py-2 pr-3 font-medium">
                      Professionnel
                    </th>
                    <th scope="col" className="py-2 pr-3 font-medium">
                      Prochain RDV
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((c) => {
                    const m = measuresOf(measureRows, c.id);
                    const age = ageAt(c.consulted_at);
                    return (
                      <tr key={c.id} className={c.archived_at ? "text-muted-foreground line-through" : "border-b"}>
                        <td className="bg-card sticky left-0 py-2 pr-3 whitespace-nowrap">
                          <Link
                            href={`/patients/${id}/consultations/${c.id}`}
                            className="text-primary underline underline-offset-4 hover:no-underline"
                          >
                            {formatDateTime(c.consulted_at)}
                          </Link>
                        </td>
                        <td className="py-2 pr-3">
                          {c.consultation_type}
                          {c.archived_at ? (
                            <Badge variant="outline" className="ml-2 no-underline">
                              Annulée
                            </Badge>
                          ) : null}
                        </td>
                        <td className="py-2 pr-3">
                          {age.chronological}
                          {age.corrected ? ` (${age.corrected})` : ""}
                        </td>
                        <td className="py-2 pr-3">{m.weightG !== null ? formatGrams(m.weightG) : "—"}</td>
                        <td className="py-2 pr-3">{m.lengthCm !== null ? formatCm(m.lengthCm) : "—"}</td>
                        <td className="py-2 pr-3">
                          {m.headCircumferenceCm !== null ? formatCm(m.headCircumferenceCm) : "—"}
                        </td>
                        <td className="py-2 pr-3">{c.practitioner?.display_name ?? "—"}</td>
                        <td className="py-2 pr-3">{c.next_appointment_on ? formatDate(c.next_appointment_on) : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {ga?.weeks !== null && ga?.weeks !== undefined ? (
            <p className="text-muted-foreground mt-2 text-xs">
              Âge corrigé calculé avec un terme de référence de 40 semaines d&apos;aménorrhée.
            </p>
          ) : null}
        </Section>

        {canWrite ? (
          <Section title="Nouvelle consultation">
            <details className="rounded-md border p-4" open={rows.length === 0}>
              <summary className="cursor-pointer font-medium">Saisir une consultation</summary>
              <div className="mt-4">
                <ConsultationForm
                  key={`nouvelle-${rows.length}`}
                  patientId={id}
                  clinicians={clinicians}
                  isPhysician={isPhysician}
                  nowLocal={nowLocal}
                  minLocal={`${patient.birth_date}T00:00`}
                  hasActiveRules={(rules.count ?? 0) > 0}
                />
              </div>
            </details>
          </Section>
        ) : (
          <p className="text-muted-foreground text-sm">
            Consultation seule : la saisie est réservée au médecin et à la sage-femme ou l&apos;infirmier.
          </p>
        )}

        <Section title="Frise des visites" description="De la plus ancienne à la plus récente.">
          {rows.length === 0 ? (
            <p className="text-muted-foreground text-sm">Aucune visite.</p>
          ) : (
            <ol className="border-muted relative ml-2 grid gap-5 border-l-2 pl-5">
              {[...rows].reverse().map((c) => (
                <li key={c.id} className="relative">
                  <span
                    aria-hidden
                    className="bg-primary ring-background absolute top-1.5 -left-[27px] size-3 rounded-full ring-4"
                  />
                  <p className="text-muted-foreground text-sm">
                    <time dateTime={c.consulted_at}>{formatDateTime(c.consulted_at)}</time> ·{" "}
                    {ageAt(c.consulted_at).chronological}
                  </p>
                  <p className={c.archived_at ? "text-muted-foreground font-medium line-through" : "font-medium"}>
                    <Link href={`/patients/${id}/consultations/${c.id}`} className="underline-offset-4 hover:underline">
                      {c.consultation_type}
                    </Link>
                  </p>
                  {c.archived_at ? (
                    <p className="text-sm">Annulée : {c.archive_reason}</p>
                  ) : (
                    <ul className="text-sm">
                      {c.problems_observed ? <li>Problèmes : {c.problems_observed}</li> : null}
                      {c.management_plan ? <li>Conduite à tenir : {c.management_plan}</li> : null}
                    </ul>
                  )}
                </li>
              ))}
            </ol>
          )}
        </Section>
      </div>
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
