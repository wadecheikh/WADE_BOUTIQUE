// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const saveConsultation = vi.fn(async () => ({
  error: "Valeur inhabituelle selon les règles de l'établissement.",
  unusual: ["weight"],
}));
vi.mock("@/features/clinical/actions", () => ({
  saveConsultation,
  archiveConsultation: vi.fn(),
  uploadConsultationDocument: vi.fn(),
  logConsultationPrint: vi.fn(async () => ({})),
}));

const { ConsultationForm } = await import("@/features/clinical/components/consultation-sections");

// Identifiants et noms fictifs.
const PATIENT = "11111111-1111-4111-8111-111111111111";
const CLINICIANS = [{ id: "33333333-3333-4333-8333-333333333333", display_name: "Soignant fictif", role: "medecin" }];
const props = {
  patientId: PATIENT,
  clinicians: CLINICIANS,
  nowLocal: "2026-06-10T12:00",
  minLocal: "2026-06-01T00:00",
  hasActiveRules: true,
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("REQ-CLI-006 Formulaire de consultation", () => {
  it("@critique diagnostic et prescription : champs affichés au seul médecin", () => {
    render(<ConsultationForm {...props} isPhysician={false} />);
    expect(screen.queryByLabelText("Prescription")).toBeNull();
    expect(screen.getByText(/réservée au médecin/)).toBeTruthy();
    cleanup();
    render(<ConsultationForm {...props} isPhysician />);
    expect(screen.getByLabelText("Prescription")).toBeTruthy();
  });

  it("propose les professionnels de l'établissement avec leur rôle", () => {
    render(<ConsultationForm {...props} isPhysician={false} />);
    expect(screen.getByRole("option", { name: "Soignant fictif (médecin)" })).toBeTruthy();
    expect((screen.getByLabelText("Professionnel") as HTMLSelectElement).value).toBe("");
  });

  it("@critique valeur inhabituelle : confirmation non cochée, saisie conservée", async () => {
    render(<ConsultationForm {...props} isPhysician={false} />);
    fireEvent.change(screen.getByLabelText("Type de consultation"), { target: { value: "Suivi programmé" } });
    const weight = screen.getByLabelText("Poids (g)") as HTMLInputElement;
    fireEvent.change(weight, { target: { value: "900" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer la consultation" }));
    const box = (await screen.findByLabelText(/je confirme leur enregistrement/)) as HTMLInputElement;
    expect(box.checked).toBe(false);
    expect(weight.value).toBe("900");
    expect(saveConsultation).toHaveBeenCalledTimes(1);
  });
});
