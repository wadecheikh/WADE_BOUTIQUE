import { describe, expect, it } from "vitest";
import { maskEmail, maskPhone } from "@/lib/security/mask";

describe("REQ-SEC-005 Masquage des coordonnées", () => {
  it("masque un numéro sénégalais en gardant l'opérateur et les 2 derniers chiffres", () => {
    expect(maskPhone("+221 77 123 45 12")).toBe("+221 77 *** ** 12");
    expect(maskPhone("+221771234512")).toBe("+221 77 *** ** 12");
  });

  it("ne révèle que les 2 derniers chiffres d'un numéro d'un autre pays", () => {
    expect(maskPhone("+33 6 12 34 56 78")).toBe("*** *** ** 78");
  });

  it("gère les valeurs vides ou trop courtes", () => {
    expect(maskPhone(null)).toBe("");
    expect(maskPhone("123")).toBe("***");
  });

  it("masque un e-mail", () => {
    expect(maskEmail("parent.fictif@exemple.sn")).toBe("p***@exemple.sn");
    expect(maskEmail("invalide")).toBe("***");
  });
});
