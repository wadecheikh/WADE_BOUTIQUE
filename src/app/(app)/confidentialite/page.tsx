import type { Metadata } from "next";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { PageHeader } from "@/components/layout/page-header";
import { requireStaff } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Confidentialité" };

/**
 * Page d'information. Son contenu définitif dépend des documents approuvés
 * (écran Gouvernance, phase 11b). Elle ne contient aucune affirmation juridique.
 */
export default async function PrivacyPage() {
  await requireStaff();
  return (
    <>
      <PageHeader title="Confidentialité et protection des données" />
      <Alert className="mb-6">
        <AlertTitle>Texte provisoire</AlertTitle>
        <AlertDescription>
          La politique de confidentialité de l&apos;établissement sera publiée ici après sa validation par les personnes
          compétentes.
        </AlertDescription>
      </Alert>
      <section className="max-w-prose space-y-3 text-sm leading-relaxed">
        <h2 className="text-base font-semibold">Principes appliqués par l&apos;application</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Chaque professionnel n&apos;accède qu&apos;aux dossiers de son établissement, selon son rôle.</li>
          <li>Les consultations et modifications importantes de dossiers sont journalisées.</li>
          <li>Les messages de rappel ne contiennent aucune information médicale.</li>
          <li>Aucun dossier médical n&apos;est supprimé physiquement : il est archivé.</li>
        </ul>
      </section>
    </>
  );
}
