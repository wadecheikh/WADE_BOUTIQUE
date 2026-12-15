/**
 * Calcul d'un z-score / percentile. Chaque résultat porte l'identifiant et la
 * version du référentiel utilisé (reference_set_id, reference_version).
 */
import { valueFromLms, zFromLms, type Lms } from "./lms";
import { zFromLines, type ReferenceLine } from "./interpolation";
import { normalCdf } from "./normal";

export const ENGINE_VERSION = "croissance-1.0.0";

/** Indicateurs pour lesquels l'OMS applique la LMS restreinte au-delà de ±3. */
export const WHO_RESTRICTED_INDICATORS: ReadonlySet<string> = new Set([
  "weight_for_age",
  "weight_for_length",
  "weight_for_height",
  "bmi_for_age",
  "arm_circumference_for_age",
]);

export interface SeriesRow {
  x: number;
  lms?: Lms;
  lines?: ReferenceLine[];
}

export interface SeriesForCompute {
  referenceSetId: string;
  referenceCode: string;
  referenceVersion: string;
  validationStatus: string;
  seriesId: string;
  indicator: string;
  measurementUnit: string;
  method: "lms" | "interpolation";
  /** « exact » : l'abscisse doit figurer dans la table ; « linear » : interpolation entre deux lignes voisines. */
  xLookup: "exact" | "linear";
  restricted: boolean;
  rows: SeriesRow[];
}

export type GrowthStatus = "computed" | "out_of_range" | "no_reference" | "reference_not_validated" | "implausible";

export interface GrowthComputation {
  status: GrowthStatus;
  referenceSetId: string | null;
  referenceCode: string | null;
  referenceVersion: string | null;
  seriesId: string | null;
  method: "lms" | "interpolation" | null;
  x: number;
  zScore: number | null;
  percentile: number | null;
  /** Hors des lignes extrêmes d'une table : position bornée, sans extrapolation. */
  bound: { side: "below" | "above"; z: number } | null;
  engineVersion: string;
}

function rowAt(series: SeriesForCompute, x: number): SeriesRow | null {
  const rows = series.rows;
  const exact = rows.find((r) => r.x === x);
  if (exact) return exact;
  if (series.xLookup === "exact") return null;
  const i = rows.findIndex((r) => r.x > x);
  if (i <= 0) return null;
  const a = rows[i - 1]!;
  const b = rows[i]!;
  const t = (x - a.x) / (b.x - a.x);
  const mix = (p: number, q: number) => p + t * (q - p);
  if (a.lms && b.lms) {
    return { x, lms: { l: mix(a.lms.l, b.lms.l), m: mix(a.lms.m, b.lms.m), s: mix(a.lms.s, b.lms.s) } };
  }
  if (a.lines && b.lines && a.lines.length === b.lines.length) {
    return { x, lines: a.lines.map((line, k) => ({ z: line.z, value: mix(line.value, b.lines![k]!.value) })) };
  }
  return null;
}

/**
 * Évaluation brute d'une série, sans contrôle du statut de validation.
 * RÉSERVÉE à la qualification d'un référentiel (comparaison avec l'outil
 * officiel avant activation). L'application passe par computeGrowth ; la base
 * refuse de toute façon un résultat « computed » sur un référentiel non validé.
 */
export function qualifySeries(
  series: SeriesForCompute,
  x: number,
  value: number,
): {
  status: "computed" | "out_of_range";
  zScore: number | null;
  percentile: number | null;
  bound: GrowthComputation["bound"];
} {
  const row = rowAt(series, x);
  if (!row) return { status: "out_of_range", zScore: null, percentile: null, bound: null };
  let z: number;
  if (series.method === "lms") {
    if (!row.lms) throw new Error("Ligne LMS incomplète.");
    z = zFromLms(value, row.lms, { restricted: series.restricted });
  } else {
    if (!row.lines) throw new Error("Lignes de référence absentes.");
    const r = zFromLines(value, row.lines);
    if (r.kind !== "within")
      return { status: "out_of_range", zScore: null, percentile: null, bound: { side: r.kind, z: r.boundZ } };
    z = r.z;
  }
  return { status: "computed", zScore: z, percentile: 100 * normalCdf(z), bound: null };
}

export function computeGrowth(
  series: SeriesForCompute,
  x: number,
  value: number,
  plausibility?: { zMin: number; zMax: number },
): GrowthComputation {
  const base = {
    referenceSetId: series.referenceSetId,
    referenceCode: series.referenceCode,
    referenceVersion: series.referenceVersion,
    seriesId: series.seriesId,
    method: series.method,
    x,
    zScore: null,
    percentile: null,
    bound: null,
    engineVersion: ENGINE_VERSION,
  };
  if (series.validationStatus !== "clinically_validated") return { ...base, status: "reference_not_validated" };
  const r = qualifySeries(series, x, value);
  if (r.status !== "computed") return { ...base, status: r.status, bound: r.bound };
  if (plausibility && (r.zScore! < plausibility.zMin || r.zScore! > plausibility.zMax)) {
    // Signalée pour vérification ; la mesure n'est jamais supprimée.
    return { ...base, status: "implausible" };
  }
  return { ...base, status: "computed", zScore: r.zScore, percentile: r.percentile };
}

export function rowForX(series: SeriesForCompute, x: number): SeriesRow | null {
  return rowAt(series, x);
}

/** Points d'une ligne de courbe (z cible) pour le tracé. */
export function curveLine(series: SeriesForCompute, z: number): { x: number; value: number }[] {
  if (series.method !== "lms") throw new Error("Tracé par z cible réservé aux séries LMS.");
  return series.rows.map((row) => ({ x: row.x, value: valueFromLms(z, row.lms!, { restricted: series.restricted }) }));
}
