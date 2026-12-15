/** Chargement d'un référentiel publié (tables public.growth_reference_*) pour la qualification. */
import type { Client } from "pg";
import type { SeriesForCompute } from "../../../src/lib/growth/compute";
import {
  familyOf,
  isRestricted,
  lookupFor,
  rowFromValues,
  type ReferenceValueRow,
} from "../../../src/lib/growth/series";
import type { SeriesAxis } from "./reference-cases";

export interface LoadedSeries {
  series: SeriesForCompute;
  sex: string;
  axis: SeriesAxis;
}

export async function loadReferenceSet(db: Client, setCode: string): Promise<LoadedSeries[]> {
  const family = familyOf(setCode);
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
    const values = await db.query<ReferenceValueRow>(
      `select x_value::text, l_value::text, m_value::text, s_value::text,
              z_minus_3::text, z_minus_2::text, z_minus_1::text, z_0::text, z_plus_1::text, z_plus_2::text, z_plus_3::text,
              p3::text, p10::text, p50::text, p90::text, p97::text
       from public.growth_reference_values where series_id = $1 order by x_value`,
      [s.id],
    );
    const rows = values.rows.map(rowFromValues);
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
        restricted: isRestricted(family, s.indicator),
        rows: rows.map(({ x, lms, lines }) => ({ x, lms, lines })),
      },
    });
  }
  return loaded;
}
