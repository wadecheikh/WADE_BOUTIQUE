import type { Metadata } from "next";
import Link from "next/link";
import {
  Activity,
  Baby,
  CalendarHeart,
  FileText,
  HeartHandshake,
  IdCard,
  Ruler,
  Stethoscope,
  UsersRound,
} from "lucide-react";
import { SectionTitle } from "@/components/decor/section-title";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatAge, formatDate, RELATIONSHIP_LABELS, SEX_LABELS, STATUS_LABELS } from "@/features/patients/labels";
import { formatPhone } from "@/features/patients/phone";
import { classifyBirthWeight, CLASSIFICATION_NOTICE } from "@/features/clinical/birth-weight";
import { formatGestationalAge, LBW_FOLLOWUP_KIND_LABELS } from "@/features/clinical/labels";
import { logRecordAccess } from "@/features/patients/record-access";
import { todayIso } from "@/features/patients/schemas";
import { formatLongDay } from "@/features/appointments/model";
import {
  appointmentReaderFacilityIds,
  clinicalReaderFacilityIds,
  clinicalWriterFacilityIds,
  physicianFacilityIds,
  schedulingFacilityIds,
} from "@/lib/auth/access";
import { PatientStatusForm } from "@/features/patients/components/patient-status-form";
import { statusChoices } from "@/features/patients/status";
import { safeTimeZone, zonedParts } from "@/lib/time/zone";
import { requireStaff } from "@/lib/auth/session";
import { maskEmail, maskPhone } from "@/lib/security/mask";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Aucun nom dans le titre de l'onglet (historique, captures d'écran).
export const metadata: Metadata = { title: "Dossier patient" };

export default async function PatientRecordPage({ params }: { params: Promise<{ id: string }> }) {
  const snapshot = await requireStaff();
  const { id } = await params;

  const supabase = await createSupabaseServerClient();
  // Journalisation AVANT toute lecture ; même réponse pour un dossier absent ou interdit.
  await logRecordAccess(supabase, id, snapshot.userId);

  const [patientResult, guardiansResult, noticesResult] = await Promise.all([
    supabase
      .from("patients")
      .select(
        "id, facility_id, patient_number, last_name, first_name, sex, birth_date, birth_time, birth_place, status, archived_at, created_at, facilities(name, timezone)",
      )
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("guardians")
      .select(
        "id, relationship, relationship_detail, last_name, first_name, phone_e164, phone_secondary_e164, email, address, is_primary",
      )
      .eq("patient_id", id)
      .is("archived_at", null)
      .order("is_primary", { ascending: false }),
    supabase
      .from("patient_information_records")
      .select("id, delivered_on, governance_documents(title, version)")
      .eq("patient_id", id)
      .order("delivered_on", { ascending: false }),
  ]);
  const patient = patientResult.data;
  if (!patient) notFound();
  const guardians = guardiansResult.data ?? [];
  const notices = noticesResult.data ?? [];
  const today = todayIso();

  // Résumé de naissance : lu sous RLS (soignants, lecture seule, accès accordé) ;
  // un agent de saisie de l'établissement n'y a pas accès et ne voit pas la carte.
  const memberHere = snapshot.roles.some((r) => r.facilityId === patient.facility_id);
  const showClinical = !memberHere || clinicalReaderFacilityIds(snapshot.roles).includes(patient.facility_id);
  const birth = showClinical ? await loadBirthSummary(supabase, id, patient.facility_id) : null;

  // Statut de suivi : historique lu sous RLS (lecteurs cliniques) ; changement par les soignants.
  const canChangeStatus =
    clinicalWriterFacilityIds(snapshot.roles).includes(patient.facility_id) && !patient.archived_at;
  const isPhysician = physicianFacilityIds(snapshot.roles).includes(patient.facility_id);
  const [{ data: statusHistory }, { data: clinicians }] = showClinical
    ? await Promise.all([
        supabase
          .from("patient_outcomes")
          .select("id, previous_status, new_status, occurred_on, notes, created_at, created_by")
          .eq("patient_id", id)
          .not("new_status", "is", null)
          .order("created_at", { ascending: false })
          .limit(20),
        supabase.rpc("list_facility_clinicians", { p_facility_id: patient.facility_id }),
      ])
    : [{ data: null }, { data: null }];
  const authorName = new Map((clinicians ?? []).map((c) => [c.id, c.display_name]));

  // Prochain rendez-vous (lecteurs de l'agenda), à l'heure de l'établissement.
  const canReadAppointments = appointmentReaderFacilityIds(snapshot.roles).includes(patient.facility_id);
  const canSchedule = schedulingFacilityIds(snapshot.roles).includes(patient.facility_id);
  const { data: upcoming } = canReadAppointments
    ? await supabase
        .from("appointments")
        .select("start_at")
        .eq("patient_id", id)
        .in("status", ["planifie", "confirme"])
        .gte("start_at", new Date().toISOString())
        .order("start_at")
        .limit(1)
        .maybeSingle()
    : { data: null };
  const facilityTz = safeTimeZone(patient.facilities?.timezone);
  const nextAppointment = upcoming ? zonedParts(upcoming.start_at, facilityTz) : null;

  return (
    <>
      <PageHeader
        title={`${patient.last_name.toUpperCase()} ${patient.first_name ?? ""}`.trim()}
        description={`Dossier ${patient.patient_number}`}
        actions={
          <span className="flex flex-wrap gap-2">
            <Badge variant="secondary">{STATUS_LABELS[patient.status]}</Badge>
            {patient.archived_at ? <Badge variant="outline">Archivé</Badge> : null}
          </span>
        }
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>
              <SectionTitle icon={IdCard} tone="sky">
                Identité
              </SectionTitle>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Details
              rows={[
                ["Établissement", patient.facilities?.name ?? "—"],
                ["Sexe", SEX_LABELS[patient.sex]],
                ["Date de naissance", formatDate(patient.birth_date)],
                ["Âge (chronologique)", formatAge(patient.birth_date, today)],
                ["Heure de naissance", patient.birth_time?.slice(0, 5) ?? "—"],
                ["Lieu de naissance", patient.birth_place ?? "—"],
                ["Dossier créé le", formatDate(patient.created_at)],
              ]}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>
              <SectionTitle icon={UsersRound} tone="mint">
                Responsables
              </SectionTitle>
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-6">
            {guardians.length === 0 ? (
              <p className="text-muted-foreground text-sm">Aucun responsable enregistré.</p>
            ) : null}
            {guardians.map((g) => (
              <div key={g.id} className="grid gap-2">
                <p className="font-medium">
                  {RELATIONSHIP_LABELS[g.relationship]}
                  {g.relationship_detail ? ` (${g.relationship_detail})` : ""}
                  {g.is_primary ? " · principal" : ""}
                </p>
                <Details
                  rows={[
                    ["Nom", `${g.last_name.toUpperCase()} ${g.first_name ?? ""}`.trim()],
                    ["Téléphone", <Masked key="p" masked={maskPhone(g.phone_e164)} full={formatPhone(g.phone_e164)} />],
                    [
                      "Second téléphone",
                      <Masked
                        key="p2"
                        masked={maskPhone(g.phone_secondary_e164)}
                        full={formatPhone(g.phone_secondary_e164)}
                      />,
                    ],
                    ["E-mail", <Masked key="e" masked={maskEmail(g.email)} full={g.email ?? ""} />],
                    ["Adresse", g.address ?? "—"],
                  ]}
                />
              </div>
            ))}
          </CardContent>
        </Card>

        {showClinical ? (
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>
                <SectionTitle icon={Baby} tone="peach">
                  Naissance
                </SectionTitle>
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3">
              <Details
                rows={[
                  ["Terme", formatGestationalAge(birth?.gaWeeks ?? null, birth?.gaDays ?? null)],
                  [
                    "Poids de naissance",
                    birth?.weightG ? `${new Intl.NumberFormat("fr-FR").format(birth.weightG)} g` : "—",
                  ],
                  [
                    "Catégorie de poids",
                    birth?.classification ? `${birth.classification.label} (${birth.classification.rule})` : "—",
                  ],
                ]}
              />
              {birth?.classification ? <p className="text-muted-foreground text-xs">{CLASSIFICATION_NOTICE}</p> : null}
              <Link
                href={`/patients/${id}/naissance`}
                className="text-primary text-sm underline underline-offset-4 hover:no-underline"
              >
                Traitement anténatal, accouchement, mensurations, signes de danger et hospitalisation
              </Link>
            </CardContent>
          </Card>
        ) : null}

        {showClinical ? (
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>
                <SectionTitle icon={HeartHandshake} tone="peach">
                  Faible poids et méthode kangourou
                </SectionTitle>
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3">
              <p className="text-sm">
                {birth && birth.openFollowups.length > 0
                  ? `Suivi en cours : ${birth.openFollowups.join(", ").toLowerCase()}.`
                  : "Aucun suivi en cours."}
              </p>
              <Link
                href={`/patients/${id}/kangourou`}
                className="text-primary text-sm underline underline-offset-4 hover:no-underline"
              >
                Suivis, observations de la méthode kangourou et frise chronologique
              </Link>
            </CardContent>
          </Card>
        ) : null}

        {showClinical ? (
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>
                <SectionTitle icon={Stethoscope} tone="sky">
                  Consultations
                </SectionTitle>
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3">
              <p className="text-sm">
                {birth?.lastConsultation
                  ? `Dernière consultation le ${formatDate(birth.lastConsultation.consulted_at.slice(0, 10))}${
                      birth.lastConsultation.next_appointment_on
                        ? ` · prochain rendez-vous indiqué : ${formatDate(birth.lastConsultation.next_appointment_on)}`
                        : ""
                    }.`
                  : "Aucune consultation enregistrée."}
              </p>
              <Link
                href={`/patients/${id}/consultations`}
                className="text-primary text-sm underline underline-offset-4 hover:no-underline"
              >
                Tableau, frise et fiches des consultations
              </Link>
            </CardContent>
          </Card>
        ) : null}

        {showClinical ? (
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>
                <SectionTitle icon={Ruler} tone="mint">
                  Croissance
                </SectionTitle>
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3">
              <p className="text-sm">
                Courbes de poids, taille, périmètre crânien, IMC, poids pour la taille et périmètre brachial, avec la
                référence utilisée et sa version.
              </p>
              <Link
                href={`/patients/${id}/croissance`}
                className="text-primary text-sm underline underline-offset-4 hover:no-underline"
              >
                Courbes de croissance
              </Link>
            </CardContent>
          </Card>
        ) : null}

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>
              <SectionTitle icon={CalendarHeart} tone="lavender">
                Rendez-vous
              </SectionTitle>
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            <p className="text-sm">
              {nextAppointment
                ? `Prochain rendez-vous : ${formatLongDay(nextAppointment.date)} à ${nextAppointment.time}.`
                : canReadAppointments
                  ? "Aucun rendez-vous à venir."
                  : "Consentement aux rappels des responsables."}
            </p>
            <span className="flex flex-wrap gap-4">
              <Link
                href={`/patients/${id}/rendez-vous`}
                className="text-primary text-sm underline underline-offset-4 hover:no-underline"
              >
                {canReadAppointments ? "Rendez-vous et consentement aux rappels" : "Consentement aux rappels"}
              </Link>
              {canSchedule && !patient.archived_at ? (
                <Link
                  href={`/rendez-vous/nouveau?patient=${id}`}
                  className="text-primary text-sm underline underline-offset-4 hover:no-underline"
                >
                  Nouveau rendez-vous
                </Link>
              ) : null}
            </span>
          </CardContent>
        </Card>

        {showClinical ? (
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>
                <SectionTitle icon={Activity} tone="sun">
                  Statut du suivi
                </SectionTitle>
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              <p className="text-sm">
                Statut actuel : <Badge variant="secondary">{STATUS_LABELS[patient.status]}</Badge>
              </p>
              {statusHistory && statusHistory.length > 0 ? (
                <ul className="grid gap-2 text-sm">
                  {statusHistory.map((h) => (
                    <li key={h.id} className="border-l-2 pl-3">
                      <span className="font-medium">
                        {h.previous_status ? STATUS_LABELS[h.previous_status] : "—"} →{" "}
                        {h.new_status ? STATUS_LABELS[h.new_status] : "—"}
                      </span>{" "}
                      le {formatDate(h.occurred_on)}
                      {h.created_by && authorName.has(h.created_by) ? ` · par ${authorName.get(h.created_by)}` : ""}
                      {h.notes ? <span className="text-muted-foreground block">Motif : {h.notes}</span> : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground text-sm">Aucun changement de statut enregistré.</p>
              )}
              {canChangeStatus ? (
                <details>
                  <summary className="text-primary cursor-pointer text-sm underline underline-offset-4">
                    Changer le statut
                  </summary>
                  <div className="mt-4">
                    <PatientStatusForm
                      patientId={id}
                      choices={statusChoices(patient.status, isPhysician)}
                      birthDate={patient.birth_date}
                      today={today}
                    />
                  </div>
                </details>
              ) : null}
            </CardContent>
          </Card>
        ) : null}

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>
              <SectionTitle icon={FileText} tone="lavender">
                Notice d&apos;information
              </SectionTitle>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {notices.length === 0 ? (
              <p className="text-sm">Aucune remise de notice enregistrée pour ce dossier.</p>
            ) : (
              <ul className="grid gap-1 text-sm">
                {notices.map((n) => (
                  <li key={n.id}>
                    {n.governance_documents
                      ? `${n.governance_documents.title}, version ${n.governance_documents.version}`
                      : "Notice d'un autre établissement"}{" "}
                    — remise le {formatDate(n.delivered_on)}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
      <p className="text-muted-foreground mt-6 text-xs">
        Cette consultation est enregistrée dans le journal d&apos;audit.
      </p>
    </>
  );
}

function Details({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[minmax(0,8.5rem)_1fr] gap-x-4 gap-y-2 text-sm sm:grid-cols-[11rem_1fr] sm:gap-x-6">
      {rows.map(([term, value]) => (
        <div key={term} className="contents">
          <dt className="text-muted-foreground">{term}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Coordonnée masquée par défaut (regards indiscrets), affichée sur demande. */
function Masked({ masked, full }: { masked: string; full: string }) {
  if (!full) return <>—</>;
  return (
    <details>
      <summary className="cursor-pointer">
        <span className="font-mono">{masked}</span> <span className="text-primary text-xs underline">Afficher</span>
      </summary>
      <span className="font-mono">{full}</span>
    </details>
  );
}

async function loadBirthSummary(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  patientId: string,
  facilityId: string,
) {
  const [delivery, weight, settings, followups, lastConsultation] = await Promise.all([
    supabase
      .from("deliveries")
      .select("gestational_age_weeks, gestational_age_days")
      .eq("patient_id", patientId)
      .maybeSingle(),
    supabase
      .from("measurements")
      .select("raw_value")
      .eq("patient_id", patientId)
      .eq("context", "birth")
      .eq("kind", "weight")
      .maybeSingle(),
    supabase
      .from("facility_settings")
      .select("lbw_threshold_g, vlbw_threshold_g, elbw_threshold_g")
      .eq("facility_id", facilityId)
      .maybeSingle(),
    supabase.from("lbw_followups").select("kind").eq("patient_id", patientId).is("ended_on", null),
    supabase
      .from("consultations")
      .select("consulted_at, next_appointment_on")
      .eq("patient_id", patientId)
      .is("archived_at", null)
      .order("consulted_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const weightG = weight.data ? Number(weight.data.raw_value) : null;
  return {
    gaWeeks: delivery.data?.gestational_age_weeks ?? null,
    gaDays: delivery.data?.gestational_age_days ?? null,
    weightG,
    lastConsultation: lastConsultation.data,
    openFollowups: (followups.data ?? []).map((f) => LBW_FOLLOWUP_KIND_LABELS[f.kind]),
    classification:
      weightG !== null && settings.data
        ? classifyBirthWeight(weightG, {
            lbwG: settings.data.lbw_threshold_g,
            vlbwG: settings.data.vlbw_threshold_g,
            elbwG: settings.data.elbw_threshold_g,
          })
        : null,
  };
}
