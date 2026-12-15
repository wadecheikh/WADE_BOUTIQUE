import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Users } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { requireStaff } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Patients" };

export default async function PatientsPage() {
  await requireStaff();
  return (
    <>
      <PageHeader
        title="Registre des patients"
        description="Recherche, filtres et liste des dossiers (phase 5)."
        actions={
          <Button asChild>
            <Link href="/patients/nouveau">
              <Plus className="size-4" aria-hidden="true" />
              Nouveau patient
            </Link>
          </Button>
        }
      />
      <EmptyState
        icon={Users}
        title="Aucun dossier pour le moment"
        description="Le registre sera relié à la base de données lors des prochaines phases."
      />
    </>
  );
}
