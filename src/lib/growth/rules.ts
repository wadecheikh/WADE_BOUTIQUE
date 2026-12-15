/**
 * Choix du référentiel à partir des règles VALIDÉES stockées en base
 * (growth_reference_rules). Aucune règle codée en dur : zéro ou plusieurs règles
 * applicables → pas de calcul, jamais de choix implicite.
 */
export type AgeBasis = "gestational_age_at_birth" | "postmenstrual_age" | "chronological_age" | "corrected_age";

export interface ReferenceRule {
  id: string;
  facilityId: string | null;
  context: "birth" | "postnatal";
  gaBirthMinDays: number | null;
  gaBirthMaxDays: number | null;
  pretermOnly: boolean;
  ageBasis: AgeBasis;
  ageMin: number | null;
  ageMax: number | null;
  ageUnit: "day" | "week" | "month" | null;
  referenceSetCode: string;
  referenceVersion: string;
  validationStatus: "pending" | "clinically_validated" | "retired";
}

export interface Situation {
  facilityId: string;
  context: "birth" | "postnatal";
  /** Âge gestationnel à la naissance en jours ; null s'il est inconnu. */
  gaBirthDays: number | null;
  /** Âges disponibles, en jours. */
  ages: Partial<Record<AgeBasis, number>>;
}

/** Seuil de prématurité utilisé pour `preterm_only` : < 37 semaines (259 jours). */
export const PRETERM_LIMIT_DAYS = 259;

export function ageInUnit(days: number, unit: ReferenceRule["ageUnit"]): number {
  if (unit === "week") return Math.floor(days / 7);
  if (unit === "month") return Math.floor(days / 30.4375);
  return days;
}

export type RuleSelection =
  | { kind: "selected"; rule: ReferenceRule; age: number }
  | { kind: "none" }
  | { kind: "ambiguous"; rules: ReferenceRule[] };

export function selectRule(rules: ReferenceRule[], situation: Situation): RuleSelection {
  const applicable = rules.filter((rule) => {
    if (rule.validationStatus !== "clinically_validated") return false;
    if (rule.facilityId !== null && rule.facilityId !== situation.facilityId) return false;
    if (rule.context !== situation.context) return false;
    // Âge gestationnel inconnu : aucune règle qui en dépend ne s'applique (jamais de supposition).
    const ga = situation.gaBirthDays;
    const needsGa = rule.pretermOnly || rule.gaBirthMinDays !== null || rule.gaBirthMaxDays !== null;
    if (needsGa && ga === null) return false;
    if (rule.pretermOnly && ga! >= PRETERM_LIMIT_DAYS) return false;
    if (rule.gaBirthMinDays !== null && ga! < rule.gaBirthMinDays) return false;
    if (rule.gaBirthMaxDays !== null && ga! > rule.gaBirthMaxDays) return false;
    const days = situation.ages[rule.ageBasis];
    if (days === undefined) return false;
    const age = ageInUnit(days, rule.ageUnit);
    if (rule.ageMin !== null && age < rule.ageMin) return false;
    if (rule.ageMax !== null && age > rule.ageMax) return false;
    return true;
  });
  // Une règle propre à l'établissement prime sur la règle par défaut.
  const own = applicable.filter((r) => r.facilityId !== null);
  const pool = own.length > 0 ? own : applicable;
  if (pool.length === 0) return { kind: "none" };
  if (pool.length > 1) return { kind: "ambiguous", rules: pool };
  const rule = pool[0]!;
  return { kind: "selected", rule, age: ageInUnit(situation.ages[rule.ageBasis]!, rule.ageUnit) };
}
