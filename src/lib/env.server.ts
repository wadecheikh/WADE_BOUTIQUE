import "server-only";
import { parseServerEnv, type ServerEnv } from "@/lib/env";

let cached: ServerEnv | undefined;

/** Variables serveur validées. Ce module ne peut pas être importé côté client. */
export function getServerEnv(): ServerEnv {
  cached ??= parseServerEnv(process.env);
  return cached;
}
