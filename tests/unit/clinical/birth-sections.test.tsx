// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const saveBirthMeasurements = vi.fn(async () => ({
  error: "Valeur inhabituelle selon les règles de l'établissement.",
  unusual: ["weight"],
}));
vi.mock("@/features/clinical/actions", () => ({
  saveBirthMeasurements,
  savePrenatal: vi.fn(),
  saveDelivery: vi.fn(),
  recordDangerSigns: vi.fn(),
  saveHospitalization: vi.fn(),
}));

const { BirthMeasurementsForm, PrenatalForm, DangerSignsForm } =
  await import("@/features/clinical/components/birth-sections");

const PATIENT = "11111111-1111-4111-8111-111111111111";
const EMPTY = {
  weightG: null,
  lengthCm: null,
  headCircumferenceCm: null,
  muacCm: null,
  chestCircumferenceCm: null,
  temperatureCelsius: null,
  apgar1: null,
  apgar5: null,
  apgar10: null,
};

describe("REQ-CLI-002 Valeur inhabituelle : confirmation explicite, jamais par défaut", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("@critique la case de confirmation n'apparaît qu'après l'alerte et n'est pas cochée ; la saisie est conservée", async () => {
    render(<BirthMeasurementsForm patientId={PATIENT} readOnly={false} data={EMPTY} hasActiveRules />);
    expect(screen.queryByLabelText(/je confirme leur enregistrement/)).toBeNull();
    const weight = screen.getByLabelText("Poids (g)") as HTMLInputElement;
    fireEvent.change(weight, { target: { value: "900" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer les mensurations" }));
    const box = (await screen.findByLabelText(/je confirme leur enregistrement/)) as HTMLInputElement;
    expect(box.checked).toBe(false);
    expect(weight.value).toBe("900");
    expect(screen.getByText("Poids")).toBeTruthy();
  });

  it("sans règle validée : avertissement sur les unités", () => {
    render(<BirthMeasurementsForm patientId={PATIENT} readOnly={false} data={EMPTY} hasActiveRules={false} />);
    expect(screen.getByText("Aucune règle de plausibilité validée")).toBeTruthy();
  });

  it("lecture seule : champs désactivés, aucun bouton d'enregistrement", () => {
    render(<BirthMeasurementsForm patientId={PATIENT} readOnly data={{ ...EMPTY, weightG: 1450 }} hasActiveRules />);
    expect(screen.getByLabelText("Poids (g)").matches(":disabled")).toBe(true);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("REQ-CLI-001 Aucune réponse présélectionnée", () => {
  afterEach(cleanup);

  it("traitement anténatal sans donnée : « Non renseigné »", () => {
    render(<PrenatalForm patientId={PATIENT} readOnly={false} data={null} />);
    expect((screen.getByLabelText("Corticothérapie anténatale") as HTMLSelectElement).value).toBe("");
    expect((screen.getByLabelText("Sulfate de magnésium") as HTMLSelectElement).value).toBe("");
  });

  it("REQ-CLI-003 signes de danger : chaque signe part de « Non évalué »", async () => {
    render(
      <DangerSignsForm
        patientId={PATIENT}
        readOnly={false}
        nowLocal="2026-02-21T10:00"
        catalog={[{ id: "22222222-2222-4222-8222-222222222222", label: "Signe fictif" }]}
      />,
    );
    await waitFor(() => expect((screen.getByLabelText("Non évalué") as HTMLInputElement).checked).toBe(true));
    expect((screen.getByLabelText("Présent") as HTMLInputElement).checked).toBe(false);
  });
});
