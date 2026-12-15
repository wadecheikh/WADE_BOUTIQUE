import { describe, expect, it } from "vitest";
import { parseServerEnv } from "@/lib/env";

describe("REQ-SEC-006 Validation des variables d'environnement", () => {
  it("accepte une configuration minimale de développement", () => {
    expect(parseServerEnv({}).APP_ENV).toBe("development");
  });

  it("@critique n'affiche jamais la valeur d'une variable invalide", () => {
    const secret = "trop-court-et-secret";
    try {
      parseServerEnv({ CRON_SECRET: secret, APP_ENV: "production" });
      expect.unreachable();
    } catch (e) {
      expect(String(e)).toContain("CRON_SECRET");
      expect(String(e)).not.toContain(secret);
    }
  });

  it("refuse un environnement inconnu", () => {
    expect(() => parseServerEnv({ APP_ENV: "staging" })).toThrow(/APP_ENV/);
  });
});
