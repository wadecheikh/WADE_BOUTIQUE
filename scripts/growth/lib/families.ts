/**
 * Familles de référentiels officiels et structure attendue de leurs fichiers.
 *
 * ⚠️ Les en-têtes et plages ci-dessous décrivent la structure ATTENDUE des fichiers
 * officiels. Ils n'ont pas pu être vérifiés sur les fichiers eux-mêmes (sites non
 * accessibles depuis l'environnement de développement). Au premier import, le script
 * affiche les feuilles et colonnes détectées et REFUSE toute structure différente :
 * une correction de profil doit alors être relue et validée (commit dédié), jamais
 * contournée. Aucune valeur de référence n'est écrite dans ce fichier.
 */

export type FamilyId =
  "who-0-5" | "who-5-19" | "intergrowth-newborn" | "intergrowth-very-preterm" | "intergrowth-preterm-postnatal";

export type Sex = "female" | "male";
export type AgeBasis = "chronological_age" | "gestational_age_at_birth" | "postmenstrual_age" | "length" | "height";
export type XFormat = "number" | "weeks_plus_days";

/** Colonne canonique du schéma growth_reference_values. */
export type ValueColumn =
  | "l_value"
  | "m_value"
  | "s_value"
  | "z_minus_3"
  | "z_minus_2"
  | "z_minus_1"
  | "z_0"
  | "z_plus_1"
  | "z_plus_2"
  | "z_plus_3"
  | "p3"
  | "p10"
  | "p50"
  | "p90"
  | "p97";

export interface XAxis {
  /** En-têtes acceptés (comparés après normalisation). */
  headers: string[];
  ageBasis: AgeBasis;
  /** Unité de l'axe x stockée (après conversion éventuelle semaines+jours → jours). */
  unit: "day" | "week" | "month" | "cm";
  format: XFormat;
  /** Pas attendu entre deux lignes, pour détecter les lignes manquantes (null : non contrôlé). */
  step: number | null;
  /** Plage attendue de x (null : seulement rapportée). */
  range: [number, number] | null;
}

export interface IndicatorProfile {
  indicator: string;
  label: string;
  measurementUnit: "kg" | "g" | "cm" | "mm" | "kg/m2";
  /** Jetons attendus dans le nom du fichier officiel (tous requis), pour éviter une confusion. */
  fileTokens: string[];
  xAxes: XAxis[];
  /** Méthode de calcul déclarée : LMS (L, M, S obligatoires) ou lignes z / centiles. */
  method: "lms" | "z_or_centiles";
}

export interface FamilyDefinition {
  id: FamilyId;
  name: string;
  publisher: string;
  population: string;
  referenceType: "standard" | "reference";
  sourceUrl: string;
  extensions: ("xlsx" | "csv")[];
  sexTokens: Record<Sex, string[]>;
  indicators: IndicatorProfile[];
  /** Correspondance en-tête normalisé → colonne canonique. */
  valueHeaders: Record<string, ValueColumn>;
  /** En-têtes connus, publiés par la source mais non stockés dans le schéma (rapportés). */
  ignoredHeaders: string[];
}

/** Normalisation des NOMS de colonnes uniquement (jamais des valeurs). */
export function normalizeHeader(header: string): string {
  return header
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/[^a-z0-9+-]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

const WHO_VALUE_HEADERS: Record<string, ValueColumn> = {
  l: "l_value",
  m: "m_value",
  s: "s_value",
  sd3neg: "z_minus_3",
  sd2neg: "z_minus_2",
  sd1neg: "z_minus_1",
  sd0: "z_0",
  sd1: "z_plus_1",
  sd2: "z_plus_2",
  sd3: "z_plus_3",
  p3: "p3",
  p10: "p10",
  p50: "p50",
  p90: "p90",
  p97: "p97",
};
const WHO_IGNORED = ["sd4neg", "sd4", "p01", "p1", "p5", "p15", "p25", "p75", "p85", "p95", "p99", "p999"];

const INTERGROWTH_VALUE_HEADERS: Record<string, ValueColumn> = {
  "-3": "z_minus_3",
  "-3 sd": "z_minus_3",
  "-2": "z_minus_2",
  "-2 sd": "z_minus_2",
  "-1": "z_minus_1",
  "-1 sd": "z_minus_1",
  "0": "z_0",
  "0 sd": "z_0",
  "+1": "z_plus_1",
  "1 sd": "z_plus_1",
  "+1 sd": "z_plus_1",
  "+2": "z_plus_2",
  "2 sd": "z_plus_2",
  "+2 sd": "z_plus_2",
  "+3": "z_plus_3",
  "3 sd": "z_plus_3",
  "+3 sd": "z_plus_3",
  "3rd": "p3",
  "3rd centile": "p3",
  "10th": "p10",
  "10th centile": "p10",
  "50th": "p50",
  "50th centile": "p50",
  "90th": "p90",
  "90th centile": "p90",
  "97th": "p97",
  "97th centile": "p97",
};
const INTERGROWTH_IGNORED = [
  "1st",
  "1st centile",
  "5th",
  "5th centile",
  "95th",
  "95th centile",
  "99th",
  "99th centile",
];

const DAY_AXIS = (range: [number, number] | null): XAxis => ({
  headers: ["day", "age days", "age"],
  ageBasis: "chronological_age",
  unit: "day",
  format: "number",
  step: 1,
  range,
});
const MONTH_AXIS = (range: [number, number] | null): XAxis => ({
  headers: ["month", "months", "age months"],
  ageBasis: "chronological_age",
  unit: "month",
  format: "number",
  step: 1,
  range,
});
const GA_AXIS = (range: [number, number]): XAxis => ({
  headers: ["gestational age", "ga", "gestational age weeks+days", "ga weeks+days"],
  ageBasis: "gestational_age_at_birth",
  unit: "day",
  format: "weeks_plus_days",
  step: null,
  range,
});

export const FAMILIES: Record<FamilyId, FamilyDefinition> = {
  "who-0-5": {
    id: "who-0-5",
    name: "WHO Child Growth Standards",
    publisher: "World Health Organization",
    population: "Enfants de 0 à 5 ans (étude multicentrique OMS)",
    referenceType: "standard",
    sourceUrl: "https://www.who.int/tools/child-growth-standards/standards",
    extensions: ["xlsx", "csv"],
    sexTokens: { female: ["girls"], male: ["boys"] },
    valueHeaders: WHO_VALUE_HEADERS,
    ignoredHeaders: WHO_IGNORED,
    indicators: [
      {
        indicator: "weight_for_age",
        label: "Poids pour l'âge",
        measurementUnit: "kg",
        fileTokens: ["wfa"],
        xAxes: [DAY_AXIS([0, 1856]), MONTH_AXIS([0, 60])],
        method: "lms",
      },
      {
        indicator: "length_height_for_age",
        label: "Longueur / taille pour l'âge",
        measurementUnit: "cm",
        fileTokens: ["lhfa"],
        xAxes: [DAY_AXIS([0, 1856]), MONTH_AXIS([0, 60])],
        method: "lms",
      },
      {
        indicator: "weight_for_length",
        label: "Poids pour la longueur",
        measurementUnit: "kg",
        fileTokens: ["wfl"],
        xAxes: [
          { headers: ["length"], ageBasis: "length", unit: "cm", format: "number", step: null, range: [45, 110] },
        ],
        method: "lms",
      },
      {
        indicator: "weight_for_height",
        label: "Poids pour la taille",
        measurementUnit: "kg",
        fileTokens: ["wfh"],
        xAxes: [
          { headers: ["height"], ageBasis: "height", unit: "cm", format: "number", step: null, range: [65, 120] },
        ],
        method: "lms",
      },
      {
        indicator: "bmi_for_age",
        label: "IMC pour l'âge",
        measurementUnit: "kg/m2",
        fileTokens: ["bfa"],
        xAxes: [DAY_AXIS([0, 1856]), MONTH_AXIS([0, 60])],
        method: "lms",
      },
      {
        indicator: "head_circumference_for_age",
        label: "Périmètre crânien pour l'âge",
        measurementUnit: "cm",
        fileTokens: ["hcfa"],
        xAxes: [DAY_AXIS([0, 1856]), MONTH_AXIS([0, 60])],
        method: "lms",
      },
      {
        indicator: "arm_circumference_for_age",
        label: "Périmètre brachial pour l'âge",
        measurementUnit: "cm",
        fileTokens: ["acfa"],
        xAxes: [DAY_AXIS([91, 1856]), MONTH_AXIS([3, 60])],
        method: "lms",
      },
    ],
  },
  "who-5-19": {
    id: "who-5-19",
    name: "WHO Growth Reference 5-19 years",
    publisher: "World Health Organization",
    population: "Enfants et adolescents de 5 à 19 ans",
    referenceType: "reference",
    sourceUrl: "https://www.who.int/tools/growth-reference-data-for-5to19-years",
    extensions: ["xlsx", "csv"],
    sexTokens: { female: ["girls"], male: ["boys"] },
    valueHeaders: WHO_VALUE_HEADERS,
    ignoredHeaders: WHO_IGNORED,
    indicators: [
      {
        indicator: "bmi_for_age",
        label: "IMC pour l'âge",
        measurementUnit: "kg/m2",
        fileTokens: ["bmi"],
        xAxes: [MONTH_AXIS([61, 228])],
        method: "lms",
      },
      {
        indicator: "height_for_age",
        label: "Taille pour l'âge",
        measurementUnit: "cm",
        fileTokens: ["hfa"],
        xAxes: [MONTH_AXIS([61, 228])],
        method: "lms",
      },
      {
        indicator: "weight_for_age",
        label: "Poids pour l'âge",
        measurementUnit: "kg",
        fileTokens: ["wfa"],
        xAxes: [MONTH_AXIS([61, 120])],
        method: "lms",
      },
    ],
  },
  "intergrowth-newborn": {
    id: "intergrowth-newborn",
    name: "INTERGROWTH-21st Newborn Size",
    publisher: "INTERGROWTH-21st",
    population: "Nouveau-nés de 33+0 à 42+6 semaines",
    referenceType: "standard",
    sourceUrl: "https://intergrowth21.com/tools-resources/newborn-size",
    extensions: ["xlsx", "csv"],
    sexTokens: { female: ["girls", "female"], male: ["boys", "male"] },
    valueHeaders: INTERGROWTH_VALUE_HEADERS,
    ignoredHeaders: INTERGROWTH_IGNORED,
    indicators: [
      newbornIndicator("weight_for_gestational_age", "Poids pour le terme", "kg", ["weight"], [231, 300]),
      newbornIndicator("length_for_gestational_age", "Longueur pour le terme", "cm", ["length"], [231, 300]),
      newbornIndicator("head_circumference_for_gestational_age", "PC pour le terme", "cm", ["head"], [231, 300]),
    ],
  },
  "intergrowth-very-preterm": {
    id: "intergrowth-very-preterm",
    name: "INTERGROWTH-21st Very Preterm Newborn Size",
    publisher: "INTERGROWTH-21st",
    population: "Grands prématurés de 24+0 à 32+6 semaines",
    referenceType: "standard",
    sourceUrl: "https://intergrowth21.com/tools-resources/newborn-size-very-preterm-infants",
    extensions: ["xlsx", "csv"],
    sexTokens: { female: ["girls", "female"], male: ["boys", "male"] },
    valueHeaders: INTERGROWTH_VALUE_HEADERS,
    ignoredHeaders: INTERGROWTH_IGNORED,
    indicators: [
      newbornIndicator("weight_for_gestational_age", "Poids pour le terme", "kg", ["weight"], [168, 230]),
      newbornIndicator("length_for_gestational_age", "Longueur pour le terme", "cm", ["length"], [168, 230]),
      newbornIndicator("head_circumference_for_gestational_age", "PC pour le terme", "cm", ["head"], [168, 230]),
    ],
  },
  "intergrowth-preterm-postnatal": {
    id: "intergrowth-preterm-postnatal",
    name: "INTERGROWTH-21st Postnatal Growth of Preterm Infants",
    publisher: "INTERGROWTH-21st",
    population: "Prématurés, suivi post-natal selon l'âge post-menstruel",
    referenceType: "standard",
    sourceUrl: "https://intergrowth21.com/tools-resources/postnatal-growth-preterm-infants",
    extensions: ["xlsx", "csv"],
    sexTokens: { female: ["girls", "female"], male: ["boys", "male"] },
    valueHeaders: INTERGROWTH_VALUE_HEADERS,
    ignoredHeaders: INTERGROWTH_IGNORED,
    indicators: [
      postnatalIndicator("weight_for_postmenstrual_age", "Poids pour l'âge post-menstruel", "kg", ["weight"]),
      postnatalIndicator("length_for_postmenstrual_age", "Longueur pour l'âge post-menstruel", "cm", ["length"]),
      postnatalIndicator("head_circumference_for_postmenstrual_age", "PC pour l'âge post-menstruel", "cm", ["head"]),
    ],
  },
};

function newbornIndicator(
  indicator: string,
  label: string,
  unit: IndicatorProfile["measurementUnit"],
  fileTokens: string[],
  range: [number, number],
): IndicatorProfile {
  return { indicator, label, measurementUnit: unit, fileTokens, xAxes: [GA_AXIS(range)], method: "z_or_centiles" };
}

function postnatalIndicator(
  indicator: string,
  label: string,
  unit: IndicatorProfile["measurementUnit"],
  fileTokens: string[],
): IndicatorProfile {
  return {
    indicator,
    label,
    measurementUnit: unit,
    fileTokens,
    // La fin de la période validée vient du fichier importé : la plage n'est pas imposée.
    xAxes: [
      {
        headers: ["postmenstrual age", "pma", "pma weeks", "age weeks"],
        ageBasis: "postmenstrual_age",
        unit: "week",
        format: "number",
        step: 1,
        range: null,
      },
    ],
    method: "z_or_centiles",
  };
}
