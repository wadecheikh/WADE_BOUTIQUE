/**
 * Courbes de croissance : points, choix du référentiel, calcul, affichage.
 * Toutes les valeurs (référentiel, LMS, mesures) sont FICTIVES : elles servent
 * uniquement à tester la mécanique, jamais un usage clinique.
 * REQ-CLI-008 · REQ-CLI-009 · REQ-CALC-005
 */
import { describe, expect, it } from "vitest";
import { ageTicks, formatPercentile, formatZ, niceScale } from "@/features/growth/components/growth-chart";
import {
  buildChart,
  CHARTS,
  derivePoints,
  evaluatePoint,
  formatAge,
  planPoint,
  recordOf,
  sameAsStored,
  storedFor,
  type Catalog,
  type LoadedSeries,
  type MeasurementInput,
  type PatientInput,
  type StoredResult,
} from "@/features/growth/model";
import { rowFromValues, selectRule, type ReferenceRule, type SeriesForCompute } from "@/lib/growth";

const PATIENT: PatientInput = { birthDate: "2026-01-15", sex: "feminin", gaBirthDays: 32 * 7 + 3, facilityId: "fac" };

function m(
  partial: Partial<MeasurementInput> & Pick<MeasurementInput, "id" | "kind" | "measuredAt">,
): MeasurementInput {
  const weight = partial.kind === "weight";
  return {
    context: "consultation",
    rawValue: weight ? 1800 : 42,
    rawUnit: weight ? "g" : "cm",
    valueNormalized: weight ? 1800 : 42,
    normalizedUnit: weight ? "g" : "cm",
    consultationId: null,
    ...partial,
  };
}

function rule(partial: Partial<ReferenceRule> = {}): ReferenceRule {
  return {
    id: "rule-1",
    facilityId: null,
    context: "postnatal",
    gaBirthMinDays: null,
    gaBirthMaxDays: null,
    pretermOnly: false,
    ageBasis: "chronological_age",
    ageMin: 0,
    ageMax: 1856,
    ageUnit: "day",
    referenceSetCode: "fictif-test@0",
    referenceVersion: "0",
    validationStatus: "clinically_validated",
    ...partial,
  };
}

const SET = {
  id: "set-1",
  code: "fictif-test@0",
  name: "Référentiel fictif",
  publisher: "Aucun",
  version: "0",
  validationStatus: "clinically_validated",
};

function catalog(rules: ReferenceRule[] = [rule()]): Catalog {
  return {
    rules,
    sets: [SET],
    series: [
      {
        id: "s-weight-f",
        referenceSetId: "set-1",
        indicator: "weight_for_age",
        sex: "female",
        ageBasis: "chronological_age",
        ageUnit: "day",
        measurementUnit: "kg",
      },
      {
        id: "s-length-combined",
        referenceSetId: "set-1",
        indicator: "length_height_for_age",
        sex: "combined",
        ageBasis: "chronological_age",
        ageUnit: "month",
        measurementUnit: "cm",
      },
    ],
  };
}

/** Série LMS FICTIVE : L=1, M=2 kg, S=0,1 pour les jours 0 à 400 (valeurs sans signification). */
function fictitiousWeightSeries(): LoadedSeries {
  const rows = Array.from({ length: 401 }, (_, x) =>
    rowFromValues({ x_value: x, l_value: 1, m_value: 2, s_value: 0.1 }),
  );
  const series: SeriesForCompute = {
    referenceSetId: "set-1",
    referenceCode: SET.code,
    referenceVersion: "0",
    validationStatus: "clinically_validated",
    seriesId: "s-weight-f",
    indicator: "weight_for_age",
    measurementUnit: "kg",
    method: "lms",
    xLookup: "exact",
    restricted: false,
    rows: rows.map(({ x, lms }) => ({ x, lms })),
  };
  return new Map([["s-weight-f", series]]);
}

const chartOf = (id: string) => CHARTS.find((c) => c.id === id)!;

describe("derivePoints", () => {
  it("convertit le poids en kg et conserve la saisie d'origine", () => {
    const [p] = derivePoints(PATIENT, [
      m({ id: "w1", kind: "weight", measuredAt: "2026-01-29T09:00:00Z", rawValue: 1.8, rawUnit: "kg" }),
    ]);
    expect(p).toMatchObject({ chart: "poids", value: 1.8, chronoDays: 14, base: { value: 1800, unit: "g" } });
    expect(p!.original).toContain("1,8 kg");
    expect(p!.correctedDays).toBe(14 - (280 - 227));
    expect(p!.pmaDays).toBe(227 + 14);
  });

  it("calcule l'IMC et le poids pour la taille avec la longueur de la même consultation", () => {
    const points = derivePoints(PATIENT, [
      m({ id: "w1", kind: "weight", measuredAt: "2026-02-01T09:00:00Z", consultationId: "c1", valueNormalized: 2000 }),
      m({
        id: "l-other-day",
        kind: "length",
        measuredAt: "2026-02-01T08:00:00Z",
        consultationId: "c0",
        valueNormalized: 40,
      }),
      m({ id: "l1", kind: "length", measuredAt: "2026-02-01T09:00:00Z", consultationId: "c1", valueNormalized: 50 }),
    ]);
    const bmi = points.find((p) => p.chart === "imc")!;
    expect(bmi.value).toBeCloseTo(2 / 0.25, 10);
    expect(bmi.measurementId).toBe("w1");
    const wfl = points.find((p) => p.chart === "poids_taille")!;
    expect(wfl).toMatchObject({ lengthCm: 50, indicators: ["weight_for_length"] });
  });

  it("taille debout → poids pour la taille", () => {
    const points = derivePoints(PATIENT, [
      m({ id: "w1", kind: "weight", measuredAt: "2028-06-01T09:00:00Z" }),
      m({ id: "h1", kind: "height", measuredAt: "2028-06-01T10:00:00Z", valueNormalized: 85 }),
    ]);
    expect(points.find((p) => p.chart === "poids_taille")!.indicators).toEqual(["weight_for_height"]);
  });

  it("sans longueur le même jour : ni IMC ni poids pour la taille", () => {
    const points = derivePoints(PATIENT, [
      m({ id: "w1", kind: "weight", measuredAt: "2026-02-01T09:00:00Z" }),
      m({ id: "l1", kind: "length", measuredAt: "2026-02-02T09:00:00Z" }),
    ]);
    expect(points.map((p) => p.chart).sort()).toEqual(["poids", "taille"]);
  });

  it("ignore une mesure antérieure à la naissance", () => {
    expect(derivePoints(PATIENT, [m({ id: "x", kind: "weight", measuredAt: "2026-01-10T09:00:00Z" })])).toEqual([]);
  });

  it("âge gestationnel inconnu : ni âge corrigé ni âge post-menstruel", () => {
    const [p] = derivePoints({ ...PATIENT, gaBirthDays: null }, [
      m({ id: "w", kind: "weight", measuredAt: "2026-02-01T00:00:00Z" }),
    ]);
    expect(p).toMatchObject({ correctedDays: null, pmaDays: null });
  });
});

describe("planPoint", () => {
  const weight = derivePoints(PATIENT, [m({ id: "w1", kind: "weight", measuredAt: "2026-02-14T09:00:00Z" })])[0]!;

  it("sélectionne la série du sexe et convertit g → kg", () => {
    const plan = planPoint(weight, PATIENT, catalog());
    expect(plan).toMatchObject({ kind: "series", ageType: "chronological_age", x: 30, xUnit: "day", value: 1.8 });
  });

  it("sexe indéterminé : pas de référence", () => {
    expect(planPoint(weight, { ...PATIENT, sex: "indetermine" }, catalog())).toMatchObject({ kind: "none" });
  });

  it("aucune règle : pas de calcul, raison affichée", () => {
    const plan = planPoint(weight, PATIENT, catalog([]));
    expect(plan.kind === "none" && plan.reason).toMatch(/Aucune règle validée/);
  });

  it("règle non validée : ignorée", () => {
    expect(planPoint(weight, PATIENT, catalog([rule({ validationStatus: "pending" })])).kind).toBe("none");
  });

  it("deux règles applicables : aucun choix implicite", () => {
    const plan = planPoint(weight, PATIENT, catalog([rule(), rule({ id: "rule-2" })]));
    expect(plan.kind === "none" && plan.reason).toMatch(/Plusieurs règles/);
  });

  it("référentiel de la règle absent ou non validé", () => {
    const plan = planPoint(weight, PATIENT, { ...catalog(), sets: [{ ...SET, validationStatus: "pending" }] });
    expect(plan.kind === "none" && plan.reason).toMatch(/absent ou non validé/);
  });

  it("règle sur l'âge corrigé : abscisse en âge corrigé", () => {
    const plan = planPoint(weight, PATIENT, catalog([rule({ ageBasis: "corrected_age", ageMin: -200 })]));
    expect(plan).toMatchObject({ kind: "series", ageType: "corrected_age", x: 30 - 53 });
  });

  it("règle réservée aux prématurés : jamais appliquée si l'âge gestationnel est inconnu", () => {
    const plan = planPoint(weight, { ...PATIENT, gaBirthDays: null }, catalog([rule({ pretermOnly: true })]));
    expect(plan.kind).toBe("none");
  });

  it("série mixte utilisée à défaut de série sexuée ; mois révolus pour une table mensuelle", () => {
    const length = derivePoints(PATIENT, [m({ id: "l1", kind: "length", measuredAt: "2026-04-20T09:00:00Z" })])[0]!;
    const plan = planPoint(length, PATIENT, catalog());
    expect(plan).toMatchObject({ kind: "series", series: { id: "s-length-combined" }, x: 3, xUnit: "month" });
  });

  it("courbe sans série dans le référentiel", () => {
    const pc = derivePoints(PATIENT, [
      m({ id: "h", kind: "head_circumference", measuredAt: "2026-02-14T09:00:00Z" }),
    ])[0]!;
    const plan = planPoint(pc, PATIENT, catalog());
    expect(plan.kind === "none" && plan.reason).toMatch(/pas de série/);
  });
});

describe("selectRule avec âge gestationnel inconnu", () => {
  it("applique une règle indépendante du terme, jamais une règle bornée par le terme", () => {
    const situation = {
      facilityId: "fac",
      context: "postnatal" as const,
      gaBirthDays: null,
      ages: { chronological_age: 10 },
    };
    expect(selectRule([rule()], situation).kind).toBe("selected");
    expect(selectRule([rule({ gaBirthMinDays: 168 })], situation).kind).toBe("none");
  });
});

describe("calcul, enregistrement, affichage", () => {
  const loaded = fictitiousWeightSeries();
  const measures = [
    m({ id: "w1", kind: "weight", measuredAt: "2026-01-20T09:00:00Z", valueNormalized: 2000 }),
    m({ id: "w2", kind: "weight", measuredAt: "2026-02-10T09:00:00Z", valueNormalized: 2200 }),
    m({ id: "w3", kind: "weight", measuredAt: "2026-06-01T09:00:00Z", valueNormalized: 4000 }),
    m({ id: "w4", kind: "weight", measuredAt: "2027-04-01T09:00:00Z", valueNormalized: 8000 }),
  ];
  const points = derivePoints(PATIENT, measures);
  const evaluated = points.map((p) => evaluatePoint(p, planPoint(p, PATIENT, catalog()), loaded));

  it("z-score à la médiane fictive = 0, percentile 50", () => {
    expect(evaluated[0]!.result).toMatchObject({ status: "computed", zScore: 0, percentile: 50 });
  });

  it("hors de la plage du référentiel : pas de z-score", () => {
    expect(evaluated[3]!.result).toMatchObject({ status: "out_of_range", zScore: null });
  });

  it("le résultat à enregistrer porte la règle, le référentiel, la série et la version du moteur", () => {
    expect(recordOf(evaluated[0]!)).toMatchObject({
      measurementId: "w1",
      indicator: "weight_for_age",
      ruleId: "rule-1",
      referenceSetId: "set-1",
      seriesId: "s-weight-f",
      engineVersion: "croissance-1.0.0",
      xUnit: "day",
    });
  });

  it("comparaison avec le résultat enregistré", () => {
    const record = recordOf(evaluated[0]!)!;
    const stored: StoredResult = {
      id: "r1",
      measurementId: "w1",
      indicator: "weight_for_age",
      seriesId: "s-weight-f",
      referenceCode: SET.code,
      referenceVersion: "0",
      status: "computed",
      zScore: record.zScore,
      percentile: record.percentile,
      engineVersion: record.engineVersion,
      ageType: "chronological_age",
      computedAt: "2026-02-01T00:00:00Z",
    };
    expect(sameAsStored(record, stored)).toBe(true);
    expect(sameAsStored(record, { ...stored, seriesId: "autre" })).toBe(false);
    expect(sameAsStored(record, undefined)).toBe(false);
    expect(storedFor(points[0]!, chartOf("poids"), [stored])).toBe(stored);
  });

  const model = buildChart(chartOf("poids"), {
    patient: PATIENT,
    evaluated,
    stored: [],
    loaded,
    openFlags: new Set(["w2"]),
  });

  it("interrompt le tracé au-delà de 60 jours entre deux mesures", () => {
    expect(model.axes.chronological.segments.map((s) => s.length)).toEqual([2, 1, 1]);
  });

  it("interrompt le tracé à chaque changement de référence", () => {
    const withBirth = derivePoints(PATIENT, [{ ...measures[0]!, context: "birth" }, measures[1]!]);
    const chart = buildChart(chartOf("poids"), {
      patient: PATIENT,
      evaluated: withBirth.map((p) => evaluatePoint(p, planPoint(p, PATIENT, catalog()), loaded)),
      stored: [],
      loaded,
      openFlags: new Set(),
    });
    expect(chart.axes.chronological.segments.map((s) => s.length)).toEqual([1, 1]);
    expect(chart.axes.chronological.breaks).toEqual({ gap: false, reference: true });
  });

  it("signale sans diagnostiquer : contrôle de qualité ouvert, hors plage", () => {
    const [p1, p2, , p4] = model.axes.chronological.points;
    expect(p1!.flags).toEqual([]);
    expect(p2!.flags[0]).toMatch(/à vérifier/);
    expect(p4!.flags[0]).toMatch(/Hors de la plage/);
    expect(p1!.recordState).toBe("non enregistré");
    expect(p1!.reference).toBe("fictif-test@0, version 0");
  });

  it("lignes de z −3, −2, 0, +2, +3 sur l'axe de l'âge utilisé pour le calcul", () => {
    const labels = model.axes.chronological.lines.map((l) => l.label);
    expect(labels).toEqual(["z −3", "z −2", "z 0 (médiane)", "z +2", "z +3"]);
    const median = model.axes.chronological.lines.find((l) => l.z === 0)!;
    expect(median.points.every((p) => p.y === 2)).toBe(true);
    // Calcul en âge chronologique : pas de ligne sur l'axe de l'âge corrigé.
    expect(model.axes.corrected!.lines).toEqual([]);
    expect(model.axes.corrected!.linesNote).toMatch(/âge chronologique/);
  });

  it("attribution : nom, éditeur, version et code du référentiel", () => {
    expect(model.references).toEqual(["Référence : Référentiel fictif (Aucun), version 0 [fictif-test@0]"]);
  });

  it("sans référentiel : points affichés, aucune ligne, raison donnée", () => {
    const bare = buildChart(chartOf("poids"), {
      patient: PATIENT,
      evaluated: points.map((p) => evaluatePoint(p, planPoint(p, PATIENT, catalog([])), new Map())),
      stored: [],
      loaded: new Map(),
      openFlags: new Set(),
    });
    expect(bare.axes.chronological.points).toHaveLength(4);
    expect(bare.axes.chronological.lines).toEqual([]);
    expect(bare.axes.chronological.points[0]!.zScore).toBeNull();
    expect(bare.references).toEqual([]);
  });
});

describe("lecture des tables", () => {
  it("lignes z publiées sans LMS", () => {
    const row = rowFromValues({ x_value: "5", z_minus_2: "1", z_0: "2", z_plus_2: "3" });
    expect(row).toMatchObject({
      kind: "lines",
      x: 5,
      lines: [
        { z: -2, value: 1 },
        { z: 0, value: 2 },
        { z: 2, value: 3 },
      ],
    });
  });
  it("centiles convertis en z", () => {
    const row = rowFromValues({ x_value: 1, p3: 1, p50: 2, p97: 3 });
    expect(row.lines![1]!.value).toBe(2);
    expect(row.lines![1]!.z).toBeCloseTo(0, 12);
  });
});

describe("formats", () => {
  it("âges", () => {
    expect(formatAge(5)).toBe("5 j");
    expect(formatAge(-53)).toBe("−7 sem 4 j");
    expect(formatAge(200)).toBe("6 mois");
    expect(formatAge(800)).toBe("2 ans 2 mois");
  });
  it("z-score et percentile", () => {
    expect(formatZ(-1.234)).toBe("−1,23");
    expect(formatZ(2)).toBe("+2");
    expect(formatZ(null)).toBe("—");
    expect(formatPercentile(97.25)).toBe("97,3e");
  });
  it("graduations régulières de l'axe des valeurs", () => {
    expect(niceScale([1.65, 8.4]).ticks).toEqual([0, 2, 4, 6, 8, 10]);
    expect(niceScale([1.65, 5.2]).ticks).toEqual([1, 2, 3, 4, 5, 6]);
    expect(niceScale([]).ticks).toEqual([0, 1]);
  });
  it("graduations en semaines, mois puis années", () => {
    expect(ageTicks([0, 60]).ticks).toEqual([0, 14, 28, 42, 56]);
    expect(ageTicks([-20, 40]).format(-14)).toBe("−2 sem");
    expect(ageTicks([0, 365]).format(30.4375 * 6)).toBe("6 mois");
    expect(ageTicks([0, 2000]).format(30.4375 * 24)).toBe("2 ans");
  });
});
