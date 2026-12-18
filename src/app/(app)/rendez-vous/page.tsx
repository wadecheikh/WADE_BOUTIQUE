import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { FacilityClock } from "@/components/layout/facility-clock";
import { PageHeader } from "@/components/layout/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DayView, ListView, MonthView, WeekView } from "@/features/appointments/components/agenda-views";
import { loadAgenda, loadFacility, loadSchedulingOptions } from "@/features/appointments/data";
import {
  agendaHref,
  agendaRange,
  groupByDay,
  parseAgendaQuery,
  periodTitle,
  shiftDate,
  STATUS_LABELS,
  VIEW_LABELS,
  type AgendaView,
} from "@/features/appointments/model";
import { selectClass } from "@/components/forms/field-classes";
import { appointmentReaderFacilityIds, schedulingFacilityIds } from "@/lib/auth/access";
import { requireStaff } from "@/lib/auth/session";
import { errorCode, logger } from "@/lib/security/logger";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { zonedParts } from "@/lib/time/zone";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Rendez-vous" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AppointmentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const snapshot = await requireStaff();
  const params = await searchParams;
  const readable = appointmentReaderFacilityIds(snapshot.roles);
  if (readable.length === 0) {
    return (
      <>
        <PageHeader title="Rendez-vous" />
        <Alert>
          <AlertDescription>
            L&apos;agenda est réservé aux soignants, aux comptes en lecture et aux personnes autorisées à planifier.
          </AlertDescription>
        </Alert>
      </>
    );
  }

  const requested = typeof params.etablissement === "string" ? params.etablissement : "";
  const facilityId = UUID.test(requested) && readable.includes(requested) ? requested : readable[0]!;
  const supabase = await createSupabaseServerClient();
  const facility = await loadFacility(supabase, facilityId);
  if (!facility) {
    return <EmptyState icon={CalendarDays} title="Établissement introuvable" />;
  }
  const tz = facility.timezone;
  const today = zonedParts(new Date(), tz).date;
  const query = parseAgendaQuery(params, today);
  const range = agendaRange(query.view, query.date, tz);
  const canSchedule = schedulingFacilityIds(snapshot.roles).includes(facilityId);

  let agenda: Awaited<ReturnType<typeof loadAgenda>>;
  const [options, facilityNames] = await Promise.all([
    loadSchedulingOptions(supabase, facilityId),
    readable.length > 1
      ? supabase.from("facilities").select("id, name").in("id", readable).order("name")
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
  ]);
  try {
    agenda = await loadAgenda(supabase, facilityId, query, range, tz);
  } catch (error) {
    logger.error({ event: "appointments.agenda_failed", userId: snapshot.userId, errorCode: errorCode(error) });
    throw new Error("Agenda indisponible.");
  }
  logger.info({ event: "appointments.agenda_viewed", userId: snapshot.userId, facilityId, count: agenda.items.length });

  const withFacility = (href: string) => (readable.length > 1 ? `${href}&etablissement=${facilityId}` : href);
  const byDay = groupByDay(agenda.items, range.days);

  return (
    <>
      <PageHeader
        title="Rendez-vous"
        description={
          <>
            {facility.name} · <FacilityClock timeZone={tz} initial={new Date().toISOString()} />
          </>
        }
        actions={
          canSchedule ? (
            <Link href="/patients" className="text-primary text-sm underline underline-offset-4 hover:no-underline">
              Nouveau rendez-vous depuis un dossier
            </Link>
          ) : null
        }
      />

      <Card className="mb-6">
        <CardContent className="grid gap-4">
          <nav aria-label="Vues de l'agenda" className="flex flex-wrap gap-2">
            {(Object.keys(VIEW_LABELS) as AgendaView[]).map((view) => (
              <Button key={view} asChild variant={view === query.view ? "default" : "outline"} size="sm">
                <Link
                  href={withFacility(agendaHref(query, { view }))}
                  aria-current={view === query.view ? "page" : undefined}
                >
                  {VIEW_LABELS[view]}
                </Link>
              </Button>
            ))}
          </nav>
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={withFacility(agendaHref(query, { date: shiftDate(query.view, query.date, -1) }))}>
                Précédent
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href={withFacility(agendaHref(query, { date: today }))}>Aujourd&apos;hui</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href={withFacility(agendaHref(query, { date: shiftDate(query.view, query.date, 1) }))}>
                Suivant
              </Link>
            </Button>
            <h2 className="ml-1 text-base font-medium first-letter:uppercase" aria-live="polite">
              {periodTitle(query.view, range, query.date)}
            </h2>
          </div>

          <form method="get" action="/rendez-vous" className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <input type="hidden" name="vue" value={query.view} />
            {readable.length > 1 ? (
              <FilterSelect
                name="etablissement"
                label="Établissement"
                value={facilityId}
                options={(facilityNames.data ?? []).map((f) => ({ id: f.id, label: f.name }))}
                allLabel={null}
              />
            ) : null}
            <label className="grid min-w-0 gap-1 text-sm">
              Date
              <input type="date" name="date" defaultValue={query.date} className={cn(selectClass, "min-w-0")} />
            </label>
            <FilterSelect
              name="professionnel"
              label="Professionnel"
              value={query.professionalId}
              options={options.professionals}
            />
            <FilterSelect name="service" label="Service" value={query.serviceId} options={options.services} />
            <FilterSelect
              name="statut"
              label="Statut"
              value={query.status}
              options={Object.entries(STATUS_LABELS).map(([id, label]) => ({ id, label }))}
            />
            <Button type="submit" variant="outline" className="col-span-2 h-11 self-end lg:col-span-1">
              Filtrer
            </Button>
          </form>
        </CardContent>
      </Card>

      {agenda.truncated ? (
        <Alert className="mb-4">
          <AlertDescription>Affichage limité aux 1 000 premiers rendez-vous : affinez les filtres.</AlertDescription>
        </Alert>
      ) : null}

      <section aria-label="Rendez-vous de la période">
        {query.view === "jour" ? (
          <DayView day={query.date} items={byDay.get(query.date) ?? []} />
        ) : query.view === "semaine" ? (
          <WeekView byDay={byDay} today={today} />
        ) : query.view === "mois" ? (
          <MonthView
            byDay={byDay}
            month={query.date}
            today={today}
            dayHref={(day) => withFacility(agendaHref(query, { view: "jour", date: day }))}
          />
        ) : (
          <ListView items={agenda.items} />
        )}
      </section>
      <p className="text-muted-foreground mt-6 text-xs">
        Les listes n&apos;affichent que le nom, l&apos;initiale du prénom et le numéro de dossier. Le motif reste dans
        la fiche du rendez-vous.
      </p>
    </>
  );
}

function FilterSelect({
  name,
  label,
  value,
  options,
  allLabel = "Tous",
}: {
  name: string;
  label: string;
  value: string | null;
  options: { id: string; label: string }[];
  allLabel?: string | null;
}) {
  return (
    <label className={cn("grid min-w-0 gap-1 text-sm")}>
      {label}
      <select name={name} defaultValue={value ?? ""} className={selectClass}>
        {allLabel ? <option value="">{allLabel}</option> : null}
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
