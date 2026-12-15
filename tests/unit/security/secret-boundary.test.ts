import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { SECRET_ENV_NAMES } from "@/lib/env";

/**
 * REQ-SEC-001 : frontière client / serveur pour les secrets.
 * Complète l'analyse du bundle client (scripts/check-client-bundle.mjs, exécutée en CI après build).
 */
const SRC = join(process.cwd(), "src");

function listSourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? listSourceFiles(path) : /\.tsx?$/.test(name) ? [path] : [];
  });
}

const files = listSourceFiles(SRC).map((path) => ({
  path: relative(process.cwd(), path),
  content: readFileSync(path, "utf8"),
}));

const isClient = (content: string) => /^\s*["']use client["']/.test(content);

describe("REQ-SEC-001 Aucun secret accessible depuis le code client", () => {
  it("@critique aucun composant client ne lit une variable secrète", () => {
    const offenders = files
      .filter((f) => isClient(f.content))
      .flatMap((f) => SECRET_ENV_NAMES.filter((name) => f.content.includes(name)).map((name) => `${f.path} → ${name}`));
    expect(offenders).toEqual([]);
  });

  it("@critique aucun composant client n'importe un module serveur", () => {
    const offenders = files
      .filter((f) => isClient(f.content))
      .filter((f) => /from\s+["'](@\/lib\/env\.server|@\/lib\/supabase\/admin|server-only)["']/.test(f.content))
      .map((f) => f.path);
    expect(offenders).toEqual([]);
  });

  it("@critique tout module qui lit une variable secrète est protégé par server-only", () => {
    const offenders = files
      .filter((f) => !f.path.endsWith("lib/env.ts")) // schéma : liste les noms, ne lit aucune valeur
      .filter((f) => SECRET_ENV_NAMES.some((name) => f.content.includes(`process.env.${name}`)))
      .filter((f) => !f.content.includes('import "server-only"'))
      .map((f) => f.path);
    expect(offenders).toEqual([]);
  });

  it("le module des variables serveur est protégé par server-only", () => {
    const envServer = files.find((f) => f.path.endsWith("lib/env.server.ts"));
    expect(envServer?.content).toContain('import "server-only"');
  });
});

describe("REQ-SEC-012 Aucun client Supabase dans le navigateur (ADR-004)", () => {
  it("@critique createBrowserClient n'est utilisé nulle part", () => {
    const offenders = files.filter((f) => f.content.includes("createBrowserClient")).map((f) => f.path);
    expect(offenders).toEqual([]);
  });

  it("@critique aucun composant client n'importe un module Supabase", () => {
    const offenders = files
      .filter((f) => isClient(f.content))
      .filter((f) => /from\s+["'](@supabase\/|@\/lib\/supabase\/)/.test(f.content))
      .map((f) => f.path);
    expect(offenders).toEqual([]);
  });

  it("@critique les clients serveur et admin sont protégés par server-only", () => {
    for (const name of ["lib/supabase/server.ts", "lib/supabase/admin.ts"]) {
      expect(files.find((f) => f.path.endsWith(name))?.content).toContain('import "server-only"');
    }
  });
});
