import type { Metadata } from "next";
import { Activity, Baby, BedDouble, CalendarClock, CalendarX, TriangleAlert } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireStaff } from "@/lib/auth/session";
import { IconBubble, type Tone } from "@/components/decor/section-title";

export const metadata: Metadata = { title: "Tableau de bord" };

const INDICATORS = [
  { label: "Patients suivis", icon: Baby, tone: "sky" },
  { label: "Faible poids de naissance", icon: Activity, tone: "peach" },
  { label: "Hospitalisés", icon: BedDouble, tone: "lavender" },
  { label: "Rendez-vous du jour", icon: CalendarClock, tone: "mint" },
  { label: "Rendez-vous manqués", icon: CalendarX, tone: "sun" },
  { label: "Alertes à traiter", icon: TriangleAlert, tone: "peach" },
] as const satisfies readonly { label: string; icon: unknown; tone: Tone }[];

export default async function DashboardPage() {
  await requireStaff();
  return (
    <>
      <PageHeader
        title="Tableau de bord"
        description="Les indicateurs s'afficheront une fois la base de données connectée (phase 3)."
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {INDICATORS.map(({ label, icon, tone }) => (
          <Card key={label}>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-sm font-medium">{label}</CardTitle>
              <IconBubble icon={icon} tone={tone} />
            </CardHeader>
            <CardContent>
              <p className="font-heading text-3xl font-extrabold" aria-label={`${label} : non disponible`}>
                —
              </p>
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}
