import type { Metadata } from "next";
import { Settings } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = { title: "Administration" };

export default function AdministrationPage() {
  return (
    <>
      <PageHeader
        title="Administration"
        description="Établissements, utilisateurs, paramètres, référentiels, notifications, gouvernance et audit."
      />
      <EmptyState
        icon={Settings}
        title="Espace réservé aux administrateurs"
        description="Accès soumis à l'authentification forte (phase 4)."
      />
    </>
  );
}
