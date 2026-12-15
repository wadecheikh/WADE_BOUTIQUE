import type { Metadata } from "next";
import { FilePlus2 } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { requireStaff } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Nouveau patient" };

const STEPS = [
  "A. Identité de l'enfant",
  "B. Mère ou responsable",
  "C. Traitement anténatal",
  "D. Accouchement",
  "E. Mensurations à la naissance",
  "F. Signes de danger",
  "G. Hospitalisation",
] as const;

export default async function NewPatientPage() {
  await requireStaff();
  return (
    <>
      <PageHeader
        title="Nouveau patient"
        description="Formulaire en plusieurs étapes avec brouillon (phases 5 et 6)."
      />
      <ol className="mb-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((step) => (
          <li key={step} className="text-muted-foreground rounded-md border px-3 py-2 text-sm">
            {step}
          </li>
        ))}
      </ol>
      <EmptyState icon={FilePlus2} title="Formulaire en préparation" />
    </>
  );
}
