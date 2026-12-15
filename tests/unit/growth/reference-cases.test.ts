/**
 * REQ-CALC-009 — Comparaison avec les outils officiels (mécanique uniquement).
 * Série SYNTHÉTIQUE. Les « résultats officiels » ci-dessous sont des valeurs de
 * plomberie qui testent le comparateur, jamais des attendus médicaux.
 */
import { describe, expect, it } from "vitest";
import type { SeriesForCompute } from "@/lib/growth";
import {
  compareCases,
  generateCases,
  TARGET_Z,
  type OfficialResult,
} from "../../../scripts/growth/lib/reference-cases";
import { lookupFor } from "../../../scripts/growth/lib/load-series";

const series: SeriesForCompute = {
  referenceSetId: "s",
  referenceCode: "who-0-5@synth",
  referenceVersion: "synth",
  validationStatus: "pending",
  seriesId: "x",
  indicator: "weight_for_age",
  measurementUnit: "kg",
  method: "lms",
  xLookup: "exact",
  restricted: true,
  rows: Array.from({ length: 101 }, (_, x) => ({ x, lms: { l: 0.2, m: 5 + x / 10, s: 0.1 } })),
};
const axis = { ageBasis: "chronological_age", ageUnit: "day" };

describe("REQ-CALC-009 Génération des cas", () => {
  const cases = generateCases(series, "female", axis);
  it("couvre bornes, âges intermédiaires, z visés et conversions g/kg", () => {
    expect(cases.some((c) => c.purpose.startsWith("borne_inferieure") && c.x_value === "0")).toBe(true);
    expect(cases.some((c) => c.purpose.startsWith("borne_superieure") && c.x_value === "100")).toBe(true);
    expect(cases.filter((c) => c.purpose.startsWith("age_intermediaire")).length).toBeGreaterThan(0);
    for (const z of [-3, -2, 0, 2, 3, -5, 5, -0.01, 0.01])
      expect(cases.some((c) => c.purpose.includes(`z_vise=${z};`) || c.purpose.endsWith(`z_vise=${z}`))).toBe(true);
    expect(cases.some((c) => c.unit === "g")).toBe(true);
    expect(TARGET_Z).toContain(0);
  });
  it("exprime l'âge exact en jours par des dates fictives", () => {
    const c = cases.find((k) => k.x_value === "25")!;
    expect(c.birth_date).toBe("2020-01-01");
    expect(c.measurement_date).toBe("2020-01-26");
  });
  it("exprime l'âge gestationnel en semaines + jours", () => {
    const ga = generateCases(
      { ...series, rows: [231, 232, 300].map((x) => ({ x, lms: { l: 1, m: 3, s: 0.1 } })) },
      "male",
      {
        ageBasis: "gestational_age_at_birth",
        ageUnit: "day",
      },
    );
    expect(ga.map((c) => c.gestational_age)).toContain("33+0");
    expect(ga.map((c) => c.gestational_age)).toContain("42+6");
  });
  it("identifiants uniques et stables", () => {
    expect(new Set(cases.map((c) => c.case_id)).size).toBe(cases.length);
    expect(generateCases(series, "female", axis)).toEqual(cases);
  });
  it("mode de lecture de l'abscisse par famille", () => {
    expect(lookupFor("who-0-5", "day")).toBe("exact");
    expect(lookupFor("intergrowth-preterm-postnatal", "week")).toBe("linear");
  });
});

describe("REQ-CALC-009 Comparateur", () => {
  const cases = generateCases(series, "female", axis).slice(0, 4);
  const engineZ = (i: number) =>
    compareCases([cases[i]!], [], () => series, { z: 0, percentile: 0 }).lines[0]!.z_engine!;
  const official = (dz: number[]): OfficialResult[] =>
    cases.map((c, i) => ({
      case_id: c.case_id,
      z_official: String(engineZ(i) + (dz[i] ?? 0)),
      percentile_official: "",
      tool: "PLOMBERIE",
      tool_version: "0",
    }));

  it("conforme seulement si tous les cas sont présents et dans la tolérance", () => {
    expect(compareCases(cases, official([0, 0, 0, 0]), () => series, { z: 0.01, percentile: 1 }).summary.passed).toBe(
      true,
    );
    const r = compareCases(cases, official([0, 0.02, 0, 0]), () => series, { z: 0.01, percentile: 1 });
    expect(r.summary).toMatchObject({ passed: false, ecart: 1 });
  });
  it("un cas sans résultat officiel est « manquant », jamais complété", () => {
    const r = compareCases(cases, official([0, 0, 0, 0]).slice(1), () => series, { z: 1, percentile: 100 });
    expect(r.summary).toMatchObject({ passed: false, manquant: 1 });
  });
  it("un résultat officiel vide face à un z calculé est un statut différent", () => {
    const o = official([0, 0, 0, 0]);
    o[0]!.z_official = "";
    expect(compareCases(cases, o, () => series, { z: 1, percentile: 100 }).summary.statut_different).toBe(1);
  });
  it("aucun cas : jamais conforme", () => {
    expect(compareCases([], [], () => series, { z: 1, percentile: 1 }).summary.passed).toBe(false);
  });
});
