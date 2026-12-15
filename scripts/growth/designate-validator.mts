/**
 * Désigne (ou révoque) un pédiatre / néonatologiste validateur clinique des
 * référentiels de croissance. À exécuter sur DÉCISION ÉCRITE de la direction
 * médicale. La désignation n'est jamais supprimée ; une révocation est définitive
 * (une nouvelle désignation crée une nouvelle ligne).
 *
 * Désigner : npm run growth:designate-validator -- --user-id <uuid> --specialty pediatre|neonatologiste
 *              --designated-by "Nom, fonction" --evidence "Référence de la décision écrite" --confirm-target <hôte>
 * Révoquer : npm run growth:designate-validator -- --revoke --user-id <uuid> --reason "..." --confirm-target <hôte>
 */
import { parseOptionsOrExit } from "./lib/cli";
import { connectAdmin } from "./lib/db";

const args = parseOptionsOrExit({
  "user-id": { type: "string" },
  specialty: { type: "string" },
  "designated-by": { type: "string" },
  evidence: { type: "string" },
  revoke: { type: "boolean" },
  reason: { type: "string" },
  "confirm-target": { type: "string" },
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
if (!args["user-id"] || !UUID.test(args["user-id"])) {
  console.error("✗ --user-id <uuid du compte> obligatoire.");
  process.exit(2);
}
if (args.revoke ? !args.reason : !args.specialty || !args["designated-by"] || !args.evidence) {
  console.error(
    args.revoke
      ? "✗ Révocation : --reason obligatoire."
      : "✗ Désignation : --specialty, --designated-by et --evidence obligatoires.",
  );
  process.exit(2);
}

const db = await connectAdmin(args["confirm-target"]);
try {
  if (args.revoke) {
    const r = await db.query(
      `update public.growth_reference_validators set revoked_at = now(), revoked_reason = $2
       where user_id = $1 and revoked_at is null`,
      [args["user-id"], args.reason],
    );
    if (r.rowCount !== 1) throw new Error("Aucune désignation active pour ce compte.");
    console.log("✓ Désignation révoquée : ce compte ne peut plus valider de référentiel.");
  } else {
    const physician = await db.query(
      `select 1 from public.user_roles ur join public.profiles p on p.id = ur.user_id and p.is_active
       where ur.user_id = $1 and ur.role = 'medecin' and ur.revoked_at is null
         and (ur.expires_at is null or ur.expires_at > now())`,
      [args["user-id"]],
    );
    if (physician.rowCount === 0) throw new Error("Ce compte n'a aucun rôle médecin actif.");
    await db.query(
      `insert into public.growth_reference_validators (user_id, specialty, designated_by_label, designation_evidence)
       values ($1, $2, $3, $4)`,
      [args["user-id"], args.specialty, args["designated-by"], args.evidence],
    );
    console.log(
      "✓ Validateur désigné. Il enregistre la validation clinique depuis son compte, avec double authentification.",
    );
  }
} catch (error) {
  const code = (error as { code?: string }).code;
  console.error(
    code === "23505"
      ? "✗ Ce compte a déjà une désignation active (la révoquer d'abord pour changer de spécialité)."
      : `✗ ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
} finally {
  await db.end();
}
