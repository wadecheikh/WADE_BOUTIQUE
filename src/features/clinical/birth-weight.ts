/**
 * Catégories de poids de naissance (cahier des charges §5-E, REQ-CALC-001).
 *
 * Règle de CLASSIFICATION, pas un diagnostic : les seuils viennent des paramètres
 * de l'établissement (facility_settings), configurables et à valider par le
 * pédiatre référent. Aucun seuil n'est codé ici.
 */
export type BirthWeightThresholds = {
  /** Faible poids : poids strictement inférieur à ce seuil (g). */
  lbwG: number;
  /** Très faible poids : poids strictement inférieur à ce seuil (g). */
  vlbwG: number;
  /** Extrêmement faible poids : poids strictement inférieur à ce seuil (g). */
  elbwG: number;
};

export type BirthWeightCategory = "extremement_faible" | "tres_faible" | "faible" | "au_dessus_des_seuils";

export const BIRTH_WEIGHT_CATEGORY_LABELS: Record<BirthWeightCategory, string> = {
  extremement_faible: "Extrêmement faible poids de naissance",
  tres_faible: "Très faible poids de naissance",
  faible: "Faible poids de naissance",
  au_dessus_des_seuils: "Au-dessus des seuils de faible poids",
};

export type BirthWeightClassification = {
  category: BirthWeightCategory;
  label: string;
  /** Règle appliquée, en clair (ex. « poids < 1 500 g »). */
  rule: string;
};

const grams = (value: number) => `${new Intl.NumberFormat("fr-FR").format(value)} g`;

export function classifyBirthWeight(weightG: number, t: BirthWeightThresholds): BirthWeightClassification {
  if (!Number.isFinite(weightG) || weightG <= 0) throw new RangeError("Poids de naissance invalide.");
  if (!(t.elbwG > 0 && t.elbwG < t.vlbwG && t.vlbwG < t.lbwG)) {
    throw new RangeError(
      "Seuils incohérents : ils doivent être croissants (extrêmement faible < très faible < faible).",
    );
  }
  let category: BirthWeightCategory;
  let rule: string;
  if (weightG < t.elbwG) {
    category = "extremement_faible";
    rule = `poids < ${grams(t.elbwG)}`;
  } else if (weightG < t.vlbwG) {
    category = "tres_faible";
    rule = `poids < ${grams(t.vlbwG)}`;
  } else if (weightG < t.lbwG) {
    category = "faible";
    rule = `poids < ${grams(t.lbwG)}`;
  } else {
    category = "au_dessus_des_seuils";
    rule = `poids ≥ ${grams(t.lbwG)}`;
  }
  return { category, label: BIRTH_WEIGHT_CATEGORY_LABELS[category], rule };
}

/** Mention affichée avec toute classification. */
export const CLASSIFICATION_NOTICE =
  "Classification selon les seuils configurés par l'établissement : aide au suivi, pas un diagnostic.";
