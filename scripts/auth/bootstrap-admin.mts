/**
 * Amorçage : crée une organisation, un établissement et son premier administrateur
 * (invitation par e-mail). Toutes les autres invitations se font ensuite depuis
 * l'écran Administration.
 *
 *   npm run auth:bootstrap-admin -- --email <adresse> --name "<nom affiché>" \
 *     --organization "<organisation>" --facility-code <CODE> --facility-name "<établissement>" \
 *     --confirm-target <ref-projet> [--production]
 *
 * Variables : NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (jamais affichées),
 * SUPABASE_PRODUCTION_PROJECT_REF (pour reconnaître la production).
 * Hors production : données fictives uniquement (noms d'établissement fictifs).
 */
import { createClient } from "@supabase/supabase-js";
import { parseOptionsOrExit } from "../growth/lib/cli";

function refuse(message: string): never {
  console.error(`✗ ${message}`);
  process.exit(2);
}

const opts = parseOptionsOrExit({
  email: { type: "string" },
  name: { type: "string" },
  organization: { type: "string" },
  "facility-code": { type: "string" },
  "facility-name": { type: "string" },
  "confirm-target": { type: "string" },
  production: { type: "boolean", default: false },
});

for (const key of ["email", "name", "organization", "facility-code", "facility-name"] as const) {
  if (!opts[key]) refuse(`Option --${key} obligatoire.`);
}
const code = String(opts["facility-code"]).toUpperCase();
if (!/^[A-Z0-9]{2,12}$/.test(code)) refuse("--facility-code : 2 à 12 lettres majuscules ou chiffres.");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) refuse("NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY doivent être définis.");
const ref = new URL(url).hostname.split(".")[0];
if (opts["confirm-target"] !== ref)
  refuse(`Projet cible : ${ref}. Relancer avec --confirm-target ${ref} pour confirmer.`);
const isProduction = ref === process.env.SUPABASE_PRODUCTION_PROJECT_REF;
if (isProduction && !opts.production) refuse("Ce projet est la PRODUCTION : ajouter --production pour confirmer.");
if (!isProduction && opts.production) refuse("--production donné, mais ce projet n'est pas celui de production.");

const supabase = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { headers: { "x-app-admin-purpose": "user-invitation" } },
});

const { data: existing } = await supabase.from("facilities").select("id").eq("code", code).maybeSingle();
if (existing) refuse(`Un établissement de code ${code} existe déjà : rien n'est modifié.`);

const { data: invited, error: inviteError } = await supabase.auth.admin.inviteUserByEmail(String(opts.email));
if (inviteError || !invited.user) refuse(`Invitation impossible (${inviteError?.code ?? "erreur inconnue"}).`);
const userId = invited.user.id;

async function step<T>(
  label: string,
  run: () => PromiseLike<{ data: T; error: { code?: string; message: string } | null }>,
) {
  const { data, error } = await run();
  if (error || data === null) {
    refuse(`${label} : échec (${error?.code ?? "aucune ligne"}). Compte invité : ${userId} — à compléter à la main.`);
  }
  console.log(`✓ ${label}`);
  return data;
}

const org = await step("Organisation", () =>
  supabase
    .from("organizations")
    .insert({ name: String(opts.organization) })
    .select("id")
    .single(),
);
const facility = await step("Établissement", () =>
  supabase
    .from("facilities")
    .insert({ organization_id: org.id, code, name: String(opts["facility-name"]) })
    .select("id")
    .single(),
);
await step("Paramètres de l'établissement (valeurs par défaut)", () =>
  supabase.from("facility_settings").insert({ facility_id: facility.id }).select("facility_id").single(),
);
await step("Profil", () =>
  supabase
    .from("profiles")
    .insert({ id: userId, display_name: String(opts.name) })
    .select("id")
    .single(),
);
await step("Rôle administrateur", () =>
  supabase
    .from("user_roles")
    .insert({ user_id: userId, facility_id: facility.id, role: "admin" })
    .select("id")
    .single(),
);

console.log(`✓ Invitation envoyée. Établissement ${code} créé (projet ${ref}).`);
console.log("  La personne choisit son mot de passe, puis active la double authentification à sa première connexion.");
