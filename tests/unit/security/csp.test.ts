import { describe, expect, it } from "vitest";
import { buildCsp, createNonce } from "@/lib/security/csp";

describe("REQ-SEC-003 Content-Security-Policy", () => {
  it("@critique n'autorise les scripts que par nonce, sans unsafe-inline ni unsafe-eval en production", () => {
    const csp = buildCsp({ nonce: "abc", isDev: false });
    const scriptSrc = csp.split("; ").find((d) => d.startsWith("script-src "));
    expect(scriptSrc).toBe("script-src 'self' 'nonce-abc' 'strict-dynamic'");
    expect(csp).not.toContain("unsafe-eval");
  });

  it("@critique interdit l'intégration dans un cadre et les objets", () => {
    const csp = buildCsp({ nonce: "abc", isDev: false });
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
  });

  it("autorise l'origine Supabase en connexion (https et wss)", () => {
    const csp = buildCsp({ nonce: "n", isDev: false, supabaseOrigin: "https://exemple.supabase.co" });
    expect(csp).toContain("connect-src 'self' https://exemple.supabase.co wss://exemple.supabase.co");
  });

  it("génère des nonces uniques de 128 bits", () => {
    const nonces = new Set(Array.from({ length: 200 }, () => createNonce()));
    expect(nonces.size).toBe(200);
    for (const n of nonces) expect(atob(n)).toHaveLength(16);
  });
});
