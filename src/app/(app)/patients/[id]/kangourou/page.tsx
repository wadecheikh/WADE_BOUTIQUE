import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EndFollowupForm, FollowupEventForm, StartFollowupForm } from "@/features/clinical/components/lbw-sections";
import {
  formatDailyMinutes,
  formatGestationalAge,
  KMC_PRACTITIONER_LABELS,
  KMC_STATUS_LABELS,
  LBW_END_REASON_LABELS,
  LBW_EVENT_CATEGORY_LABELS,
  LBW_FOLLOWUP_KIND_LABELS,
} from "@/features/clinical/labels";
import { ageAtDate, formatAgeDays, sortTimeline, type TimelineItem } from "@/features/clinical/lbw-timeline";
import { formatDate } from "@/features/patients/labels";
import { logRecordAccess } from "@/features/patients/record-access";
import { clinicalReaderFacilityIds, clinicalWriterFacilityIds } from "@/lib/auth/access";
import { requireStaff } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Faible poids et méthode kangourou" };

function formatDateTime(iso: string): string {
  const d = new Date(iso).toISOString();
  return `${formatDate(d.slice(0, 10))} ${d.slice(11, 16)}`;
}

function formatGrams(value: number): string {
  return `${new Intl.NumberFormat("fr-FR").format(value)} g`;
}

export default async function LowBirthWeightPage({ params }: { params: Promise<{ id: string }> }) {
  const snapshot = await requireStaff();
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  await logRecordAccess(supabase, id, snapshot.userId);

  const { data: patient } = await supabase
    .from("patients")
    .select("id, facility_id, patient_number, last_name, first_name, birth_date, birth_time")
    .eq("id", id)
    .maybeSingle();
  if (!patient) notFound();

  const memberHere = snapshot.roles.some((r) => r.facilityId === patient.facility_id);
  const readerHere = clinicalReaderFacilityIds(snapshot.roles).includes(patient.facility_id);
  const header = (
    <PageHeader
      title="Faible poids et méthode kangourou"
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

  const [delivery, birthWeight, followups, events, hospitalizations, rules] = await Promise.all([
    supabase
      .from("deliveries")
      .select("gestational_age_weeks, gestational_age_days")
      .eq("patient_id", id)
      .maybeSingle(),
    supabase
      .from("measurements")
      .select("raw_value")
      .eq("patient_id", id)
      .eq("context", "birth")
      .eq("kind", "weight")
      .maybeSingle(),
    supabase
      .from("lbw_followups")
      .select(
        "id, kind, started_on, ended_on, end_reason, end_reason_details, notes, initial:measurements!lbw_followups_initial_measurement_id_fkey(raw_value, measured_at)",
      )
      .eq("patient_id", id)
      .order("started_on", { ascending: false }),
    supabase
      .from("lbw_followup_events")
      .select(
        "id, followup_id, occurred_at, category, kmc_status, kmc_daily_minutes, kmc_practitioner, kmc_practitioner_details, difficulties, advice_given, notes",
      )
      .eq("patient_id", id)
      .order("occurred_at", { ascending: true })
      .limit(500),
    supabase
      .from("hospitalizations")
      .select("id, hospital_name, admitted_at, discharged_at")
      .eq("patient_id", id)
      .order("admitted_at"),
    supabase
      .from("validation_rules")
      .select("id", { count: "exact", head: true })
      .eq("facility_id", patient.facility_id)
      .eq("is_active", true),
  ]);

  const ga = delivery.data
    ? { weeks: delivery.data.gestational_age_weeks, days: delivery.data.gestational_age_days }
    : null;
  const followupRows = followups.data ?? [];
  const eventRows = events.data ?? [];
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const nowLocal = now.toISOString().slice(0, 16);

  // Frise chronologique : naissance, hospitalisations, suivis et leurs étapes.
  const timeline: TimelineItem[] = [
    {
      key: "naissance",
      kind: "naissance",
      at: patient.birth_time ? `${patient.birth_date}T${patient.birth_time.slice(0, 5)}:00Z` : patient.birth_date,
      hasTime: Boolean(patient.birth_time),
      title: "Naissance",
      details: [
        `Terme : ${formatGestationalAge(ga?.weeks ?? null, ga?.days ?? null)}`,
        ...(birthWeight.data ? [`Poids de naissance : ${formatGrams(Number(birthWeight.data.raw_value))}`] : []),
      ],
    },
  ];
  for (const h of hospitalizations.data ?? []) {
    timeline.push({
      key: `h-${h.id}-in`,
      kind: "hospitalisation_entree",
      at: h.admitted_at,
      hasTime: true,
      title: "Entrée en hospitalisation",
      details: h.hospital_name ? [h.hospital_name] : [],
    });
    if (h.discharged_at) {
      timeline.push({
        key: `h-${h.id}-out`,
        kind: "hospitalisation_sortie",
        at: h.discharged_at,
        hasTime: true,
        title: "Sortie d'hospitalisation",
        details: [],
      });
    }
  }
  const kindOf = new Map(followupRows.map((f) => [f.id, LBW_FOLLOWUP_KIND_LABELS[f.kind]]));
  for (const f of followupRows) {
    timeline.push({
      key: `f-${f.id}-start`,
      kind: "suivi_debut",
      at: f.started_on,
      hasTime: false,
      title: `Début du suivi : ${LBW_FOLLOWUP_KIND_LABELS[f.kind].toLowerCase()}`,
      details: f.initial ? [`Poids initial : ${formatGrams(Number(f.initial.raw_value))}`] : [],
    });
    if (f.ended_on) {
      timeline.push({
        key: `f-${f.id}-end`,
        kind: "suivi_fin",
        at: f.ended_on,
        hasTime: false,
        title: `Arrêt du suivi : ${LBW_FOLLOWUP_KIND_LABELS[f.kind].toLowerCase()}`,
        details: [f.end_reason ? LBW_END_REASON_LABELS[f.end_reason] : "", f.end_reason_details ?? ""].filter(Boolean),
      });
    }
  }
  for (const e of eventRows) {
    timeline.push({
      key: `e-${e.id}`,
      kind: "suivi_evenement",
      at: e.occurred_at,
      hasTime: true,
      title: `${LBW_EVENT_CATEGORY_LABELS[e.category]} (${(kindOf.get(e.followup_id) ?? "suivi").toLowerCase()})`,
      details: [
        e.kmc_status ? `Méthode : ${KMC_STATUS_LABELS[e.kmc_status].toLowerCase()}` : "",
        e.kmc_daily_minutes !== null ? `Durée quotidienne estimée : ${formatDailyMinutes(e.kmc_daily_minutes)}` : "",
        e.kmc_practitioner
          ? `Pratiquée par : ${KMC_PRACTITIONER_LABELS[e.kmc_practitioner].toLowerCase()}${e.kmc_practitioner_details ? ` (${e.kmc_practitioner_details})` : ""}`
          : "",
        e.difficulties ? `${e.category === "probleme" ? "Problème" : "Difficultés"} : ${e.difficulties}` : "",
        e.advice_given ? `Conseils : ${e.advice_given}` : "",
        e.notes ? `Observations : ${e.notes}` : "",
      ].filter(Boolean),
    });
  }
  const sortedTimeline = sortTimeline(timeline);

  return (
    <>
      {header}
      {!canWrite ? (
        <p className="text-muted-foreground mb-4 text-sm">
          Consultation seule : la saisie est réservée au médecin et à la sage-femme ou l&apos;infirmier.
        </p>
      ) : null}

      <div className="grid gap-6">
        {followupRows.length === 0 ? (
          <Section title="Suivis">
            <p className="text-muted-foreground text-sm">Aucun suivi enregistré pour ce dossier.</p>
          </Section>
        ) : null}

        {followupRows.map((f) => {
          const age = ageAtDate(patient.birth_date, f.started_on, ga);
          const followupEvents = eventRows.filter((e) => e.followup_id === f.id);
          const lastKmc = [...followupEvents].reverse().find((e) => e.kmc_status !== null);
          return (
            <Section
              key={f.id}
              title={LBW_FOLLOWUP_KIND_LABELS[f.kind]}
              description={
                f.ended_on
                  ? `Du ${formatDate(f.started_on)} au ${formatDate(f.ended_on)}`
                  : `En cours depuis le ${formatDate(f.started_on)}`
              }
            >
              <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                <Item label="Âge au début du suivi">
                  {formatAgeDays(age.chronologicalDays)}
                  {age.correctedDays !== null ? ` · âge corrigé : ${formatAgeDays(age.correctedDays)}` : ""}
                </Item>
                <Item label="Poids initial">
                  {f.initial
                    ? `${formatGrams(Number(f.initial.raw_value))} (pesée du ${formatDateTime(f.initial.measured_at)})`
                    : "Non renseigné"}
                </Item>
                {lastKmc ? (
                  <Item label="Dernière observation kangourou">
                    {KMC_STATUS_LABELS[lastKmc.kmc_status!]}
                    {lastKmc.kmc_daily_minutes !== null
                      ? ` · ${formatDailyMinutes(lastKmc.kmc_daily_minutes)} par jour`
                      : ""}
                    {` · ${formatDateTime(lastKmc.occurred_at)}`}
                  </Item>
                ) : null}
                {f.ended_on && f.end_reason ? (
                  <Item label="Motif d'arrêt">
                    {LBW_END_REASON_LABELS[f.end_reason]}
                    {f.end_reason_details ? ` · ${f.end_reason_details}` : ""}
                  </Item>
                ) : null}
                {f.notes ? <Item label="Observations">{f.notes}</Item> : null}
              </dl>
              {age.correctedDays !== null ? (
                <p className="text-muted-foreground mt-2 text-xs">
                  Âge corrigé calculé avec un terme de référence de 40 semaines d&apos;aménorrhée.
                </p>
              ) : null}

              {canWrite && !f.ended_on ? (
                <div className="mt-6 grid gap-4">
                  <details className="rounded-md border p-4" open={followupEvents.length === 0}>
                    <summary className="cursor-pointer font-medium">Ajouter une étape</summary>
                    <div className="mt-4">
                      <FollowupEventForm
                        key={`etape-${followupEvents.length}`}
                        patientId={id}
                        readOnly={false}
                        followupId={f.id}
                        defaultCategory={f.kind === "methode_kangourou" ? "observation_kangourou" : "autre"}
                        minLocal={`${f.started_on}T00:00`}
                        nowLocal={nowLocal}
                      />
                    </div>
                  </details>
                  <details className="rounded-md border p-4">
                    <summary className="cursor-pointer font-medium">Arrêter ce suivi</summary>
                    <p className="text-muted-foreground mt-3 text-sm">
                      L&apos;arrêt est conservé dans l&apos;historique ; aucune donnée du suivi n&apos;est supprimée.
                    </p>
                    <div className="mt-4">
                      <EndFollowupForm
                        patientId={id}
                        readOnly={false}
                        followupId={f.id}
                        startedOn={f.started_on}
                        today={today}
                      />
                    </div>
                  </details>
                </div>
              ) : null}
            </Section>
          );
        })}

        {canWrite ? (
          <Section title="Ouvrir un suivi" description="Un seul suivi en cours par type.">
            <StartFollowupForm
              key={`ouverture-${followupRows.length}`}
              patientId={id}
              readOnly={false}
              today={today}
              nowLocal={nowLocal}
              birthDate={patient.birth_date}
              hasActiveRules={(rules.count ?? 0) > 0}
            />
          </Section>
        ) : null}

        <Section title="Frise chronologique" description="Toutes les étapes, de la naissance à aujourd'hui.">
          <ol className="border-muted relative ml-2 grid gap-5 border-l-2 pl-5">
            {sortedTimeline.map((item) => (
              <li key={item.key} className="relative">
                <span
                  aria-hidden
                  className="bg-primary ring-background absolute top-1.5 -left-[27px] size-3 rounded-full ring-4"
                />
                <p className="text-muted-foreground text-sm">
                  <time dateTime={item.at}>
                    {item.hasTime ? formatDateTime(item.at) : formatDate(item.at.slice(0, 10))}
                  </time>
                </p>
                <p className="font-medium">{item.title}</p>
                {item.details.length > 0 ? (
                  <ul className="text-sm">
                    {item.details.map((d, i) => (
                      <li key={i}>{d}</li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ol>
        </Section>
      </div>
    </>
  );
}

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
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
