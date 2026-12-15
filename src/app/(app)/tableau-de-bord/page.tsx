import type { Metadata } from "next";
import { Activity, Baby, BedDouble, CalendarClock, CalendarX, TriangleAlert } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireStaff } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Tableau de bord" };

const INDICATORS = [
  { label: "Patients suivis", icon: Baby },
  { label: "Faible poids de naissance", icon: Activity },
  { label: "Hospitalisés", icon: BedDouble },
  { label: "Rendez-vous du jour", icon: CalendarClock },
  { label: "Rendez-vous manqués", icon: CalendarX },
  { label: "Alertes à traiter", icon: TriangleAlert },
] as const;

export default async function DashboardPage() {
  await requireStaff();
  return (
    <>
      <PageHeader
        title="Tableau de bord"
        description="Les indicateurs s'afficheront une fois la base de données connectée (phase 3)."
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {INDICATORS.map(({ label, icon: Icon }) => (
          <Card key={label}>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-sm font-medium">{label}</CardTitle>
              <Icon className="text-muted-foreground size-4" aria-hidden="true" />
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold" aria-label={`${label} : non disponible`}>
                —
              </p>
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}
