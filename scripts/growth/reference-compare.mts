/**
 * Compare le moteur aux résultats exportés de l'outil officiel. Produit un rapport
 * (JSON + Markdown, avec empreinte) à joindre au contrôle official_tool_comparison.
 * Les tolérances sont décidées par le validateur clinique : aucune valeur par défaut.
 * Usage : npm run growth:reference-compare -- --set-code <code> --cases <fichier .cas.csv>
 *   --official <export CSV de l'outil officiel> --tolerance-z <n> --tolerance-percentile <n> --confirm-target <hôte>
 */
import { readFile, writeFile } from "node:fs/promises";
import { parse } from "csv-parse/sync";
import { parseOptionsOrExit } from "./lib/cli";
import { connectAdmin } from "./lib/db";
import { loadReferenceSet } from "./lib/load-series";
import { compareCases, type OfficialResult, type ReferenceCase } from "./lib/reference-cases";
import { sha256 } from "./lib/pipeline";

const args = parseOptionsOrExit({
  "set-code": { type: "string" },
  cases: { type: "string" },
  official: { type: "string" },
  "tolerance-z": { type: "string" },
  "tolerance-percentile": { type: "string" },
  "confirm-target": { type: "string" },
});
const tz = Number(args["tolerance-z"]);
const tp = Number(args["tolerance-percentile"]);
if (!args["set-code"] || !args.cases || !args.official || !(tz >= 0) || !(tp >= 0)) {
  console.error("✗ Options obligatoires : --set-code --cases --official --tolerance-z --tolerance-percentile.");
  process.exit(2);
}

const readCsv = async <T,>(path: string): Promise<{ rows: T[]; hash: string }> => {
  const text = await readFile(path, "utf8");
  return { rows: parse(text, { columns: true, skip_empty_lines: true, trim: true }) as T[], hash: sha256(text) };
};

const db = await connectAdmin(args["confirm-target"]);
try {
  const cases = await readCsv<ReferenceCase>(args.cases);
  const official = await readCsv<OfficialResult>(args.official);
  const loaded = await loadReferenceSet(db, args["set-code"]);
  const foreign = cases.rows.filter((c) => c.set_code !== args["set-code"]);
  if (foreign.length > 0) throw new Error(`${foreign.length} cas appartiennent à un autre référentiel.`);
  const seriesFor = (c: ReferenceCase) => {
    const found = loaded.find((l) => l.series.indicator === c.indicator && l.sex === c.sex);
    if (!found) throw new Error(`Série absente : ${c.indicator} / ${c.sex}`);
    return found.series;
  };
  const { lines, summary } = compareCases(cases.rows, official.rows, seriesFor, { z: tz, percentile: tp });
  const report = {
    generatedAt: new Date().toISOString(),
    setCode: args["set-code"],
    casesSha256: cases.hash,
    officialSha256: official.hash,
    tolerance: { z: tz, percentile: tp },
    summary,
    lines,
  };
  const json = JSON.stringify(report, null, 2);
  const base = args.official.replace(/\.csv$/i, "") + `.comparaison_${report.generatedAt.replace(/[:.]/g, "-")}`;
  const md = [
    `# Comparaison avec l'outil officiel — ${report.setCode}`,
    "",
    `Outils : ${summary.tools.join(", ") || "non renseigné"}`,
    `Cas : ${summary.total} · conformes : ${summary.ok} · écarts : ${summary.ecart} · manquants : ${summary.manquant} · statut différent : ${summary.statut_different}`,
    `Écart maximal en z : ${summary.max_delta_z}`,
    `Tolérances décidées par le validateur : z ≤ ${tz}, percentile ≤ ${tp}`,
    `Empreintes : cas ${cases.hash} · export officiel ${official.hash}`,
    "",
    `**Résultat : ${summary.passed ? "CONFORME" : "NON CONFORME"}**`,
    "",
    "Ce rapport ne vaut pas validation clinique.",
    "",
    "| Cas | z moteur | z officiel | Δz | Résultat |",
    "|---|---|---|---|---|",
    ...lines
      .filter((l) => l.outcome !== "ok")
      .map(
        (l) => `| ${l.case_id} | ${l.z_engine ?? "—"} | ${l.z_official ?? "—"} | ${l.delta_z ?? "—"} | ${l.outcome} |`,
      ),
  ].join("\n");
  await writeFile(`${base}.json`, json, { mode: 0o600, flag: "wx" });
  await writeFile(`${base}.md`, md + "\n", { mode: 0o600, flag: "wx" });
  console.log(md.split("\n").slice(0, 9).join("\n"));
  console.log(`\nRapport : ${base}.json (SHA-256 ${sha256(json)})`);
  if (!summary.passed) process.exitCode = 1;
  else
    console.log(
      "Joindre ce rapport au contrôle official_tool_comparison (npm run growth:record-check), avec le nom du validateur.",
    );
} catch (error) {
  console.error(`✗ ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  await db.end();
}
