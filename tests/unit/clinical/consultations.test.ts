import { describe, expect, it } from "vitest";
import { checkDocument, detectDocumentMime, MAX_DOCUMENT_BYTES, sha256Hex } from "@/features/clinical/document-file";
import { archiveConsultationSchema, consultationSchema } from "@/features/clinical/schemas";

// Identifiants et valeurs fictifs.
const PATIENT = "11111111-1111-4111-8111-111111111111";
const CONSULT = "22222222-2222-4222-8222-222222222222";
const NOW = new Date("2026-06-10T12:00:00Z");
const base = { patientId: PATIENT, consultedAt: "2026-06-10T09:00", consultationType: "Suivi programmé" };

describe("REQ-CLI-006 Saisie d'une consultation", () => {
  const schema = consultationSchema(NOW);

  it("@critique accepte une consultation complète et convertit les nombres", () => {
    const r = schema.safeParse({
      ...base,
      weightG: "1800",
      lengthCm: "42,5",
      lengthPosition: "standing",
      temperatureCelsius: "36,8",
      respiratoryRate: "48",
      heartRate: "140",
      oxygenSaturation: "97",
      feedingMode: "allaitement_exclusif",
      nextAppointmentOn: "2026-06-24",
    });
    expect(r.success).toBe(true);
    expect(r.data).toMatchObject({
      consultedAt: "2026-06-10T09:00:00.000Z",
      weightG: 1800,
      lengthCm: 42.5,
      lengthPosition: "standing",
      temperatureCelsius: 36.8,
      oxygenSaturation: 97,
      consultationId: null,
      practitionerId: null,
      confirmUnusual: false,
    });
  });

  it("position couchée par défaut", () => {
    expect(schema.safeParse(base).data?.lengthPosition).toBe("recumbent");
  });

  it("refuse une saturation au-delà de 100 %, une fréquence décimale, une date future", () => {
    expect(schema.safeParse({ ...base, oxygenSaturation: "101" }).success).toBe(false);
    expect(schema.safeParse({ ...base, heartRate: "120,5" }).success).toBe(false);
    expect(schema.safeParse({ ...base, consultedAt: "2026-06-11T09:00" }).success).toBe(false);
  });

  it("refuse un prochain rendez-vous antérieur à la consultation", () => {
    const r = schema.safeParse({ ...base, nextAppointmentOn: "2026-06-09" });
    expect(r.error?.issues[0]?.path).toEqual(["nextAppointmentOn"]);
  });

  it("exige le type de consultation", () => {
    expect(schema.safeParse({ ...base, consultationType: " " }).success).toBe(false);
  });

  it("l'annulation exige un motif", () => {
    expect(
      archiveConsultationSchema.safeParse({ patientId: PATIENT, consultationId: CONSULT, archiveReason: "ok" }).success,
    ).toBe(false);
    expect(
      archiveConsultationSchema.safeParse({
        patientId: PATIENT,
        consultationId: CONSULT,
        archiveReason: "Saisie en double",
      }).success,
    ).toBe(true);
  });
});

describe("REQ-CLI-007 Documents joints : contrôle du contenu", () => {
  const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);

  it("@critique déduit le type du contenu, pas du nom ni du type annoncé", () => {
    expect(detectDocumentMime(pdf)).toBe("application/pdf");
    expect(detectDocumentMime(jpeg)).toBe("image/jpeg");
    expect(detectDocumentMime(png)).toBe("image/png");
    expect(detectDocumentMime(new TextEncoder().encode("<html><script>"))).toBeNull();
  });

  it("@critique refuse un fichier vide, trop gros ou d'un autre format", () => {
    expect(checkDocument(new Uint8Array()).ok).toBe(false);
    const big = new Uint8Array(MAX_DOCUMENT_BYTES + 1);
    big.set(pdf);
    expect(checkDocument(big)).toEqual({ ok: false, error: "Fichier trop volumineux (4 Mo au plus)." });
    expect(checkDocument(new TextEncoder().encode("MZ exécutable")).ok).toBe(false);
    expect(checkDocument(pdf)).toEqual({ ok: true, mime: "application/pdf" });
  });

  it("calcule l'empreinte SHA-256 attendue par la base", async () => {
    expect(await sha256Hex(new TextEncoder().encode("abc"))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});
