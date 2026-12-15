"use client";

import { AlertTriangle } from "lucide-react";
import { useId } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  recordDangerSigns,
  saveBirthMeasurements,
  saveDelivery,
  saveHospitalization,
  savePrenatal,
} from "@/features/clinical/actions";
import {
  ClinicalForm,
  NumberField,
  SelectField,
  TextAreaField,
  TextField,
  TriStateField,
  selectClass,
} from "@/features/clinical/components/fields";
import {
  DELIVERY_MODE_LABELS,
  DELIVERY_ONSET_LABELS,
  DISCHARGE_MODE_LABELS,
  GA_METHOD_LABELS,
  MEASUREMENT_LABELS,
  SEVERITY_LABELS,
} from "@/features/clinical/labels";
import { isoToLocalDateTime } from "@/features/clinical/schemas";

type Base = { patientId: string; readOnly: boolean };

// -----------------------------------------------------------------------------
// C. Traitement anténatal
// -----------------------------------------------------------------------------
export type PrenatalData = {
  antenatal_corticosteroids: boolean | null;
  magnesium_sulfate: boolean | null;
  antibiotics: boolean | null;
  other_treatments: string | null;
  notes: string | null;
} | null;

export function PrenatalForm({ patientId, readOnly, data }: Base & { data: PrenatalData }) {
  return (
    <ClinicalForm
      action={savePrenatal}
      patientId={patientId}
      readOnly={readOnly}
      submitLabel="Enregistrer le traitement anténatal"
    >
      {(state) => (
        <>
          <TriStateField
            name="antenatalCorticosteroids"
            label="Corticothérapie anténatale"
            defaultValue={data?.antenatal_corticosteroids}
            error={state.fieldErrors?.antenatalCorticosteroids}
          />
          <TriStateField
            name="magnesiumSulfate"
            label="Sulfate de magnésium"
            defaultValue={data?.magnesium_sulfate}
            error={state.fieldErrors?.magnesiumSulfate}
          />
          <TriStateField
            name="antibiotics"
            label="Antibiotiques"
            defaultValue={data?.antibiotics}
            error={state.fieldErrors?.antibiotics}
          />
          <TextField
            name="otherTreatments"
            label="Autres traitements"
            defaultValue={data?.other_treatments ?? ""}
            maxLength={1000}
            error={state.fieldErrors?.otherTreatments}
          />
          <TextAreaField
            name="notes"
            label="Observations"
            defaultValue={data?.notes}
            maxLength={4000}
            error={state.fieldErrors?.notes}
          />
        </>
      )}
    </ClinicalForm>
  );
}

// -----------------------------------------------------------------------------
// D. Accouchement
// -----------------------------------------------------------------------------
export type DeliveryData = {
  onset: keyof typeof DELIVERY_ONSET_LABELS | null;
  mode: keyof typeof DELIVERY_MODE_LABELS;
  resuscitation_performed: boolean | null;
  resuscitation_details: string | null;
  gestational_age_weeks: number | null;
  gestational_age_days: number | null;
  gestational_age_method: string | null;
  is_multiple_birth: boolean | null;
  birth_order: number | null;
  hospitalized_after_birth: boolean | null;
  notes: string | null;
} | null;

export function DeliveryForm({
  patientId,
  readOnly,
  data,
  birthLabel,
}: Base & { data: DeliveryData; birthLabel: string }) {
  return (
    <ClinicalForm
      action={saveDelivery}
      patientId={patientId}
      readOnly={readOnly}
      submitLabel="Enregistrer l'accouchement"
    >
      {(state) => (
        <>
          <p className="text-sm sm:col-span-2">
            Date et heure : <strong>{birthLabel}</strong>{" "}
            <span className="text-muted-foreground">(celles de la naissance, saisies dans l&apos;identité)</span>
          </p>
          <SelectField
            name="onset"
            label="Modalité"
            options={DELIVERY_ONSET_LABELS}
            defaultValue={data?.onset}
            error={state.fieldErrors?.onset}
          />
          <SelectField
            name="mode"
            label="Voie"
            options={{
              voie_basse: DELIVERY_MODE_LABELS.voie_basse,
              voie_basse_instrumentale: DELIVERY_MODE_LABELS.voie_basse_instrumentale,
              cesarienne: DELIVERY_MODE_LABELS.cesarienne,
            }}
            defaultValue={data?.mode === "inconnu" ? "" : data?.mode}
            error={state.fieldErrors?.mode}
          />
          <NumberField
            name="gestationalAgeWeeks"
            label="Terme : semaines"
            unit="SA"
            defaultValue={data?.gestational_age_weeks}
            hint="Entre 22 et 45 semaines."
            error={state.fieldErrors?.gestationalAgeWeeks}
          />
          <NumberField
            name="gestationalAgeDays"
            label="Terme : jours"
            defaultValue={data?.gestational_age_days}
            hint="De 0 à 6 jours."
            error={state.fieldErrors?.gestationalAgeDays}
          />
          <SelectField
            name="gestationalAgeMethod"
            label="Méthode de datation du terme"
            options={GA_METHOD_LABELS}
            defaultValue={data?.gestational_age_method}
            error={state.fieldErrors?.gestationalAgeMethod}
          />
          <TriStateField
            name="isMultipleBirth"
            label="Grossesse multiple"
            defaultValue={data?.is_multiple_birth}
            error={state.fieldErrors?.isMultipleBirth}
          />
          <NumberField
            name="birthOrder"
            label="Rang de naissance (grossesse multiple)"
            defaultValue={data?.birth_order}
            error={state.fieldErrors?.birthOrder}
          />
          <TriStateField
            name="resuscitationPerformed"
            label="Réanimation"
            defaultValue={data?.resuscitation_performed}
            error={state.fieldErrors?.resuscitationPerformed}
          />
          <TextAreaField
            name="resuscitationDetails"
            label="Détails de la réanimation"
            defaultValue={data?.resuscitation_details}
            maxLength={2000}
            error={state.fieldErrors?.resuscitationDetails}
          />
          <TriStateField
            name="hospitalizedAfterBirth"
            label="Hospitalisation après la naissance"
            defaultValue={data?.hospitalized_after_birth}
            hint="Le détail se saisit dans la section Hospitalisation."
            error={state.fieldErrors?.hospitalizedAfterBirth}
          />
          <TextAreaField name="notes" label="Observations" defaultValue={data?.notes} maxLength={4000} />
        </>
      )}
    </ClinicalForm>
  );
}

// -----------------------------------------------------------------------------
// E. Mensurations à la naissance
// -----------------------------------------------------------------------------
export type BirthMeasurementsData = {
  weightG: number | null;
  lengthCm: number | null;
  headCircumferenceCm: number | null;
  muacCm: number | null;
  chestCircumferenceCm: number | null;
  temperatureCelsius: number | null;
  apgar1: number | null;
  apgar5: number | null;
  apgar10: number | null;
};

const kindLabel = (kind: string) => MEASUREMENT_LABELS[kind as keyof typeof MEASUREMENT_LABELS] ?? kind;

export function BirthMeasurementsForm({
  patientId,
  readOnly,
  data,
  hasActiveRules,
}: Base & { data: BirthMeasurementsData; hasActiveRules: boolean }) {
  return (
    <ClinicalForm
      action={saveBirthMeasurements}
      patientId={patientId}
      readOnly={readOnly}
      submitLabel="Enregistrer les mensurations"
    >
      {(state) => (
        <>
          {!hasActiveRules && !readOnly ? (
            <Alert className="sm:col-span-2">
              <AlertTriangle aria-hidden="true" />
              <AlertTitle>Aucune règle de plausibilité validée</AlertTitle>
              <AlertDescription>
                L&apos;établissement n&apos;a pas encore de limites validées par le pédiatre référent : aucune valeur ne
                sera signalée automatiquement. Vérifiez les unités (poids en grammes, longueurs en centimètres).
              </AlertDescription>
            </Alert>
          ) : null}
          <NumberField
            name="weightG"
            label="Poids"
            unit="g"
            defaultValue={data.weightG}
            error={state.fieldErrors?.weightG}
          />
          <NumberField
            name="lengthCm"
            label="Taille"
            unit="cm"
            defaultValue={data.lengthCm}
            error={state.fieldErrors?.lengthCm}
          />
          <NumberField
            name="headCircumferenceCm"
            label="Périmètre crânien"
            unit="cm"
            defaultValue={data.headCircumferenceCm}
            error={state.fieldErrors?.headCircumferenceCm}
          />
          <NumberField
            name="muacCm"
            label="Périmètre brachial"
            unit="cm"
            defaultValue={data.muacCm}
            error={state.fieldErrors?.muacCm}
          />
          <NumberField
            name="chestCircumferenceCm"
            label="Périmètre thoracique"
            unit="cm"
            defaultValue={data.chestCircumferenceCm}
            error={state.fieldErrors?.chestCircumferenceCm}
          />
          <NumberField
            name="temperatureCelsius"
            label="Température"
            unit="°C"
            defaultValue={data.temperatureCelsius}
            error={state.fieldErrors?.temperatureCelsius}
          />
          <NumberField
            name="apgar1"
            label="Apgar à 1 minute"
            defaultValue={data.apgar1}
            error={state.fieldErrors?.apgar1}
          />
          <NumberField
            name="apgar5"
            label="Apgar à 5 minutes"
            defaultValue={data.apgar5}
            error={state.fieldErrors?.apgar5}
          />
          <NumberField
            name="apgar10"
            label="Apgar à 10 minutes"
            defaultValue={data.apgar10}
            error={state.fieldErrors?.apgar10}
          />
          <p className="text-muted-foreground text-sm sm:col-span-2">
            Une valeur déjà enregistrée ne peut pas être effacée : saisissez la valeur corrigée, l&apos;ancienne reste
            dans l&apos;historique.
          </p>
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
        </>
      )}
    </ClinicalForm>
  );
}

// -----------------------------------------------------------------------------
// F. Signes de danger
// -----------------------------------------------------------------------------
export type DangerSignOption = { id: string; label: string };

export function DangerSignsForm({
  patientId,
  readOnly,
  catalog,
  nowLocal,
}: Base & { catalog: DangerSignOption[]; nowLocal: string }) {
  if (catalog.length === 0) {
    return <p className="text-sm">Aucun signe de danger n&apos;est configuré pour cet établissement.</p>;
  }
  if (readOnly) return null;
  return (
    <ClinicalForm
      action={recordDangerSigns}
      patientId={patientId}
      readOnly={false}
      submitLabel="Enregistrer l'évaluation"
    >
      {(state) => (
        <>
          <TextField
            name="observedAt"
            label="Date et heure de l'évaluation"
            type="datetime-local"
            defaultValue={nowLocal}
            max={nowLocal}
            required
            error={state.fieldErrors?.observedAt}
          />
          <p className="text-muted-foreground self-end text-sm">
            Seuls les signes marqués « présent » ou « absent » sont enregistrés.
          </p>
          <ul className="grid gap-3 sm:col-span-2">
            {catalog.map((sign) => (
              <DangerSignRow key={sign.id} sign={sign} errors={state.fieldErrors} />
            ))}
          </ul>
        </>
      )}
    </ClinicalForm>
  );
}

function DangerSignRow({ sign, errors }: { sign: DangerSignOption; errors?: Record<string, string> }) {
  const id = useId();
  return (
    <li className="rounded-md border p-3">
      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="font-medium">{sign.label}</legend>
        <div className="flex flex-wrap gap-x-6 sm:col-span-2">
          {[
            ["", "Non évalué"],
            ["present", "Présent"],
            ["absent", "Absent"],
          ].map(([value, text]) => (
            <label key={value} className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="radio"
                name={`sign_${sign.id}`}
                value={value}
                defaultChecked={value === ""}
                className="size-5"
              />
              {text}
            </label>
          ))}
        </div>
        <div className="grid gap-1.5">
          <label htmlFor={`${id}-gravite`} className="text-sm font-medium">
            Gravité (si présent)
          </label>
          <select id={`${id}-gravite`} name={`severity_${sign.id}`} className={selectClass} defaultValue="">
            <option value="">Non précisée</option>
            {Object.entries(SEVERITY_LABELS).map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        </div>
        <TextField
          name={`action_${sign.id}`}
          label="Action effectuée"
          maxLength={2000}
          error={errors?.[`action_${sign.id}`]}
        />
        <TextField
          name={`notes_${sign.id}`}
          label="Commentaire"
          maxLength={2000}
          className="sm:col-span-2"
          error={errors?.[`notes_${sign.id}`]}
        />
      </fieldset>
    </li>
  );
}

// -----------------------------------------------------------------------------
// G. Hospitalisation
// -----------------------------------------------------------------------------
export type HospitalizationData = {
  id: string;
  hospital_name: string | null;
  admitted_at: string;
  discharged_at: string | null;
  reason: string | null;
  clinical_diagnosis: string | null;
  discharge_mode: keyof typeof DISCHARGE_MODE_LABELS | null;
  discharge_notes: string | null;
};

export function HospitalizationForm({
  patientId,
  readOnly,
  data,
  isPhysician,
  facilityName,
}: Base & { data?: HospitalizationData; isPhysician: boolean; facilityName: string }) {
  return (
    <ClinicalForm
      action={saveHospitalization}
      patientId={patientId}
      readOnly={readOnly}
      submitLabel={data ? "Mettre à jour l'hospitalisation" : "Ajouter l'hospitalisation"}
    >
      {(state) => (
        <>
          <input type="hidden" name="hospitalizationId" value={data?.id ?? ""} />
          <TextField
            name="hospitalName"
            label="Établissement d'accueil"
            defaultValue={data?.hospital_name ?? ""}
            placeholder={facilityName}
            hint="Laisser vide s'il s'agit de l'établissement du dossier."
            maxLength={200}
            error={state.fieldErrors?.hospitalName}
          />
          <TextField
            name="admittedAt"
            label="Date et heure d'entrée"
            type="datetime-local"
            defaultValue={isoToLocalDateTime(data?.admitted_at)}
            required
            error={state.fieldErrors?.admittedAt}
          />
          <TextAreaField
            name="reason"
            label="Motif"
            defaultValue={data?.reason}
            maxLength={2000}
            error={state.fieldErrors?.reason}
          />
          {isPhysician ? (
            <TextAreaField
              name="clinicalDiagnosis"
              label="Diagnostic clinique"
              defaultValue={data?.clinical_diagnosis}
              maxLength={4000}
              error={state.fieldErrors?.clinicalDiagnosis}
            />
          ) : (
            <div className="grid gap-1.5 text-sm sm:col-span-2">
              <span className="font-medium">Diagnostic clinique</span>
              <p>{data?.clinical_diagnosis ?? "—"}</p>
              <p className="text-muted-foreground">Saisi par le médecin uniquement.</p>
            </div>
          )}
          <TextField
            name="dischargedAt"
            label="Date et heure de sortie"
            type="datetime-local"
            defaultValue={isoToLocalDateTime(data?.discharged_at)}
            error={state.fieldErrors?.dischargedAt}
          />
          <SelectField
            name="dischargeMode"
            label="Mode de sortie"
            options={DISCHARGE_MODE_LABELS}
            defaultValue={data?.discharge_mode}
            error={state.fieldErrors?.dischargeMode}
          />
          <TextAreaField
            name="dischargeNotes"
            label="Résumé de sortie"
            defaultValue={data?.discharge_notes}
            maxLength={4000}
            error={state.fieldErrors?.dischargeNotes}
          />
        </>
      )}
    </ClinicalForm>
  );
}
