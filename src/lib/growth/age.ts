/**
 * Âges en jours entiers, calculés sur des dates civiles (AAAA-MM-JJ) sans fuseau.
 * Terme de référence pour l'âge corrigé : 40 semaines (280 jours), convention
 * usuelle à confirmer dans la règle clinique de l'établissement.
 */
export const TERM_DAYS = 280;

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function dayNumber(date: string): number {
  const match = DATE.exec(date);
  if (!match) throw new RangeError(`Date invalide : ${date}`);
  const [, y, m, d] = match;
  const t = Date.UTC(Number(y), Number(m) - 1, Number(d));
  const check = new Date(t);
  if (check.getUTCDate() !== Number(d) || check.getUTCMonth() !== Number(m) - 1) {
    throw new RangeError(`Date inexistante : ${date}`);
  }
  return t / 86_400_000;
}

export function chronologicalAgeDays(birthDate: string, measurementDate: string): number {
  const days = dayNumber(measurementDate) - dayNumber(birthDate);
  if (days < 0) throw new RangeError("La mesure est antérieure à la naissance.");
  return days;
}

/** « 32+4 » → 228 jours. */
export function gestationalDays(weeks: number, days: number): number {
  if (!Number.isInteger(weeks) || !Number.isInteger(days) || weeks < 0 || days < 0 || days > 6) {
    throw new RangeError("Âge gestationnel invalide (semaines entières, jours 0 à 6).");
  }
  return weeks * 7 + days;
}

export function formatGestationalAge(totalDays: number): string {
  return `${Math.floor(totalDays / 7)}+${totalDays % 7}`;
}

export function postmenstrualAgeDays(gaBirthDays: number, chronologicalDays: number): number {
  return gaBirthDays + chronologicalDays;
}

/** Âge corrigé ; peut être négatif avant le terme (aucune troncature silencieuse). */
export function correctedAgeDays(gaBirthDays: number, chronologicalDays: number): number {
  return chronologicalDays - (TERM_DAYS - gaBirthDays);
}

/** Mois révolus selon la convention OMS (1 mois = 30,4375 jours). */
export function completedMonths(days: number): number {
  return Math.floor(days / 30.4375);
}
