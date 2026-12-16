import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { formatAge, formatDate } from "@/features/patients/labels";
import { formatPhone, normalizePhone } from "@/features/patients/phone";
import { createPatientSchema, draftFromFormData, searchSchema, todayIso } from "@/features/patients/schemas";
import { identityWriterFacilityIds, type StaffRole } from "@/lib/auth/access";

// Valeurs entièrement fictives.
const TODAY = "2026-12-15";
const FACILITY = "11111111-1111-4111-8111-111111111111";
const NOTICE = "22222222-2222-4222-8222-222222222222";
const valid = {
  facilityId: FACILITY,
  lastName: "FICTIF",
  firstName: "Enfant",
  sex: "feminin",
  birthDate: "2026-11-30",
  guardianRelationship: "mere",
  guardianLastName: "FICTIF",
  guardianPhone: "77 000 00 01",
};

describe("REQ-SEC-018 Création d'un dossier : saisie contrôlée et doublons confirmés explicitement", () => {
  const schema = createPatientSchema(TODAY);

  it("accepte une saisie minimale et normalise le téléphone en E.164", () => {
    const parsed = schema.parse(valid);
    expect(parsed.guardianPhone).toBe("+221770000001");
    expect(parsed.firstName).toBe("Enfant");
    expect(parsed.birthTime).toBeUndefined();
  });

  it("refuse une date de naissance future ou hors de la tranche suivie (19 ans)", () => {
    expect(schema.safeParse({ ...valid, birthDate: "2026-12-16" }).success).toBe(false);
    expect(schema.safeParse({ ...valid, birthDate: "2007-12-14" }).success).toBe(false);
    expect(schema.safeParse({ ...valid, birthDate: "2007-12-15" }).success).toBe(true);
    expect(schema.safeParse({ ...valid, birthDate: "2026-02-30" }).success).toBe(false);
  });

  it("exige la précision du lien quand le lien est « autre »", () => {
    expect(schema.safeParse({ ...valid, guardianRelationship: "autre" }).success).toBe(false);
    expect(
      schema.safeParse({ ...valid, guardianRelationship: "autre", guardianRelationshipDetail: "Grand-mère" }).success,
    ).toBe(true);
  });

  it("cases à cocher : décochées tant que l'utilisateur ne les coche pas", () => {
    const parsed = schema.parse(valid);
    expect(parsed.noticeDelivered).toBe(false);
    expect(parsed.duplicatesAcknowledged).toBe(false);
    expect(schema.parse({ ...valid, duplicatesAcknowledged: "on" }).duplicatesAcknowledged).toBe(true);
  });

  it("refuse un téléphone mal formé", () => {
    expect(schema.safeParse({ ...valid, guardianPhone: "12345" }).success).toBe(false);
    expect(schema.safeParse({ ...valid, guardianPhone: "" }).success).toBe(true);
  });
});

describe("REQ-JUR-001 Notice d'information : version remise enregistrée", () => {
  const schema = createPatientSchema(TODAY);

  it("une remise cochée exige la notice approuvée et une date non future", () => {
    expect(schema.safeParse({ ...valid, noticeDelivered: "on", noticeDeliveredOn: TODAY }).success).toBe(false);
    expect(
      schema.safeParse({ ...valid, noticeDelivered: "on", noticeDocumentId: NOTICE, noticeDeliveredOn: "2026-12-16" })
        .success,
    ).toBe(false);
    const ok = schema.parse({ ...valid, noticeDelivered: "on", noticeDocumentId: NOTICE, noticeDeliveredOn: TODAY });
    expect(ok.noticeDocumentId).toBe(NOTICE);
  });

  it("sans remise cochée, aucune notice n'est exigée", () => {
    expect(schema.safeParse({ ...valid, noticeDocumentId: NOTICE }).success).toBe(true);
  });
});

describe("Téléphones et affichage", () => {
  it("normalise les formes usuelles", () => {
    expect(normalizePhone("77 000 00 01")).toBe("+221770000001");
    expect(normalizePhone("77.000.00.01")).toBe("+221770000001");
    expect(normalizePhone("00221 77 000 00 01")).toBe("+221770000001");
    expect(normalizePhone("+33 6 00 00 00 01")).toBe("+33600000001");
    expect(normalizePhone("0600000001")).toBeNull(); // indicatif inconnu : jamais deviné
    expect(normalizePhone("+0123456789")).toBeNull();
    expect(normalizePhone("  ")).toBeNull();
  });

  it("formate pour la lecture", () => {
    expect(formatPhone("+221770000001")).toBe("+221 77 000 00 01");
    expect(formatPhone("+33600000001")).toBe("+33600000001");
    expect(formatDate("2026-03-05")).toBe("05/03/2026");
  });

  it("âge chronologique lisible", () => {
    expect(formatAge("2026-12-14", TODAY)).toBe("1 jour");
    expect(formatAge("2026-11-20", TODAY)).toBe("25 jours");
    expect(formatAge("2026-11-15", TODAY)).toBe("1 mois");
    expect(formatAge("2024-12-15", TODAY)).toBe("2 ans");
    expect(formatAge("2023-06-01", TODAY)).toBe("3 ans 6 mois");
    expect(formatAge("2026-12-16", TODAY)).toBe("");
  });

  it("date du jour au format AAAA-MM-JJ", () => {
    expect(todayIso(new Date("2026-12-15T23:30:00Z"))).toBe("2026-12-15");
  });
});

describe("Brouillons", () => {
  it("ne conservent que les champs d'identité et du responsable, bornés", () => {
    const fd = new FormData();
    fd.set("lastName", "FICTIF");
    fd.set("guardianPhone", "770000001");
    fd.set("noticeDelivered", "on");
    fd.set("duplicatesAcknowledged", "on");
    fd.set("inconnu", "x");
    fd.set("birthPlace", "x".repeat(1000));
    const draft = draftFromFormData(fd, "responsable");
    expect(draft.step).toBe("responsable");
    expect(Object.keys(draft.values).sort()).toEqual(["birthPlace", "guardianPhone", "lastName"]);
    expect(draft.values.birthPlace).toHaveLength(300);
  });

  it("étape inconnue ramenée à la première", () => {
    expect(draftFromFormData(new FormData(), "piege").step).toBe("identite");
  });
});

describe("REQ-SEC-002 Création réservée aux rôles autorisés par la RLS", () => {
  const role = (r: StaffRole["role"], facilityId = FACILITY): StaffRole => ({
    facilityId,
    role: r,
    canSchedule: false,
    canExport: false,
  });

  it("lecture seule : aucun établissement ; les autres rôles : leur établissement", () => {
    expect(identityWriterFacilityIds([role("lecture_seule")])).toEqual([]);
    for (const r of ["admin", "medecin", "sage_femme_infirmier", "agent_saisie"] as const) {
      expect(identityWriterFacilityIds([role(r)])).toEqual([FACILITY]);
    }
    expect(identityWriterFacilityIds([role("admin"), role("medecin")])).toEqual([FACILITY]);
  });
});

describe("REQ-SEC-010 Aucune donnée personnelle dans les URL", () => {
  function listFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? listFiles(path) : /\.tsx?$/.test(name) ? [path] : [];
    });
  }
  const files = [
    ...listFiles(join(process.cwd(), "src/features/patients")),
    ...listFiles(join(process.cwd(), "src/app/(app)/patients")),
  ];
  const appointmentFiles = [
    ...listFiles(join(process.cwd(), "src/features/appointments")),
    ...listFiles(join(process.cwd(), "src/app/(app)/rendez-vous")),
  ];

  it("la recherche passe par une action serveur (POST), jamais par l'URL", () => {
    const search = readFileSync(join(process.cwd(), "src/features/patients/components/patient-search.tsx"), "utf8");
    expect(search).toMatch(/action=\{formAction\}/);
    expect(search).not.toMatch(/method="get"/i);
    for (const file of files) {
      const content = readFileSync(file, "utf8");
      expect(content, file).not.toMatch(/useSearchParams|router\.(push|replace)\(/);
    }
  });

  it("paramètres d'URL du registre : identifiants opaques seulement (brouillon, patient, consultation)", () => {
    const params = new Set<string>();
    for (const file of files) {
      for (const match of readFileSync(file, "utf8").matchAll(/[?&]([a-zA-Z_]+)=/g)) params.add(match[1] ?? "");
    }
    expect([...params].sort()).toEqual(["brouillon", "consultation", "patient"]);
  });

  it("paramètres d'URL de l'agenda : identifiants opaques et filtres, jamais de nom ni de coordonnée", () => {
    const allowed = ["consultation", "date", "etablissement", "patient", "professionnel", "service", "statut", "vue"];
    for (const file of appointmentFiles) {
      for (const match of readFileSync(file, "utf8").matchAll(/[?&]([a-zA-Z_]+)=/g)) {
        expect(allowed, file).toContain(match[1]);
      }
    }
    const model = readFileSync(join(process.cwd(), "src/features/appointments/model.ts"), "utf8");
    for (const key of model.matchAll(/params\.set\("([a-z]+)"/g)) expect(allowed).toContain(key[1]);
  });

  it("le formulaire de recherche refuse une requête vide ou trop longue", () => {
    expect(searchSchema.safeParse({ query: "a" }).success).toBe(false);
    expect(searchSchema.safeParse({ query: "x".repeat(101) }).success).toBe(false);
    expect(searchSchema.parse({ query: " fictif ", status: "" })).toEqual({
      query: "fictif",
      status: undefined,
      includeArchived: false,
    });
  });
});
