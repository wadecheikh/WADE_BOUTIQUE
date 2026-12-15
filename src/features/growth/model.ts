/**
 * Courbes de croissance (§9) : construction des points du patient, choix du
 * référentiel par les règles VALIDÉES en base, calcul (src/lib/growth) et
 * préparation des données affichées. Module pur, sans accès réseau.
 *
 * Principes :
 *  - aucune valeur de référence n'est écrite ici : les lignes viennent des
 *    référentiels officiels importés et validés ;
 *  - aucun diagnostic : un point inhabituel ou hors plage est seulement signalé ;
 *  - la référence et sa version accompagnent chaque résultat ;
 *  - aucune règle, aucune série → pas de calcul, avec la raison affichée.
 */
import {
  ageInUnit,
  bodyMassIndex,
  chronologicalAgeDays,
  completedMonths,
  computeGrowth,
  correctedAgeDays,
  familyOf,
  formatReferenceAttribution,
  lookupFor,
  normalCdf,
  postmenstrualAgeDays,
  selectRule,
  TERM_DAYS,
  toReferenceUnit,
  valueFromLms,
  type AgeBasis,
  type GrowthComputation,
  type ReferenceRule,
  type SeriesForCompute,
} from "@/lib/growth";

// -----------------------------------------------------------------------------
// Courbes proposées
// -----------------------------------------------------------------------------
export type ChartId = "poids" | "taille" | "pc" | "imc" | "poids_taille" | "pb";
export type MeasurementKind = "weight" | "length" | "height" | "head_circumference" | "mid_upper_arm_circumference";

export interface ChartDef {
  id: ChartId;
  title: string;
  yUnit: "kg" | "cm" | "kg/m²";
  xKind: "age" | "length";
  /** Indicateurs des référentiels utilisables, par ordre de préférence. */
  indicators: readonly string[];
}

export const CHARTS: readonly ChartDef[] = [
  {
    id: "poids",
    title: "Poids pour l'âge",
    yUnit: "kg",
    xKind: "age",
    indicators: ["weight_for_age", "weight_for_postmenstrual_age", "weight_for_gestational_age"],
  },
  {
    id: "taille",
    title: "Taille ou longueur pour l'âge",
    yUnit: "cm",
    xKind: "age",
    indicators: [
      "length_height_for_age",
      "height_for_age",
      "length_for_postmenstrual_age",
      "length_for_gestational_age",
    ],
  },
  {
    id: "pc",
    title: "Périmètre crânien pour l'âge",
    yUnit: "cm",
    xKind: "age",
    indicators: [
      "head_circumference_for_age",
      "head_circumference_for_postmenstrual_age",
      "head_circumference_for_gestational_age",
    ],
  },
  { id: "imc", title: "IMC pour l'âge", yUnit: "kg/m²", xKind: "age", indicators: ["bmi_for_age"] },
  {
    id: "poids_taille",
    title: "Poids pour la taille ou la longueur",
    yUnit: "kg",
    xKind: "length",
    indicators: ["weight_for_length", "weight_for_height"],
  },
  {
    id: "pb",
    title: "Périmètre brachial pour l'âge",
    yUnit: "cm",
    xKind: "age",
    indicators: ["arm_circumference_for_age"],
  },
];

/**
 * Paramètre d'AFFICHAGE (pas une valeur médicale) : deux mesures séparées de plus
 * de 60 jours ne sont pas reliées par un trait. À confirmer par le pédiatre (RA-38).
 */
export const GAP_BREAK_DAYS = 60;

/** Lignes de z tracées quand le référentiel les fournit. */
export const Z_LINES = [-3, -2, 0, 2, 3] as const;

// -----------------------------------------------------------------------------
// Entrées
// -----------------------------------------------------------------------------
export interface PatientInput {
  birthDate: string;
  sex: "feminin" | "masculin" | "indetermine";
  /** Âge gestationnel à la naissance en jours (null si inconnu). */
  gaBirthDays: number | null;
  facilityId: string;
}

export interface MeasurementInput {
  id: string;
  kind: MeasurementKind;
  context: "birth" | "consultation" | "hospitalization" | "followup";
  measuredAt: string;
  rawValue: number;
  rawUnit: string;
  valueNormalized: number;
  normalizedUnit: "g" | "cm";
  consultationId: string | null;
}

export interface SetMeta {
  id: string;
  code: string;
  name: string;
  publisher: string;
  version: string;
  validationStatus: string;
}

export interface SeriesMeta {
  id: string;
  referenceSetId: string;
  indicator: string;
  sex: "female" | "male" | "combined";
  ageBasis: string;
  ageUnit: string;
  measurementUnit: string;
}

export interface Catalog {
  rules: ReferenceRule[];
  /** Référentiels cliniquement validés. */
  sets: SetMeta[];
  series: SeriesMeta[];
}

export interface StoredResult {
  id: string;
  measurementId: string;
  indicator: string;
  seriesId: string | null;
  referenceCode: string | null;
  referenceVersion: string | null;
  status: string;
  zScore: number | null;
  percentile: number | null;
  engineVersion: string;
  ageType: string;
  computedAt: string;
}

// -----------------------------------------------------------------------------
// Points bruts
// -----------------------------------------------------------------------------
export interface RawPoint {
  chart: ChartId;
  /** Mesure d'ancrage du résultat (le poids pour l'IMC et le poids/taille). */
  measurementId: string;
  /** Indicateurs admis pour ce point (poids/taille : selon la position de mesure). */
  indicators: readonly string[];
  date: string;
  context: MeasurementInput["context"];
  chronoDays: number;
  correctedDays: number | null;
  pmaDays: number | null;
  /** Valeur dans l'unité affichée (kg, cm, kg/m²). */
  value: number;
  /** Valeur de base pour la conversion vers l'unité du référentiel. */
  base: { value: number; unit: string };
  /** Longueur ou taille associée (cm) : abscisse du poids pour la taille. */
  lengthCm: number | null;
  /** Saisie d'origine, conservée telle quelle. */
  original: string;
}

const nf = (digits: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: digits });

export function formatValue(value: number, unit: string): string {
  const digits = unit === "kg" ? 3 : unit === "g" ? 0 : unit === "kg/m²" ? 2 : 1;
  return `${nf(digits).format(value)} ${unit}`;
}

function originalOf(m: MeasurementInput): string {
  return formatValue(m.rawValue, m.rawUnit);
}

function dateOf(iso: string): string {
  return new Date(iso).toISOString().slice(0, 10);
}

/** Longueur/taille associée à un poids : même consultation, sinon même jour (la plus récente). */
function companionLength(weight: MeasurementInput, lengths: MeasurementInput[]): MeasurementInput | null {
  const sameConsultation = weight.consultationId
    ? lengths.filter((l) => l.consultationId === weight.consultationId)
    : [];
  const pool =
    sameConsultation.length > 0
      ? sameConsultation
      : lengths.filter((l) => dateOf(l.measuredAt) === dateOf(weight.measuredAt));
  if (pool.length === 0) return null;
  return [...pool].sort((a, b) => b.measuredAt.localeCompare(a.measuredAt))[0]!;
}

export function derivePoints(patient: PatientInput, measurements: MeasurementInput[]): RawPoint[] {
  const ga = patient.gaBirthDays;
  const lengths = measurements.filter((m) => m.kind === "length" || m.kind === "height");
  const points: RawPoint[] = [];
  for (const m of measurements) {
    const date = dateOf(m.measuredAt);
    let chronoDays: number;
    try {
      chronoDays = chronologicalAgeDays(patient.birthDate, date);
    } catch {
      continue; // mesure antérieure à la naissance : refusée par la base, ignorée ici par prudence
    }
    const common = {
      measurementId: m.id,
      date,
      context: m.context,
      chronoDays,
      correctedDays: ga === null ? null : correctedAgeDays(ga, chronoDays),
      pmaDays: ga === null ? null : postmenstrualAgeDays(ga, chronoDays),
    };
    const chart = (id: ChartId) => CHARTS.find((c) => c.id === id)!;
    if (m.kind === "weight") {
      const kg = m.valueNormalized / 1000;
      points.push({
        ...common,
        chart: "poids",
        indicators: chart("poids").indicators,
        value: kg,
        base: { value: m.valueNormalized, unit: "g" },
        lengthCm: null,
        original: `Saisi : ${originalOf(m)}`,
      });
      const length = companionLength(m, lengths);
      if (length) {
        const original = `Poids saisi : ${originalOf(m)} ; ${length.kind === "length" ? "longueur" : "taille"} saisie : ${originalOf(length)}`;
        const bmi = bodyMassIndex(kg, length.valueNormalized);
        points.push({
          ...common,
          chart: "imc",
          indicators: chart("imc").indicators,
          value: bmi,
          base: { value: bmi, unit: "kg/m2" },
          lengthCm: length.valueNormalized,
          original,
        });
        points.push({
          ...common,
          chart: "poids_taille",
          // Longueur couchée → poids pour la longueur ; taille debout → poids pour la taille.
          indicators: [length.kind === "length" ? "weight_for_length" : "weight_for_height"],
          value: kg,
          base: { value: m.valueNormalized, unit: "g" },
          lengthCm: length.valueNormalized,
          original,
        });
      }
    } else {
      const id: ChartId =
        m.kind === "head_circumference" ? "pc" : m.kind === "mid_upper_arm_circumference" ? "pb" : "taille";
      points.push({
        ...common,
        chart: id,
        indicators: chart(id).indicators,
        value: m.valueNormalized,
        base: { value: m.valueNormalized, unit: "cm" },
        lengthCm: null,
        original: `Saisi : ${originalOf(m)}${m.kind === "length" ? " (couchée)" : m.kind === "height" ? " (debout)" : ""}`,
      });
    }
  }
  return points;
}

// -----------------------------------------------------------------------------
// Choix du référentiel
// -----------------------------------------------------------------------------
export type Plan =
  | {
      kind: "series";
      rule: ReferenceRule;
      set: SetMeta;
      series: SeriesMeta;
      ageType: AgeBasis;
      x: number;
      xUnit: string;
      value: number;
    }
  | { kind: "none"; reason: string };

const SEX_TO_REFERENCE = { feminin: "female", masculin: "male" } as const;

export function planPoint(point: RawPoint, patient: PatientInput, catalog: Catalog): Plan {
  if (patient.sex === "indetermine") {
    return { kind: "none", reason: "Sexe indéterminé : aucune référence sexuée n'est appliquée." };
  }
  const ages: Partial<Record<AgeBasis, number>> = { chronological_age: point.chronoDays };
  if (point.correctedDays !== null) ages.corrected_age = point.correctedDays;
  if (point.pmaDays !== null) ages.postmenstrual_age = point.pmaDays;
  if (patient.gaBirthDays !== null) ages.gestational_age_at_birth = patient.gaBirthDays;

  const selection = selectRule(catalog.rules, {
    facilityId: patient.facilityId,
    context: point.context === "birth" ? "birth" : "postnatal",
    gaBirthDays: patient.gaBirthDays,
    ages,
  });
  if (selection.kind === "none") {
    return { kind: "none", reason: "Aucune règle validée de choix du référentiel ne couvre cette situation." };
  }
  if (selection.kind === "ambiguous") {
    return { kind: "none", reason: "Plusieurs règles validées s'appliquent : aucun choix implicite, pas de calcul." };
  }
  const rule = selection.rule;
  const set = catalog.sets.find(
    (s) =>
      s.code === rule.referenceSetCode &&
      s.version === rule.referenceVersion &&
      s.validationStatus === "clinically_validated",
  );
  if (!set) {
    return {
      kind: "none",
      reason: `Référentiel ${rule.referenceSetCode} (version ${rule.referenceVersion}) absent ou non validé.`,
    };
  }
  const wantedSex = SEX_TO_REFERENCE[patient.sex];
  let series: SeriesMeta | undefined;
  for (const indicator of point.indicators) {
    const candidates = catalog.series.filter((s) => s.referenceSetId === set.id && s.indicator === indicator);
    series = candidates.find((s) => s.sex === wantedSex) ?? candidates.find((s) => s.sex === "combined");
    if (series) break;
  }
  if (!series) {
    return { kind: "none", reason: `Le référentiel ${set.code} ne contient pas de série pour cette courbe.` };
  }

  let x: number;
  let ageType: AgeBasis = rule.ageBasis;
  if (series.ageBasis === "length" || series.ageBasis === "height") {
    if (point.lengthCm === null) return { kind: "none", reason: "Pas de longueur ou de taille le même jour." };
    x = point.lengthCm;
  } else {
    const basis: AgeBasis =
      series.ageBasis === "postmenstrual_age" || series.ageBasis === "gestational_age_at_birth"
        ? series.ageBasis
        : rule.ageBasis;
    const days = ages[basis];
    if (days === undefined) return { kind: "none", reason: "Âge gestationnel inconnu : âge requis non calculable." };
    ageType = basis;
    x = scaleAge(days, series, lookupFor(familyOf(set.code), series.ageUnit));
  }
  let value: number;
  try {
    value = toReferenceUnit(point.base.value, point.base.unit, series.measurementUnit);
  } catch {
    return { kind: "none", reason: `Unité du référentiel non prise en charge (${series.measurementUnit}).` };
  }
  return { kind: "series", rule, set, series, ageType, x, xUnit: series.ageUnit, value };
}

/** Âge en jours → unité de la série (mois et semaines révolus pour une table lue à valeur exacte). */
function scaleAge(days: number, series: SeriesMeta, lookup: SeriesForCompute["xLookup"]): number {
  if (series.ageUnit === "day") return days;
  if (series.ageUnit !== "week" && series.ageUnit !== "month") return Number.NaN;
  if (lookup === "exact") return ageInUnit(days, series.ageUnit);
  return series.ageUnit === "week" ? days / 7 : days / 30.4375;
}

// -----------------------------------------------------------------------------
// Évaluation
// -----------------------------------------------------------------------------
export type LoadedSeries = Map<string, SeriesForCompute>;

export interface Evaluated {
  point: RawPoint;
  plan: Plan;
  result: GrowthComputation | null;
}

const round = (v: number | null, digits: number) => (v === null ? null : Number(v.toFixed(digits)));

export function evaluatePoint(point: RawPoint, plan: Plan, loaded: LoadedSeries): Evaluated {
  if (plan.kind === "none") return { point, plan, result: null };
  const series = loaded.get(plan.series.id);
  if (!series) return { point, plan: { kind: "none", reason: "Valeurs du référentiel indisponibles." }, result: null };
  if (!Number.isFinite(plan.x)) {
    return { point, plan: { kind: "none", reason: `Unité d'âge non prise en charge (${plan.xUnit}).` }, result: null };
  }
  const r = computeGrowth(series, plan.x, plan.value);
  return { point, plan, result: { ...r, zScore: round(r.zScore, 4), percentile: round(r.percentile, 2) } };
}

/** Données transmises à public.record_growth_result (uniquement quand une série a été choisie). */
export interface ResultRecord {
  measurementId: string;
  indicator: string;
  ageType: AgeBasis;
  status: GrowthComputation["status"];
  engineVersion: string;
  ruleId: string;
  referenceSetId: string;
  seriesId: string;
  xValue: number;
  xUnit: string;
  zScore: number | null;
  percentile: number | null;
  method: "lms" | "interpolation" | null;
}

export function recordOf(e: Evaluated): ResultRecord | null {
  if (e.plan.kind !== "series" || !e.result) return null;
  return {
    measurementId: e.point.measurementId,
    indicator: e.plan.series.indicator,
    ageType: e.plan.ageType,
    status: e.result.status,
    engineVersion: e.result.engineVersion,
    ruleId: e.plan.rule.id,
    referenceSetId: e.plan.set.id,
    seriesId: e.plan.series.id,
    xValue: round(e.plan.x, 4)!,
    xUnit: e.plan.xUnit,
    zScore: e.result.zScore,
    percentile: e.result.percentile,
    method: e.result.method,
  };
}

/** Le résultat enregistré correspond-il au calcul actuel ? */
export function sameAsStored(record: ResultRecord, stored: StoredResult | undefined): boolean {
  return (
    !!stored &&
    stored.indicator === record.indicator &&
    stored.seriesId === record.seriesId &&
    stored.status === record.status &&
    stored.engineVersion === record.engineVersion &&
    stored.ageType === record.ageType &&
    stored.zScore === record.zScore &&
    stored.percentile === record.percentile
  );
}

/** Dernier résultat courant enregistré pour une mesure et une courbe. */
export function storedFor(point: RawPoint, chart: ChartDef, stored: StoredResult[]): StoredResult | undefined {
  return stored
    .filter((s) => s.measurementId === point.measurementId && chart.indicators.includes(s.indicator))
    .sort((a, b) => b.computedAt.localeCompare(a.computedAt))[0];
}

// -----------------------------------------------------------------------------
// Données d'affichage
// -----------------------------------------------------------------------------
export type AxisMode = "chronological" | "corrected";

export interface PlotPoint {
  key: string;
  x: number;
  y: number;
  date: string;
  ageLabel: string;
  valueLabel: string;
  original: string;
  zScore: number | null;
  percentile: number | null;
  /** Statut lisible du calcul, ou raison de l'absence de calcul. */
  statusLabel: string;
  reference: string | null;
  recordState: "enregistré" | "non enregistré" | "différent du calcul actuel" | null;
  /** Signalements « à vérifier » (jamais un diagnostic). */
  flags: string[];
}

export interface ReferenceLineData {
  key: string;
  label: string;
  z: number;
  points: { x: number; y: number }[];
}

export interface AxisData {
  points: PlotPoint[];
  /**
   * Tronçons reliés. Le tracé est interrompu quand deux mesures sont séparées de
   * plus de GAP_BREAK_DAYS, et à chaque changement de référence (jamais relié en silence).
   */
  segments: { x: number; y: number }[][];
  breaks: { gap: boolean; reference: boolean };
  lines: ReferenceLineData[];
  linesNote: string | null;
  domain: [number, number];
}

export interface ChartModel {
  id: ChartId;
  title: string;
  yUnit: string;
  xKind: "age" | "length";
  axes: { chronological: AxisData; corrected: AxisData | null };
  /** Références utilisées par les points de cette courbe. */
  references: string[];
  pointCount: number;
}

export function formatAge(days: number): string {
  const sign = days < 0 ? "−" : "";
  const n = Math.abs(days);
  if (n < 28) return `${sign}${n} j`;
  if (n < 91) {
    const d = n % 7;
    return `${sign}${Math.floor(n / 7)} sem${d ? ` ${d} j` : ""}`;
  }
  const months = completedMonths(n);
  if (months < 24) return `${sign}${months} mois`;
  const y = Math.floor(months / 12);
  const rest = months % 12;
  return `${sign}${y} an${y > 1 ? "s" : ""}${rest ? ` ${rest} mois` : ""}`;
}

const STATUS_LABELS: Record<GrowthComputation["status"], string> = {
  computed: "Calculé",
  out_of_range: "Hors de la plage couverte par le référentiel : pas de z-score",
  no_reference: "Aucun référentiel applicable",
  reference_not_validated: "Référentiel non validé : pas de calcul",
  implausible: "Valeur inhabituelle au regard du référentiel : à vérifier",
};

function referenceLabel(set: { code: string; version: string }): string {
  return `${set.code}, version ${set.version}`;
}

function pad(min: number, max: number): [number, number] {
  const span = Math.max(max - min, 1);
  const p = Math.max(span * 0.15, 7);
  return [min - p, max + p];
}

/** Ligne de référence → abscisse du graphique, ou null si elle ne peut pas y être tracée. */
function seriesXToAxis(
  x: number,
  series: SeriesMeta,
  ageType: AgeBasis,
  axis: AxisMode,
  ga: number | null,
  xKind: ChartDef["xKind"],
): number | null {
  if (xKind === "length") return series.ageBasis === "length" || series.ageBasis === "height" ? x : null;
  const days =
    series.ageUnit === "day" ? x : series.ageUnit === "week" ? x * 7 : series.ageUnit === "month" ? x * 30.4375 : null;
  if (days === null) return null;
  if (series.ageBasis === "postmenstrual_age") {
    if (ga === null) return null;
    return axis === "chronological" ? days - ga : days - TERM_DAYS;
  }
  if (series.ageBasis === "gestational_age_at_birth") return null;
  // Séries indexées sur l'âge post-natal : tracées seulement sur l'âge utilisé pour le calcul.
  const wanted = axis === "chronological" ? "chronological_age" : "corrected_age";
  return ageType === wanted ? days : null;
}

function lineLabel(z: number): string {
  if (Number.isInteger(z)) return z === 0 ? "z 0 (médiane)" : `z ${z > 0 ? "+" : "−"}${Math.abs(z)}`;
  return `${Math.round(normalCdf(z) * 100)}e centile`;
}

function referenceLines(
  series: SeriesForCompute,
  meta: SeriesMeta,
  ageType: AgeBasis,
  axis: AxisMode,
  ga: number | null,
  xKind: ChartDef["xKind"],
  window: [number, number],
): ReferenceLineData[] {
  const mapped = series.rows
    .map((row) => ({ row, ax: seriesXToAxis(row.x, meta, ageType, axis, ga, xKind) }))
    .filter(
      (r): r is { row: (typeof series.rows)[number]; ax: number } =>
        r.ax !== null && r.ax >= window[0] && r.ax <= window[1],
    );
  if (mapped.length < 2) return [];
  const zs = new Set<number>();
  if (series.method === "lms") Z_LINES.forEach((z) => zs.add(z));
  else {
    for (const line of mapped[0]!.row.lines ?? []) {
      const integer = Z_LINES.find((z) => Math.abs(z - line.z) < 1e-9);
      zs.add(integer ?? line.z);
    }
  }
  return [...zs]
    .sort((a, b) => a - b)
    .map((z) => ({
      key: `${meta.id}:${z}`,
      label: lineLabel(z),
      z,
      points: mapped
        .map(({ row, ax }) => {
          if (row.lms) return { x: ax, y: valueFromLms(z, row.lms, { restricted: series.restricted }) };
          const line = row.lines?.find((l) => Math.abs(l.z - z) < 1e-9);
          return line ? { x: ax, y: line.value } : null;
        })
        .filter((p): p is { x: number; y: number } => p !== null),
    }))
    .filter((l) => l.points.length >= 2);
}

function displayUnit(chart: ChartDef, value: number): number {
  // Le poids est affiché en kg comme dans les référentiels ; la saisie d'origine reste visible.
  return chart.yUnit === "kg" ? Number(value.toFixed(3)) : Number(value.toFixed(2));
}

export interface BuildInput {
  patient: PatientInput;
  evaluated: Evaluated[];
  stored: StoredResult[];
  loaded: LoadedSeries;
  /** Signalements de qualité ouverts, par mesure. */
  openFlags: Set<string>;
}

export function buildChart(chart: ChartDef, input: BuildInput): ChartModel {
  const { patient, stored, loaded } = input;
  const items = input.evaluated
    .filter((e) => e.point.chart === chart.id)
    .sort((a, b) => a.point.date.localeCompare(b.point.date));
  const references = new Set<string>();

  const plotted = items.map((e) => {
    const flags: string[] = [];
    if (input.openFlags.has(e.point.measurementId))
      flags.push("Valeur signalée à vérifier (contrôle de qualité ouvert)");
    const record = recordOf(e);
    const saved = storedFor(e.point, chart, stored);
    let zScore: number | null = null;
    let percentile: number | null = null;
    let statusLabel: string;
    let reference: string | null = null;
    let recordState: PlotPoint["recordState"] = null;
    if (record && e.plan.kind === "series" && e.result) {
      reference = referenceLabel(e.plan.set);
      references.add(formatReferenceAttribution({ ...e.plan.set }));
      statusLabel = STATUS_LABELS[e.result.status];
      zScore = e.result.zScore;
      percentile = e.result.percentile;
      recordState = sameAsStored(record, saved)
        ? "enregistré"
        : saved
          ? "différent du calcul actuel"
          : "non enregistré";
      if (e.result.status === "out_of_range" || e.result.status === "implausible")
        flags.push(STATUS_LABELS[e.result.status]);
    } else {
      statusLabel = e.plan.kind === "none" ? e.plan.reason : STATUS_LABELS.no_reference;
    }
    // Un résultat enregistré différent reste affiché, avec sa propre référence.
    if (recordState === "différent du calcul actuel" && saved) {
      flags.push(
        `Résultat enregistré avec ${saved.referenceCode ?? "—"} (version ${saved.referenceVersion ?? "—"}) : nouveau calcul à enregistrer`,
      );
    }
    return { e, flags, zScore, percentile, statusLabel, reference, recordState };
  });

  const axisData = (axis: AxisMode): AxisData => {
    const xOf = (p: RawPoint): number | null =>
      chart.xKind === "length" ? p.lengthCm : axis === "chronological" ? p.chronoDays : p.correctedDays;
    const points: PlotPoint[] = [];
    const seriesKeys: string[] = [];
    for (const it of plotted) {
      const x = xOf(it.e.point);
      if (x === null) continue;
      const p = it.e.point;
      const ageParts = [formatAge(p.chronoDays)];
      if (p.correctedDays !== null) ageParts.push(`âge corrigé ${formatAge(p.correctedDays)}`);
      points.push({
        key: `${p.measurementId}:${chart.id}`,
        x,
        y: displayUnit(chart, p.value),
        date: p.date,
        ageLabel: ageParts.join(" · "),
        valueLabel: formatValue(p.value, chart.yUnit),
        original: p.original,
        zScore: it.zScore,
        percentile: it.percentile,
        statusLabel: it.statusLabel,
        reference: it.reference,
        recordState: it.recordState,
        flags: it.flags,
      });
      seriesKeys.push(it.e.plan.kind === "series" ? it.e.plan.series.id : "aucune");
    }
    const segments: { x: number; y: number }[][] = [];
    const breaks = { gap: false, reference: false };
    points.forEach((p, i) => {
      if (i > 0) {
        const gap = chronologicalAgeDays(points[i - 1]!.date, p.date) > GAP_BREAK_DAYS;
        const reference = seriesKeys[i] !== seriesKeys[i - 1];
        if (gap || reference) segments.push([]);
        breaks.gap ||= gap;
        breaks.reference ||= reference;
      } else segments.push([]);
      segments[segments.length - 1]!.push({ x: p.x, y: p.y });
    });
    const xs = points.map((p) => p.x);
    const domain: [number, number] = xs.length ? pad(Math.min(...xs), Math.max(...xs)) : [0, 1];

    const lines: ReferenceLineData[] = [];
    let hidden = false;
    const done = new Set<string>();
    for (const it of plotted) {
      if (it.e.plan.kind !== "series") continue;
      const key = `${it.e.plan.series.id}:${it.e.plan.ageType}`;
      if (done.has(key)) continue;
      done.add(key);
      const series = loaded.get(it.e.plan.series.id);
      if (!series) continue;
      const drawn = referenceLines(
        series,
        it.e.plan.series,
        it.e.plan.ageType,
        axis,
        patient.gaBirthDays,
        chart.xKind,
        domain,
      );
      if (drawn.length === 0) hidden = true;
      lines.push(...drawn);
    }
    const linesNote = hidden
      ? axis === "chronological" &&
        plotted.some((i) => i.e.plan.kind === "series" && i.e.plan.ageType === "corrected_age")
        ? "Les lignes de référence sont tracées sur l'âge utilisé pour le calcul : afficher l'âge corrigé."
        : axis === "corrected" &&
            plotted.some((i) => i.e.plan.kind === "series" && i.e.plan.ageType === "chronological_age")
          ? "Les lignes de référence sont tracées sur l'âge utilisé pour le calcul : afficher l'âge chronologique."
          : "Certaines lignes de référence ne peuvent pas être tracées sur cet axe."
      : null;
    return { points, segments, breaks, lines, linesNote, domain };
  };

  return {
    id: chart.id,
    title: chart.title,
    yUnit: chart.yUnit,
    xKind: chart.xKind,
    axes: {
      chronological: axisData("chronological"),
      corrected: chart.xKind === "age" && patient.gaBirthDays !== null ? axisData("corrected") : null,
    },
    references: [...references],
    pointCount: plotted.length,
  };
}
