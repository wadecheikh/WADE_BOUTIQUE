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

// -----------------------------------------------------------------------------
// Suivi du faible poids de naissance et méthode kangourou (§6)
// -----------------------------------------------------------------------------
export const LBW_FOLLOWUP_KIND_LABELS = {
  methode_kangourou: "Méthode kangourou",
  suivi_nutritionnel: "Suivi nutritionnel",
  autre: "Autre suivi",
} as const satisfies Record<Enums["lbw_followup_kind"][number], string>;

export const KMC_STATUS_LABELS = {
  non_commencee: "Non commencée",
  intermittente: "Intermittente",
  continue: "Continue",
} as const satisfies Record<Enums["kmc_status"][number], string>;

export const KMC_PRACTITIONER_LABELS = {
  mere: "Mère",
  pere: "Père",
  autre_membre_famille: "Autre membre de la famille",
  autre: "Autre personne",
} as const satisfies Record<Enums["kmc_practitioner"][number], string>;

export const LBW_EVENT_CATEGORY_LABELS = {
  observation_kangourou: "Observation de la méthode kangourou",
  probleme: "Problème survenu",
  conseil: "Conseil donné",
  autre: "Autre étape",
} as const satisfies Record<Enums["lbw_event_category"][number], string>;

export const LBW_END_REASON_LABELS = {
  fin_decidee_par_equipe: "Fin du suivi décidée par l'équipe",
  transfert: "Transfert",
  perdu_de_vue: "Perdu de vue",
  refus_ou_abandon: "Refus ou abandon par la famille",
  deces: "Décès",
  autre: "Autre motif",
} as const satisfies Record<Enums["lbw_followup_end_reason"][number], string>;

/** 390 → « 6 h 30 » ; 0 → « 0 h ». */
export function formatDailyMinutes(minutes: number | null): string {
  if (minutes === null) return "Non renseignée";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")}`;
}

// -----------------------------------------------------------------------------
// Consultations (§7)
// -----------------------------------------------------------------------------
export const FEEDING_MODE_LABELS = {
  allaitement_exclusif: "Allaitement maternel exclusif",
  allaitement_mixte: "Allaitement mixte",
  lait_artificiel: "Lait artificiel",
  diversification: "Diversification alimentaire",
  autre: "Autre",
} as const satisfies Record<Enums["feeding_mode"][number], string>;

export const LENGTH_POSITION_LABELS = {
  recumbent: "Couché (longueur)",
  standing: "Debout (taille)",
} as const satisfies Record<Enums["measurement_position"][number], string>;

/** Suggestions de types de consultation (saisie libre possible, à adapter par l'établissement). */
export const CONSULTATION_TYPE_SUGGESTIONS = [
  "Suivi programmé",
  "Consultation pour un problème aigu",
  "Contrôle après hospitalisation",
  "Suivi de la méthode kangourou",
  "Visite à domicile",
] as const;

export const CLINICIAN_ROLE_LABELS: Record<string, string> = {
  medecin: "médecin",
  sage_femme_infirmier: "sage-femme / infirmier",
};
