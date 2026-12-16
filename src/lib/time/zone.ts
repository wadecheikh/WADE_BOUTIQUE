/**
 * Dates et heures dans le fuseau d'un établissement (facilities.timezone),
 * sans dépendance : Intl.DateTimeFormat fournit le décalage, y compris les
 * changements d'heure. Les dates « simples » (AAAA-MM-JJ) sont manipulées en
 * calendrier pur, sans fuseau.
 */

export const DEFAULT_TIMEZONE = "Africa/Dakar";

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Fuseau IANA reconnu par l'environnement, sinon le fuseau par défaut. */
export function safeTimeZone(tz: string | null | undefined): string {
  if (!tz) return DEFAULT_TIMEZONE;
  try {
    new Intl.DateTimeFormat("fr-FR", { timeZone: tz });
    return tz;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

const partsFormatters = new Map<string, Intl.DateTimeFormat>();
function partsFormatter(tz: string): Intl.DateTimeFormat {
  let f = partsFormatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    partsFormatters.set(tz, f);
  }
  return f;
}

export type ZonedParts = { date: string; time: string };

/** Instant → date et heure murales dans le fuseau. */
export function zonedParts(iso: string | Date, tz: string): ZonedParts {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  const p = Object.fromEntries(
    partsFormatter(tz)
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/** Décalage du fuseau à un instant donné, en minutes (heure murale − UTC). */
function offsetMinutes(utcMs: number, tz: string): number {
  const p = Object.fromEntries(
    partsFormatter(tz)
      .formatToParts(new Date(utcMs))
      .map((x) => [x.type, x.value]),
  );
  const wall = Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour!, +p.minute!, +p.second!);
  return Math.round((wall - Math.floor(utcMs / 1000) * 1000) / 60000);
}

/**
 * Date et heure murales dans le fuseau → instant ISO (UTC). Heure inexistante
 * (passage à l'heure d'été) : null. Heure ambiguë (retour à l'heure d'hiver) :
 * la première occurrence.
 */
export function zonedToIso(date: string, time: string, tz: string): string | null {
  const dm = DATE_RE.exec(date);
  const tm = TIME_RE.exec(time);
  if (!dm || !tm) return null;
  const wall = Date.UTC(+dm[1]!, +dm[2]! - 1, +dm[3]!, +tm[1]!, +tm[2]!);
  if (new Date(wall).toISOString().slice(0, 10) !== date) return null;
  // Deux candidats possibles autour d'un changement d'heure ; on garde ceux qui
  // redonnent exactement l'heure murale, le plus tôt d'abord.
  const candidates = [
    ...new Set([offsetMinutes(wall, tz), offsetMinutes(wall - 86_400_000, tz), offsetMinutes(wall + 86_400_000, tz)]),
  ]
    .map((off) => wall - off * 60_000)
    .filter((ms) => {
      const back = zonedParts(new Date(ms), tz);
      return back.date === date && back.time === time;
    })
    .sort((a, b) => a - b);
  return candidates.length > 0 ? new Date(candidates[0]!).toISOString() : null;
}

/** Début du jour (00:00 murale) dans le fuseau, en ISO. */
export function startOfZonedDay(date: string, tz: string): string {
  // Minuit peut ne pas exister (changement d'heure à minuit) : première minute valide.
  for (let minutes = 0; minutes < 180; minutes += 30) {
    const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
    const mm = String(minutes % 60).padStart(2, "0");
    const iso = zonedToIso(date, `${hh}:${mm}`, tz);
    if (iso) return iso;
  }
  throw new Error("Fuseau horaire incohérent.");
}

// -----------------------------------------------------------------------------
// Calendrier pur (dates AAAA-MM-JJ)
// -----------------------------------------------------------------------------
export function isPlainDate(value: unknown): value is string {
  if (typeof value !== "string" || !DATE_RE.test(value)) return false;
  return new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function addMonths(date: string, months: number): string {
  const d = new Date(`${date.slice(0, 8)}01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

/** 1 = lundi … 7 = dimanche. */
export function isoWeekday(date: string): number {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

/** Lundi de la semaine de la date. */
export function startOfWeek(date: string): string {
  return addDays(date, 1 - isoWeekday(date));
}

export function startOfMonth(date: string): string {
  return `${date.slice(0, 8)}01`;
}

/** Nombre de minutes entre deux instants ISO. */
export function minutesBetween(startIso: string, endIso: string): number {
  return Math.round((Date.parse(endIso) - Date.parse(startIso)) / 60_000);
}
