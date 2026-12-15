/**
 * Suivi du faible poids de naissance (§6) : âge au début du suivi et frise
 * chronologique. Fonctions pures, sans accès à la base, testées unitairement.
 *
 * L'âge corrigé suit la convention de src/lib/growth/age.ts (terme de référence
 * 40 SA) ; il n'est affiché que si l'âge gestationnel est enregistré, et il peut
 * être négatif avant le terme. Rien ici ne pose de diagnostic.
 */
import { chronologicalAgeDays, correctedAgeDays, gestationalDays } from "@/lib/growth/age";

export type AgeAtDate = { chronologicalDays: number; correctedDays: number | null };

export function ageAtDate(
  birthDate: string,
  date: string,
  gestationalAge: { weeks: number | null; days: number | null } | null,
): AgeAtDate {
  const chronologicalDays = chronologicalAgeDays(birthDate, date);
  const weeks = gestationalAge?.weeks ?? null;
  const correctedDays =
    weeks === null ? null : correctedAgeDays(gestationalDays(weeks, gestationalAge?.days ?? 0), chronologicalDays);
  return { chronologicalDays, correctedDays };
}

/** 0 → « 0 jour », 12 → « 12 jours », 45 → « 6 semaines et 3 jours ». */
export function formatAgeDays(days: number): string {
  const sign = days < 0 ? "−" : "";
  const n = Math.abs(days);
  if (n < 28) return `${sign}${n} jour${n > 1 ? "s" : ""}`;
  const w = Math.floor(n / 7);
  const d = n % 7;
  return `${sign}${w} semaines${d ? ` et ${d} jour${d > 1 ? "s" : ""}` : ""}`;
}

export type TimelineKind =
  "naissance" | "hospitalisation_entree" | "hospitalisation_sortie" | "suivi_debut" | "suivi_evenement" | "suivi_fin";

export type TimelineItem = {
  key: string;
  kind: TimelineKind;
  /** Date ISO (AAAA-MM-JJ) ou date-heure ISO, triée chronologiquement. */
  at: string;
  /** L'heure est-elle connue (sinon seule la date est affichée) ? */
  hasTime: boolean;
  title: string;
  details: string[];
};

/**
 * Instant de tri : une date seule est placée en début de journée (UTC), sauf
 * l'arrêt d'un suivi, placé en fin de journée après les événements du même jour.
 */
function sortKey(item: TimelineItem): number {
  if (item.hasTime) return Date.parse(item.at);
  return Date.parse(`${item.at}T${item.kind === "suivi_fin" ? "23:59:59" : "00:00:00"}Z`);
}

const ORDER: Record<TimelineKind, number> = {
  naissance: 0,
  hospitalisation_entree: 1,
  suivi_debut: 2,
  suivi_evenement: 3,
  hospitalisation_sortie: 4,
  suivi_fin: 5,
};

/** Tri stable : date, puis ordre logique des étapes d'une même journée. */
export function sortTimeline(items: TimelineItem[]): TimelineItem[] {
  return [...items].sort(
    (a, b) => sortKey(a) - sortKey(b) || ORDER[a.kind] - ORDER[b.kind] || a.key.localeCompare(b.key),
  );
}
