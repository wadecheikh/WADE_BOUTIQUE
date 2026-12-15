import { describe, expect, it } from "vitest";
import {
  assertSupabaseEnvironment,
  EnvironmentMismatchError,
  projectRefFromUrl,
  readSupabasePublicConfig,
  sessionCookieOptions,
} from "@/lib/supabase/config";

const PROD = "prodprodprodprodprod";
const DEV = "devdevdevdevdevdevde";
const url = (ref: string) => `https://${ref}.supabase.co`;

describe("REQ-SEC-011 Séparation stricte des environnements Supabase", () => {
  it("extrait l'identifiant du projet depuis l'URL", () => {
    expect(projectRefFromUrl(url(DEV))).toBe(DEV);
  });

  it("@critique refuse le projet de production hors production", () => {
    for (const env of ["development", "preprod"] as const) {
      expect(() => assertSupabaseEnvironment(env, url(PROD), PROD)).toThrow(EnvironmentMismatchError);
    }
  });

  it("@critique refuse en production un projet autre que celui de production", () => {
    expect(() => assertSupabaseEnvironment("production", url(DEV), PROD)).toThrow(EnvironmentMismatchError);
  });

  it("@critique exige l'identifiant du projet de production en production", () => {
    expect(() => assertSupabaseEnvironment("production", url(PROD), undefined)).toThrow(EnvironmentMismatchError);
  });

  it("accepte les combinaisons valides", () => {
    expect(() => assertSupabaseEnvironment("development", url(DEV), PROD)).not.toThrow();
    expect(() => assertSupabaseEnvironment("preprod", url(DEV), undefined)).not.toThrow();
    expect(() => assertSupabaseEnvironment("production", url(PROD), PROD)).not.toThrow();
  });

  it("ne renvoie une configuration que si l'URL et la clé sont présentes", () => {
    expect(readSupabasePublicConfig({})).toBeNull();
    expect(readSupabasePublicConfig({ NEXT_PUBLIC_SUPABASE_URL: url(DEV) })).toBeNull();
    expect(
      readSupabasePublicConfig({ NEXT_PUBLIC_SUPABASE_URL: url(DEV), NEXT_PUBLIC_SUPABASE_ANON_KEY: "k" }),
    ).toEqual({ url: url(DEV), anonKey: "k" });
  });
});

describe("REQ-SEC-012 Cookies de session inaccessibles au JavaScript", () => {
  it("@critique httpOnly partout, Secure hors développement, SameSite=Lax", () => {
    for (const env of ["development", "preprod", "production"] as const) {
      const opts = sessionCookieOptions(env);
      expect(opts.httpOnly).toBe(true);
      expect(opts.sameSite).toBe("lax");
      expect(opts.secure).toBe(env !== "development");
    }
  });
});
