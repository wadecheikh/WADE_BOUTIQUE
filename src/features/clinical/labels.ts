import type { Constants } from "@/types/database";

type Enums = typeof Constants.public.Enums;

export const DELIVERY_ONSET_LABELS = {
  spontane: "Spontanée",
  provoque: "Provoquée",
} as const satisfies Record<Enums["delivery_onset"][number], string>;

export const DELIVERY_MODE_LABELS = {
  voie_basse: "Voie basse normale",
  voie_basse_instrumentale: "Voie basse instrumentale",
  cesarienne: "Césarienne",
  inconnu: "Non renseignée",
} as const satisfies Record<Enums["delivery_mode"][number], string>;

export const GA_METHOD_LABELS = {
  ddr: "Date des dernières règles",
  echographie_precoce: "Échographie précoce",
  echographie_tardive: "Échographie tardive",
  examen_clinique: "Examen clinique",
  inconnu: "Inconnue",
} as const;
export type GaMethod = keyof typeof GA_METHOD_LABELS;

export const SEVERITY_LABELS = {
  legere: "Légère",
  moderee: "Modérée",
  severe: "Sévère",
} as const satisfies Record<Enums["danger_sign_severity"][number], string>;

export const DISCHARGE_MODE_LABELS = {
  domicile: "Retour à domicile",
  transfert: "Transfert",
  sortie_contre_avis: "Sortie contre avis",
  deces: "Décès",
  autre: "Autre",
} as const satisfies Record<Enums["discharge_mode"][number], string>;

export const MEASUREMENT_LABELS = {
  weight: "Poids",
  length: "Taille (couchée)",
  height: "Taille (debout)",
  head_circumference: "Périmètre crânien",
  mid_upper_arm_circumference: "Périmètre brachial",
  chest_circumference: "Périmètre thoracique",
} as const satisfies Record<Enums["measurement_kind"][number], string>;

/** Oui / Non / non renseigné. */
export function yesNo(value: boolean | null | undefined): string {
  return value === true ? "Oui" : value === false ? "Non" : "Non renseigné";
}

/** « 32+4 SA » ; jours omis s'ils sont inconnus. */
export function formatGestationalAge(weeks: number | null, days: number | null): string {
  if (weeks === null) return "Non renseigné";
  return days === null ? `${weeks} SA` : `${weeks}+${days} SA`;
}
