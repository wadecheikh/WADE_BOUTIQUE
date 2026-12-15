import type { Constants } from "@/types/database";

type Enums = typeof Constants.public.Enums;

export const SEX_LABELS = {
  feminin: "Féminin",
  masculin: "Masculin",
  indetermine: "Indéterminé",
} as const satisfies Record<Enums["patient_sex"][number], string>;

export const STATUS_LABELS = {
  actif: "Actif",
  transfere: "Transféré",
  perdu_de_vue: "Perdu de vue",
  sorti: "Sorti",
  decede: "Décédé",
} as const satisfies Record<Enums["patient_status"][number], string>;

export const RELATIONSHIP_LABELS = {
  mere: "Mère",
  pere: "Père",
  tuteur_legal: "Tuteur légal",
  autre: "Autre (préciser)",
} as const satisfies Record<Enums["guardian_relationship"][number], string>;

/** « 2026-03-05 » → « 05/03/2026 », sans conversion de fuseau. */
export function formatDate(date: string | null | undefined): string {
  if (!date) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "";
}

/** Âge lisible à une date donnée : jours avant 1 mois, puis mois, puis années et mois. */
export function formatAge(birthDate: string, today: string): string {
  const b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate);
  const t = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today);
  if (!b || !t) return "";
  const [by, bm, bd] = [Number(b[1]), Number(b[2]), Number(b[3])];
  const [ty, tm, td] = [Number(t[1]), Number(t[2]), Number(t[3])];
  const days = Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(by, bm - 1, bd)) / 86_400_000);
  if (days < 0) return "";
  let months = (ty - by) * 12 + (tm - bm);
  if (td < bd) months -= 1;
  if (months < 1) return days <= 1 ? `${days} jour` : `${days} jours`;
  if (months < 24) return `${months} mois`;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return rest === 0 ? `${years} ans` : `${years} ans ${rest} mois`;
}
