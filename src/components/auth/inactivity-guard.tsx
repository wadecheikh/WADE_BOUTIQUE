"use client";

import { useEffect, useRef, useState } from "react";
import { signOutForInactivity } from "@/features/auth/actions";
import { Button } from "@/components/ui/button";

/** Clé partagée entre onglets : seul l'horodatage de la dernière activité y est stocké. */
const STORAGE_KEY = "dp:last-activity";
const WARNING_SECONDS = 60;
const ACTIVITY_EVENTS = ["pointerdown", "keydown", "wheel", "touchstart"] as const;

function readLastActivity(): number {
  const raw = window.localStorage.getItem(STORAGE_KEY);
  const value = raw ? Number(raw) : NaN;
  return Number.isFinite(value) ? value : Date.now();
}

/**
 * Déconnexion automatique après `timeoutMinutes` sans activité (réglage de l'établissement,
 * facility_settings.inactivity_timeout_minutes). Une activité dans n'importe quel onglet
 * repousse l'échéance. Un avertissement s'affiche une minute avant.
 */
export function InactivityGuard({ timeoutMinutes }: { timeoutMinutes: number }) {
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const signingOut = useRef(false);

  useEffect(() => {
    const timeoutMs = timeoutMinutes * 60_000;
    let lastWrite = 0;
    const markActivity = () => {
      const now = Date.now();
      // Écriture limitée à une fois toutes les 5 secondes.
      if (now - lastWrite > 5_000) {
        window.localStorage.setItem(STORAGE_KEY, String(now));
        lastWrite = now;
      }
    };
    markActivity();
    for (const name of ACTIVITY_EVENTS) window.addEventListener(name, markActivity, { passive: true });

    const timer = window.setInterval(() => {
      const remainingMs = readLastActivity() + timeoutMs - Date.now();
      if (remainingMs <= 0) {
        if (!signingOut.current) {
          signingOut.current = true;
          void signOutForInactivity();
        }
        return;
      }
      setSecondsLeft(remainingMs <= WARNING_SECONDS * 1000 ? Math.ceil(remainingMs / 1000) : null);
    }, 1_000);

    return () => {
      window.clearInterval(timer);
      for (const name of ACTIVITY_EVENTS) window.removeEventListener(name, markActivity);
    };
  }, [timeoutMinutes]);

  if (secondsLeft === null) return null;
  return (
    <div
      role="alertdialog"
      aria-live="assertive"
      aria-labelledby="inactivite-titre"
      className="bg-background fixed inset-x-4 bottom-4 z-50 mx-auto max-w-md rounded-lg border p-4 shadow-lg"
    >
      <p id="inactivite-titre" className="font-medium">
        Déconnexion dans {secondsLeft} s pour inactivité
      </p>
      <p className="text-muted-foreground mt-1 text-sm">Les saisies non enregistrées seront perdues.</p>
      <Button
        className="mt-3"
        onClick={() => {
          window.localStorage.setItem(STORAGE_KEY, String(Date.now()));
          setSecondsLeft(null);
        }}
      >
        Rester connecté
      </Button>
    </div>
  );
}
