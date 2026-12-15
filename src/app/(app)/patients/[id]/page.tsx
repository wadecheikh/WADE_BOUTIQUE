import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatAge, formatDate, RELATIONSHIP_LABELS, SEX_LABELS, STATUS_LABELS } from "@/features/patients/labels";
import { formatPhone } from "@/features/patients/phone";
import { todayIso } from "@/features/patients/schemas";
import { requireStaff } from "@/lib/auth/session";
import { errorCode, logger } from "@/lib/security/logger";
import { maskEmail, maskPhone } from "@/lib/security/mask";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Aucun nom dans le titre de l'onglet (historique, captures d'écran).
export const metadata: Metadata = { title: "Dossier patient" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function PatientRecordPage({ params }: { params: Promise<{ id: string }> }) {
  const snapshot = await requireStaff();
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const supabase = await createSupabaseServerClient();

  // Journalisation AVANT toute lecture : si elle échoue, rien n'est affiché.
  // La fonction répond de la même façon pour un dossier absent ou interdit.
  const { error: logError } = await supabase.rpc("log_access", { p_patient_id: id, p_action: "read_record" });
  if (logError) {
    const code = errorCode(logError);
    if (code === "42501") notFound();
    logger.error({ event: "patients.read_log_failed", userId: snapshot.userId, errorCode: code });
    throw new Error("Journalisation de la consultation impossible : dossier non affiché.");
  }

  const [patientResult, guardiansResult, noticesResult] = await Promise.all([
    supabase
      .from("patients")
      .select(
        "id, patient_number, last_name, first_name, sex, birth_date, birth_time, birth_place, status, archived_at, created_at, facilities(name)",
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
              <h2>Identité</h2>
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
              <h2>Responsables</h2>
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

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>
              <h2>Notice d&apos;information</h2>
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
    <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[11rem_1fr]">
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
