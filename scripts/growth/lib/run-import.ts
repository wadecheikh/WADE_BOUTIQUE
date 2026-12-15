/**
 * Exécution d'un import (commun aux 5 scripts). Étapes :
 *  1. lire un fichier officiel placé à la main dans GROWTH_SOURCES_DIR ;
 *  2. refuser une extension ou une structure inattendue ;
 *  3. vérifier l'empreinte SHA-256 annoncée ;
 *  4. afficher les feuilles et colonnes détectées ;
 *  5. normaliser les NOMS de colonnes (valeurs inchangées) ;
 *  6. exécuter les contrôles ;
 *  7. produire le rapport (JSON + Markdown, avec son empreinte) ;
 *  8. insérer dans la zone de staging (idempotent) ;
 *  9. relire un échantillon depuis la base et le comparer au fichier ;
 * 10. rappeler que la publication exige les contrôles et l'approbation clinique.
 * Aucun téléchargement : le script ne contacte jamais les sites externes.
 */
import { lstat, mkdir, realpath, stat, writeFile, readFile } from "node:fs/promises";
import { basename, join, sep } from "node:path";
import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { Client } from "pg";
import { FAMILIES, type FamilyId, type Sex, type ValueColumn } from "./families";
import {
  analyzeSheet,
  buildReport,
  checkFileName,
  fileExtension,
  readTables,
  reportToMarkdown,
  sampleRows,
  sha256,
  type ImportAnalysis,
} from "./pipeline";

const VALUE_COLUMNS: ValueColumn[] = [
  "l_value",
  "m_value",
  "s_value",
  "z_minus_3",
  "z_minus_2",
  "z_minus_1",
  "z_0",
  "z_plus_1",
  "z_plus_2",
  "z_plus_3",
  "p3",
  "p10",
  "p50",
  "p90",
  "p97",
];

class ImportRefused extends Error {}

function usage(familyId: FamilyId): string {
  const family = FAMILIES[familyId];
  return [
    `Usage : npm run growth:import:${familyId} -- \\`,
    "  --file <nom du fichier dans GROWTH_SOURCES_DIR> --sha256 <empreinte notée au téléchargement> \\",
    `  --indicator <${family.indicators.map((i) => i.indicator).join("|")}> --sex <female|male> \\`,
    '  --version <version du référentiel, ex. 2006-r1> --importer "Nom Prénom" --importer-user-id <uuid> \\',
    "  [--sheet <nom de feuille>] [--license-name ...] [--license-url ...] [--dry-run] \\",
    "  --confirm-target <hôte de la base, affiché au premier lancement>",
  ].join("\n");
}

export async function runImport(familyId: FamilyId, argv: string[]): Promise<number> {
  const family = FAMILIES[familyId];
  const { values: args } = parseArgs({
    args: argv,
    options: {
      file: { type: "string" },
      sha256: { type: "string" },
      indicator: { type: "string" },
      sex: { type: "string" },
      version: { type: "string" },
      importer: { type: "string" },
      "importer-user-id": { type: "string" },
      sheet: { type: "string" },
      "license-name": { type: "string" },
      "license-url": { type: "string" },
      "dry-run": { type: "boolean", default: false },
      "no-upload": { type: "boolean", default: false },
      "confirm-target": { type: "string" },
      help: { type: "boolean", default: false },
    },
    strict: true,
  });
  if (args.help) {
    console.log(usage(familyId));
    return 0;
  }

  try {
    const required = ["file", "sha256", "indicator", "sex", "version", "importer", "importer-user-id"] as const;
    for (const key of required)
      if (!args[key]) throw new ImportRefused(`Option manquante : --${key}\n${usage(familyId)}`);
    const expectedHash = String(args.sha256).toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(expectedHash))
      throw new ImportRefused("--sha256 doit contenir 64 caractères hexadécimaux.");
    if (args.sex !== "female" && args.sex !== "male") throw new ImportRefused("--sex doit valoir female ou male.");
    const sex: Sex = args.sex;
    const profile = family.indicators.find((i) => i.indicator === args.indicator);
    if (!profile) throw new ImportRefused(`Indicateur inconnu pour ${family.name} : ${args.indicator}`);
    const version = String(args.version);
    if (!/^[A-Za-z0-9._-]{1,40}$/.test(version))
      throw new ImportRefused("--version : lettres, chiffres, . _ - uniquement.");
    const setCode = `${familyId}@${version}`;

    // 1. Fichier dans le répertoire sécurisé, sans lien symbolique.
    const sourcesDir = process.env.GROWTH_SOURCES_DIR;
    if (!sourcesDir)
      throw new ImportRefused("GROWTH_SOURCES_DIR n'est pas défini (répertoire sécurisé des fichiers officiels).");
    const root = await realpath(sourcesDir);
    const candidate = join(root, String(args.file));
    if ((await lstat(candidate)).isSymbolicLink()) throw new ImportRefused("Lien symbolique refusé.");
    const path = await realpath(candidate);
    if (!path.startsWith(root + sep)) throw new ImportRefused("Le fichier doit se trouver dans GROWTH_SOURCES_DIR.");
    const fileName = basename(path);

    // 2. Extension
    const extension = fileExtension(fileName);
    if (!family.extensions.includes(extension as "xlsx" | "csv")) {
      throw new ImportRefused(
        `Extension refusée : .${extension}. Fichiers acceptés : ${family.extensions.join(", ")}. ` +
          "Un PDF ou une image de courbe n'est jamais importé.",
      );
    }

    // 3. Empreinte
    const buffer = await readFile(path);
    const actualHash = sha256(buffer);
    const sizeBytes = (await stat(path)).size;
    console.log(`Fichier : ${fileName} (${sizeBytes} octets)\nSHA-256 : ${actualHash}`);

    // 4. Feuilles et colonnes détectées
    const tables = await readTables(path, extension);
    console.log("\nFeuilles détectées :");
    for (const t of tables) {
      const header = t.rows.find((r) => r.some((c) => c !== "")) ?? [];
      console.log(`  - ${t.name} (${t.rows.length} lignes) : ${header.join(" · ")}`);
    }
    const nonEmpty = tables.filter((t) => t.rows.some((r) => r.some((c) => c !== "")));
    let table = nonEmpty[0];
    if (args.sheet) table = tables.find((t) => t.name === args.sheet);
    else if (nonEmpty.length > 1) throw new ImportRefused("Plusieurs feuilles non vides : préciser --sheet.");
    if (!table) throw new ImportRefused("Feuille introuvable ou fichier vide.");

    // 5–6. Normalisation des noms et contrôles
    const analysis: ImportAnalysis = analyzeSheet(table, family, profile);
    analysis.issues.unshift(...checkFileName(fileName, family, profile, sex));

    // 7. Rapport
    const report = buildReport(
      {
        generatedAt: new Date().toISOString(),
        family: familyId,
        setCode,
        setVersion: version,
        sourceUrl: family.sourceUrl,
        file: {
          name: fileName,
          extension,
          sizeBytes,
          sha256: actualHash,
          expectedSha256: expectedHash,
          hashMatches: actualHash === expectedHash,
        },
        sheets: tables.map((t) => ({ name: t.name, headers: t.rows.find((r) => r.some((c) => c !== "")) ?? [] })),
        selectedSheet: table.name,
        indicator: profile.indicator,
        sex,
        measurementUnit: profile.measurementUnit,
        axis: analysis.axis
          ? { ageBasis: analysis.axis.ageBasis, unit: analysis.axis.unit, min: analysis.minX, max: analysis.maxX }
          : null,
        columnMapping: analysis.mapping,
      },
      analysis,
    );
    const reportJson = JSON.stringify(report, null, 2);
    const reportHash = sha256(reportJson);
    const reportsDir = process.env.GROWTH_REPORTS_DIR ?? join(root, "rapports");
    await mkdir(reportsDir, { recursive: true, mode: 0o700 });
    const reportBase = join(
      reportsDir,
      `${setCode.replace("@", "_")}_${profile.indicator}_${sex}_${actualHash.slice(0, 12)}_${report.generatedAt.replace(/[:.]/g, "-")}`,
    );
    // flag "wx" : un rapport existant n'est jamais écrasé.
    await writeFile(`${reportBase}.json`, reportJson, { mode: 0o600, flag: "wx" });
    await writeFile(`${reportBase}.md`, reportToMarkdown(report), { mode: 0o600, flag: "wx" });
    console.log(`\nRapport : ${reportBase}.md (SHA-256 ${reportHash})`);
    console.log(`Erreurs : ${report.errors.length} · Avertissements : ${report.warnings.length}`);
    for (const e of report.errors.slice(0, 20)) console.log(`  ✗ ${e.row ? `ligne ${e.row} — ` : ""}${e.message}`);
    if (report.status !== "success")
      throw new ImportRefused("Import refusé : corriger la source (jamais les valeurs) ou le profil après revue.");
    if (args["dry-run"]) {
      console.log("\nSimulation (--dry-run) : rien n'a été écrit en base.");
      return 0;
    }

    // 8. Staging
    const databaseUrl = process.env.GROWTH_IMPORT_DATABASE_URL;
    if (!databaseUrl) throw new ImportRefused("GROWTH_IMPORT_DATABASE_URL n'est pas défini.");
    const target = new URL(databaseUrl).hostname || "socket-local";
    if (args["confirm-target"] !== target) {
      throw new ImportRefused(`Base cible : ${target}. Relancer avec --confirm-target ${target} pour confirmer.`);
    }
    const isLocal = ["localhost", "127.0.0.1", "socket-local"].includes(target);
    if (args["no-upload"] && !isLocal)
      throw new ImportRefused("--no-upload n'est permis que sur une base locale de test.");

    const storagePath = `${familyId}/${version}/${actualHash}/${fileName}`;
    if (!args["no-upload"]) await uploadOriginal(storagePath, buffer, extension);

    const db = new Client({ connectionString: databaseUrl });
    await db.connect();
    try {
      await db.query("begin");
      const batchId = await upsertBatch(db, {
        familyId,
        setCode,
        version,
        importerUserId: String(args["importer-user-id"]),
        importerLabel: String(args.importer),
        licenseName: args["license-name"] ?? null,
        licenseUrl: args["license-url"] ?? null,
      });
      const existing = await db.query<{ id: string; sha256: string }>(
        "select id, sha256 from reference_staging.import_files where batch_id = $1 and indicator = $2 and sex = $3",
        [batchId, profile.indicator, sex],
      );
      const found = existing.rows[0];
      if (found && found.sha256 === actualHash) {
        await db.query("rollback");
        console.log("\nDéjà importé à l'identique dans ce lot : aucune modification (import idempotent).");
        return 0;
      }
      if (found)
        throw new ImportRefused(
          "Un autre fichier existe déjà pour cette série dans ce lot : créer une nouvelle version.",
        );

      const fileRow = await db.query<{ id: string }>(
        `insert into reference_staging.import_files (batch_id, original_name, extension, sha256, size_bytes, storage_path, sheet_name,
           indicator, sex, age_basis, age_unit, measurement_unit, min_x, max_x, row_count, report, report_sha256)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::numeric,$14::numeric,$15,$16::jsonb,$17) returning id`,
        [
          batchId,
          fileName,
          extension,
          actualHash,
          sizeBytes,
          storagePath,
          table.name,
          profile.indicator,
          sex,
          analysis.axis?.ageBasis,
          analysis.axis?.unit,
          profile.measurementUnit,
          analysis.minX,
          analysis.maxX,
          analysis.rows.length,
          reportJson,
          reportHash,
        ],
      );
      const fileId = fileRow.rows[0]?.id;
      if (!fileId) throw new Error("Insertion du fichier impossible.");
      for (let i = 0; i < analysis.rows.length; i += 500) {
        const chunk = analysis.rows.slice(i, i + 500);
        const params: unknown[] = [];
        const tuples = chunk.map((row) => {
          const base = params.length;
          params.push(
            fileId,
            row.rowNumber,
            row.xValue,
            row.gestationalDays,
            ...VALUE_COLUMNS.map((c) => row.values[c] ?? null),
            row.sourceRow,
          );
          const placeholders = Array.from({ length: 4 + VALUE_COLUMNS.length + 1 }, (_, k) => {
            const n = base + k + 1;
            return k >= 2 && k < 4 + VALUE_COLUMNS.length && k !== 3 ? `$${n}::numeric` : `$${n}`;
          });
          return `(${placeholders.join(",")})`;
        });
        await db.query(
          `insert into reference_staging.staged_values (file_id, row_number, x_value, gestational_days, ${VALUE_COLUMNS.join(", ")}, source_row)
           values ${tuples.join(",")}`,
          params,
        );
      }

      // 9. Relecture d'un échantillon depuis la base : égalité numérique exacte.
      const sample = sampleRows(analysis.rows, actualHash, 25);
      for (const row of sample) {
        const checks = VALUE_COLUMNS.map((c, k) => `${c} is not distinct from $${k + 3}::numeric`).join(" and ");
        const result = await db.query<{ ok: boolean }>(
          `select (${checks}) as ok from reference_staging.staged_values where file_id = $1 and x_value = $2::numeric`,
          [fileId, row.xValue, ...VALUE_COLUMNS.map((c) => row.values[c] ?? null)],
        );
        if (result.rows[0]?.ok !== true)
          throw new Error(`Relecture différente du fichier à la ligne ${row.rowNumber}.`);
      }
      await db.query("commit");
      console.log(`\n✓ ${analysis.rows.length} lignes placées en staging (lot ${setCode}).`);
      console.log(`✓ Échantillon de ${sample.length} lignes relu depuis la base : identique au fichier.`);
    } catch (error) {
      await db.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      await db.end();
    }

    // 10. Étapes suivantes
    console.log(
      [
        "",
        "Étapes suivantes (aucune activation automatique) :",
        "  1. Relire le rapport et cocher l'échantillon contre la table officielle publiée.",
        `  2. npm run growth:publish -- --set-code ${setCode} --confirm ${setCode}   (référentiel publié « en attente », inactif)`,
        "  3. Enregistrer les 6 contrôles (npm run growth:record-check) : rapport, empreinte, tests,",
        "     comparaison à l'outil officiel, validation écrite du pédiatre, droits d'utilisation.",
        "  4. npm run growth:activate : refusé par la base tant qu'un contrôle manque.",
      ].join("\n"),
    );
    return 0;
  } catch (error) {
    if (error instanceof ImportRefused) {
      console.error(`\n✗ ${error.message}`);
      return 2;
    }
    console.error(`\n✗ Erreur : ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

async function upsertBatch(
  db: Client,
  input: {
    familyId: FamilyId;
    setCode: string;
    version: string;
    importerUserId: string;
    importerLabel: string;
    licenseName: string | null;
    licenseUrl: string | null;
  },
): Promise<string> {
  const family = FAMILIES[input.familyId];
  const existing = await db.query<{ id: string; status: string; source_url: string }>(
    "select id, status, source_url from reference_staging.import_batches where set_code = $1",
    [input.setCode],
  );
  const batch = existing.rows[0];
  if (batch) {
    if (batch.status !== "staged")
      throw new ImportRefused(`La version ${input.setCode} est ${batch.status} : créer une nouvelle version.`);
    return batch.id;
  }
  const inserted = await db.query<{ id: string }>(
    `insert into reference_staging.import_batches (family, set_code, set_version, name, publisher, population, reference_type,
       source_url, license_name, license_url, importer_user_id, importer_label)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id`,
    [
      input.familyId,
      input.setCode,
      input.version,
      family.name,
      family.publisher,
      family.population,
      family.referenceType,
      family.sourceUrl,
      input.licenseName,
      input.licenseUrl,
      input.importerUserId,
      input.importerLabel,
    ],
  );
  const id = inserted.rows[0]?.id;
  if (!id) throw new Error("Création du lot impossible.");
  return id;
}

/** Dépôt du fichier original dans le bucket privé reference-sources (idempotent). */
async function uploadOriginal(path: string, buffer: Buffer, extension: string): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key)
    throw new ImportRefused(
      "NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont nécessaires pour archiver le fichier original.",
    );
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const contentType =
    extension === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "text/csv";
  const { error } = await supabase.storage
    .from("reference-sources")
    .upload(path, buffer, { contentType, upsert: false });
  if (error && !/exists|duplicate/i.test(error.message))
    throw new Error(`Archivage du fichier original impossible : ${error.message}`);
  if (error) {
    const { data, error: downloadError } = await supabase.storage.from("reference-sources").download(path);
    if (downloadError || !data) throw new Error("Fichier déjà archivé mais illisible.");
    if (sha256(Buffer.from(await data.arrayBuffer())) !== sha256(buffer)) {
      throw new ImportRefused("Un fichier différent est déjà archivé à ce chemin.");
    }
  }
  console.log(`Original archivé : reference-sources/${path}`);
}
