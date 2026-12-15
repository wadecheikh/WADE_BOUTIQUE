/**
 * Journal technique minimal (REQ-SEC-004).
 *
 * Règle : seuls les champs de la liste blanche sont écrits. Tout autre champ est
 * remplacé par "[filtré]". Les journaux techniques ne doivent jamais contenir de
 * diagnostic, note clinique, contenu de notification, jeton, mot de passe, secret,
 * document ou numéro de téléphone complet.
 *
 * Ce journal ne remplace pas le journal d'audit (table audit_logs, phase 3).
 */

const ALLOWED_FIELDS = new Set([
  "event",
  "requestId",
  "userId",
  "facilityId",
  "resourceType",
  "resourceId",
  "jobId",
  "provider",
  "channel",
  "status",
  "errorCode",
  "durationMs",
  "attempt",
  "count",
  "route",
  "method",
  "httpStatus",
]);

export type LogLevel = "debug" | "info" | "warn" | "error";
export type LogFields = Record<string, unknown>;

const FILTERED = "[filtré]";

function sanitizeValue(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value === "string") {
    // Les champs autorisés sont des identifiants ou des codes : on tronque par prudence.
    return value.length > 120 ? `${value.slice(0, 120)}…` : value;
  }
  return FILTERED;
}

export function sanitizeLogFields(fields: LogFields): LogFields {
  // Objet sans prototype : une clé « __proto__ » reste une simple propriété filtrée.
  const out: LogFields = Object.create(null) as LogFields;
  for (const [key, value] of Object.entries(fields)) {
    out[key] = ALLOWED_FIELDS.has(key) ? sanitizeValue(value) : FILTERED;
  }
  return out;
}

/** Transforme une erreur en code sans message (le message peut contenir des données). */
export function errorCode(error: unknown): string {
  if (error && typeof error === "object" && "code" in error && typeof error.code === "string") {
    return error.code.slice(0, 64);
  }
  if (error instanceof Error) return error.name;
  return "UnknownError";
}

type Sink = (level: LogLevel, line: string) => void;

const defaultSink: Sink = (level, line) => {
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
};

export function createLogger(sink: Sink = defaultSink) {
  const write = (level: LogLevel, fields: LogFields) => {
    sink(level, JSON.stringify({ level, time: new Date().toISOString(), ...sanitizeLogFields(fields) }));
  };
  return {
    debug: (fields: LogFields) => write("debug", fields),
    info: (fields: LogFields) => write("info", fields),
    warn: (fields: LogFields) => write("warn", fields),
    error: (fields: LogFields) => write("error", fields),
  };
}

export const logger = createLogger();
