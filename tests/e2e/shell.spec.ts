import { expect, test } from "@playwright/test";

test.describe("REQ-SEC-003 / REQ-UX-001 Socle de l'application", () => {
  test("@critique en-têtes de sécurité et CSP à nonce présents", async ({ request }) => {
    const res = await request.get("/tableau-de-bord");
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
    await page.goto("/");
    await expect(page).toHaveURL(/\/tableau-de-bord$/);
    await page.goto("/patients");
    await page.goto("/rendez-vous");
    expect(errors).toEqual([]);
  });

  test("interface en français et navigation au clavier", async ({ page, isMobile }) => {
    await page.goto("/tableau-de-bord");
    await expect(page.locator("html")).toHaveAttribute("lang", "fr");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Aller au contenu" })).toBeFocused();
    if (isMobile) {
      await page.getByRole("button", { name: "Ouvrir le menu" }).click();
      await page.getByRole("dialog").getByRole("link", { name: "Patients" }).click();
    } else {
      await page
        .getByRole("navigation", { name: "Navigation principale" })
        .getByRole("link", { name: "Patients" })
        .click();
    }
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Registre des patients");
  });
});
