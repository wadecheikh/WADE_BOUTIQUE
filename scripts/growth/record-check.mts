/**
 * Enregistre l'un des 6 contrôles obligatoires d'un référentiel en attente.
 *   import_report            : vérifié automatiquement (tous les rapports réussis) ;
 *   sha256_check             : vérifié automatiquement (fichiers archivés relus et hachés) ;
 *   automated_tests          : --evidence (référence de l'exécution CI réussie) ;
 *   official_tool_comparison : --evidence-file (rapport de comparaison) + --approver ;
 *   clinical_validation      : JAMAIS ici — depuis le compte du pédiatre / néonatologiste désigné,
 *                              dans l'application (double authentification) ;
 *   license_check            : --evidence-file (preuve des droits d'utilisation) + --approver.
 * Les pièces sont hachées et archivées dans le bucket privé reference-sources.
 */
import { readFile, realpath } from "node:fs/promises";
import { basename, join, sep } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { parseOptionsOrExit } from "./lib/cli";
import { connectAdmin } from "./lib/db";
import { sha256 } from "./lib/pipeline";

const GATES = [
  "import_report",
  "sha256_check",
  "automated_tests",
  "official_tool_comparison",
  "clinical_validation",
  "license_check",
];
const CONTENT_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  json: "application/json",
  csv: "text/csv",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};
interface ComparisonReport {
  setCode?: string;
  summary?: { passed?: boolean; total: number };
}
const HUMAN = ["official_tool_comparison", "license_check"];

const args = parseOptionsOrExit({
  "set-code": { type: "string" },
  gate: { type: "string" },
  outcome: { type: "string", default: "passed" },
  evidence: { type: "string" },
  "evidence-file": { type: "string" },
  approver: { type: "string" },
  "approver-function": { type: "string" },
  "decided-on": { type: "string" },
  "recorder-user-id": { type: "string" },
  "confirm-target": { type: "string" },
});

function storage() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont nécessaires.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }).storage.from(
    "reference-sources",
  );
}

const gate = String(args.gate ?? "");
if (gate === "clinical_validation") {
  console.error(
    "✗ La validation clinique s'enregistre uniquement depuis le compte du pédiatre ou néonatologiste désigné,\n" +
      "  dans l'application, avec double authentification. Ce script ne peut pas l'enregistrer (la base le refuse aussi).",
  );
  process.exit(2);
}
if (
  !args["set-code"] ||
  !GATES.includes(gate) ||
  !args["recorder-user-id"] ||
  !["passed", "failed"].includes(String(args.outcome))
) {
  console.error(
    `✗ Options : --set-code --gate <${GATES.join("|")}> --recorder-user-id [--outcome passed|failed] --confirm-target`,
  );
  process.exit(2);
}
const db = await connectAdmin(args["confirm-target"]);
try {
  const set = await db.query<{ id: string; status: string }>(
    "select id, validation_status as status from public.growth_reference_sets where code = $1",
    [args["set-code"]],
  );
  const setRow = set.rows[0];
  if (!setRow) throw new Error("Référentiel inconnu (publier le lot d'abord).");
  let evidence = args.evidence ?? "";
  let evidenceHash: string | null = null;

  if (gate === "import_report") {
    const reports = await db.query<{ total: number; failed: number }>(
      `select count(*)::int as total, count(*) filter (where f.report ->> 'status' <> 'success')::int as failed
       from reference_staging.import_files f join reference_staging.import_batches b on b.id = f.batch_id
       where b.published_set_id = $1`,
      [setRow.id],
    );
    const r = reports.rows[0];
    if (!r || r.total === 0 || r.failed > 0) throw new Error("Rapports d'import absents ou en échec.");
    evidence = `${r.total} rapport(s) d'import réussi(s), empreintes enregistrées dans reference_staging.import_files.`;
  } else if (gate === "sha256_check") {
    const sources = await db.query<{ sha256: string; storage_path: string }>(
      `select s.sha256, s.storage_path from public.growth_reference_sources s
       join public.growth_reference_series r on r.id = s.series_id where r.reference_set_id = $1`,
      [setRow.id],
    );
    const bucket = storage();
    for (const source of sources.rows) {
      const { data, error } = await bucket.download(source.storage_path);
      if (error || !data) throw new Error(`Fichier archivé introuvable : ${source.storage_path}`);
      if (sha256(Buffer.from(await data.arrayBuffer())) !== source.sha256)
        throw new Error(`Empreinte différente : ${source.storage_path}`);
    }
    evidence = `${sources.rows.length} fichier(s) original(aux) relu(s) depuis le stockage : empreintes SHA-256 identiques.`;
  } else if (args["evidence-file"]) {
    const root = await realpath(process.env.GROWTH_SOURCES_DIR ?? "");
    const path = await realpath(join(root, args["evidence-file"]));
    if (!path.startsWith(root + sep)) throw new Error("La pièce doit se trouver dans GROWTH_SOURCES_DIR.");
    const buffer = await readFile(path);
    const extension = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
    const contentType = CONTENT_TYPES[extension];
    if (!contentType) throw new Error("Pièce refusée : formats acceptés PDF, JSON, CSV, XLSX.");
    if (gate === "official_tool_comparison" && args.outcome === "passed") {
      // Le rapport de comparaison doit être conforme ET porter sur ce référentiel.
      const report = extension === "json" ? (JSON.parse(buffer.toString("utf8")) as ComparisonReport) : null;
      if (
        !report ||
        report.setCode !== args["set-code"] ||
        report.summary?.passed !== true ||
        !(report.summary.total > 0)
      ) {
        throw new Error(
          "Pièce refusée : fournir le rapport JSON CONFORME produit par growth:reference-compare pour ce référentiel.",
        );
      }
    }
    evidenceHash = sha256(buffer);
    const storagePath = `validations/${args["set-code"]}/${gate}/${evidenceHash}/${basename(path)}`;
    const { error } = await storage().upload(storagePath, buffer, { upsert: false, contentType });
    if (error && !/exists|duplicate/i.test(error.message))
      throw new Error(`Archivage de la pièce impossible : ${error.message}`);
    evidence = `${evidence ? `${evidence} — ` : ""}pièce archivée : reference-sources/${storagePath}`;
  }
  if (HUMAN.includes(gate) && (!evidenceHash || !args.approver || !args["approver-function"])) {
    throw new Error("Ce contrôle exige --evidence-file (pièce signée), --approver et --approver-function.");
  }
  if (evidence.trim().length < 10) throw new Error("--evidence trop court.");
  await db.query(
    `insert into public.growth_reference_validations (reference_set_id, gate, outcome, evidence, evidence_sha256,
       approver_name, approver_function, decided_on, recorded_by)
     values ($1, $2, $3, $4, $5, $6, $7, coalesce($8::date, current_date), $9)`,
    [
      setRow.id,
      gate,
      args.outcome,
      evidence,
      evidenceHash,
      args.approver ?? null,
      args["approver-function"] ?? null,
      args["decided-on"] ?? null,
      args["recorder-user-id"],
    ],
  );
  const missing = await db.query<{ missing: string[] }>(
    "select private.growth_reference_missing_gates($1)::text[] as missing",
    [setRow.id],
  );
  console.log(
    `✓ Contrôle ${gate} enregistré (${args.outcome}). Restant : ${missing.rows[0]?.missing.join(", ") || "aucun"}`,
  );
} catch (error) {
  console.error(`✗ ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  await db.end();
}
