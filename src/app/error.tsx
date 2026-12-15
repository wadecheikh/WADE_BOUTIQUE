"use client";

import { Button } from "@/components/ui/button";

/** Écran d'erreur générique : n'affiche jamais le message technique (il peut contenir des données). */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-xl font-semibold">Une erreur est survenue</h1>
      <p className="text-muted-foreground text-sm">
        Réessayez. Si le problème persiste, communiquez ce code au support : {error.digest ?? "indisponible"}
      </p>
      <Button onClick={reset}>Réessayer</Button>
    </div>
  );
}
