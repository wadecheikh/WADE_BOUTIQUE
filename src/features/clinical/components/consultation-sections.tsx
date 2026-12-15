"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useId, useRef, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/features/auth/components/form-kit";
import {
  archiveConsultation,
  logConsultationPrint,
  saveConsultation,
  uploadConsultationDocument,
  type ClinicalState,
} from "@/features/clinical/actions";
import {
  ClinicalForm,
  NumberField,
  SelectField,
  TextAreaField,
  TextField,
} from "@/features/clinical/components/fields";
import { MAX_DOCUMENT_BYTES } from "@/features/clinical/document-file";
import {
  CLINICIAN_ROLE_LABELS,
  CONSULTATION_TYPE_SUGGESTIONS,
  FEEDING_MODE_LABELS,
  LENGTH_POSITION_LABELS,
  MEASUREMENT_LABELS,
} from "@/features/clinical/labels";
import { isoToLocalDateTime } from "@/features/clinical/schemas";

export type Clinician = { id: string; display_name: string; role: string };

export type ConsultationData = {
  id: string;
  consulted_at: string;
  consultation_type: string;
  practitioner_id: string | null;
  reason: string | null;
  temperature_celsius: number | null;
  respiratory_rate: number | null;
  heart_rate: number | null;
  oxygen_saturation: number | null;
  feeding_mode: keyof typeof FEEDING_MODE_LABELS | null;
  feeding_notes: string | null;
  clinical_notes: string | null;
  problems_observed: string | null;
  management_plan: string | null;
  diagnosis: string | null;
  prescription: string | null;
  next_appointment_on: string | null;
};

export type ConsultationMeasures = {
  weightG: number | null;
  lengthCm: number | null;
  lengthPosition: "recumbent" | "standing";
  headCircumferenceCm: number | null;
  muacCm: number | null;
};

const kindLabel = (k: string) => MEASUREMENT_LABELS[k as keyof typeof MEASUREMENT_LABELS] ?? k;

export function ConsultationForm({
  patientId,
  data,
  measures,
  clinicians,
  isPhysician,
  nowLocal,
  minLocal,
  hasActiveRules,
}: {
  patientId: string;
  data?: ConsultationData;
  measures?: ConsultationMeasures;
  clinicians: Clinician[];
  isPhysician: boolean;
  nowLocal: string;
  minLocal: string;
  hasActiveRules: boolean;
}) {
  const listId = useId();
  const editing = Boolean(data);
  return (
    <ClinicalForm
      action={saveConsultation}
      patientId={patientId}
      readOnly={false}
      submitLabel={editing ? "Enregistrer les corrections" : "Enregistrer la consultation"}
    >
      {(state) => (
        <>
          {data ? <input type="hidden" name="consultationId" value={data.id} /> : null}
          <TextField
            name="consultedAt"
            type="datetime-local"
            label="Date et heure"
            min={minLocal}
            max={nowLocal}
            defaultValue={data ? isoToLocalDateTime(data.consulted_at) : nowLocal}
            required
            hint="Heure du Sénégal (UTC)."
            error={state.fieldErrors?.consultedAt}
          />
          <TextField
            name="consultationType"
            label="Type de consultation"
            list={listId}
            maxLength={80}
            defaultValue={data?.consultation_type ?? ""}
            required
            hint="Choisissez une proposition ou saisissez un autre type."
            error={state.fieldErrors?.consultationType}
          />
          <datalist id={listId}>
            {CONSULTATION_TYPE_SUGGESTIONS.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
          <SelectField
            name="practitionerId"
            label="Professionnel"
            options={Object.fromEntries(
              clinicians.map((c) => [c.id, `${c.display_name} (${CLINICIAN_ROLE_LABELS[c.role] ?? c.role})`]),
            )}
            defaultValue={data?.practitioner_id ?? ""}
            emptyLabel={editing ? "Inchangé" : "Moi-même"}
            error={state.fieldErrors?.practitionerId}
          />
          <TextField
            name="reason"
            label="Motif"
            maxLength={2000}
            defaultValue={data?.reason ?? ""}
            error={state.fieldErrors?.reason}
          />

          <fieldset className="grid gap-4 rounded-md border p-3 sm:col-span-2 sm:grid-cols-2">
            <legend className="px-1 text-sm font-medium">Mensurations</legend>
            <NumberField
              name="weightG"
              label="Poids"
              unit="g"
              defaultValue={measures?.weightG}
              error={state.fieldErrors?.weightG}
            />
            <NumberField
              name="lengthCm"
              label="Taille ou longueur"
              unit="cm"
              defaultValue={measures?.lengthCm}
              error={state.fieldErrors?.lengthCm}
            />
            <SelectField
              name="lengthPosition"
              label="Position de mesure"
              options={LENGTH_POSITION_LABELS}
              defaultValue={measures?.lengthPosition ?? "recumbent"}
              emptyLabel="Couché (par défaut)"
            />
            <NumberField
              name="headCircumferenceCm"
              label="Périmètre crânien"
              unit="cm"
              defaultValue={measures?.headCircumferenceCm}
              error={state.fieldErrors?.headCircumferenceCm}
            />
            <NumberField
              name="muacCm"
              label="Périmètre brachial"
              unit="cm"
              defaultValue={measures?.muacCm}
              error={state.fieldErrors?.muacCm}
            />
            {!hasActiveRules ? (
              <p className="text-muted-foreground text-sm sm:col-span-2">
                Aucune règle de plausibilité n&apos;est active dans l&apos;établissement : les mensurations ne sont
                contrôlées que sur leur format.
              </p>
            ) : null}
            {editing ? (
              <p className="text-muted-foreground text-sm sm:col-span-2">
                Une mensuration déjà enregistrée ne peut pas être effacée : saisissez la valeur corrigée,
                l&apos;ancienne reste dans l&apos;historique.
              </p>
            ) : null}
          </fieldset>

          <fieldset className="grid gap-4 rounded-md border p-3 sm:col-span-2 sm:grid-cols-2">
            <legend className="px-1 text-sm font-medium">Constantes</legend>
            <NumberField
              name="temperatureCelsius"
              label="Température"
              unit="°C"
              defaultValue={data?.temperature_celsius}
              error={state.fieldErrors?.temperatureCelsius}
            />
            <NumberField
              name="respiratoryRate"
              label="Fréquence respiratoire"
              unit="/min"
              defaultValue={data?.respiratory_rate}
              error={state.fieldErrors?.respiratoryRate}
            />
            <NumberField
              name="heartRate"
              label="Fréquence cardiaque"
              unit="/min"
              defaultValue={data?.heart_rate}
              error={state.fieldErrors?.heartRate}
            />
            <NumberField
              name="oxygenSaturation"
              label="Saturation en oxygène"
              unit="%"
              defaultValue={data?.oxygen_saturation}
              error={state.fieldErrors?.oxygenSaturation}
            />
          </fieldset>

          <SelectField
            name="feedingMode"
            label="Alimentation"
            options={FEEDING_MODE_LABELS}
            defaultValue={data?.feeding_mode}
            error={state.fieldErrors?.feedingMode}
          />
          <TextField
            name="feedingNotes"
            label="Précisions sur l'alimentation"
            maxLength={1000}
            defaultValue={data?.feeding_notes ?? ""}
            error={state.fieldErrors?.feedingNotes}
          />
          <TextAreaField
            name="clinicalNotes"
            label="Examen clinique"
            maxLength={10000}
            defaultValue={data?.clinical_notes}
            error={state.fieldErrors?.clinicalNotes}
          />
          <TextAreaField
            name="problemsObserved"
            label="Problèmes observés"
            maxLength={4000}
            defaultValue={data?.problems_observed}
            error={state.fieldErrors?.problemsObserved}
          />
          <TextAreaField
            name="managementPlan"
            label="Conduite à tenir"
            maxLength={4000}
            defaultValue={data?.management_plan}
            error={state.fieldErrors?.managementPlan}
          />
          {isPhysician ? (
            <>
              <TextAreaField
                name="diagnosis"
                label="Diagnostic"
                maxLength={4000}
                defaultValue={data?.diagnosis}
                error={state.fieldErrors?.diagnosis}
              />
              <TextAreaField
                name="prescription"
                label="Prescription"
                maxLength={4000}
                defaultValue={data?.prescription}
                error={state.fieldErrors?.prescription}
              />
            </>
          ) : (
            <p className="text-muted-foreground text-sm sm:col-span-2">
              Diagnostic et prescription : saisie réservée au médecin.
            </p>
          )}
          <TextField
            name="nextAppointmentOn"
            type="date"
            label="Date du prochain rendez-vous"
            defaultValue={data?.next_appointment_on ?? ""}
            hint="Date indicative ; la prise de rendez-vous se fait dans le module Rendez-vous."
            error={state.fieldErrors?.nextAppointmentOn}
          />

          {state.blocked && state.blocked.length > 0 ? (
            <p className="text-destructive text-sm sm:col-span-2">
              Refusé : {state.blocked.map(kindLabel).join(", ")}.
            </p>
          ) : null}
          {state.unusual && state.unusual.length > 0 ? (
            <div className="border-destructive grid gap-2 rounded-md border p-3 sm:col-span-2">
              <p className="text-sm">
                Valeur(s) inhabituelle(s) : <strong>{state.unusual.map(kindLabel).join(", ")}</strong>. Après
                vérification, la valeur est enregistrée telle quelle et signalée pour revue (jamais modifiée
                automatiquement).
              </p>
              <label className="flex min-h-11 items-center gap-3 text-sm">
                <input type="checkbox" name="confirmUnusual" className="size-5" />
                J&apos;ai vérifié ces valeurs et je confirme leur enregistrement.
              </label>
            </div>
          ) : null}
          {"consultationId" in state && state.consultationId && !editing ? (
            <p className="text-sm sm:col-span-2">
              <Link
                href={`/patients/${patientId}/consultations/${String(state.consultationId)}`}
                className="text-primary underline underline-offset-4 hover:no-underline"
              >
                Ouvrir la fiche de cette consultation
              </Link>
            </p>
          ) : null}
        </>
      )}
    </ClinicalForm>
  );
}

export function ArchiveConsultationForm({ patientId, consultationId }: { patientId: string; consultationId: string }) {
  return (
    <ClinicalForm
      action={archiveConsultation}
      patientId={patientId}
      readOnly={false}
      submitLabel="Annuler la consultation"
    >
      {(state) => (
        <>
          <input type="hidden" name="consultationId" value={consultationId} />
          <TextAreaField
            name="archiveReason"
            label="Motif de l'annulation"
            maxLength={500}
            hint="Ex. saisie en double ou sur le mauvais dossier. La consultation reste dans l'historique."
            error={state.fieldErrors?.archiveReason}
          />
        </>
      )}
    </ClinicalForm>
  );
}

export function DocumentUploadForm({ patientId, consultationId }: { patientId: string; consultationId: string }) {
  return (
    <ClinicalForm
      action={uploadConsultationDocument}
      patientId={patientId}
      readOnly={false}
      submitLabel="Joindre le document"
    >
      {(state) => (
        <>
          <input type="hidden" name="consultationId" value={consultationId} />
          <TextField
            name="title"
            label="Titre du document"
            maxLength={200}
            required
            hint="Sans nom complet ni numéro de dossier."
            error={state.fieldErrors?.title}
          />
          <TextField
            name="file"
            type="file"
            label="Fichier"
            accept="application/pdf,image/jpeg,image/png"
            required
            hint={`PDF, JPEG ou PNG, ${MAX_DOCUMENT_BYTES / 1024 / 1024} Mo au plus.`}
            error={state.fieldErrors?.file}
          />
        </>
      )}
    </ClinicalForm>
  );
}

/** Impression : motif demandé et journalisé, puis boîte d'impression du navigateur. */
export function PrintConsultation({ patientId, consultationId }: { patientId: string; consultationId: string }) {
  const [state, formAction, pending] = useActionState<ClinicalState, FormData>(logConsultationPrint, {});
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
      <input type="hidden" name="consultationId" value={consultationId} />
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
          Imprimer la fiche
        </Button>
      </div>
      <div aria-live="polite">
        <FormMessage state={state} />
      </div>
    </form>
  );
}
