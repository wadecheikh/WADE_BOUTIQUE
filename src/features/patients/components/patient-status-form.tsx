"use client";

import { useId, useState } from "react";
import { Label } from "@/components/ui/label";
import { changePatientStatus } from "@/features/patients/status-actions";
import { STATUS_HELP, type PatientStatus } from "@/features/patients/status";
import { ClinicalForm, SelectField, TextAreaField, TextField } from "@/features/clinical/components/fields";

/**
 * Changement du statut de suivi : date et motif obligatoires ; pour un décès,
 * case de confirmation jamais cochée d'avance.
 */
export function PatientStatusForm({
  patientId,
  choices,
  birthDate,
  today,
}: {
  patientId: string;
  choices: Partial<Record<PatientStatus, string>>;
  birthDate: string;
  today: string;
}) {
  const [status, setStatus] = useState<string>("");
  const confirmId = useId();
  return (
    <ClinicalForm
      action={changePatientStatus}
      patientId={patientId}
      readOnly={false}
      submitLabel="Enregistrer le statut"
    >
      {(state) => (
        <>
          <div
            onChange={(e) => {
              if (e.target instanceof HTMLSelectElement && e.target.name === "status") setStatus(e.target.value);
            }}
          >
            <SelectField
              name="status"
              label="Nouveau statut"
              options={choices as Record<string, string>}
              emptyLabel="Choisir…"
              error={state.fieldErrors?.status}
              hint={status ? STATUS_HELP[status as PatientStatus] : undefined}
            />
          </div>
          <TextField
            name="occurredOn"
            label="Date"
            type="date"
            min={birthDate}
            max={today}
            defaultValue={today}
            required
            error={state.fieldErrors?.occurredOn}
          />
          <TextAreaField
            name="reason"
            label="Motif"
            hint="Par exemple : transfert vers un autre service, fin du programme, famille injoignable."
            maxLength={500}
            error={state.fieldErrors?.reason ?? state.fieldErrors?.patientId}
          />
          {status === "decede" ? (
            <div className="grid gap-1 sm:col-span-2">
              <div className="flex items-start gap-3">
                <input
                  id={confirmId}
                  type="checkbox"
                  name="confirm"
                  className="mt-1 size-5 shrink-0"
                  aria-invalid={state.fieldErrors?.confirm ? true : undefined}
                  aria-describedby={state.fieldErrors?.confirm ? `${confirmId}-erreur` : undefined}
                />
                <Label htmlFor={confirmId} className="leading-snug font-normal">
                  Je confirme le décès de cet enfant. Les rendez-vous à venir seront annulés.
                </Label>
              </div>
              {state.fieldErrors?.confirm ? (
                <p id={`${confirmId}-erreur`} className="text-destructive text-sm">
                  {state.fieldErrors.confirm}
                </p>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </ClinicalForm>
  );
}
