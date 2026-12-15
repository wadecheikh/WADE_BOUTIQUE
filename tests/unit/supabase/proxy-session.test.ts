import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type SetAll = (
  cookies: { name: string; value: string; options: Record<string, unknown> }[],
  headers: Record<string, string>,
) => void;

const captured: { setAll?: SetAll; options?: Record<string, unknown> } = {};

vi.mock("@supabase/ssr", () => ({
  createServerClient: (
    _url: string,
    _key: string,
    options: { cookies: { setAll: SetAll } } & Record<string, unknown>,
  ) => {
    captured.setAll = options.cookies.setAll;
    captured.options = options;
    return {
      auth: {
        // Simule un renouvellement de jeton qui écrit les cookies.
        getClaims: async () => {
          captured.setAll?.(
            [{ name: "sb-test-auth-token", value: "jeton-fictif", options: { ...(options.cookieOptions as object) } }],
            { "Cache-Control": "private, no-cache, no-store, must-revalidate, max-age=0" },
          );
          return { data: null, error: null };
        },
      },
    };
  },
}));

const { refreshSupabaseSession } = await import("@/lib/supabase/proxy-session");

function makeRequest() {
  return new NextRequest("http://localhost/patients", { headers: { cookie: "autre=1" } });
}

function baseHeaders() {
  const h = new Headers();
  h.set("x-nonce", "nonce-test");
  h.set("Content-Security-Policy", "script-src 'nonce-nonce-test'");
  return h;
}

describe("REQ-SEC-012 Rafraîchissement de session dans le proxy", () => {
  beforeEach(() => {
    captured.setAll = undefined;
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("laisse passer la requête sans Supabase configuré", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    const res = await refreshSupabaseSession(makeRequest(), baseHeaders());
    expect(res.headers.get("x-middleware-request-x-nonce")).toBe("nonce-test");
    expect(captured.setAll).toBeUndefined();
  });

  it("@critique conserve le nonce après renouvellement et pose un cookie httpOnly", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://devdevdevdevdevdevde.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "cle-publique-fictive");
    vi.stubEnv("APP_ENV", "preprod");
    const res = await refreshSupabaseSession(makeRequest(), baseHeaders());

    expect(res.headers.get("x-middleware-request-x-nonce")).toBe("nonce-test");
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("sb-test-auth-token=");
    expect(setCookie.toLowerCase()).toContain("httponly");
    expect(setCookie.toLowerCase()).toContain("secure");
    expect(res.headers.get("cache-control")).toContain("no-store");
  });

  it("@critique refuse d'utiliser le projet de production hors production", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://prodprodprodprodprod.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "cle");
    vi.stubEnv("APP_ENV", "development");
    vi.stubEnv("SUPABASE_PRODUCTION_PROJECT_REF", "prodprodprodprodprod");
    await expect(refreshSupabaseSession(makeRequest(), baseHeaders())).rejects.toThrow(/production/);
  });
});
