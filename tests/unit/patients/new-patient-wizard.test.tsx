// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const createPatient = vi.fn(async () => ({}));
const saveDraft = vi.fn(async () => ({
  info: "Brouillon enregistré.",
  draftId: "33333333-3333-4333-8333-333333333333",
}));
const searchPatients = vi.fn(async () => ({}));
vi.mock("@/features/patients/actions", () => ({ createPatient, saveDraft, searchPatients }));

const { NewPatientWizard } = await import("@/features/patients/components/new-patient-wizard");

// Données fictives.
const FACILITY = { id: "11111111-1111-4111-8111-111111111111", name: "Établissement fictif" };
const NOTICE = { id: "22222222-2222-4222-8222-222222222222", title: "Notice fictive", version: "v1" };

function renderWizard(notices: Record<string, typeof NOTICE> = { [FACILITY.id]: NOTICE }) {
  return render(<NewPatientWizard facilities={[FACILITY]} notices={notices} today="2026-12-15" />);
}

describe("REQ-SEC-018 Parcours de création d'un dossier", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("n'avance pas tant que l'identité est incomplète", async () => {
    renderWizard();
    fireEvent.click(screen.getByRole("button", { name: "Suivant" }));
    expect(await screen.findByText("Saisissez le nom de l'enfant.")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Identité de l'enfant");
  });

  it("avance à l'étape suivante une fois l'identité valide", async () => {
    renderWizard();
    fireEvent.change(screen.getByLabelText("Nom de l'enfant"), { target: { value: "FICTIF" } });
    fireEvent.click(screen.getByLabelText("Féminin"));
    fireEvent.change(screen.getByLabelText("Date de naissance"), { target: { value: "2026-12-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Suivant" }));
    await waitFor(() => expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Mère ou responsable"));
  });

  it("REQ-JUR-001 la case de remise de la notice n'est jamais cochée par défaut et cite la version", () => {
    renderWizard();
    const box = screen.getByLabelText(/La notice d'information a été remise/) as HTMLInputElement;
    expect(box.checked).toBe(false);
    expect(screen.getByText("Notice fictive").textContent).toBe("Notice fictive");
    expect(screen.getByText("v1")).toBeTruthy();
  });

  it("sans notice approuvée : avertissement, aucune case à cocher", () => {
    renderWizard({});
    expect(screen.getByText("Aucune notice approuvée pour cet établissement")).toBeTruthy();
    expect(screen.queryByLabelText(/La notice d'information a été remise/)).toBeNull();
  });

  it("le brouillon part vers le serveur, jamais dans le stockage du navigateur", async () => {
    renderWizard();
    fireEvent.change(screen.getByLabelText("Nom de l'enfant"), { target: { value: "FICTIF" } });
    fireEvent.click(screen.getByRole("button", { name: /Enregistrer le brouillon/ }));
    await waitFor(() => expect(saveDraft).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("Brouillon enregistré.")).toBeTruthy();
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });
});
