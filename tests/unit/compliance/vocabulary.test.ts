import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * REQ-JUR-010 / TST-JUR-10 : l'interface ne doit jamais affirmer une conformité
 * juridique ou une certification. On recherche ces formulations dans tout le code
 * de l'interface (textes affichés et métadonnées).
 */
const FORBIDDEN = [
  /\bconforme(s)?\b/i,
  /\bconformité (au|à la|aux|RGPD|légale)/i,
  /\bcertifi(é|ée|és|ées|cation)\b/i,
  /\bhomologu(é|ée|és|ées)\b/i,
  /\bgaranti(e)? (RGPD|légal|conforme)/i,
  /\bGDPR[- ]compliant\b/i,
  /\bHIPAA\b/i,
];

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? listFiles(path) : /\.(tsx?|json)$/.test(name) ? [path] : [];
  });
}

describe("REQ-JUR-010 Aucune affirmation de conformité dans l'interface", () => {
  it("@critique aucun fichier de src/ ne contient de formulation interdite", () => {
    const offenders: string[] = [];
    for (const file of listFiles(join(process.cwd(), "src"))) {
      const content = readFileSync(file, "utf8");
      for (const pattern of FORBIDDEN) {
        if (pattern.test(content)) offenders.push(`${file} → ${pattern}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
