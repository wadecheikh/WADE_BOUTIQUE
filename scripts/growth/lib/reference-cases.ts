/**
 * Comparaison avec les outils officiels (WHO Anthro, WHO AnthroPlus, calculateurs
 * INTERGROWTH-21st).
 *  1. generateCases : produit les ENTRÉES (sexe, âge, mesure) à saisir dans l'outil
 *     officiel ; les mesures sont choisies pour viser des z donnés à partir du
 *     référentiel importé, puis arrondies à la précision de saisie.
 *  2. L'opérateur exporte les résultats de l'outil officiel (CSV).
 *  3. compareCases : compare le moteur à ces résultats. Les attendus viennent
 *     UNIQUEMENT de l'outil officiel ; aucun attendu n'est inventé ni calculé ici.
 */
import { formatGestationalAge } from "../../../src/lib/growth/age";
import { qualifySeries, rowForX, type SeriesForCompute } from "../../../src/lib/growth/compute";
import { valueFromLms } from "../../../src/lib/growth/lms";

export const TARGET_Z = [-5, -3.01, -3, -2.99, -2, -1, -0.01, 0, 0.01, 1, 2, 2.99, 3, 3.01, 5] as const;

/** Précision de saisie : grammes, millimètres, 0,01 kg/m². */
const DECIMALS: Record<string, number> = { kg: 3, cm: 1, "kg/m2": 2 };

/** Date de naissance FICTIVE servant uniquement à exprimer l'âge en dates. */
export const FICTITIOUS_BIRTH_DATE = "2020-01-01";

export interface ReferenceCase {
  case_id: string;
  set_code: string;
  indicator: string;
  sex: string;
  purpose: string;
  age_basis: string;
  x_value: string;
  x_unit: string;
  gestational_age: string;
  birth_date: string;
  measurement_date: string;
  value: string;
  unit: string;
  value_in_reference_unit: string;
}

function addDays(date: string, days: number): string {
  const t = Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)));
  return new Date(t + days * 86_400_000).toISOString().slice(0, 10);
}

function valueAtZ(series: SeriesForCompute, x: number, z: number): number | null {
  const row = rowForX(series, x);
  if (!row) return null;
  if (row.lms) return valueFromLms(z, row.lms, { restricted: series.restricted });
  const lines = [...(row.lines ?? [])].sort((a, b) => a.z - b.z);
  for (let i = 1; i < lines.length; i += 1) {
    const a = lines[i - 1]!;
    const b = lines[i]!;
    if (z >= a.z && z <= b.z) return a.value + ((z - a.z) * (b.value - a.value)) / (b.z - a.z);
  }
  return null; // au-delà des lignes publiées : pas de valeur inventée
}

function pickX(series: SeriesForCompute): { x: number; purpose: string }[] {
  const xs = series.rows.map((r) => r.x);
  const n = xs.length;
  const picks = [
    { x: xs[0]!, purpose: "borne_inferieure" },
    { x: xs[n - 1]!, purpose: "borne_superieure" },
    { x: xs[Math.floor(n / 4)]!, purpose: "age_intermediaire" },
    { x: xs[Math.floor(n / 2)]!, purpose: "age_intermediaire" },
    { x: xs[Math.floor((3 * n) / 4)]!, purpose: "age_intermediaire" },
  ];
  // Âge non entier (interpolation entre deux lignes) si la série l'autorise.
  if (series.xLookup === "linear" && n > 2) picks.push({ x: (xs[1]! + xs[2]!) / 2, purpose: "age_entre_deux_lignes" });
  const seen = new Set<number>();
  return picks.filter((p) => (seen.has(p.x) ? false : (seen.add(p.x), true)));
}

export interface SeriesAxis {
  ageBasis: string;
  ageUnit: string;
}

export function generateCases(series: SeriesForCompute, sex: string, axis: SeriesAxis): ReferenceCase[] {
  const cases: ReferenceCase[] = [];
  const unit = series.measurementUnit;
  const decimals = DECIMALS[unit] ?? 2;
  for (const { x, purpose } of pickX(series)) {
    for (const z of TARGET_Z) {
      const raw = valueAtZ(series, x, z);
      if (raw === null || !(raw > 0)) continue;
      const value = raw.toFixed(decimals);
      const chronoDays =
        axis.ageBasis === "chronological_age" && axis.ageUnit === "day" && Number.isInteger(x) ? x : null;
      const base: ReferenceCase = {
        case_id: "",
        set_code: series.referenceCode,
        indicator: series.indicator,
        sex,
        purpose: `${purpose};z_vise=${z}`,
        age_basis: axis.ageBasis,
        x_value: String(x),
        x_unit: axis.ageUnit,
        gestational_age:
          axis.ageBasis === "gestational_age_at_birth" && Number.isInteger(x)
            ? formatGestationalAge(x)
            : axis.ageBasis === "postmenstrual_age" && axis.ageUnit === "week"
              ? `${x}+0`
              : "",
        birth_date: chronoDays !== null ? FICTITIOUS_BIRTH_DATE : "",
        measurement_date: chronoDays !== null ? addDays(FICTITIOUS_BIRTH_DATE, chronoDays) : "",
        value,
        unit,
        value_in_reference_unit: value,
      };
      cases.push(base);
      // Conversion d'unités : même mesure saisie en g ou en mm.
      if (z === 0 && (unit === "kg" || unit === "cm")) {
        const factor = unit === "kg" ? 1000 : 10;
        const converted = (Number(value) * factor).toFixed(Math.max(0, decimals - (unit === "kg" ? 3 : 1)));
        cases.push({
          ...base,
          purpose: `${base.purpose};conversion_${unit === "kg" ? "g" : "mm"}`,
          value: converted,
          unit: unit === "kg" ? "g" : "mm",
        });
      }
    }
  }
  return cases.map((c, i) => ({
    ...c,
    case_id: `${series.referenceCode}:${series.indicator}:${sex}:${String(i + 1).padStart(4, "0")}`,
  }));
}

export interface OfficialResult {
  case_id: string;
  z_official: string;
  percentile_official: string;
  tool: string;
  tool_version: string;
}

export interface ComparisonLine {
  case_id: string;
  z_engine: number | null;
  z_official: number | null;
  delta_z: number | null;
  percentile_engine: number | null;
  percentile_official: number | null;
  delta_percentile: number | null;
  outcome: "ok" | "ecart" | "manquant" | "statut_different";
}

export interface ComparisonSummary {
  total: number;
  ok: number;
  ecart: number;
  manquant: number;
  statut_different: number;
  max_delta_z: number;
  passed: boolean;
  tools: string[];
}

const toNumber = (s: string | undefined): number | null => {
  if (s === undefined || s.trim() === "") return null;
  const n = Number(s.trim().replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

export function compareCases(
  cases: ReferenceCase[],
  official: OfficialResult[],
  seriesFor: (c: ReferenceCase) => SeriesForCompute,
  tolerance: { z: number; percentile: number },
): { lines: ComparisonLine[]; summary: ComparisonSummary } {
  const byId = new Map(official.map((o) => [o.case_id, o]));
  const lines = cases.map((c): ComparisonLine => {
    const o = byId.get(c.case_id);
    const value = Number(c.value) / (c.unit === "g" ? 1000 : c.unit === "mm" ? 10 : 1);
    const r = qualifySeries(seriesFor(c), Number(c.x_value), value);
    const zOff = toNumber(o?.z_official);
    const pOff = toNumber(o?.percentile_official);
    const line: ComparisonLine = {
      case_id: c.case_id,
      z_engine: r.zScore,
      z_official: zOff,
      delta_z: null,
      percentile_engine: r.percentile,
      percentile_official: pOff,
      delta_percentile: null,
      outcome: "manquant",
    };
    if (!o) return line;
    if ((r.zScore === null) !== (zOff === null)) return { ...line, outcome: "statut_different" };
    if (r.zScore === null) return { ...line, outcome: "ok" };
    const dz = Math.abs(r.zScore - zOff!);
    const dp = pOff === null || r.percentile === null ? null : Math.abs(r.percentile - pOff);
    const ok = dz <= tolerance.z && (dp === null || dp <= tolerance.percentile);
    return { ...line, delta_z: dz, delta_percentile: dp, outcome: ok ? "ok" : "ecart" };
  });
  const count = (k: ComparisonLine["outcome"]) => lines.filter((l) => l.outcome === k).length;
  const summary: ComparisonSummary = {
    total: lines.length,
    ok: count("ok"),
    ecart: count("ecart"),
    manquant: count("manquant"),
    statut_different: count("statut_different"),
    max_delta_z: Math.max(0, ...lines.map((l) => l.delta_z ?? 0)),
    passed: lines.length > 0 && count("ok") === lines.length,
    tools: [...new Set(official.map((o) => `${o.tool} ${o.tool_version}`.trim()))],
  };
  return { lines, summary };
}
