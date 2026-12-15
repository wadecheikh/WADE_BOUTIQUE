/**
 * TST-SEC-11 / REQ-SEC-001 : vérifie qu'aucun secret n'apparaît dans le code envoyé au navigateur.
 * À lancer après `next build`. Recherche dans .next/static :
 *  - les noms des variables secrètes ;
 *  - leurs valeurs, si elles sont définies dans l'environnement du build.
 */
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";

const SECRET_ENV_NAMES = [
  "SUPABASE_SERVICE_ROLE_KEY",
  "CRON_SECRET",
  "NOTIFICATION_WEBHOOK_SECRET",
  "NOTIFICATION_HASH_SECRET",
  "ORANGE_SMS_CLIENT_SECRET",
  "TWILIO_AUTH_TOKEN",
  "WEB_PUSH_VAPID_PRIVATE_KEY",
  "RESEND_API_KEY",
];

const dir = join(process.cwd(), ".next/static");
if (!existsSync(dir)) {
  console.error("✗ .next/static introuvable : lancer `next build` d'abord.");
  process.exit(1);
}

const files = [];
(function walk(d) {
  for (const name of readdirSync(d)) {
    const p = join(d, name);
    if (statSync(p).isDirectory()) walk(p);
    else files.push(p);
  }
})(dir);

const needles = SECRET_ENV_NAMES.flatMap((name) => {
  const value = process.env[name];
  return [
    { label: `nom ${name}`, text: name },
    ...(value && value.length >= 8 ? [{ label: `valeur de ${name}`, text: value }] : []),
  ];
});

const findings = [];
for (const file of files) {
  const content = readFileSync(file, "utf8");
  for (const n of needles) if (content.includes(n.text)) findings.push(`${n.label} dans ${file}`);
}

if (findings.length) {
  console.error(`✗ Secret détecté dans le bundle client :\n${findings.join("\n")}`);
  process.exit(1);
}
console.log(`✓ ${files.length} fichiers client analysés, aucun secret détecté.`);
