import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createLogger, errorCode, sanitizeLogFields } from "@/lib/security/logger";

describe("REQ-SEC-004 Journal technique sans données sensibles", () => {
  it("@critique filtre tout champ hors liste blanche", () => {
    const out = sanitizeLogFields({
      event: "consultation.saved",
      diagnosis: "texte clinique fictif",
      phone: "+221770000000",
      password: "x",
      token: "y",
      body: "contenu de notification",
    });
    expect(out).toEqual({
      event: "consultation.saved",
      diagnosis: "[filtré]",
      phone: "[filtré]",
      password: "[filtré]",
      token: "[filtré]",
      body: "[filtré]",
    });
  });

  it("@critique filtre les objets imbriqués même dans un champ autorisé", () => {
    expect(sanitizeLogFields({ status: { note: "secret" } })).toEqual({ status: "[filtré]" });
  });

  it("@critique aucune valeur d'un champ non autorisé n'atteint la sortie (propriété)", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1 }).filter((k) => !/^(event|status|jobId)$/.test(k)),
        fc.string({ minLength: 8 }),
        (key, secret) => {
          const lines: string[] = [];
          const log = createLogger((_l, line) => lines.push(line));
          log.info({ event: "test", [key]: secret });
          const parsed = JSON.parse(lines[0] ?? "{}") as Record<string, unknown>;
          // Propriétés propres uniquement : parsed["__proto__"] désigne sinon le prototype.
          const own = Object.hasOwn(parsed, key);
          return !own || parsed[key] === "[filtré]" || key === "level" || key === "time";
        },
      ),
    );
  });

  it("@critique une clé « __proto__ » est filtrée comme les autres (contre-exemple trouvé par fast-check)", () => {
    const lines: string[] = [];
    const log = createLogger((_l, line) => lines.push(line));
    log.info(JSON.parse('{"event":"test","__proto__":"valeur-sensible-fictive"}') as Record<string, unknown>);
    expect(lines[0]).not.toContain("valeur-sensible-fictive");
  });

  it("transforme une erreur en code sans son message", () => {
    expect(errorCode(new TypeError("nom du patient fictif"))).toBe("TypeError");
    expect(errorCode({ code: "PGRST116", message: "détail" })).toBe("PGRST116");
    expect(errorCode("x")).toBe("UnknownError");
  });
});
