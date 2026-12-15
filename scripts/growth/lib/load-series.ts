/** Chargement d'un référentiel publié (tables public.growth_reference_*) pour la qualification. */
import type { Client } from "pg";
import { WHO_RESTRICTED_INDICATORS, type SeriesForCompute, type SeriesRow } from "../../../src/lib/growth/compute";
import { linesFromCentiles } from "../../../src/lib/growth/interpolation";
import type { SeriesAxis } from "./reference-cases";

export interface LoadedSeries {
  series: SeriesForCompute;
  sex: string;
  axis: SeriesAxis;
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

type ValueRow = Record<string, string | null>;

function toRow(v: ValueRow): SeriesRow & { kind: "lms" | "lines" } {
  const x = Number(v.x_value);
  if (v.l_value !== null && v.m_value !== null && v.s_value !== null) {
    return { kind: "lms", x, lms: { l: Number(v.l_value), m: Number(v.m_value), s: Number(v.s_value) } };
  }
  const zLines = Z_COLUMNS.filter(([c]) => v[c] !== null).map(([c, z]) => ({ z, value: Number(v[c]) }));
  if (zLines.length >= 2) return { kind: "lines", x, lines: zLines };
  const centiles = P_COLUMNS.filter(([c]) => v[c] !== null).map(([c, centile]) => ({ centile, value: Number(v[c]) }));
  return { kind: "lines", x, lines: linesFromCentiles(centiles) };
}

export async function loadReferenceSet(db: Client, setCode: string): Promise<LoadedSeries[]> {
  const family = setCode.split("@")[0]!;
  const set = await db.query<{ id: string; code: string; version: string; validation_status: string }>(
    "select id, code, version, validation_status from public.growth_reference_sets where code = $1",
    [setCode],
  );
  if (set.rowCount !== 1) throw new Error(`Référentiel introuvable : ${setCode}`);
  const ref = set.rows[0]!;
  const series = await db.query<{
    id: string;
    indicator: string;
    sex: string;
    age_basis: string;
    age_unit: string;
    measurement_unit: string;
  }>(
    "select id, indicator, sex, age_basis, age_unit, measurement_unit from public.growth_reference_series where reference_set_id = $1 order by indicator, sex",
    [ref.id],
  );
  const loaded: LoadedSeries[] = [];
  for (const s of series.rows) {
    const values = await db.query<ValueRow>(
      `select x_value::text, l_value::text, m_value::text, s_value::text,
              z_minus_3::text, z_minus_2::text, z_minus_1::text, z_0::text, z_plus_1::text, z_plus_2::text, z_plus_3::text,
              p3::text, p10::text, p50::text, p90::text, p97::text
       from public.growth_reference_values where series_id = $1 order by x_value`,
      [s.id],
    );
    const rows = values.rows.map(toRow);
    const method = rows.every((r) => r.kind === "lms") ? "lms" : "interpolation";
    loaded.push({
      sex: s.sex,
      axis: { ageBasis: s.age_basis, ageUnit: s.age_unit },
      series: {
        referenceSetId: ref.id,
        referenceCode: ref.code,
        referenceVersion: ref.version,
        validationStatus: ref.validation_status,
        seriesId: s.id,
        indicator: s.indicator,
        measurementUnit: s.measurement_unit,
        method,
        xLookup: lookupFor(family, s.age_unit),
        restricted: family.startsWith("who-") && WHO_RESTRICTED_INDICATORS.has(s.indicator),
        rows: rows.map(({ x, lms, lines }) => ({ x, lms, lines })),
      },
    });
  }
  return loaded;
}
