/**
 * Génère les cas à saisir dans l'outil officiel (WHO Anthro, AnthroPlus,
 * calculateurs INTERGROWTH-21st) pour un référentiel publié en attente.
 * Usage : npm run growth:reference-cases -- --set-code <code> --confirm-target <hôte>
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseOptionsOrExit } from "./lib/cli";
import { connectAdmin } from "./lib/db";
import { loadReferenceSet } from "./lib/load-series";
import { generateCases, type ReferenceCase } from "./lib/reference-cases";
import { sha256 } from "./lib/pipeline";

const args = parseOptionsOrExit({ "set-code": { type: "string" }, "confirm-target": { type: "string" } });
const root = process.env.GROWTH_SOURCES_DIR;
if (!args["set-code"] || !root) {
  console.error("✗ Indiquer --set-code et définir GROWTH_SOURCES_DIR.");
  process.exit(2);
}

const csvCell = (v: string) => (/[",\n;]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

const db = await connectAdmin(args["confirm-target"]);
try {
  const cases: ReferenceCase[] = [];
  for (const { series, sex, axis } of await loadReferenceSet(db, args["set-code"]))
    cases.push(...generateCases(series, sex, axis));
  if (cases.length === 0) throw new Error("Aucun cas généré.");
  const header = Object.keys(cases[0]!) as (keyof ReferenceCase)[];
  const csv = [header.join(","), ...cases.map((c) => header.map((h) => csvCell(c[h])).join(","))].join("\n") + "\n";
  const dir = join(process.env.GROWTH_REPORTS_DIR ?? join(root, "rapports"), "comparaisons");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, `${args["set-code"].replace("@", "_")}.cas.csv`);
  await writeFile(file, csv, { mode: 0o600 });
  console.log(`✓ ${cases.length} cas : ${file} (SHA-256 ${sha256(csv)})`);
  console.log("Saisir ces cas dans l'outil officiel, puis exporter un CSV :");
  console.log("  case_id,z_official,percentile_official,tool,tool_version");
  console.log(
    "Laisser z_official vide si l'outil ne donne pas de résultat (hors plage). Ne jamais compléter à la main.",
  );
} catch (error) {
  console.error(`✗ ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  await db.end();
}
