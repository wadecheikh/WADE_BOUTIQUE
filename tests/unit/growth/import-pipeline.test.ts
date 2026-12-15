/**
 * REQ-CALC-007 Chaîne d'import des référentiels officiels.
 * Toutes les valeurs utilisées ici sont SYNTHÉTIQUES (aucune signification clinique).
 */
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FAMILIES, normalizeHeader } from "../../../scripts/growth/lib/families";
import {
  analyzeSheet,
  buildReport,
  checkFileName,
  parseCsvText,
  readTables,
  sampleRows,
  sha256,
  type SheetTable,
} from "../../../scripts/growth/lib/pipeline";

const who05 = FAMILIES["who-0-5"];
const wfa = who05.indicators.find((i) => i.indicator === "weight_for_age")!;
const igNewborn = FAMILIES["intergrowth-newborn"];
const igWeight = igNewborn.indicators[0]!;

function synthTable(lastDay = 1856, mutate?: (rows: string[][]) => void): SheetTable {
  const rows = [["Day", "L", "M", "S", "SD3neg", "SD0", "SD3"]];
  for (let d = 0; d <= lastDay; d += 1) rows.push([String(d), "1", `${10 + d}.5`, "0.1", "1", "2", "3"]);
  mutate?.(rows);
  return { name: "synthetique", rows };
}

const codes = (t: SheetTable, profile = wfa, family = who05) =>
  analyzeSheet(t, family, profile)
    .issues.filter((i) => i.level === "error")
    .map((i) => i.code);

describe("REQ-CALC-007 Lecture exacte des fichiers", () => {
  it("lit un .xlsx en conservant le texte exact des nombres", async () => {
    const tables = await readTables(join(__dirname, "../../fixtures/growth/wfa-girls-synthetique.xlsx"), "xlsx");
    expect(tables[0]?.rows[1]?.[2]).toBe("10.12345678901234");
    expect(tables[0]?.rows).toHaveLength(1858);
  });

  it("refuse toute autre extension", async () => {
    await expect(readTables("x.pdf", "pdf")).rejects.toThrow("Extension refusée");
  });

  it("lit un CSV quel que soit le séparateur, sans convertir les valeurs", () => {
    expect(parseCsvText("Day;L;M\n0;1;3.2300\n")).toEqual([
      ["Day", "L", "M"],
      ["0", "1", "3.2300"],
    ]);
    expect(parseCsvText("Day,L\n0,1.10\n")[1]).toEqual(["0", "1.10"]);
  });

  it("normalise uniquement les noms de colonnes", () => {
    expect(normalizeHeader(" Length (cm) ")).toBe("length");
    expect(normalizeHeader("SD3neg")).toBe("sd3neg");
    expect(normalizeHeader("+2 SD")).toBe("+2 sd");
  });
});

describe("REQ-CALC-007 Contrôles de structure et de contenu", () => {
  it("accepte un tableau conforme et conserve les valeurs à l'identique", () => {
    const analysis = analyzeSheet(synthTable(), who05, wfa);
    expect(analysis.issues.filter((i) => i.level === "error")).toEqual([]);
    expect(analysis.rows[3]?.values.m_value).toBe("13.5");
    expect(analysis.minX).toBe("0");
    expect(analysis.maxX).toBe("1856");
  });

  it("refuse une colonne inattendue mais signale les colonnes connues non stockées", () => {
    const t = synthTable(1856, (rows) => {
      rows[0]!.push("Commentaire");
      rows.slice(1).forEach((r) => r.push(""));
    });
    expect(codes(t)).toContain("unexpected_column");
    const ignored = synthTable(1856, (rows) => {
      rows[0]!.push("SD4");
      rows.slice(1).forEach((r) => r.push("9"));
    });
    const analysis = analyzeSheet(ignored, who05, wfa);
    expect(analysis.issues.some((i) => i.code === "ignored_column" && i.level === "warning")).toBe(true);
  });

  it("refuse l'absence des colonnes L, M, S pour un référentiel LMS", () => {
    const t: SheetTable = {
      name: "x",
      rows: [
        ["Day", "SD0"],
        ["0", "1"],
      ],
    };
    expect(codes(t)).toContain("missing_lms");
  });

  it("détecte les doublons, les lignes manquantes et l'ordre", () => {
    expect(codes(synthTable(1856, (rows) => rows.splice(10, 1)))).toContain("missing_rows");
    expect(codes(synthTable(1856, (rows) => rows.splice(10, 0, [...rows[10]!])))).toContain("duplicate_x");
  });

  it("vérifie l'intervalle d'âge attendu", () => {
    expect(codes(synthTable(1500))).toContain("range_incomplete");
  });

  it("ne complète jamais une valeur absente et refuse une valeur non numérique", () => {
    expect(codes(synthTable(1856, (rows) => (rows[5]![2] = "")))).toContain("missing_value");
    expect(codes(synthTable(1856, (rows) => (rows[5]![2] = "3,2")))).toContain("not_numeric");
  });

  it("refuse M ou S non positifs et des lignes z non croissantes", () => {
    expect(codes(synthTable(1856, (rows) => (rows[5]![3] = "0")))).toContain("s_not_positive");
    expect(codes(synthTable(1856, (rows) => (rows[5]![6] = "1")))).toContain("lines_not_increasing");
  });

  it("refuse un nom de fichier qui ne correspond pas à l'indicateur ou au sexe annoncés", () => {
    expect(checkFileName("wfa-girls-zscore.xlsx", who05, wfa, "female")).toEqual([]);
    expect(checkFileName("wfa-boys-zscore.xlsx", who05, wfa, "female").map((i) => i.code)).toContain(
      "file_sex_mismatch",
    );
    expect(checkFileName("lhfa-girls.xlsx", who05, wfa, "female").map((i) => i.code)).toContain(
      "file_indicator_mismatch",
    );
  });

  it("convertit exactement « semaines+jours » en jours et garde la ligne source", () => {
    const rows = [["Gestational age (weeks+days)", "3rd", "50th", "97th"]];
    for (let d = 231; d <= 300; d += 1) rows.push([`${Math.floor(d / 7)}+${d % 7}`, "1", "2", "3"]);
    const analysis = analyzeSheet({ name: "s", rows }, igNewborn, igWeight);
    expect(analysis.issues.filter((i) => i.level === "error")).toEqual([]);
    expect(analysis.rows[0]?.xValue).toBe("231");
    expect(analysis.rows[0]?.gestationalDays).toBe(231);
    expect(analysis.rows[0]?.sourceRow).toContain("33+0");
  });

  it("refuse un terme hors de la plage de la famille (Newborn Size : 231–300 j)", () => {
    const rows = [
      ["Gestational age", "50th"],
      ["32+6", "2"],
    ];
    expect(codes({ name: "s", rows }, igWeight, igNewborn)).toContain("x_out_of_range");
  });
});

describe("REQ-CALC-007 Rapport d'import", () => {
  const base = {
    generatedAt: "2026-01-01T00:00:00.000Z",
    family: "who-0-5",
    setCode: "who-0-5@test",
    setVersion: "test",
    sourceUrl: who05.sourceUrl,
    sheets: [],
    selectedSheet: "synthetique",
    indicator: "weight_for_age",
    sex: "female" as const,
    measurementUnit: "kg",
    axis: null,
    columnMapping: {},
  };

  it("échoue si l'empreinte ne correspond pas", () => {
    const analysis = analyzeSheet(synthTable(), who05, wfa);
    const report = buildReport(
      {
        ...base,
        file: { name: "f", extension: "xlsx", sizeBytes: 1, sha256: "a", expectedSha256: "b", hashMatches: false },
      },
      analysis,
    );
    expect(report.status).toBe("failed");
    expect(report.errors[0]?.code).toBe("sha256_mismatch");
  });

  it("réussit sans erreur et fournit un échantillon reproductible incluant les bornes", () => {
    const analysis = analyzeSheet(synthTable(), who05, wfa);
    const hash = sha256("synthetique");
    const report = buildReport(
      {
        ...base,
        file: { name: "f", extension: "xlsx", sizeBytes: 1, sha256: hash, expectedSha256: hash, hashMatches: true },
      },
      analysis,
    );
    expect(report.status).toBe("success");
    expect(report.sample[0]?.x).toBe("0");
    expect(report.sample.at(-1)?.x).toBe("1856");
    expect(sampleRows(analysis.rows, hash)).toEqual(sampleRows(analysis.rows, hash));
  });
});
