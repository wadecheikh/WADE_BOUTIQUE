/**
 * Publie un lot de staging vers les tables de référence, à l'état « pending » et
 * INACTIF. Aucune valeur n'est modifiée ; un lot ne peut être publié qu'une fois.
 * Usage : npm run growth:publish -- --set-code who-0-5@2006-r1 --confirm who-0-5@2006-r1 --confirm-target <hôte>
 */
import { parseOptionsOrExit } from "./lib/cli";
import { connectAdmin } from "./lib/db";

const args = parseOptionsOrExit({
  "set-code": { type: "string" },
  confirm: { type: "string" },
  "confirm-target": { type: "string" },
});
const setCode = args["set-code"];
if (!setCode || args.confirm !== setCode) {
  console.error("✗ Indiquer --set-code et le répéter dans --confirm.");
  process.exit(2);
}
const db = await connectAdmin(args["confirm-target"]);
try {
  const batch = await db.query<{ id: string; status: string; files: number; failed: number }>(
    `select b.id, b.status, count(f.id)::int as files,
            count(f.id) filter (where f.report ->> 'status' <> 'success')::int as failed
     from reference_staging.import_batches b left join reference_staging.import_files f on f.batch_id = b.id
     where b.set_code = $1 group by b.id`,
    [setCode],
  );
  const row = batch.rows[0];
  if (!row) throw new Error(`Lot inconnu : ${setCode}`);
  if (row.status !== "staged") throw new Error(`Lot ${row.status} : rien à publier.`);
  if (row.failed > 0) throw new Error("Un rapport d'import est en échec.");
  const result = await db.query<{ id: string }>("select reference_staging.publish_batch($1) as id", [row.id]);
  console.log(
    `✓ ${setCode} publié (${row.files} séries) à l'état « pending », inactif. Référentiel : ${result.rows[0]?.id}`,
  );
  console.log("Prochaine étape : enregistrer les 6 contrôles (npm run growth:record-check).");
} catch (error) {
  console.error(`✗ ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  await db.end();
}
