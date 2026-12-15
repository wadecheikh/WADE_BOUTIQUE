/**
 * Lecture, contrôle et rapport d'un fichier officiel de référence de croissance.
 * Fonctions pures (hors lecture du fichier) : testées dans tests/unit/growth-import.
 *
 * Règles : les valeurs numériques sont conservées sous forme de TEXTE EXACT tel
 * qu'écrit dans le fichier, puis transmises telles quelles à Postgres (numeric).
 * Aucune valeur n'est arrondie, lissée, complétée ou déduite.
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { parse as parseCsv } from "csv-parse/sync";
import readXlsxFile from "read-excel-file/node";
import {
  normalizeHeader,
  type FamilyDefinition,
  type IndicatorProfile,
  type Sex,
  type ValueColumn,
  type XAxis,
} from "./families";

export interface SheetTable {
  name: string;
  rows: string[][];
}

export interface StagedRow {
  rowNumber: number;
  xValue: string;
  gestationalDays: number | null;
  values: Partial<Record<ValueColumn, string>>;
  sourceRow: string;
}

export interface ImportIssue {
  level: "error" | "warning";
  code: string;
  message: string;
  row?: number;
}

export interface ImportAnalysis {
  sheet: string;
  headers: string[];
  mapping: Record<string, ValueColumn | "x" | "ignored">;
  axis: XAxis | null;
  rows: StagedRow[];
  issues: ImportIssue[];
  minX: string | null;
  maxX: string | null;
}

const DECIMAL = /^-?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/;
const WEEKS_PLUS_DAYS = /^(\d{2})\s*\+\s*([0-6])$/;

export function sha256(buffer: Buffer | string): string {
  return createHash("sha256").update(buffer).digest("hex");
}

export function fileExtension(path: string): string {
  const match = /\.([a-z0-9]+)$/i.exec(path);
  return match?.[1]?.toLowerCase() ?? "";
}

/** Lecture brute : toutes les cellules en texte, nombres compris (sans conversion). */
export async function readTables(path: string, extension: string): Promise<SheetTable[]> {
  if (extension !== "xlsx" && extension !== "csv") throw new Error(`Extension refusée : .${extension}`);
  const buffer = await readFile(path);
  if (extension === "xlsx") {
    const sheets = await readXlsxFile<string>(buffer, { parseNumber: (text) => text, trim: true });
    return sheets.map((sheet) => ({
      name: sheet.sheet,
      rows: sheet.data.map((row) => row.map((cell) => (cell === null || cell === undefined ? "" : cellToText(cell)))),
    }));
  }
  return [{ name: "csv", rows: parseCsvText(buffer.toString("utf8")) }];
}

function cellToText(cell: unknown): string {
  if (typeof cell === "string") return cell;
  if (typeof cell === "boolean") return String(cell);
  if (cell instanceof Date) return `DATE:${cell.toISOString()}`;
  return String(cell);
}

export function parseCsvText(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = [";", "\t", ","].reduce((best, candidate) =>
    firstLine.split(candidate).length > firstLine.split(best).length ? candidate : best,
  );
  const records = parseCsv(text.replace(/^﻿/, ""), {
    delimiter,
    relax_column_count: false,
    skip_empty_lines: true,
    trim: true,
  }) as string[][];
  return records;
}

/** Vérifie le nom de fichier : indicateur et sexe annoncés doivent y figurer. */
export function checkFileName(
  fileName: string,
  family: FamilyDefinition,
  profile: IndicatorProfile,
  sex: Sex,
): ImportIssue[] {
  const name = fileName.toLowerCase();
  const issues: ImportIssue[] = [];
  for (const token of profile.fileTokens) {
    if (!name.includes(token)) {
      issues.push({
        level: "error",
        code: "file_indicator_mismatch",
        message: `Le nom du fichier ne contient pas « ${token} » attendu pour ${profile.indicator}.`,
      });
    }
  }
  const expected = family.sexTokens[sex];
  const other = family.sexTokens[sex === "female" ? "male" : "female"];
  const hasExpected = expected.some((t) => new RegExp(`(^|[^a-z])${t}([^a-z]|$)`).test(name));
  const hasOther = other.some((t) => new RegExp(`(^|[^a-z])${t}([^a-z]|$)`).test(name));
  if (!hasExpected || hasOther) {
    issues.push({
      level: "error",
      code: "file_sex_mismatch",
      message: `Le nom du fichier ne correspond pas au sexe annoncé (${sex}).`,
    });
  }
  return issues;
}

/** Analyse d'une feuille : structure, normalisation des noms, contrôles ligne à ligne. */
export function analyzeSheet(table: SheetTable, family: FamilyDefinition, profile: IndicatorProfile): ImportAnalysis {
  const issues: ImportIssue[] = [];
  const headerIndex = table.rows.findIndex((row) => row.some((cell) => cell.trim() !== ""));
  const headers = headerIndex >= 0 ? (table.rows[headerIndex] ?? []) : [];
  const mapping: ImportAnalysis["mapping"] = {};
  let axis: XAxis | null = null;
  let xColumn = -1;
  const valueColumns = new Map<number, ValueColumn>();

  headers.forEach((raw, index) => {
    const key = normalizeHeader(raw);
    const xAxis = profile.xAxes.find((a) => a.headers.includes(key));
    if (xAxis && xColumn === -1) {
      axis = xAxis;
      xColumn = index;
      mapping[raw] = "x";
      checkHeaderUnit(raw, xAxis.unit, issues);
      return;
    }
    const column = family.valueHeaders[key];
    if (column) {
      if ([...valueColumns.values()].includes(column)) {
        issues.push({ level: "error", code: "duplicate_column", message: `Colonne en double : ${raw}` });
      }
      valueColumns.set(index, column);
      mapping[raw] = column;
      return;
    }
    if (family.ignoredHeaders.includes(key)) {
      mapping[raw] = "ignored";
      issues.push({
        level: "warning",
        code: "ignored_column",
        message: `Colonne publiée mais non stockée : ${raw}`,
      });
      return;
    }
    issues.push({ level: "error", code: "unexpected_column", message: `Colonne inattendue : « ${raw} »` });
  });

  if (xColumn === -1) {
    issues.push({ level: "error", code: "missing_x", message: "Colonne d'âge / de mesure en abscisse introuvable." });
  }
  const present = new Set(valueColumns.values());
  if (profile.method === "lms") {
    for (const c of ["l_value", "m_value", "s_value"] as const) {
      if (!present.has(c))
        issues.push({ level: "error", code: "missing_lms", message: `Colonne ${c} absente (méthode LMS).` });
    }
  } else if (![...present].some((c) => c.startsWith("z_") || c.startsWith("p"))) {
    issues.push({ level: "error", code: "missing_values", message: "Aucune colonne de z-scores ou de centiles." });
  }

  const rows: StagedRow[] = [];
  if (axis && headerIndex >= 0) {
    const xAxis: XAxis = axis;
    table.rows.slice(headerIndex + 1).forEach((cells, offset) => {
      const rowNumber = headerIndex + offset + 2;
      if (cells.every((c) => c.trim() === "")) {
        issues.push({ level: "error", code: "empty_row", message: "Ligne vide au milieu du tableau.", row: rowNumber });
        return;
      }
      if (cells.length !== headers.length) {
        issues.push({ level: "error", code: "column_count", message: "Nombre de cellules inattendu.", row: rowNumber });
      }
      const rawX = (cells[xColumn] ?? "").trim();
      const x = parseX(rawX, xAxis);
      if (x === null) {
        issues.push({ level: "error", code: "invalid_x", message: `Abscisse illisible : « ${rawX} »`, row: rowNumber });
        return;
      }
      const values: StagedRow["values"] = {};
      for (const [index, column] of valueColumns) {
        const raw = (cells[index] ?? "").trim();
        if (raw === "") {
          issues.push({ level: "error", code: "missing_value", message: `Valeur absente : ${column}`, row: rowNumber });
          continue;
        }
        if (!DECIMAL.test(raw)) {
          issues.push({
            level: "error",
            code: "not_numeric",
            message: `Valeur non numérique (${column}) : « ${raw} »`,
            row: rowNumber,
          });
          continue;
        }
        values[column] = raw;
      }
      rows.push({
        rowNumber,
        xValue: x.value,
        gestationalDays: xAxis.format === "weeks_plus_days" ? Number(x.value) : null,
        values,
        sourceRow: `${table.name}!${rowNumber}: ${cells.join(" | ")}`.slice(0, 500),
      });
    });
    issues.push(...checkRows(rows, xAxis, profile));
  }

  if (rows.length === 0) issues.push({ level: "error", code: "no_rows", message: "Aucune ligne de données." });
  const xs = rows.map((r) => Number(r.xValue));
  const minIndex = xs.indexOf(Math.min(...xs));
  const maxIndex = xs.indexOf(Math.max(...xs));
  return {
    sheet: table.name,
    headers,
    mapping,
    axis,
    rows,
    issues,
    minX: rows[minIndex]?.xValue ?? null,
    maxX: rows[maxIndex]?.xValue ?? null,
  };
}

function checkHeaderUnit(raw: string, unit: XAxis["unit"], issues: ImportIssue[]) {
  const hint = /\(([^)]+)\)/.exec(raw)?.[1]?.toLowerCase().trim();
  if (!hint) return;
  const accepted: Record<XAxis["unit"], string[]> = {
    day: ["days", "day", "d"],
    week: ["weeks", "week", "wk", "wks"],
    month: ["months", "month", "mo"],
    cm: ["cm"],
  };
  if (!accepted[unit].includes(hint) && !(unit === "day" && /weeks?\s*\+\s*days?/.test(hint))) {
    issues.push({
      level: "error",
      code: "unit_mismatch",
      message: `Unité de l'abscisse « ${hint} » ≠ ${unit} attendu.`,
    });
  }
}

/** « 33+0 » → 231 jours (changement d'écriture exact) ; sinon nombre conservé tel quel. */
export function parseX(raw: string, axis: XAxis): { value: string } | null {
  if (axis.format === "weeks_plus_days") {
    const match = WEEKS_PLUS_DAYS.exec(raw);
    if (!match) return null;
    return { value: String(Number(match[1]) * 7 + Number(match[2])) };
  }
  return DECIMAL.test(raw) ? { value: raw } : null;
}

const Z_ORDER: ValueColumn[] = ["z_minus_3", "z_minus_2", "z_minus_1", "z_0", "z_plus_1", "z_plus_2", "z_plus_3"];
const P_ORDER: ValueColumn[] = ["p3", "p10", "p50", "p90", "p97"];

/** Contrôles de cohérence : signalent, ne corrigent jamais. */
export function checkRows(rows: StagedRow[], axis: XAxis, profile: IndicatorProfile): ImportIssue[] {
  const issues: ImportIssue[] = [];
  const seen = new Map<string, number>();
  let previous: number | null = null;
  for (const row of rows) {
    const x = Number(row.xValue);
    const key = String(x);
    if (seen.has(key)) {
      issues.push({
        level: "error",
        code: "duplicate_x",
        message: `Doublon de l'abscisse ${row.xValue} (déjà ligne ${seen.get(key)}).`,
        row: row.rowNumber,
      });
    }
    seen.set(key, row.rowNumber);
    if (previous !== null) {
      if (x <= previous) {
        issues.push({
          level: "error",
          code: "x_not_increasing",
          message: "Abscisse non croissante.",
          row: row.rowNumber,
        });
      } else if (axis.step !== null && Math.abs(x - previous - axis.step) > 1e-9) {
        issues.push({
          level: "error",
          code: "missing_rows",
          message: `Lignes manquantes entre ${previous} et ${x} (pas attendu ${axis.step}).`,
          row: row.rowNumber,
        });
      }
    }
    previous = x;
    if (axis.range && (x < axis.range[0] || x > axis.range[1])) {
      issues.push({
        level: "error",
        code: "x_out_of_range",
        message: `Abscisse ${row.xValue} hors de la plage attendue [${axis.range[0]} ; ${axis.range[1]}].`,
        row: row.rowNumber,
      });
    }
    if (profile.method === "lms") {
      const m = Number(row.values.m_value);
      const s = Number(row.values.s_value);
      if (!(m > 0))
        issues.push({ level: "error", code: "m_not_positive", message: "M doit être > 0.", row: row.rowNumber });
      if (!(s > 0))
        issues.push({ level: "error", code: "s_not_positive", message: "S doit être > 0.", row: row.rowNumber });
    }
    for (const order of [Z_ORDER, P_ORDER]) {
      const present = order.filter((c) => row.values[c] !== undefined).map((c) => Number(row.values[c]));
      if (present.some((v, i) => i > 0 && v <= (present[i - 1] ?? Number.NEGATIVE_INFINITY))) {
        issues.push({
          level: "error",
          code: "lines_not_increasing",
          message: "Lignes z ou centiles non strictement croissantes.",
          row: row.rowNumber,
        });
      }
      if (present.some((v) => !(v > 0))) {
        issues.push({
          level: "error",
          code: "value_not_positive",
          message: "Mesure de référence ≤ 0.",
          row: row.rowNumber,
        });
      }
    }
  }
  if (axis.range && rows.length > 0) {
    const xs = rows.map((r) => Number(r.xValue));
    if (Math.min(...xs) !== axis.range[0] || Math.max(...xs) !== axis.range[1]) {
      issues.push({
        level: "error",
        code: "range_incomplete",
        message: `Plage du fichier [${Math.min(...xs)} ; ${Math.max(...xs)}] ≠ plage attendue [${axis.range[0]} ; ${axis.range[1]}].`,
      });
    }
  }
  return issues;
}

/** Échantillon reproductible (première, dernière et lignes tirées selon l'empreinte). */
export function sampleRows(rows: StagedRow[], fileSha256: string, size = 12): StagedRow[] {
  if (rows.length <= size) return [...rows];
  const picked = new Set<number>([0, rows.length - 1]);
  let seed = Number.parseInt(fileSha256.slice(0, 8), 16);
  while (picked.size < size) {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    picked.add(seed % rows.length);
  }
  return [...picked].sort((a, b) => a - b).map((i) => rows[i] as StagedRow);
}

export interface ImportReport {
  generatedAt: string;
  family: string;
  setCode: string;
  setVersion: string;
  sourceUrl: string;
  file: {
    name: string;
    extension: string;
    sizeBytes: number;
    sha256: string;
    expectedSha256: string;
    hashMatches: boolean;
  };
  sheets: { name: string; headers: string[] }[];
  selectedSheet: string;
  indicator: string;
  sex: Sex;
  measurementUnit: string;
  axis: { ageBasis: string; unit: string; min: string | null; max: string | null } | null;
  columnMapping: ImportAnalysis["mapping"];
  rowCount: number;
  errors: ImportIssue[];
  warnings: ImportIssue[];
  sample: { rowNumber: number; x: string; values: StagedRow["values"] }[];
  status: "success" | "failed";
}

export function buildReport(
  input: Omit<ImportReport, "status" | "errors" | "warnings" | "rowCount" | "sample">,
  analysis: ImportAnalysis,
): ImportReport {
  const errors = analysis.issues.filter((i) => i.level === "error");
  const warnings = analysis.issues.filter((i) => i.level === "warning");
  if (!input.file.hashMatches) {
    errors.unshift({
      level: "error",
      code: "sha256_mismatch",
      message: "L'empreinte du fichier ne correspond pas à l'empreinte attendue.",
    });
  }
  return {
    ...input,
    rowCount: analysis.rows.length,
    errors,
    warnings,
    sample: sampleRows(analysis.rows, input.file.sha256).map((r) => ({
      rowNumber: r.rowNumber,
      x: r.xValue,
      values: r.values,
    })),
    status: errors.length === 0 ? "success" : "failed",
  };
}

export function reportToMarkdown(report: ImportReport): string {
  const lines = [
    `# Rapport d'import — ${report.setCode} · ${report.indicator} · ${report.sex}`,
    "",
    `- Statut : **${report.status === "success" ? "réussi" : "ÉCHEC"}**`,
    `- Généré le : ${report.generatedAt}`,
    `- Source officielle : ${report.sourceUrl}`,
    `- Fichier : ${report.file.name} (${report.file.sizeBytes} octets)`,
    `- SHA-256 calculé : \`${report.file.sha256}\``,
    `- SHA-256 attendu : \`${report.file.expectedSha256}\` → ${report.file.hashMatches ? "identique" : "DIFFÉRENT"}`,
    `- Feuille retenue : ${report.selectedSheet}`,
    `- Unité de mesure : ${report.measurementUnit}`,
    `- Abscisse : ${report.axis ? `${report.axis.ageBasis} en ${report.axis.unit}, de ${report.axis.min} à ${report.axis.max}` : "introuvable"}`,
    `- Lignes : ${report.rowCount}`,
    "",
    "## Feuilles et colonnes détectées",
    "",
    ...report.sheets.map((s) => `- **${s.name}** : ${s.headers.join(" · ") || "(vide)"}`),
    "",
    "## Correspondance des colonnes",
    "",
    "| Colonne du fichier | Colonne stockée |",
    "|---|---|",
    ...Object.entries(report.columnMapping).map(([k, v]) => `| ${k} | ${v} |`),
    "",
    `## Erreurs (${report.errors.length})`,
    "",
    ...(report.errors.length
      ? report.errors.slice(0, 200).map((e) => `- ${e.row ? `ligne ${e.row} — ` : ""}${e.message}`)
      : ["Aucune."]),
    "",
    `## Avertissements (${report.warnings.length})`,
    "",
    ...(report.warnings.length ? report.warnings.map((e) => `- ${e.message}`) : ["Aucun."]),
    "",
    "## Échantillon à comparer avec la table officielle publiée",
    "",
    "À cocher par la personne qui relit, en comparant chaque ligne avec la table publiée sur le site officiel.",
    "",
    "| ✓ | Ligne | x | Valeurs |",
    "|---|---|---|---|",
    ...report.sample.map(
      (s) =>
        `| ☐ | ${s.rowNumber} | ${s.x} | ${Object.entries(s.values)
          .map(([k, v]) => `${k}=${v}`)
          .join(" ; ")} |`,
    ),
    "",
    "Ce rapport ne vaut pas validation clinique.",
    "",
  ];
  return lines.join("\n");
}
