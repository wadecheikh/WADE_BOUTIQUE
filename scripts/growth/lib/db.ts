/** Connexion d'administration pour les scripts de référentiels (jamais utilisée par l'application). */
import { Client } from "pg";

export async function connectAdmin(confirmTarget: string | undefined): Promise<Client> {
  const databaseUrl = process.env.GROWTH_IMPORT_DATABASE_URL;
  if (!databaseUrl) refuse("GROWTH_IMPORT_DATABASE_URL n'est pas défini.");
  const target = new URL(databaseUrl).hostname || "socket-local";
  if (confirmTarget !== target) {
    refuse(`Base cible : ${target}. Relancer avec --confirm-target ${target} pour confirmer.`);
  }
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  return client;
}

function refuse(message: string): never {
  console.error(`✗ ${message}`);
  process.exit(2);
}
