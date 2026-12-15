import type { Metadata } from "next";
import { CalendarDays } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { requireStaff } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Rendez-vous" };

export default async function AppointmentsPage() {
  await requireStaff();
  return (
    <>
      <PageHeader title="Rendez-vous" description="Agenda jour, semaine, mois et liste (phase 9)." />
      <EmptyState icon={CalendarDays} title="Aucun rendez-vous à afficher" />
    </>
  );
}
