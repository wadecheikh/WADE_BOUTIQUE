"use client";

import { useId, useState } from "react";
import { addLbwFollowupEvent, endLbwFollowup, startLbwFollowup } from "@/features/clinical/actions";
import {
  ClinicalForm,
  NumberField,
  SelectField,
  TextAreaField,
  TextField,
  selectClass,
} from "@/features/clinical/components/fields";
import {
  KMC_PRACTITIONER_LABELS,
  KMC_STATUS_LABELS,
  LBW_END_REASON_LABELS,
  LBW_EVENT_CATEGORY_LABELS,
  LBW_FOLLOWUP_KIND_LABELS,
} from "@/features/clinical/labels";

type Base = { patientId: string; readOnly: boolean };

// -----------------------------------------------------------------------------
// Ouverture d'un suivi (avec pesée initiale facultative)
// -----------------------------------------------------------------------------
export function StartFollowupForm({
  patientId,
  readOnly,
  today,
  nowLocal,
  birthDate,
  hasActiveRules,
}: Base & { today: string; nowLocal: string; birthDate: string; hasActiveRules: boolean }) {
  return (
    <ClinicalForm action={startLbwFollowup} patientId={patientId} readOnly={readOnly} submitLabel="Ouvrir le suivi">
      {(state) => (
        <>
          <SelectField
            name="kind"
            label="Type de suivi"
            options={LBW_FOLLOWUP_KIND_LABELS}
            defaultValue="methode_kangourou"
            emptyLabel="Choisir"
            error={state.fieldErrors?.kind}
          />
          <TextField
            name="startedOn"
            type="date"
            label="Date de début du suivi"
            min={birthDate}
            max={today}
            required
            error={state.fieldErrors?.startedOn}
          />
          <NumberField
            name="initialWeightG"
            label="Poids initial"
            unit="g"
            hint="Facultatif. Enregistré comme une pesée du dossier."
            error={state.fieldErrors?.initialWeightG}
          />
          <TextField
            name="weighedAt"
            type="datetime-local"
            label="Date et heure de la pesée"
            max={nowLocal}
            hint="Heure du Sénégal (UTC)."
            error={state.fieldErrors?.weighedAt}
          />
          <TextAreaField name="notes" label="Observations" maxLength={4000} error={state.fieldErrors?.notes} />
          {!hasActiveRules ? (
            <p className="text-muted-foreground text-sm sm:col-span-2">
              Aucune règle de plausibilité n&apos;est active dans l&apos;établissement : le poids n&apos;est contrôlé
              que sur son format.
            </p>
          ) : null}
          {state.blocked && state.blocked.length > 0 ? (
            <p className="text-destructive text-sm sm:col-span-2">Refusé : poids initial.</p>
          ) : null}
          {state.unusual && state.unusual.length > 0 ? (
            <div className="border-destructive grid gap-2 rounded-md border p-3 sm:col-span-2">
              <p className="text-sm">
                Poids inhabituel. Après vérification, la valeur est enregistrée telle quelle et signalée pour revue
                (jamais modifiée automatiquement).
              </p>
              <label className="flex min-h-11 items-center gap-3 text-sm">
                <input type="checkbox" name="confirmUnusual" className="size-5" />
                J&apos;ai vérifié ce poids et je confirme son enregistrement.
              </label>
            </div>
          ) : null}
        </>
      )}
    </ClinicalForm>
  );
}

// -----------------------------------------------------------------------------
// Étape du suivi
// -----------------------------------------------------------------------------
type Category = keyof typeof LBW_EVENT_CATEGORY_LABELS;
type KmcStatus = keyof typeof KMC_STATUS_LABELS;

export function FollowupEventForm({
  patientId,
  readOnly,
  followupId,
  defaultCategory,
  minLocal,
  nowLocal,
}: Base & { followupId: string; defaultCategory: Category; minLocal: string; nowLocal: string }) {
  const [category, setCategory] = useState<Category>(defaultCategory);
  const [status, setStatus] = useState<KmcStatus | "">("");
  const categoryId = useId();
  const statusId = useId();
  const kmc = category === "observation_kangourou";
  const practiced = kmc && status !== "" && status !== "non_commencee";

  return (
    <ClinicalForm
      action={addLbwFollowupEvent}
      patientId={patientId}
      readOnly={readOnly}
      submitLabel="Enregistrer l'étape"
    >
      {(state) => (
        <>
          <input type="hidden" name="followupId" value={followupId} />
          <TextField
            name="occurredAt"
            type="datetime-local"
            label="Date et heure"
            min={minLocal}
            max={nowLocal}
            defaultValue={nowLocal}
            required
            hint="Heure du Sénégal (UTC)."
            error={state.fieldErrors?.occurredAt}
          />
          <div className="grid gap-1.5">
            <label htmlFor={categoryId} className="text-sm leading-none font-medium">
              Type d&apos;étape
            </label>
            <select
              id={categoryId}
              name="category"
              className={selectClass}
              value={category}
              onChange={(e) => setCategory(e.target.value as Category)}
            >
              {Object.entries(LBW_EVENT_CATEGORY_LABELS).map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
          </div>
          {kmc ? (
            <fieldset className="grid gap-4 rounded-md border p-3 sm:col-span-2 sm:grid-cols-2">
              <legend className="px-1 text-sm font-medium">Méthode kangourou</legend>
              <div className="grid gap-1.5">
                <label htmlFor={statusId} className="text-sm leading-none font-medium">
                  Pratique de la méthode
                </label>
                <select
                  id={statusId}
                  name="kmcStatus"
                  className={selectClass}
                  value={status}
                  onChange={(e) => setStatus(e.target.value as KmcStatus | "")}
                  aria-invalid={state.fieldErrors?.kmcStatus ? true : undefined}
                >
                  <option value="">Choisir</option>
                  {Object.entries(KMC_STATUS_LABELS).map(([value, text]) => (
                    <option key={value} value={value}>
                      {text}
                    </option>
                  ))}
                </select>
                {state.fieldErrors?.kmcStatus ? (
                  <p className="text-destructive text-sm">{state.fieldErrors.kmcStatus}</p>
                ) : null}
              </div>
              {practiced ? (
                <>
                  <NumberField
                    name="kmcDailyHours"
                    label="Durée quotidienne estimée"
                    unit="heures"
                    hint="Ex. 6,5 pour 6 h 30."
                    error={state.fieldErrors?.kmcDailyHours}
                  />
                  <SelectField
                    name="kmcPractitioner"
                    label="Personne pratiquant la méthode"
                    options={KMC_PRACTITIONER_LABELS}
                    error={state.fieldErrors?.kmcPractitioner}
                  />
                  <TextField
                    name="kmcPractitionerDetails"
                    label="Précision sur la personne"
                    maxLength={200}
                    hint="Facultatif. Sans nom complet."
                    error={state.fieldErrors?.kmcPractitionerDetails}
                  />
                </>
              ) : null}
            </fieldset>
          ) : null}
          <TextAreaField
            name="difficulties"
            label={category === "probleme" ? "Problème survenu" : "Difficultés observées"}
            maxLength={2000}
            error={state.fieldErrors?.difficulties}
          />
          <TextAreaField
            name="adviceGiven"
            label="Conseils donnés"
            maxLength={2000}
            error={state.fieldErrors?.adviceGiven}
          />
          <TextAreaField name="notes" label="Observations" maxLength={2000} error={state.fieldErrors?.notes} />
        </>
      )}
    </ClinicalForm>
  );
}

// -----------------------------------------------------------------------------
// Arrêt du suivi
// -----------------------------------------------------------------------------
export function EndFollowupForm({
  patientId,
  readOnly,
  followupId,
  startedOn,
  today,
}: Base & { followupId: string; startedOn: string; today: string }) {
  return (
    <ClinicalForm action={endLbwFollowup} patientId={patientId} readOnly={readOnly} submitLabel="Arrêter le suivi">
      {(state) => (
        <>
          <input type="hidden" name="followupId" value={followupId} />
          <TextField
            name="endedOn"
            type="date"
            label="Date d'arrêt"
            min={startedOn}
            max={today}
            required
            error={state.fieldErrors?.endedOn}
          />
          <SelectField
            name="endReason"
            label="Motif d'arrêt"
            options={LBW_END_REASON_LABELS}
            emptyLabel="Choisir"
            error={state.fieldErrors?.endReason}
          />
          <TextAreaField
            name="endReasonDetails"
            label="Précisions sur le motif"
            maxLength={1000}
            error={state.fieldErrors?.endReasonDetails}
          />
        </>
      )}
    </ClinicalForm>
  );
}
