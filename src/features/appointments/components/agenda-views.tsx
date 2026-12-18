import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import {
  categoryLabel,
  formatLongDay,
  formatShortDay,
  STATUS_LABELS,
  type AgendaItem,
  type AppointmentStatus,
} from "@/features/appointments/model";
import { cn } from "@/lib/utils";

const STATUS_VARIANT: Record<AppointmentStatus, "default" | "secondary" | "outline" | "destructive"> = {
  planifie: "secondary",
  confirme: "default",
  realise: "outline",
  annule: "outline",
  reporte: "outline",
  absent: "destructive",
};

export function StatusBadge({ status }: { status: AppointmentStatus }) {
  return <Badge variant={STATUS_VARIANT[status]}>{STATUS_LABELS[status]}</Badge>;
}

const closed = (s: AppointmentStatus) => s === "annule" || s === "reporte";

function ItemLine({ item, compact = false }: { item: AgendaItem; compact?: boolean }) {
  return (
    <Link
      href={`/rendez-vous/${item.id}`}
      className={cn(
        "hover:bg-muted focus-visible:ring-ring/50 block rounded-md border px-2 py-1.5 text-sm outline-none focus-visible:ring-3",
        closed(item.status) && "text-muted-foreground",
      )}
    >
      <span className="font-medium tabular-nums">{item.startTime}</span>{" "}
      <span className={cn(closed(item.status) && "line-through")}>{item.patientLabel}</span>
      {compact ? null : (
        <span className="text-muted-foreground block text-xs">
          {categoryLabel(item.category)}
          {item.professional ? ` · ${item.professional}` : ""}
        </span>
      )}
      <span className="sr-only">, {STATUS_LABELS[item.status]}</span>
    </Link>
  );
}

export function DayView({ day, items }: { day: string; items: AgendaItem[] }) {
  if (items.length === 0)
    return <p className="text-muted-foreground text-sm">Aucun rendez-vous le {formatLongDay(day)}.</p>;
  return (
    <ol className="grid gap-2">
      {items.map((item) => (
        <li key={item.id} className="grid grid-cols-[4.5rem_1fr] items-start gap-3 border-b pb-2">
          <span className="text-sm tabular-nums">
            {item.startTime}
            <span className="text-muted-foreground block text-xs">{item.durationMin} min</span>
          </span>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link
              href={`/rendez-vous/${item.id}`}
              className={cn(
                "text-primary underline underline-offset-4 hover:no-underline",
                closed(item.status) && "text-muted-foreground line-through",
              )}
            >
              {item.patientLabel} <span className="text-muted-foreground text-xs">· dossier {item.patientNumber}</span>
            </Link>
            <StatusBadge status={item.status} />
            <p className="text-muted-foreground w-full text-xs">
              {categoryLabel(item.category)}
              {item.professional ? ` · ${item.professional}` : " · professionnel non attribué"}
              {item.service ? ` · ${item.service}` : ""}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function WeekView({ byDay, today }: { byDay: Map<string, AgendaItem[]>; today: string }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-7">
      {[...byDay.entries()].map(([day, items]) => (
        <section key={day} aria-label={formatLongDay(day)} className="grid content-start gap-2">
          <h3 className={cn("text-sm font-medium", day === today && "text-primary")}>
            {formatShortDay(day)}
            {day === today ? <span className="sr-only"> (aujourd&apos;hui)</span> : null}
          </h3>
          {items.length === 0 ? (
            <p className="text-muted-foreground text-xs">—</p>
          ) : (
            items.map((item) => <ItemLine key={item.id} item={item} />)
          )}
        </section>
      ))}
    </div>
  );
}

const WEEKDAYS = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];

export function MonthView({
  byDay,
  month,
  today,
  dayHref,
}: {
  byDay: Map<string, AgendaItem[]>;
  month: string;
  today: string;
  dayHref: (day: string) => string;
}) {
  const MAX = 3;
  return (
    <div>
      <table className="w-full table-fixed border-collapse text-sm">
        <caption className="sr-only">Rendez-vous du mois, par jour</caption>
        <thead>
          <tr>
            {WEEKDAYS.map((d) => (
              <th
                key={d}
                scope="col"
                className="text-muted-foreground py-1 text-center text-xs font-medium sm:text-left"
              >
                {d}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {chunk([...byDay.entries()], 7).map((week) => (
            <tr key={week[0]![0]}>
              {week.map(([day, items]) => (
                <td
                  key={day}
                  className={cn(
                    "h-14 border p-1 align-top sm:h-24",
                    day.slice(0, 7) !== month.slice(0, 7) && "bg-muted/40",
                  )}
                >
                  <Link
                    href={dayHref(day)}
                    className={cn(
                      "text-xs underline-offset-4 hover:underline",
                      day === today && "text-primary font-semibold",
                    )}
                    aria-label={`${formatLongDay(day)} : ${items.length} rendez-vous`}
                  >
                    {Number(day.slice(8))}
                  </Link>
                  {/* Téléphone : un simple compteur, le détail s'ouvre sur la vue du jour. */}
                  {items.length > 0 ? (
                    <Link
                      href={dayHref(day)}
                      tabIndex={-1}
                      aria-hidden
                      className="bg-primary text-primary-foreground mt-1 flex size-5 items-center justify-center rounded-full text-[0.65rem] font-semibold sm:hidden"
                    >
                      {items.length}
                    </Link>
                  ) : null}
                  <div className="mt-1 hidden gap-1 sm:grid">
                    {items.slice(0, MAX).map((item) => (
                      <ItemLine key={item.id} item={item} compact />
                    ))}
                    {items.length > MAX ? (
                      <Link href={dayHref(day)} className="text-muted-foreground text-xs underline">
                        + {items.length - MAX} autre{items.length - MAX > 1 ? "s" : ""}
                      </Link>
                    ) : null}
                  </div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ListView({ items, showDate = true }: { items: AgendaItem[]; showDate?: boolean }) {
  if (items.length === 0) return <p className="text-muted-foreground text-sm">Aucun rendez-vous.</p>;
  return (
    <>
      {/* Téléphone : une carte par rendez-vous. */}
      <ul className="grid gap-2 md:hidden">
        {items.map((item) => (
          <li
            key={item.id}
            className={cn("bg-card rounded-xl border p-3 text-sm", closed(item.status) && "text-muted-foreground")}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium tabular-nums">
                {showDate ? `${formatShortDay(item.day)} · ` : null}
                {item.startTime}–{item.endTime}
              </span>
              <StatusBadge status={item.status} />
            </div>
            <Link
              href={`/rendez-vous/${item.id}`}
              className={cn(
                "text-primary mt-1 inline-block underline underline-offset-4 hover:no-underline",
                closed(item.status) && "text-muted-foreground line-through",
              )}
            >
              {item.patientLabel}
            </Link>
            <span className="text-muted-foreground block text-xs">
              dossier {item.patientNumber} · {categoryLabel(item.category)}
              {item.professional ? ` · ${item.professional}` : ""}
              {item.service ? ` · ${item.service}` : ""}
            </span>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[720px] text-left text-sm">
          <caption className="sr-only">Rendez-vous</caption>
          <thead className="text-muted-foreground border-b">
            <tr>
              {showDate ? (
                <th scope="col" className="py-2 pr-3 font-medium">
                  Date
                </th>
              ) : null}
              <th scope="col" className="py-2 pr-3 font-medium">
                Heure
              </th>
              <th scope="col" className="py-2 pr-3 font-medium">
                Patient
              </th>
              <th scope="col" className="py-2 pr-3 font-medium">
                Type
              </th>
              <th scope="col" className="py-2 pr-3 font-medium">
                Professionnel
              </th>
              <th scope="col" className="py-2 pr-3 font-medium">
                Service
              </th>
              <th scope="col" className="py-2 pr-3 font-medium">
                Statut
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} className={cn("border-b", closed(item.status) && "text-muted-foreground")}>
                {showDate ? <td className="py-2 pr-3 whitespace-nowrap">{formatShortDay(item.day)}</td> : null}
                <td className="py-2 pr-3 whitespace-nowrap tabular-nums">
                  {item.startTime}–{item.endTime}
                </td>
                <td className="py-2 pr-3">
                  <Link
                    href={`/rendez-vous/${item.id}`}
                    className={cn(
                      "text-primary underline underline-offset-4 hover:no-underline",
                      closed(item.status) && "text-muted-foreground line-through",
                    )}
                  >
                    {item.patientLabel}
                  </Link>
                  <span className="text-muted-foreground block text-xs">dossier {item.patientNumber}</span>
                </td>
                <td className="py-2 pr-3">{categoryLabel(item.category)}</td>
                <td className="py-2 pr-3">{item.professional ?? "—"}</td>
                <td className="py-2 pr-3">{item.service ?? "—"}</td>
                <td className="py-2 pr-3">
                  <StatusBadge status={item.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}
