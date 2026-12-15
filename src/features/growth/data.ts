import "server-only";
import {
  derivePoints,
  evaluatePoint,
  planPoint,
  type Catalog,
  type Evaluated,
  type LoadedSeries,
  type MeasurementInput,
  type PatientInput,
  type SeriesMeta,
  type StoredResult,
} from "@/features/growth/model";
import {
  familyOf,
  gestationalDays,
  isRestricted,
  lookupFor,
  REFERENCE_VALUE_COLUMNS,
  rowFromValues,
  type ReferenceRule,
  type ReferenceValueRow,
} from "@/lib/growth";
import type { createSupabaseServerClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/** Taille de page PostgREST (limite par défaut du projet : 1 000 lignes). */
const PAGE = 1000;

export interface GrowthData {
  patient: PatientInput;
  evaluated: Evaluated[];
  stored: StoredResult[];
  loaded: LoadedSeries;
  openFlags: Set<string>;
  /** Mesures de consultations annulées, non tracées. */
  excludedCount: number;
}

function toRule(r: {
  id: string;
  facility_id: string | null;
  context: string;
  ga_birth_min_days: number | null;
  ga_birth_max_days: number | null;
  preterm_only: boolean;
  age_basis: string;
  age_min: number | null;
  age_max: number | null;
  age_unit: string | null;
  reference_set_code: string;
  reference_version: string;
  validation_status: string;
}): ReferenceRule {
  return {
    id: r.id,
    facilityId: r.facility_id,
    context: r.context as ReferenceRule["context"],
    gaBirthMinDays: r.ga_birth_min_days,
    gaBirthMaxDays: r.ga_birth_max_days,
    pretermOnly: r.preterm_only,
    ageBasis: r.age_basis as ReferenceRule["ageBasis"],
    ageMin: r.age_min === null ? null : Number(r.age_min),
    ageMax: r.age_max === null ? null : Number(r.age_max),
    ageUnit: r.age_unit as ReferenceRule["ageUnit"],
    referenceSetCode: r.reference_set_code,
    referenceVersion: r.reference_version,
    validationStatus: r.validation_status as ReferenceRule["validationStatus"],
  };
}

async function loadValues(supabase: Supabase, seriesId: string): Promise<ReferenceValueRow[]> {
  const rows: ReferenceValueRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("growth_reference_values")
      .select(REFERENCE_VALUE_COLUMNS)
      .eq("series_id", seriesId)
      .order("x_value")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as unknown as ReferenceValueRow[]));
    if (!data || data.length < PAGE) return rows;
  }
}

/**
 * Charge mesures, règles et référentiels VALIDÉS et ACTIFS, puis calcule chaque
 * point. Tout passe par le client de l'utilisateur : la RLS s'applique.
 */
export async function loadGrowthData(
  supabase: Supabase,
  patientRow: { id: string; facility_id: string; birth_date: string; sex: PatientInput["sex"] },
): Promise<GrowthData> {
  const [delivery, measurements, archived, flags, stored, rules, sets] = await Promise.all([
    supabase
      .from("deliveries")
      .select("gestational_age_weeks, gestational_age_days")
      .eq("patient_id", patientRow.id)
      .maybeSingle(),
    supabase
      .from("measurements")
      .select("id, kind, context, measured_at, raw_value, raw_unit, value_normalized, normalized_unit, consultation_id")
      .eq("patient_id", patientRow.id)
      .order("measured_at")
      .range(0, 4999),
    supabase.from("consultations").select("id").eq("patient_id", patientRow.id).not("archived_at", "is", null),
    supabase
      .from("data_quality_flags")
      .select("measurement_id")
      .eq("patient_id", patientRow.id)
      .eq("status", "ouvert")
      .not("measurement_id", "is", null),
    supabase
      .from("growth_results")
      .select(
        "id, measurement_id, indicator, series_id, reference_code, reference_version, status, z_score, percentile, engine_version, age_type, computed_at",
      )
      .eq("patient_id", patientRow.id)
      .is("superseded_by", null),
    supabase
      .from("growth_reference_rules")
      .select(
        "id, facility_id, context, ga_birth_min_days, ga_birth_max_days, preterm_only, age_basis, age_min, age_max, age_unit, reference_set_code, reference_version, validation_status",
      )
      .eq("validation_status", "clinically_validated"),
    supabase
      .from("growth_reference_sets")
      .select("id, code, name, publisher, version, validation_status")
      .eq("validation_status", "clinically_validated")
      .eq("is_active", true),
  ]);
  for (const r of [measurements, archived, flags, stored, rules, sets]) if (r.error) throw r.error;

  const g = delivery.data;
  const patient: PatientInput = {
    birthDate: patientRow.birth_date,
    sex: patientRow.sex,
    gaBirthDays:
      g?.gestational_age_weeks != null ? gestationalDays(g.gestational_age_weeks, g.gestational_age_days ?? 0) : null,
    facilityId: patientRow.facility_id,
  };

  const archivedIds = new Set((archived.data ?? []).map((c) => c.id));
  const all = measurements.data ?? [];
  const kept = all.filter((m) => !(m.consultation_id && archivedIds.has(m.consultation_id)));
  const inputs: MeasurementInput[] = kept
    .filter((m) => m.kind !== "chest_circumference")
    .map((m) => ({
      id: m.id,
      kind: m.kind as MeasurementInput["kind"],
      context: m.context,
      measuredAt: m.measured_at,
      rawValue: Number(m.raw_value),
      rawUnit: m.raw_unit,
      valueNormalized: Number(m.value_normalized),
      normalizedUnit: m.normalized_unit as MeasurementInput["normalizedUnit"],
      consultationId: m.consultation_id,
    }));

  const setRows = sets.data ?? [];
  const seriesRows = setRows.length
    ? await supabase
        .from("growth_reference_series")
        .select("id, reference_set_id, indicator, sex, age_basis, age_unit, measurement_unit")
        .in(
          "reference_set_id",
          setRows.map((s) => s.id),
        )
    : { data: [], error: null };
  if (seriesRows.error) throw seriesRows.error;

  const catalog: Catalog = {
    rules: (rules.data ?? []).map(toRule),
    sets: setRows.map((s) => ({
      id: s.id,
      code: s.code,
      name: s.name,
      publisher: s.publisher,
      version: s.version,
      validationStatus: s.validation_status,
    })),
    series: (seriesRows.data ?? []).map((s): SeriesMeta => ({
      id: s.id,
      referenceSetId: s.reference_set_id,
      indicator: s.indicator,
      sex: s.sex as SeriesMeta["sex"],
      ageBasis: s.age_basis,
      ageUnit: s.age_unit,
      measurementUnit: s.measurement_unit,
    })),
  };

  const points = derivePoints(patient, inputs);
  const plans = points.map((p) => planPoint(p, patient, catalog));

  // Valeurs chargées uniquement pour les séries effectivement utilisées.
  const loaded: LoadedSeries = new Map();
  const needed = new Map<string, (typeof plans)[number] & { kind: "series" }>();
  for (const plan of plans) if (plan.kind === "series") needed.set(plan.series.id, plan);
  for (const [seriesId, plan] of needed) {
    const rows = (await loadValues(supabase, seriesId)).map(rowFromValues);
    if (rows.length === 0) continue;
    const family = familyOf(plan.set.code);
    loaded.set(seriesId, {
      referenceSetId: plan.set.id,
      referenceCode: plan.set.code,
      referenceVersion: plan.set.version,
      validationStatus: plan.set.validationStatus,
      seriesId,
      indicator: plan.series.indicator,
      measurementUnit: plan.series.measurementUnit,
      method: rows.every((r) => r.kind === "lms") ? "lms" : "interpolation",
      xLookup: lookupFor(family, plan.series.ageUnit),
      restricted: isRestricted(family, plan.series.indicator),
      rows: rows.map(({ x, lms, lines }) => ({ x, lms, lines })),
    });
  }

  return {
    patient,
    evaluated: points.map((p, i) => evaluatePoint(p, plans[i]!, loaded)),
    stored: (stored.data ?? []).map((r) => ({
      id: r.id,
      measurementId: r.measurement_id,
      indicator: r.indicator,
      seriesId: r.series_id,
      referenceCode: r.reference_code,
      referenceVersion: r.reference_version,
      status: r.status,
      zScore: r.z_score === null ? null : Number(r.z_score),
      percentile: r.percentile === null ? null : Number(r.percentile),
      engineVersion: r.engine_version,
      ageType: r.age_type,
      computedAt: r.computed_at,
    })),
    loaded,
    openFlags: new Set((flags.data ?? []).map((f) => f.measurement_id!).filter(Boolean)),
    excludedCount: all.length - kept.length,
  };
}
