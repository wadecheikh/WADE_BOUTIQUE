"use client";

import { startTransition, useActionState, useEffect, useId, useRef, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/features/auth/components/form-kit";
import { logRecordPrint, type ClinicalState } from "@/features/clinical/actions";

/** Impression d'un document du dossier : motif obligatoire, journalisé avant l'ouverture de l'impression. */
export function PrintRecord({
  patientId,
  document,
  contextId = "",
  label,
}: {
  patientId: string;
  document: "fiche_consultation" | "courbes_croissance";
  contextId?: string;
  label: string;
}) {
  const [state, formAction, pending] = useActionState<ClinicalState, FormData>(logRecordPrint, {});
  const printed = useRef<ClinicalState | null>(null);
  const reasonId = useId();
  useEffect(() => {
    if (state.info && printed.current !== state) {
      printed.current = state;
      window.print();
    }
  }, [state]);
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  };
  return (
    <form onSubmit={onSubmit} className="grid gap-2 print:hidden">
      <input type="hidden" name="patientId" value={patientId} />
      <input type="hidden" name="document" value={document} />
      <input type="hidden" name="contextId" value={contextId} />
      <label htmlFor={reasonId} className="text-sm font-medium">
        Motif de l&apos;impression
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id={reasonId}
          name="reason"
          required
          minLength={5}
          maxLength={300}
          className="border-input h-11 min-w-0 flex-1 rounded-lg border px-2.5 text-base"
          aria-invalid={state.fieldErrors?.reason ? true : undefined}
        />
        <Button type="submit" className="h-11" disabled={pending} aria-busy={pending}>
          {label}
        </Button>
      </div>
      <div aria-live="polite">
        <FormMessage state={state} />
      </div>
    </form>
  );
}
