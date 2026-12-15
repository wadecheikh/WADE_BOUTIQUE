/**
 * Génère le test pgTAP de la matrice RLS et le document de revue à partir de
 * supabase/tests/rls/matrix.ts. `--check` échoue si les fichiers générés ne
 * sont pas à jour (utilisé en CI).
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { ACTORS, TABLES, type Actor, type Op, type TableSpec } from "../supabase/tests/rls/matrix";

const ROOT = join(import.meta.dirname, "..");
const SQL_PATH = join(ROOT, "supabase/tests/pgtap/010_rls_matrix.test.sql");
const MD_PATH = join(ROOT, "docs/securite/matrice-rls.md");
const OPS: Op[] = ["select", "insert", "update", "delete"];
const actors = Object.keys(ACTORS) as Actor[];

function sqlString(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

function overridesSql(spec: TableSpec, scope: string): string {
  const entries = Object.entries(spec.insertOverrides ?? {});
  if (entries.length === 0) return "null";
  return entries
    .map(([key, value]) => {
      if (typeof value === "string" && value.startsWith("@")) {
        return `jsonb_build_object(${sqlString(key)}, tests.uid(${sqlString(value.slice(1) + scope)}))`;
      }
      return `jsonb_build_object(${sqlString(key)}, ${sqlString(JSON.stringify(value))}::jsonb)`;
    })
    .join(" || ");
}

function buildSql(): string {
  const lines: string[] = [];
  let count = 1;
  const tableNames = Object.keys(TABLES).sort();
  for (const [table, spec] of Object.entries(TABLES)) {
    for (const scope of spec.scopes) {
      for (const op of OPS) {
        for (const actor of actors) {
          const expected = scope !== "B" && spec.allowed[op].includes(actor) ? "allowed" : "denied";
          const rowId = `(select id from tests.fx where tbl = ${sqlString(table)} and scope = ${sqlString(scope)})`;
          lines.push(
            `select is(tests.run_as(${sqlString(actor)}, tests.op_sql(${sqlString(table)}, ${sqlString(op)}, ${rowId}, ` +
              `${overridesSql(spec, scope)}, ${sqlString(spec.updateColumn ?? "id")})), ${sqlString(expected)}, ` +
              `${sqlString(`${table} · ${op} · ${scope} · ${actor} → ${expected}`)});`,
          );
          count += 1;
        }
      }
    }
  }
  return [
    "-- FICHIER GÉNÉRÉ par `npm run rls:matrix` depuis supabase/tests/rls/matrix.ts — ne pas modifier.",
    "-- TST-SEC-01 / TST-SEC-02 / TST-SEC-03 / TST-SEC-09 / TST-SEC-10 — REQ-SEC-002, REQ-SEC-009",
    "begin;",
    "\\ir ../support/fixtures.sql",
    `select plan(${count});`,
    "",
    "-- Toute table du schéma public doit figurer dans la matrice.",
    "select is(",
    "  array(select tablename::text from pg_tables where schemaname = 'public'",
    `        except select unnest(array[${tableNames.map(sqlString).join(", ")}]) order by 1),`,
    "  array[]::text[],",
    "  'toutes les tables du schéma public figurent dans la matrice RLS'",
    ");",
    "",
    ...lines,
    "",
    "select * from finish();",
    "rollback;",
    "",
  ].join("\n");
}

const OP_LABELS: Record<Op, string> = {
  select: "Lecture",
  insert: "Création",
  update: "Modification",
  delete: "Suppression",
};

function buildMarkdown(): string {
  const out: string[] = [
    "# Matrice RLS",
    "",
    "> Document **généré** par `npm run rls:matrix` depuis `supabase/tests/rls/matrix.ts`. Ne pas modifier à la main.",
    "> Chaque case est vérifiée par un test pgTAP (`supabase/tests/pgtap/010_rls_matrix.test.sql`).",
    "> Cette matrice décrit le comportement attendu et testé ; elle ne vaut pas validation par l'auditeur de sécurité.",
    "",
    "## Acteurs testés",
    "",
    "| Code | Acteur |",
    "|---|---|",
    ...actors.map((a) => `| \`${a}\` | ${ACTORS[a]} |`),
    "",
    "Règles transversales :",
    "",
    "- toute ligne d'un **autre établissement** (portée B) est refusée à tous les acteurs, pour les quatre opérations ;",
    "- aucun rôle (administrateur, médecin, soins, saisie, lecture) n'est pris en compte sans session **MFA (aal2)** ; en aal1, seuls son propre profil, ses propres rôles et les référentiels restent lisibles ;",
    "- une session **révoquée** n'a plus accès à rien, immédiatement ;",
    "- aucune **suppression** n'est permise, sauf ses propres brouillons ;",
    "- le visiteur non connecté (`anon`) n'a aucun privilège sur aucune table.",
    "",
    "## Accès sur une ligne de son établissement",
    "",
  ];
  const families = [...new Set(Object.values(TABLES).map((t) => t.family))];
  for (const family of families) {
    out.push(
      `### ${family}`,
      "",
      `| Table | ${OPS.map((o) => OP_LABELS[o]).join(" | ")} | Remarque |`,
      "|---|---|---|---|---|---|",
    );
    for (const [table, spec] of Object.entries(TABLES)) {
      if (spec.family !== family) continue;
      const cells = OPS.map((op) =>
        spec.allowed[op].length === 0 ? "—" : spec.allowed[op].map((a) => `\`${a}\``).join(" "),
      );
      const scopeNote = spec.scopes.includes("G") ? "Données globales. " : "";
      out.push(`| \`${table}\` | ${cells.join(" | ")} | ${scopeNote}${spec.note ?? ""} |`);
    }
    out.push("");
  }
  return out.join("\n");
}

const check = process.argv.includes("--check");
const outputs: [string, string][] = [
  [SQL_PATH, buildSql()],
  [MD_PATH, buildMarkdown()],
];
let stale = false;
for (const [path, content] of outputs) {
  if (check) {
    let current = "";
    try {
      current = readFileSync(path, "utf8");
    } catch {
      // fichier absent
    }
    if (current !== content) {
      console.error(`✗ ${path} n'est pas à jour : lancer npm run rls:matrix`);
      stale = true;
    }
  } else {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  }
}
if (stale) process.exit(1);
const cases = Object.values(TABLES).reduce((n, t) => n + t.scopes.length * OPS.length * actors.length, 0);
console.log(`✓ Matrice RLS : ${Object.keys(TABLES).length} tables, ${actors.length} acteurs, ${cases} cas.`);
