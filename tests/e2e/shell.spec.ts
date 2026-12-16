import { expect, test } from "@playwright/test";

/*
 * Ces tests tournent sans Supabase configuré : aucune session n'est possible, l'espace
 * authentifié doit donc toujours renvoyer vers la connexion (aucun contournement de test).
 */

test.describe("REQ-SEC-003 / REQ-UX-001 Socle de l'application", () => {
  test("@critique en-têtes de sécurité et CSP à nonce présents", async ({ request }) => {
    const res = await request.get("/connexion");
    const h = res.headers();
    expect(h["content-security-policy"]).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["referrer-policy"]).toBe("no-referrer");
    expect(h["cache-control"]).toContain("no-store");
    expect(h["x-robots-tag"]).toContain("noindex");
  });

  test("@critique aucune violation de CSP ni erreur JavaScript", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto("/connexion");
    await page.goto("/mot-de-passe-oublie");
    await page.goto("/auth/confirmer");
    expect(errors).toEqual([]);
  });

  test("interface en français et accessible au clavier", async ({ page }) => {
    await page.goto("/mot-de-passe-oublie");
    await expect(page.locator("html")).toHaveAttribute("lang", "fr");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mot de passe oublié");
    await page.keyboard.press("Tab");
    await expect(page.getByLabel("Adresse e-mail")).toBeFocused();
  });
});

test.describe("REQ-SEC-007 / REQ-SEC-015 Espace authentifié", () => {
  test("@critique sans session, toute page de l'application renvoie vers la connexion", async ({ page }) => {
    for (const path of [
      "/",
      "/tableau-de-bord",
      "/patients",
      "/patients/nouveau",
      "/patients/00000000-0000-4000-8000-000000000000",
      "/patients/00000000-0000-4000-8000-000000000000/naissance",
      "/patients/00000000-0000-4000-8000-000000000000/kangourou",
      "/patients/00000000-0000-4000-8000-000000000000/consultations",
      "/patients/00000000-0000-4000-8000-000000000000/consultations/00000000-0000-4000-8000-000000000001",
      "/patients/00000000-0000-4000-8000-000000000000/croissance",
      "/patients/00000000-0000-4000-8000-000000000000/documents/00000000-0000-4000-8000-000000000002",
      "/patients/00000000-0000-4000-8000-000000000000/rendez-vous",
      "/rendez-vous",
      "/rendez-vous?vue=mois&date=2026-03-01",
      "/rendez-vous/nouveau?patient=00000000-0000-4000-8000-000000000000",
      "/rendez-vous/00000000-0000-4000-8000-000000000003",
      "/administration",
    ]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/connexion(\?|$)/);
    }
    await page.goto("/patients");
    await expect(page).toHaveURL(/\/connexion\?suite=%2Fpatients$/);
  });

  test("@critique les étapes de double authentification exigent une session", async ({ page }) => {
    for (const path of [
      "/connexion/double-authentification",
      "/connexion/activer-double-authentification",
      "/nouveau-mot-de-passe",
    ]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/connexion(\?|$)/);
    }
  });

  test("lien e-mail incomplet : aucun jeton consommé, message clair", async ({ page }) => {
    await page.goto("/auth/confirmer?type=signup&token_hash=abcdefabcdef");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Lien invalide");
  });
});
