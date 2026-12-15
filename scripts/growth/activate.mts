/**
 * Validation clinique et activation d'un référentiel. La base REFUSE si l'un des
 * 6 contrôles manque ou si son dernier résultat est un échec.
 * Usage : npm run growth:activate -- --set-code <code> --confirm <code> --confirm-target <hôte>
 */
import { parseOptionsOrExit } from "./lib/cli";
import { connectAdmin } from "./lib/db";

const args = parseOptionsOrExit({
  "set-code": { type: "string" },
  confirm: { type: "string" },
  "confirm-target": { type: "string" },
});
if (!args["set-code"] || args.confirm !== args["set-code"]) {
  console.error("✗ Indiquer --set-code et le répéter dans --confirm.");
  process.exit(2);
}
const db = await connectAdmin(args["confirm-target"]);
try {
  const result = await db.query(
    `update public.growth_reference_sets set validation_status = 'clinically_validated', is_active = true
     where code = $1 and validation_status = 'pending'`,
    [args["set-code"]],
  );
  if (result.rowCount !== 1) throw new Error("Référentiel introuvable ou pas en attente.");
  console.log(`✓ ${args["set-code"]} validé et actif.`);
} catch (error) {
  console.error(`✗ ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  await db.end();
}
