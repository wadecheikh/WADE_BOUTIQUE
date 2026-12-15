import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Users } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { PatientSearch, PatientTable } from "@/features/patients/components/patient-search";
import { identityWriterFacilityIds } from "@/lib/auth/access";
import { requireStaff } from "@/lib/auth/session";
import { errorCode, logger } from "@/lib/security/logger";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Patients" };

const RECENT_LIMIT = 20;

export default async function PatientsPage() {
  const snapshot = await requireStaff();
  const canCreate = identityWriterFacilityIds(snapshot.roles).length > 0;

  // Derniers dossiers créés, sous RLS : seuls ceux que l'utilisateur peut lire.
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("patients")
    .select("id, patient_number, last_name, first_name, sex, birth_date, status, archived_at")
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(RECENT_LIMIT);
  if (error) logger.warn({ event: "patients.recent_failed", userId: snapshot.userId, errorCode: errorCode(error) });
  const recent = (data ?? []).map((row) => ({
    id: row.id,
    patientNumber: row.patient_number,
    lastName: row.last_name,
    firstName: row.first_name,
    sex: row.sex,
    birthDate: row.birth_date,
    status: row.status,
    archived: row.archived_at !== null,
  }));

  return (
    <>
      <PageHeader
        title="Registre des patients"
        description="Recherche par nom ou numéro de dossier."
        actions={
          canCreate ? (
            <Button asChild>
              <Link href="/patients/nouveau">
                <Plus className="size-4" aria-hidden="true" />
                Nouveau patient
              </Link>
            </Button>
          ) : undefined
        }
      />
      <div className="grid gap-10">
        <PatientSearch />
        <section aria-labelledby="derniers-dossiers" className="grid gap-3">
          <h2 id="derniers-dossiers" className="text-lg font-semibold">
            Derniers dossiers créés
          </h2>
          {recent.length > 0 ? (
            <PatientTable patients={recent} />
          ) : (
            <EmptyState
              icon={Users}
              title="Aucun dossier pour le moment"
              description={canCreate ? "Créez le premier dossier avec « Nouveau patient »." : undefined}
            />
          )}
        </section>
      </div>
    </>
  );
}
