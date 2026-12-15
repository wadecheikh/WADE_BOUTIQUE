/**
 * REQ-CALC-002 / 003 / 004 / 005 / 008 — moteur de calcul.
 * Paramètres SYNTHÉTIQUES uniquement : aucune valeur de référence médicale.
 * Les attendus proviennent d'identités mathématiques, jamais de valeurs recopiées.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  bodyMassIndex,
  chronologicalAgeDays,
  completedMonths,
  computeGrowth,
  correctedAgeDays,
  curveLine,
  formatGestationalAge,
  formatReferenceAttribution,
  gestationalDays,
  linesFromCentiles,
  normalCdf,
  normalPdf,
  normalQuantile,
  postmenstrualAgeDays,
  selectRule,
  toReferenceUnit,
  valueFromLms,
  zFromLines,
  zFromLms,
  type ReferenceRule,
  type SeriesForCompute,
} from "@/lib/growth";

const SYNTH = { l: 0.3, m: 10, s: 0.12 };

function simpson(f: (x: number) => number, a: number, b: number, n = 20000): number {
  const h = (b - a) / n;
  let sum = f(a) + f(b);
  for (let i = 1; i < n; i += 1) sum += f(a + i * h) * (i % 2 ? 4 : 2);
  return (sum * h) / 3;
}

describe("REQ-CALC-004 Loi normale", () => {
  it("Φ concorde avec l'intégration numérique de la densité", () => {
    for (const z of [-5, -3, -2.5, -2, -1, -0.3, 0, 0.3, 1, 2, 2.5, 3, 5]) {
      const integral = 0.5 + Math.sign(z) * simpson(normalPdf, 0, Math.abs(z));
      expect(normalCdf(z)).toBeCloseTo(integral, 12);
    }
  });
  it("Φ(0) = 1/2, symétrie et monotonie", () => {
    expect(normalCdf(0)).toBe(0.5);
    for (let z = -8; z <= 8; z += 0.25) {
      expect(normalCdf(z) + normalCdf(-z)).toBeCloseTo(1, 14);
      expect(normalCdf(z + 0.25)).toBeGreaterThan(normalCdf(z));
    }
  });
  it("Φ⁻¹ est l'inverse de Φ et refuse 0 et 1", () => {
    for (const p of [1e-6, 0.01, 0.03, 0.5, 0.97, 0.999]) expect(normalCdf(normalQuantile(p))).toBeCloseTo(p, 12);
    expect(() => normalQuantile(0)).toThrow();
    expect(() => normalQuantile(1)).toThrow();
  });
});

describe("REQ-CALC-004 Méthode LMS", () => {
  it("z → mesure → z redonne le même z (non restreint)", () => {
    for (const z of [-4, -3, -2, -1, 0, 1, 2, 3, 4]) {
      expect(zFromLms(valueFromLms(z, SYNTH, { restricted: false }), SYNTH, { restricted: false })).toBeCloseTo(z, 12);
    }
  });
  it("z = 0 exactement à la médiane, signe correct de part et d'autre", () => {
    expect(zFromLms(SYNTH.m, SYNTH, { restricted: false })).toBe(0);
    expect(zFromLms(9.9, SYNTH, { restricted: false })).toBeLessThan(0);
    expect(zFromLms(10.1, SYNTH, { restricted: false })).toBeGreaterThan(0);
  });
  it("L = 0 : forme logarithmique", () => {
    const lms = { l: 0, m: 10, s: 0.1 };
    expect(zFromLms(10 * Math.exp(0.2), lms, { restricted: false })).toBeCloseTo(2, 12);
  });
  it("L = 1 : distribution normale (z = (y − M)/(M·S))", () => {
    const lms = { l: 1, m: 50, s: 0.04 };
    expect(zFromLms(54, lms, { restricted: false })).toBeCloseTo(2, 12);
  });
  it("restreinte : identique dans [−3 ; +3], linéaire au-delà avec l'écart 2–3", () => {
    const opt = { restricted: true };
    for (const z of [-3, -2, -1.99, 0, 2, 2.99, 3])
      expect(zFromLms(valueFromLms(z, SYNTH, opt), SYNTH, opt)).toBeCloseTo(z, 12);
    const sd2 = valueFromLms(2, SYNTH, { restricted: false });
    const sd3 = valueFromLms(3, SYNTH, { restricted: false });
    expect(zFromLms(sd3 + 1.5 * (sd3 - sd2), SYNTH, opt)).toBeCloseTo(4.5, 12);
    const sd2n = valueFromLms(-2, SYNTH, { restricted: false });
    const sd3n = valueFromLms(-3, SYNTH, { restricted: false });
    expect(zFromLms(sd3n - 0.5 * (sd2n - sd3n), SYNTH, opt)).toBeCloseTo(-3.5, 12);
    for (const z of [-6, -4.2, 3.7, 6]) expect(zFromLms(valueFromLms(z, SYNTH, opt), SYNTH, opt)).toBeCloseTo(z, 12);
  });
  it("valeurs proches de −3, −2, 0, +2, +3 et continuité aux bornes", () => {
    const opt = { restricted: true };
    for (const z of [-3, -2, 0, 2, 3]) {
      const v = valueFromLms(z, SYNTH, opt);
      expect(zFromLms(v * (1 - 1e-9), SYNTH, opt)).toBeLessThan(z);
      expect(zFromLms(v * (1 + 1e-9), SYNTH, opt)).toBeGreaterThan(z);
      expect(Math.abs(zFromLms(v * (1 + 1e-9), SYNTH, opt) - z)).toBeLessThan(1e-6);
    }
  });
  it("refuse une mesure nulle, négative ou des paramètres invalides", () => {
    expect(() => zFromLms(0, SYNTH, { restricted: false })).toThrow();
    expect(() => zFromLms(-1, SYNTH, { restricted: false })).toThrow();
    expect(() => zFromLms(10, { l: 1, m: 0, s: 0.1 }, { restricted: false })).toThrow();
  });
});

describe("REQ-CALC-004 Tables de lignes (z ou centiles)", () => {
  const lines = [-3, -2, -1, 0, 1, 2, 3].map((z) => ({ z, value: 20 + 2 * z }));
  it("interpole entre deux lignes et retrouve chaque ligne exactement", () => {
    for (const l of lines) expect(zFromLines(l.value, lines)).toEqual({ kind: "within", z: l.z });
    expect(zFromLines(21, lines)).toEqual({ kind: "within", z: 0.5 });
  });
  it("n'extrapole jamais au-delà des lignes extrêmes", () => {
    expect(zFromLines(13.9, lines)).toEqual({ kind: "below", boundZ: -3 });
    expect(zFromLines(26.1, lines)).toEqual({ kind: "above", boundZ: 3 });
  });
  it("convertit les centiles en z via Φ⁻¹", () => {
    const converted = linesFromCentiles([{ centile: 50, value: 3 }]);
    expect(converted[0]!.z).toBeCloseTo(0, 12);
  });
  it("refuse des lignes non croissantes", () => {
    expect(() =>
      zFromLines(1, [
        { z: 0, value: 2 },
        { z: 1, value: 2 },
      ]),
    ).toThrow();
  });
});

describe("REQ-CALC-002 REQ-CALC-003 Unités et âges", () => {
  it("convertit g → kg et mm → cm sans perte", () => {
    expect(toReferenceUnit(3250, "g", "kg")).toBe(3.25);
    expect(toReferenceUnit(3.25, "kg", "kg")).toBe(3.25);
    expect(toReferenceUnit(495, "mm", "cm")).toBe(49.5);
    expect(() => toReferenceUnit(1, "lb", "kg")).toThrow();
    expect(bodyMassIndex(16, 100)).toBe(16);
  });
  it("âge chronologique en jours exacts, années bissextiles comprises", () => {
    expect(chronologicalAgeDays("2024-02-28", "2024-03-01")).toBe(2);
    expect(chronologicalAgeDays("2023-02-28", "2023-03-01")).toBe(1);
    expect(chronologicalAgeDays("2025-01-01", "2025-01-01")).toBe(0);
    expect(() => chronologicalAgeDays("2025-01-02", "2025-01-01")).toThrow();
    expect(() => chronologicalAgeDays("2025-02-30", "2025-03-01")).toThrow();
  });
  it("semaines + jours de gestation, âge post-menstruel et corrigé", () => {
    expect(gestationalDays(32, 6)).toBe(230);
    expect(gestationalDays(33, 0)).toBe(231);
    expect(formatGestationalAge(230)).toBe("32+6");
    expect(() => gestationalDays(30, 7)).toThrow();
    expect(postmenstrualAgeDays(196, 14)).toBe(210);
    expect(correctedAgeDays(196, 84)).toBe(0);
    expect(correctedAgeDays(196, 14)).toBe(-70);
    expect(correctedAgeDays(280, 30)).toBe(30);
  });
  it("mois révolus selon la convention 30,4375 jours", () => {
    expect(completedMonths(1826)).toBe(59);
    expect(completedMonths(1827)).toBe(60);
    expect(completedMonths(1856)).toBe(60);
    expect(completedMonths(1857)).toBe(61);
  });
});

/** Règles de test : bornes énoncées par le cahier des charges, codes fictifs. */
function rule(partial: Partial<ReferenceRule> & Pick<ReferenceRule, "id" | "referenceSetCode">): ReferenceRule {
  return {
    facilityId: null,
    context: "postnatal",
    gaBirthMinDays: null,
    gaBirthMaxDays: null,
    pretermOnly: false,
    ageBasis: "chronological_age",
    ageMin: null,
    ageMax: null,
    ageUnit: "month",
    referenceVersion: "test",
    validationStatus: "clinically_validated",
    ...partial,
  };
}
const RULES: ReferenceRule[] = [
  rule({
    id: "vp",
    context: "birth",
    referenceSetCode: "ig-vp@test",
    gaBirthMinDays: 168,
    gaBirthMaxDays: 230,
    ageBasis: "gestational_age_at_birth",
    ageUnit: "day",
  }),
  rule({
    id: "nb",
    context: "birth",
    referenceSetCode: "ig-nb@test",
    gaBirthMinDays: 231,
    gaBirthMaxDays: 300,
    ageBasis: "gestational_age_at_birth",
    ageUnit: "day",
  }),
  rule({ id: "w05", referenceSetCode: "who-0-5@test", ageMin: 0, ageMax: 60 }),
  rule({ id: "w519", referenceSetCode: "who-5-19@test", ageMin: 61, ageMax: 228 }),
];

describe("REQ-CALC-005 Choix du référentiel par règles validées", () => {
  const sit = (context: "birth" | "postnatal", gaBirthDays: number, days: number) => ({
    facilityId: "f1",
    context,
    gaBirthDays,
    ages: { gestational_age_at_birth: gaBirthDays, chronological_age: days },
  });
  it("bornes de gestation 32+6 / 33+0", () => {
    expect(selectRule(RULES, sit("birth", 230, 0))).toMatchObject({ kind: "selected", rule: { id: "vp" } });
    expect(selectRule(RULES, sit("birth", 231, 0))).toMatchObject({ kind: "selected", rule: { id: "nb" } });
    expect(selectRule(RULES, sit("birth", 167, 0))).toEqual({ kind: "none" });
  });
  it("transition entre deux référentiels à 60 / 61 mois révolus", () => {
    expect(selectRule(RULES, sit("postnatal", 280, 1856))).toMatchObject({ rule: { id: "w05" }, age: 60 });
    expect(selectRule(RULES, sit("postnatal", 280, 1857))).toMatchObject({ rule: { id: "w519" }, age: 61 });
    expect(selectRule(RULES, sit("postnatal", 280, 6970))).toMatchObject({ rule: { id: "w519" }, age: 228 });
    expect(selectRule(RULES, sit("postnatal", 280, 6971))).toEqual({ kind: "none" });
  });
  it("ignore les règles non validées et refuse l'ambiguïté", () => {
    const pending = RULES.map((r) => ({ ...r, validationStatus: "pending" as const }));
    expect(selectRule(pending, sit("postnatal", 280, 10))).toEqual({ kind: "none" });
    const dup = [...RULES, rule({ id: "dup", referenceSetCode: "x@test", ageMin: 0, ageMax: 12 })];
    expect(selectRule(dup, sit("postnatal", 280, 10)).kind).toBe("ambiguous");
  });
  it("âge corrigé : la règle utilise la base d'âge déclarée", () => {
    const corrected = [
      rule({
        id: "corr",
        referenceSetCode: "who-0-5@test",
        ageBasis: "corrected_age",
        ageMin: 0,
        ageMax: 24,
        pretermOnly: true,
      }),
    ];
    const s = {
      facilityId: "f1",
      context: "postnatal" as const,
      gaBirthDays: 210,
      ages: { corrected_age: correctedAgeDays(210, 100) },
    };
    expect(selectRule(corrected, s)).toMatchObject({ kind: "selected", age: 0 });
    expect(selectRule(corrected, { ...s, gaBirthDays: 266 })).toEqual({ kind: "none" });
  });
});

function synthSeries(partial: Partial<SeriesForCompute> = {}): SeriesForCompute {
  return {
    referenceSetId: "set-1",
    referenceCode: "who-0-5@test",
    referenceVersion: "test",
    validationStatus: "clinically_validated",
    seriesId: "series-1",
    indicator: "weight_for_age",
    measurementUnit: "kg",
    method: "lms",
    xLookup: "exact",
    restricted: true,
    rows: [0, 1, 2].map((x) => ({ x, lms: { ...SYNTH, m: SYNTH.m + x } })),
    ...partial,
  };
}

describe("REQ-CALC-008 Résultat traçable", () => {
  it("chaque résultat calculé porte le référentiel, sa version et la version du moteur", () => {
    const r = computeGrowth(synthSeries(), 1, 11);
    expect(r).toMatchObject({
      status: "computed",
      referenceSetId: "set-1",
      referenceVersion: "test",
      seriesId: "series-1",
      zScore: 0,
      percentile: 50,
    });
    expect(r.engineVersion).toMatch(/^croissance-/);
  });
  it("aucun calcul avec un référentiel non validé", () => {
    expect(computeGrowth(synthSeries({ validationStatus: "pending" }), 1, 11)).toMatchObject({
      status: "reference_not_validated",
      zScore: null,
    });
  });
  it("hors plage ou âge absent de la table exacte : pas d'extrapolation", () => {
    expect(computeGrowth(synthSeries(), 3, 11).status).toBe("out_of_range");
    expect(computeGrowth(synthSeries(), 0.5, 11).status).toBe("out_of_range");
    expect(computeGrowth(synthSeries({ xLookup: "linear" }), 0.5, 10.5)).toMatchObject({
      status: "computed",
      zScore: 0,
    });
  });
  it("valeur inhabituelle signalée, jamais supprimée silencieusement", () => {
    expect(computeGrowth(synthSeries(), 1, 30, { zMin: -5, zMax: 5 }).status).toBe("implausible");
  });
  it("tables de lignes : position bornée au-delà des lignes extrêmes", () => {
    const s = synthSeries({
      method: "interpolation",
      rows: [
        {
          x: 231,
          lines: [
            { z: -2, value: 1 },
            { z: 0, value: 2 },
            { z: 2, value: 3 },
          ],
        },
      ],
    });
    expect(computeGrowth(s, 231, 2.5)).toMatchObject({ status: "computed", zScore: 1 });
    expect(computeGrowth(s, 231, 3.5)).toMatchObject({ status: "out_of_range", bound: { side: "above", z: 2 } });
  });
  it("tracé d'une ligne de courbe à partir des paramètres", () => {
    expect(curveLine(synthSeries(), 0).map((p) => p.value)).toEqual([10, 11, 12]);
  });
  it("attribution obligatoire sur graphiques et exports", () => {
    const id = {
      code: "who-0-5@test",
      name: "Référentiel fictif",
      publisher: "Éditeur fictif",
      version: "test",
      validationStatus: "clinically_validated",
    };
    expect(formatReferenceAttribution(id)).toBe(
      "Référence : Référentiel fictif (Éditeur fictif), version test [who-0-5@test]",
    );
    expect(formatReferenceAttribution({ ...id, validationStatus: "pending" })).toContain("NON VALIDÉ");
    expect(() => formatReferenceAttribution({ ...id, version: " " })).toThrow();
  });
});

describe("REQ-CALC-007 Aucune dépendance à un site externe en fonctionnement", () => {
  it("le code applicatif ne contacte jamais who.int ni intergrowth21.com", () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx|js|mjs)$/.test(name)) files.push(p);
      }
    };
    walk(join(__dirname, "../../../src"));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) expect(readFileSync(f, "utf8"), f).not.toMatch(/who\.int|intergrowth21/i);
  });
});
