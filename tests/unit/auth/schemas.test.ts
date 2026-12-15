import { describe, expect, it } from "vitest";
import { emailLinkSchema, loginSchema, newPasswordSchema, totpCodeSchema } from "@/features/auth/schemas";
import { inviteMemberSchema } from "@/features/members/schemas";

describe("REQ-SEC-015 Formulaires d'authentification et d'invitation", () => {
  it("code TOTP : exactement 6 chiffres", () => {
    expect(totpCodeSchema.safeParse({ code: "123456" }).success).toBe(true);
    expect(totpCodeSchema.safeParse({ code: " 123456 " }).success).toBe(true);
    for (const code of ["12345", "1234567", "12a456", ""])
      expect(totpCodeSchema.safeParse({ code }).success).toBe(false);
  });

  it("mot de passe : 12 caractères minimum, 72 octets maximum, confirmation identique", () => {
    const ok = "phrase longue fictive";
    expect(newPasswordSchema.safeParse({ password: ok, confirmation: ok }).success).toBe(true);
    expect(newPasswordSchema.safeParse({ password: "court", confirmation: "court" }).success).toBe(false);
    expect(newPasswordSchema.safeParse({ password: ok, confirmation: `${ok}x` }).success).toBe(false);
    const long = "é".repeat(37); // 74 octets
    expect(newPasswordSchema.safeParse({ password: long, confirmation: long }).success).toBe(false);
  });

  it("connexion : adresse valide exigée", () => {
    expect(loginSchema.safeParse({ email: "personne@exemple.invalid", password: "x" }).success).toBe(true);
    expect(loginSchema.safeParse({ email: "pas-une-adresse", password: "x" }).success).toBe(false);
  });

  it("lien e-mail : seuls l'invitation et la réinitialisation sont acceptés", () => {
    expect(emailLinkSchema.safeParse({ token_hash: "a1b2c3d4e5f6a7b8", type: "invite" }).success).toBe(true);
    expect(emailLinkSchema.safeParse({ token_hash: "a1b2c3d4e5f6a7b8", type: "signup" }).success).toBe(false);
    expect(emailLinkSchema.safeParse({ token_hash: "<script>", type: "recovery" }).success).toBe(false);
  });

  it("invitation : cases jamais cochées par défaut, rôle obligatoire", () => {
    const base = {
      email: "Personne@Exemple.invalid",
      displayName: "Compte fictif",
      facilityId: "11111111-1111-4111-8111-111111111111",
      role: "medecin",
    };
    const parsed = inviteMemberSchema.parse(base);
    expect(parsed.canSchedule).toBe(false);
    expect(parsed.canExport).toBe(false);
    expect(parsed.email).toBe("personne@exemple.invalid");
    expect(inviteMemberSchema.parse({ ...base, canSchedule: "on" }).canSchedule).toBe(true);
    expect(inviteMemberSchema.safeParse({ ...base, role: "superadmin" }).success).toBe(false);
  });
});
