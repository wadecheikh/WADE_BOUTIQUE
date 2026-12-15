/**
 * Lecture des lignes growth_reference_values, partagée par l'application et par
 * les scripts de qualification. Aucune valeur de référence n'est écrite ici.
 */
import { WHO_RESTRICTED_INDICATORS, type SeriesForCompute, type SeriesRow } from "./compute";
import { linesFromCentiles } from "./interpolation";

/** Famille d'un référentiel : préfixe du code avant « @ » (ex. « who-0-5@2006 » → « who-0-5 »). */
export function familyOf(setCode: string): string {
  return setCode.split("@")[0]!;
}

/**
 * Mode de lecture de l'abscisse : tables OMS (jour/mois) et tables INTERGROWTH à la
 * naissance (jour de gestation) → valeur exacte ; tables post-natales hebdomadaires
 * → interpolation linéaire entre deux semaines. Choix à confirmer par la
 * comparaison avec l'outil officiel.
 */
export function lookupFor(family: string, ageUnit: string): SeriesForCompute["xLookup"] {
  return family === "intergrowth-preterm-postnatal" && ageUnit === "week" ? "linear" : "exact";
}

export function isRestricted(family: string, indicator: string): boolean {
  return family.startsWith("who-") && WHO_RESTRICTED_INDICATORS.has(indicator);
}

const Z_COLUMNS = [
  ["z_minus_3", -3],
  ["z_minus_2", -2],
  ["z_minus_1", -1],
  ["z_0", 0],
  ["z_plus_1", 1],
  ["z_plus_2", 2],
  ["z_plus_3", 3],
] as const;
const P_COLUMNS = [
  ["p3", 3],
  ["p10", 10],
  ["p50", 50],
  ["p90", 90],
  ["p97", 97],
] as const;

/** Ligne brute : colonnes numeric renvoyées en texte, nombre ou null. */
export type ReferenceValueRow = Record<string, string | number | null | undefined>;

const num = (v: string | number | null | undefined): number | null =>
  v === null || v === undefined || v === "" ? null : Number(v);

export function rowFromValues(v: ReferenceValueRow): SeriesRow & { kind: "lms" | "lines" } {
  const x = Number(v.x_value);
  const [l, m, s] = [num(v.l_value), num(v.m_value), num(v.s_value)];
  if (l !== null && m !== null && s !== null) return { kind: "lms", x, lms: { l, m, s } };
  const zLines = Z_COLUMNS.filter(([c]) => num(v[c]) !== null).map(([c, z]) => ({ z, value: num(v[c])! }));
  if (zLines.length >= 2) return { kind: "lines", x, lines: zLines };
  const centiles = P_COLUMNS.filter(([c]) => num(v[c]) !== null).map(([c, centile]) => ({
    centile,
    value: num(v[c])!,
  }));
  return { kind: "lines", x, lines: linesFromCentiles(centiles) };
}

export const REFERENCE_VALUE_COLUMNS =
  "x_value, l_value, m_value, s_value, z_minus_3, z_minus_2, z_minus_1, z_0, z_plus_1, z_plus_2, z_plus_3, p3, p10, p50, p90, p97";
