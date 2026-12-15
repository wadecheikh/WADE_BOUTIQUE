// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const signOutForInactivity = vi.fn(async () => undefined);
vi.mock("@/features/auth/actions", () => ({ signOutForInactivity: () => signOutForInactivity() }));

const { InactivityGuard } = await import("@/components/auth/inactivity-guard");

const MINUTE = 60_000;

describe("REQ-SEC-016 Déconnexion automatique après inactivité", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-15T10:00:00Z"));
    window.localStorage.clear();
    signOutForInactivity.mockClear();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("@critique déconnecte une seule fois après la durée de l'établissement", () => {
    render(<InactivityGuard timeoutMinutes={5} />);
    act(() => vi.advanceTimersByTime(5 * MINUTE - 2_000));
    expect(signOutForInactivity).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(5_000));
    expect(signOutForInactivity).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(10_000));
    expect(signOutForInactivity).toHaveBeenCalledTimes(1);
  });

  it("une activité dans un autre onglet repousse l'échéance", () => {
    render(<InactivityGuard timeoutMinutes={5} />);
    act(() => vi.advanceTimersByTime(4 * MINUTE));
    window.localStorage.setItem("dp:last-activity", String(Date.now()));
    act(() => vi.advanceTimersByTime(4 * MINUTE));
    expect(signOutForInactivity).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(2 * MINUTE));
    expect(signOutForInactivity).toHaveBeenCalledTimes(1);
  });

  it("avertit une minute avant et permet de rester connecté", () => {
    render(<InactivityGuard timeoutMinutes={5} />);
    act(() => vi.advanceTimersByTime(4 * MINUTE + 1_000));
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    act(() => fireEvent.click(screen.getByRole("button", { name: "Rester connecté" })));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    act(() => vi.advanceTimersByTime(4 * MINUTE));
    expect(signOutForInactivity).not.toHaveBeenCalled();
  });

  it("le clavier compte comme une activité", () => {
    render(<InactivityGuard timeoutMinutes={5} />);
    act(() => vi.advanceTimersByTime(4 * MINUTE));
    act(() => fireEvent.keyDown(window, { key: "a" }));
    act(() => vi.advanceTimersByTime(4 * MINUTE));
    expect(signOutForInactivity).not.toHaveBeenCalled();
  });
});
