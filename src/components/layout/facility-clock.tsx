"use client";

import { useEffect, useState } from "react";

/**
 * Date et heure actuelles dans le fuseau de l'établissement, mises à jour
 * chaque seconde côté navigateur. Le serveur fournit l'instant initial pour
 * que le premier rendu soit déjà correct.
 */
export function FacilityClock({ timeZone, initial }: { timeZone: string; initial: string }) {
  const [now, setNow] = useState(() => new Date(initial));

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const date = new Intl.DateTimeFormat("fr-FR", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(now);
  const time = new Intl.DateTimeFormat("fr-FR", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(now);

  return (
    <time dateTime={now.toISOString()} suppressHydrationWarning className="tabular-nums">
      {date.charAt(0).toUpperCase() + date.slice(1)} · <span className="text-foreground font-semibold">{time}</span>
    </time>
  );
}
