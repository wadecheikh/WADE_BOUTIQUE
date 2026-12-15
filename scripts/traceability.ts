/**
 * Génère docs/validation/matrice-tracabilite.md à partir de docs/validation/exigences.yaml
 * et des identifiants REQ-… cités dans les titres de tests (tests/ et supabase/tests/).
 *
 * Échoue (code 1) si une exigence de risque « eleve » ou « critique » dont le statut
 * d'implémentation est « implemente » n'est couverte par aucun test.
 *
 * Usage : npx tsx scripts/traceability.ts [--check]
 */
import { readFileSync, readdirSync, statSync, writeFileSync, existsSync } from "node:fs";
import { join, relative } from "node:path";
import { parse } from "yaml";
import { z } from "zod";

const root = process.cwd();
const REGISTER = join(root, "docs/validation/exigences.yaml");
const MATRIX = join(root, "docs/validation/matrice-tracabilite.md");
const TEST_DIRS = ["tests", "supabase/tests"].map((d) => join(root, d));

const requirementSchema = z.object({
  id: z.string().regex(/^REQ-[A-Z]+-\d{3}$/),
  exigence: z.string().min(5),
  source: z.string().min(2),
  risque: z.enum(["critique", "eleve", "moyen", "faible"]),
  critere_acceptation: z.string().min(5),
  responsable_validation: z.string().min(2),
  phase: z.union([z.number(), z.string()]),
  statut_impl: z.enum(["planifie", "implemente"]),
  preuves: z.array(z.string()).default([]),
  resultat: z.enum(["non_teste", "conforme", "non_conforme", "accepte_avec_reserve"]),
  date: z.string().nullable(),
  version_app: z.string().nullable(),
  approbation: z.string().nullable(),
});

type Requirement = z.infer<typeof requirementSchema>;

function listFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? listFiles(path) : /\.(ts|tsx|sql)$/.test(name) ? [path] : [];
  });
}

function collectTestReferences(): Map<string, Set<string>> {
  const refs = new Map<string, Set<string>>();
  for (const file of TEST_DIRS.flatMap(listFiles)) {
    const content = readFileSync(file, "utf8");
    for (const match of content.matchAll(/REQ-[A-Z]+-\d{3}/g)) {
      const set = refs.get(match[0]) ?? new Set<string>();
      set.add(relative(root, file));
      refs.set(match[0], set);
    }
  }
  return refs;
}

function main() {
  const raw = parse(readFileSync(REGISTER, "utf8")) as unknown;
  const requirements: Requirement[] = z.array(requirementSchema).parse(raw);

  const ids = new Set<string>();
  for (const r of requirements) {
    if (ids.has(r.id)) throw new Error(`Identifiant en double : ${r.id}`);
    ids.add(r.id);
  }

  const refs = collectTestReferences();
  const unknown = [...refs.keys()].filter((id) => !ids.has(id));

  const lines = [
    "# Matrice de traçabilité",
    "",
    "> Fichier généré par `npm run traceability`. Ne pas modifier à la main.",
    "",
    "| Exigence | Risque | Phase | Statut | Tests | Résultat |",
    "|---|---|---|---|---|---|",
  ];
  const failures: string[] = [];
  for (const r of requirements) {
    const tests = [...(refs.get(r.id) ?? [])].sort();
    lines.push(
      `| ${r.id} | ${r.risque} | ${r.phase} | ${r.statut_impl} | ${tests.length ? tests.join("<br>") : "—"} | ${r.resultat} |`,
    );
    if (r.statut_impl === "implemente" && ["eleve", "critique"].includes(r.risque) && tests.length === 0) {
      failures.push(`${r.id} (risque ${r.risque}) est implémentée mais n'a aucun test lié.`);
    }
  }
  if (unknown.length) lines.push("", `Références de tests inconnues du registre : ${unknown.join(", ")}`);
  const output = `${lines.join("\n")}\n`;

  if (process.argv.includes("--check")) {
    const current = existsSync(MATRIX) ? readFileSync(MATRIX, "utf8") : "";
    if (current !== output) failures.push("La matrice n'est pas à jour : lancer `npm run traceability`.");
  } else {
    writeFileSync(MATRIX, output);
  }

  for (const id of unknown) failures.push(`Un test cite ${id}, absente du registre.`);
  if (failures.length) {
    console.error(failures.map((f) => `✗ ${f}`).join("\n"));
    process.exit(1);
  }
  console.log(`✓ ${requirements.length} exigences, ${refs.size} référencées par des tests.`);
}

main();
