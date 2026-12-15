"use client";

import { startTransition, useActionState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/features/auth/components/form-kit";
import type { ClinicalState } from "@/features/clinical/actions";
import { recordGrowthResults } from "@/features/growth/actions";

/** Enregistre les calculs non encore enregistrés (référence et version jointes à chaque résultat). */
export function RecordGrowthForm({ patientId, pending: pendingCount }: { patientId: string; pending: number }) {
  const [state, formAction, pending] = useActionState<ClinicalState, FormData>(recordGrowthResults, {});
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  };
  return (
    <form onSubmit={onSubmit} className="grid gap-2 print:hidden">
      <input type="hidden" name="patientId" value={patientId} />
      <p className="text-sm">
        {pendingCount} calcul{pendingCount > 1 ? "s" : ""} non enregistré{pendingCount > 1 ? "s" : ""} ou différent
        {pendingCount > 1 ? "s" : ""} du résultat enregistré.
      </p>
      <div>
        <Button type="submit" className="h-11" disabled={pending} aria-busy={pending}>
          Enregistrer les calculs
        </Button>
      </div>
      <div aria-live="polite">
        <FormMessage state={state} />
      </div>
    </form>
  );
}
