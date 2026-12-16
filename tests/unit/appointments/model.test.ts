/**
 * Rendez-vous : fuseau de l'établissement, vues de l'agenda, actions proposées,
 * formulaires (consentement jamais présumé, confirmation des actions critiques).
 * Données fictives uniquement.
 * REQ-RDV-001 · REQ-RDV-002 · REQ-RDV-004 · REQ-RDV-005
 */
import { describe, expect, it } from "vitest";
import {
  agendaHref,
  agendaRange,
  describeChangedFields,
  formatZonedDateTime,
  groupByDay,
  parseAgendaQuery,
  shiftDate,
  shortPatientName,
  statusActions,
  toAgendaItem,
} from "@/features/appointments/model";
import { appointmentSchema, consentSchema, statusChangeSchema } from "@/features/appointments/schemas";
import { appointmentReaderFacilityIds, schedulingFacilityIds, type StaffRole } from "@/lib/auth/access";
import { addMonths, safeTimeZone, startOfWeek, startOfZonedDay, zonedParts, zonedToIso } from "@/lib/time/zone";

const P = "00000000-0000-4000-8000-000000000001";
const F = "00000000-0000-4000-8000-0000000000fa";

describe("fuseau de l'établissement", () => {
  it("Dakar : heure murale = UTC", () => {
    expect(zonedToIso("2026-03-10", "09:30", "Africa/Dakar")).toBe("2026-03-10T09:30:00.000Z");
    expect(zonedParts("2026-03-10T23:45:00Z", "Africa/Dakar")).toEqual({ date: "2026-03-10", time: "23:45" });
  });

  it("fuseau avec changement d'heure : décalage correct de part et d'autre", () => {
    expect(zonedToIso("2026-01-15", "09:00", "Europe/Paris")).toBe("2026-01-15T08:00:00.000Z");
    expect(zonedToIso("2026-07-15", "09:00", "Europe/Paris")).toBe("2026-07-15T07:00:00.000Z");
    // Heure inexistante (passage à l'heure d'été) : refusée, jamais décalée en silence.
    expect(zonedToIso("2026-03-29", "02:30", "Europe/Paris")).toBeNull();
    // Heure ambiguë (retour à l'heure d'hiver) : première occurrence.
    expect(zonedToIso("2026-10-25", "02:30", "Europe/Paris")).toBe("2026-10-25T00:30:00.000Z");
  });

  it("aller-retour heure murale ↔ instant", () => {
    for (const tz of ["Africa/Dakar", "Europe/Paris", "America/New_York", "Asia/Kolkata"]) {
      const iso = zonedToIso("2026-11-02", "14:05", tz)!;
      expect(zonedParts(iso, tz)).toEqual({ date: "2026-11-02", time: "14:05" });
    }
  });

  it("valeurs invalides refusées ; fuseau inconnu remplacé par celui par défaut", () => {
    expect(zonedToIso("2026-02-30", "09:00", "Africa/Dakar")).toBeNull();
    expect(zonedToIso("2026-02-10", "24:00", "Africa/Dakar")).toBeNull();
    expect(safeTimeZone("Pas/Un_Fuseau")).toBe("Africa/Dakar");
    expect(safeTimeZone(null)).toBe("Africa/Dakar");
    expect(startOfZonedDay("2026-07-01", "Europe/Paris")).toBe("2026-06-30T22:00:00.000Z");
  });

  it("calendrier : début de semaine (lundi) et mois", () => {
    expect(startOfWeek("2026-03-15")).toBe("2026-03-09"); // dimanche → lundi précédent
    expect(startOfWeek("2026-03-09")).toBe("2026-03-09");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-01");
  });
});

describe("vues de l'agenda", () => {
  it("paramètres invalides ignorés", () => {
    const q = parseAgendaQuery(
      { vue: "annee", date: "2026-02-30", professionnel: "x", statut: "inconnu" },
      "2026-03-10",
    );
    expect(q).toEqual({ view: "semaine", date: "2026-03-10", professionalId: null, serviceId: null, status: null });
    const ok = parseAgendaQuery({ vue: "mois", date: "2026-03-01", professionnel: P, statut: "absent" }, "2026-03-10");
    expect(ok).toMatchObject({ view: "mois", date: "2026-03-01", professionalId: P, status: "absent" });
    expect(agendaHref(ok, { view: "jour" })).toBe(
      `/rendez-vous?vue=jour&date=2026-03-01&professionnel=${P}&statut=absent`,
    );
  });

  it("périodes : jour, semaine, grille du mois, liste de 30 jours", () => {
    expect(agendaRange("jour", "2026-03-10", "Africa/Dakar")).toMatchObject({
      firstDay: "2026-03-10",
      endDay: "2026-03-11",
      fromIso: "2026-03-10T00:00:00.000Z",
      toIso: "2026-03-11T00:00:00.000Z",
    });
    expect(agendaRange("semaine", "2026-03-12", "Africa/Dakar").days).toHaveLength(7);
    const month = agendaRange("mois", "2026-03-18", "Africa/Dakar");
    expect(month.firstDay).toBe("2026-02-23");
    expect(month.days.length % 7).toBe(0);
    expect(month.days).toContain("2026-03-31");
    expect(agendaRange("liste", "2026-03-10", "Africa/Dakar").days).toHaveLength(30);
    expect(shiftDate("mois", "2026-03-18", -1)).toBe("2026-02-01");
    expect(shiftDate("semaine", "2026-03-18", 1)).toBe("2026-03-25");
  });

  it("listes : nom et initiale seulement, regroupement par jour dans le fuseau", () => {
    expect(shortPatientName("Fictif", "Patient")).toBe("FICTIF P.");
    expect(shortPatientName("Fictif", null)).toBe("FICTIF");
    const row = (id: string, start: string) => ({
      id,
      patient_id: P,
      start_at: start,
      end_at: new Date(Date.parse(start) + 30 * 60_000).toISOString(),
      status: "planifie" as const,
      category: "suivi",
      patient: { last_name: "Fictif", first_name: "Patient", patient_number: "X-1" },
      professional: null,
      service: null,
    });
    const items = [row("b", "2026-03-10T23:30:00Z"), row("a", "2026-03-10T08:00:00Z")].map((r) =>
      toAgendaItem(r, "Europe/Paris"),
    );
    const byDay = groupByDay(items, ["2026-03-10", "2026-03-11"]);
    expect(byDay.get("2026-03-10")!.map((i) => i.id)).toEqual(["a"]);
    expect(byDay.get("2026-03-11")!.map((i) => i.id)).toEqual(["b"]);
    expect(items[1]).toMatchObject({ patientLabel: "FICTIF P.", startTime: "09:00", durationMin: 30 });
    expect(formatZonedDateTime("2026-03-10T23:30:00Z", "Europe/Paris")).toBe("11/03/2026 00:30");
  });
});

describe("actions proposées", () => {
  it("présence et absence seulement une fois l'heure passée ; rendez-vous clos sans action", () => {
    expect(statusActions("planifie", false)).toEqual(["confirme", "annule"]);
    expect(statusActions("planifie", true)).toContain("absent");
    expect(statusActions("absent", true)).toEqual(["realise"]);
    expect(statusActions("annule", true)).toEqual([]);
    expect(statusActions("reporte", true)).toEqual([]);
  });

  it("historique : noms de champs lisibles, jamais de valeurs", () => {
    expect(describeChangedFields(["start_at", "status", "inconnu"])).toBe("début, statut, inconnu");
    expect(describeChangedFields(null)).toBe("");
  });

  it("droits : lecteurs de l'agenda et planificateurs", () => {
    const roles: StaffRole[] = [
      { facilityId: "a", role: "agent_saisie", canSchedule: false, canExport: false },
      { facilityId: "b", role: "agent_saisie", canSchedule: true, canExport: false },
      { facilityId: "c", role: "lecture_seule", canSchedule: false, canExport: false },
      { facilityId: "d", role: "medecin", canSchedule: false, canExport: false },
      { facilityId: "e", role: "admin", canSchedule: true, canExport: false },
    ];
    expect(appointmentReaderFacilityIds(roles).sort()).toEqual(["b", "c", "d"]);
    expect(schedulingFacilityIds(roles).sort()).toEqual(["b", "d"]);
  });
});

describe("formulaires", () => {
  const base = {
    patientId: P,
    date: "2026-03-10",
    time: "09:00",
    durationMin: "30",
    category: "suivi",
  };

  it("rendez-vous valide ; rappel sans destinataire refusé", () => {
    const ok = appointmentSchema.safeParse(base);
    expect(ok.success && ok.data).toMatchObject({
      status: "planifie",
      reminderChannel: "aucun",
      confirmOverlap: false,
    });
    const noGuardian = appointmentSchema.safeParse({ ...base, reminderChannel: "sms" });
    expect(noGuardian.success).toBe(false);
    expect(appointmentSchema.safeParse({ ...base, category: "diagnostic_x" }).success).toBe(false);
    expect(appointmentSchema.safeParse({ ...base, durationMin: "800" }).success).toBe(false);
  });

  it("consentement jamais présumé : la case doit être cochée explicitement", () => {
    const consent = { patientId: P, guardianId: F, channel: "sms", collectionMethod: "oral" };
    expect(consentSchema.safeParse(consent).success).toBe(false);
    expect(consentSchema.safeParse({ ...consent, attestation: "off" }).success).toBe(false);
    expect(consentSchema.safeParse({ ...consent, attestation: "on" }).success).toBe(true);
  });

  it("annulation et absence : confirmation explicite ; annulation motivée", () => {
    const s = { patientId: P, appointmentId: F };
    expect(statusChangeSchema.safeParse({ ...s, status: "annule", cancelReason: "Motif fictif" }).success).toBe(false);
    expect(
      statusChangeSchema.safeParse({ ...s, status: "annule", cancelReason: "Motif fictif", confirmCritical: "on" })
        .success,
    ).toBe(true);
    expect(statusChangeSchema.safeParse({ ...s, status: "annule", confirmCritical: "on" }).success).toBe(false);
    expect(statusChangeSchema.safeParse({ ...s, status: "absent" }).success).toBe(false);
    expect(statusChangeSchema.safeParse({ ...s, status: "confirme" }).success).toBe(true);
    expect(statusChangeSchema.safeParse({ ...s, status: "reporte" }).success).toBe(false);
  });
});
