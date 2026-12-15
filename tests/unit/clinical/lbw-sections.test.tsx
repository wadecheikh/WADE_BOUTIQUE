// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const startLbwFollowup = vi.fn(async () => ({
  error: "Poids inhabituel selon les règles de l'établissement.",
  unusual: ["weight"],
}));
vi.mock("@/features/clinical/actions", () => ({
  startLbwFollowup,
  addLbwFollowupEvent: vi.fn(),
  endLbwFollowup: vi.fn(),
}));

const { FollowupEventForm, StartFollowupForm } = await import("@/features/clinical/components/lbw-sections");

// Identifiants fictifs.
const PATIENT = "11111111-1111-4111-8111-111111111111";
const FOLLOWUP = "22222222-2222-4222-8222-222222222222";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("REQ-CLI-005 Formulaire d'observation de la méthode kangourou", () => {
  const props = {
    patientId: PATIENT,
    readOnly: false,
    followupId: FOLLOWUP,
    minLocal: "2026-06-01T00:00",
    nowLocal: "2026-06-10T12:00",
  };

  it("@critique durée et personne ne sont demandées que si la méthode est pratiquée", () => {
    render(<FollowupEventForm {...props} defaultCategory="observation_kangourou" />);
    expect(screen.queryByLabelText(/Durée quotidienne estimée/)).toBeNull();
    const status = screen.getByLabelText("Pratique de la méthode") as HTMLSelectElement;
    expect(status.value).toBe("");
    fireEvent.change(status, { target: { value: "non_commencee" } });
    expect(screen.queryByLabelText(/Durée quotidienne estimée/)).toBeNull();
    fireEvent.change(status, { target: { value: "continue" } });
    expect(screen.getByLabelText(/Durée quotidienne estimée/)).toBeTruthy();
    expect(screen.getByLabelText("Personne pratiquant la méthode")).toBeTruthy();
  });

  it("masque les champs kangourou pour une autre étape", () => {
    render(<FollowupEventForm {...props} defaultCategory="autre" />);
    expect(screen.queryByLabelText("Pratique de la méthode")).toBeNull();
    fireEvent.change(screen.getByLabelText("Type d'étape"), { target: { value: "probleme" } });
    expect(screen.getByLabelText("Problème survenu")).toBeTruthy();
  });
});

describe("REQ-CLI-004 Ouverture d'un suivi : poids inhabituel", () => {
  it("@critique la confirmation n'apparaît qu'après l'alerte et n'est jamais cochée par défaut", async () => {
    render(
      <StartFollowupForm
        patientId={PATIENT}
        readOnly={false}
        today="2026-06-10"
        nowLocal="2026-06-10T12:00"
        birthDate="2026-06-01"
        hasActiveRules
      />,
    );
    expect(screen.queryByLabelText(/je confirme son enregistrement/)).toBeNull();
    const weight = screen.getByLabelText("Poids initial (g)") as HTMLInputElement;
    fireEvent.change(screen.getByLabelText("Date de début du suivi"), { target: { value: "2026-06-02" } });
    fireEvent.change(weight, { target: { value: "900" } });
    fireEvent.click(screen.getByRole("button", { name: "Ouvrir le suivi" }));
    const box = (await screen.findByLabelText(/je confirme son enregistrement/)) as HTMLInputElement;
    expect(box.checked).toBe(false);
    expect(weight.value).toBe("900");
    expect(startLbwFollowup).toHaveBeenCalledTimes(1);
  });
});
