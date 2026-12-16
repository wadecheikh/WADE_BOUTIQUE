/**
 * Module rendez-vous : libellés, vues de l'agenda et règles d'affichage, en
 * fonctions pures (tests/unit/appointments). Les règles d'écriture (conflits,
 * transitions, consentement) sont appliquées par la base ; elles sont reprises
 * ici seulement pour proposer les bonnes actions.
 */
import type { Database } from "@/types/database";
import {
  addDays,
  addMonths,
  isPlainDate,
  isoWeekday,
  startOfMonth,
  startOfWeek,
  startOfZonedDay,
  zonedParts,
} from "@/lib/time/zone";

export type AppointmentStatus = Database["public"]["Enums"]["appointment_status"];
export type ReminderChannel = Database["public"]["Enums"]["reminder_channel"];

export const STATUS_LABELS: Record<AppointmentStatus, string> = {
  planifie: "Planifié",
  confirme: "Confirmé",
  realise: "Réalisé",
  annule: "Annulé",
  reporte: "Reporté",
  absent: "Absent",
};

/** Types de rendez-vous : catégories neutres, sans motif médical. */
export const CATEGORY_LABELS: Record<string, string> = {
  suivi: "Suivi",
  controle: "Contrôle",
  premiere_visite: "Première visite",
  autre: "Autre",
};

export const CHANNEL_LABELS: Record<ReminderChannel, string> = {
  aucun: "Aucun rappel",
  email: "Courriel",
  sms: "SMS",
};

export const CONSENT_METHOD_LABELS: Record<string, string> = {
  oral: "Accord oral recueilli par le personnel",
  ecrit: "Accord écrit signé",
  formulaire: "Formulaire d'inscription",
};

export const DURATION_OPTIONS = [10, 15, 20, 30, 45, 60, 90] as const;

export const OPEN_STATUSES: readonly AppointmentStatus[] = ["planifie", "confirme"];

export function categoryLabel(category: string): string {
  return CATEGORY_LABELS[category] ?? category;
}

// -----------------------------------------------------------------------------
// Vues de l'agenda
// -----------------------------------------------------------------------------
export type AgendaView = "jour" | "semaine" | "mois" | "liste";
export const VIEW_LABELS: Record<AgendaView, string> = {
  jour: "Jour",
  semaine: "Semaine",
  mois: "Mois",
  liste: "Liste",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AgendaQuery = {
  view: AgendaView;
  date: string;
  professionalId: string | null;
  serviceId: string | null;
  status: AppointmentStatus | null;
};

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Paramètres d'URL → requête d'agenda ; toute valeur invalide est ignorée. */
export function parseAgendaQuery(params: Record<string, string | string[] | undefined>, today: string): AgendaQuery {
  const view = first(params.vue);
  const date = first(params.date);
  const professional = first(params.professionnel);
  const service = first(params.service);
  const status = first(params.statut);
  return {
    view: view && view in VIEW_LABELS ? (view as AgendaView) : "semaine",
    date: isPlainDate(date) ? date : today,
    professionalId: professional && UUID.test(professional) ? professional : null,
    serviceId: service && UUID.test(service) ? service : null,
    status: status && status in STATUS_LABELS ? (status as AppointmentStatus) : null,
  };
}

/** Requête d'agenda → paramètres d'URL (valeurs par défaut omises). */
export function agendaHref(query: AgendaQuery, change: Partial<AgendaQuery> = {}): string {
  const q = { ...query, ...change };
  const params = new URLSearchParams();
  params.set("vue", q.view);
  params.set("date", q.date);
  if (q.professionalId) params.set("professionnel", q.professionalId);
  if (q.serviceId) params.set("service", q.serviceId);
  if (q.status) params.set("statut", q.status);
  return `/rendez-vous?${params.toString()}`;
}

export type AgendaRange = {
  /** Premier jour affiché (inclus). */
  firstDay: string;
  /** Lendemain du dernier jour affiché (exclu). */
  endDay: string;
  /** Bornes en instants ISO, dans le fuseau de l'établissement. */
  fromIso: string;
  toIso: string;
  days: string[];
};

/** Période affichée : un jour, une semaine (lundi à dimanche), une grille de mois, ou 30 jours en liste. */
export function agendaRange(view: AgendaView, date: string, tz: string): AgendaRange {
  let firstDay: string;
  let endDay: string;
  if (view === "jour") {
    firstDay = date;
    endDay = addDays(date, 1);
  } else if (view === "semaine") {
    firstDay = startOfWeek(date);
    endDay = addDays(firstDay, 7);
  } else if (view === "mois") {
    const month = startOfMonth(date);
    firstDay = startOfWeek(month);
    const nextMonth = addMonths(month, 1);
    const lastDay = addDays(nextMonth, -1);
    endDay = addDays(lastDay, 8 - isoWeekday(lastDay));
  } else {
    firstDay = date;
    endDay = addDays(date, 30);
  }
  const days: string[] = [];
  for (let d = firstDay; d < endDay; d = addDays(d, 1)) days.push(d);
  return { firstDay, endDay, fromIso: startOfZonedDay(firstDay, tz), toIso: startOfZonedDay(endDay, tz), days };
}

/** Date de la période précédente ou suivante. */
export function shiftDate(view: AgendaView, date: string, direction: -1 | 1): string {
  if (view === "jour") return addDays(date, direction);
  if (view === "semaine") return addDays(date, 7 * direction);
  if (view === "mois") return addMonths(date, direction);
  return addDays(date, 30 * direction);
}

const dayTitle = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const monthTitle = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
const shortDay = new Intl.DateTimeFormat("fr-FR", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/** « lundi 12 janvier 2026 » (date simple, sans fuseau). */
export function formatLongDay(date: string): string {
  return dayTitle.format(new Date(`${date}T00:00:00Z`));
}

/** Instant → « 12/01/2026 09:30 » dans le fuseau de l'établissement. */
export function formatZonedDateTime(iso: string, tz: string): string {
  const p = zonedParts(iso, tz);
  return `${p.date.slice(8, 10)}/${p.date.slice(5, 7)}/${p.date.slice(0, 4)} ${p.time}`;
}

export function formatShortDay(date: string): string {
  return shortDay.format(new Date(`${date}T00:00:00Z`));
}

export function periodTitle(view: AgendaView, range: AgendaRange, date: string): string {
  if (view === "jour") return formatLongDay(date);
  if (view === "mois") return monthTitle.format(new Date(`${startOfMonth(date)}T00:00:00Z`));
  const last = addDays(range.endDay, -1);
  return `Du ${formatShortDay(range.firstDay)} au ${formatShortDay(last)}`;
}

// -----------------------------------------------------------------------------
// Rendez-vous affichés
// -----------------------------------------------------------------------------
export type AgendaItem = {
  id: string;
  patientId: string;
  /** Nom réduit pour les listes : NOM + initiale du prénom (masquage, §13). */
  patientLabel: string;
  patientNumber: string;
  startIso: string;
  endIso: string;
  day: string;
  startTime: string;
  endTime: string;
  durationMin: number;
  status: AppointmentStatus;
  category: string;
  professional: string | null;
  service: string | null;
};

/** « FICTIF P. » : nom de famille et initiale du prénom. */
export function shortPatientName(lastName: string, firstName: string | null): string {
  const initial = firstName?.trim().charAt(0);
  return `${lastName.toUpperCase()}${initial ? ` ${initial.toUpperCase()}.` : ""}`;
}

export function toAgendaItem(
  row: {
    id: string;
    patient_id: string;
    start_at: string;
    end_at: string;
    status: AppointmentStatus;
    category: string;
    patient: { last_name: string; first_name: string | null; patient_number: string } | null;
    professional: { display_name: string } | null;
    service: { name: string } | null;
  },
  tz: string,
): AgendaItem {
  const start = zonedParts(row.start_at, tz);
  const end = zonedParts(row.end_at, tz);
  return {
    id: row.id,
    patientId: row.patient_id,
    patientLabel: row.patient ? shortPatientName(row.patient.last_name, row.patient.first_name) : "Dossier",
    patientNumber: row.patient?.patient_number ?? "",
    startIso: row.start_at,
    endIso: row.end_at,
    day: start.date,
    startTime: start.time,
    endTime: end.time,
    durationMin: Math.round((Date.parse(row.end_at) - Date.parse(row.start_at)) / 60_000),
    status: row.status,
    category: row.category,
    professional: row.professional?.display_name ?? null,
    service: row.service?.name ?? null,
  };
}

/** Rendez-vous regroupés par jour (ordre chronologique dans chaque jour). */
export function groupByDay(items: readonly AgendaItem[], days: readonly string[]): Map<string, AgendaItem[]> {
  const out = new Map<string, AgendaItem[]>(days.map((d) => [d, []]));
  for (const item of [...items].sort((a, b) => a.startIso.localeCompare(b.startIso))) {
    out.get(item.day)?.push(item);
  }
  return out;
}

/** Statuts atteignables depuis l'interface (hors report, qui a son propre formulaire). */
export function statusActions(status: AppointmentStatus, started: boolean): AppointmentStatus[] {
  switch (status) {
    case "planifie":
      return started ? ["confirme", "realise", "absent", "annule"] : ["confirme", "annule"];
    case "confirme":
      return started ? ["realise", "absent", "annule", "planifie"] : ["annule", "planifie"];
    case "absent":
      return ["realise"];
    case "realise":
      return ["absent"];
    default:
      return [];
  }
}

/** Actions qui demandent une confirmation explicite avant envoi (§15). */
export const CRITICAL_STATUSES: readonly AppointmentStatus[] = ["annule", "absent"];

export const STATUS_ACTION_LABELS: Partial<Record<AppointmentStatus, string>> = {
  confirme: "Marquer confirmé",
  planifie: "Revenir à planifié",
  realise: "Marquer réalisé",
  absent: "Marquer absent",
  annule: "Annuler le rendez-vous",
};

/** Libellés de l'historique (noms de champs seulement). */
export const FIELD_LABELS: Record<string, string> = {
  start_at: "début",
  end_at: "fin",
  status: "statut",
  professional_id: "professionnel",
  service_id: "service",
  category: "type",
  reason: "motif",
  internal_notes: "notes",
  cancel_reason: "motif d'annulation",
  reminder_channel: "canal de rappel",
  reminder_guardian_id: "destinataire du rappel",
  backdated_reason: "motif de saisie a posteriori",
};

export function describeChangedFields(fields: readonly string[] | null): string {
  if (!fields || fields.length === 0) return "";
  return fields.map((f) => FIELD_LABELS[f] ?? f).join(", ");
}
