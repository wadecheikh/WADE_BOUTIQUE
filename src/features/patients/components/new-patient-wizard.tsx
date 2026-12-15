"use client";

import { AlertTriangle, Save } from "lucide-react";
import { useId, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import type { UseFormRegisterReturn } from "react-hook-form";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Field, FormMessage, useActionForm } from "@/features/auth/components/form-kit";
import { INITIAL_FORM_STATE } from "@/features/auth/schemas";
import { createPatient, saveDraft, type CreatePatientState, type DraftState } from "@/features/patients/actions";
import { formatDate, RELATIONSHIP_LABELS, SEX_LABELS } from "@/features/patients/labels";
import { formatPhone, normalizePhone } from "@/features/patients/phone";
import {
  createPatientSchema,
  STEP_FIELDS,
  WIZARD_STEPS,
  type CreatePatientInput,
  type DraftField,
  type WizardStep,
} from "@/features/patients/schemas";
import { selectClass } from "@/features/patients/components/patient-search";
import { cn } from "@/lib/utils";

export type FacilityOption = { id: string; name: string };
export type NoticeOption = { id: string; title: string; version: string };

const STEP_TITLES: Record<WizardStep, string> = {
  identite: "Identité de l'enfant",
  responsable: "Mère ou responsable",
  notice: "Notice d'information",
  verification: "Vérification",
};

type Props = {
  facilities: FacilityOption[];
  /** Dernière notice d'information approuvée, par établissement. */
  notices: Record<string, NoticeOption>;
  today: string;
  draftId?: string;
  initialStep?: WizardStep;
  /** Valeurs d'un brouillon (texte non validé : le schéma revalide à chaque étape). */
  defaultValues?: Partial<Record<DraftField | "facilityId", string>>;
};

export function NewPatientWizard({ facilities, notices, today, draftId, initialStep, defaultValues }: Props) {
  const schema = useMemo(() => createPatientSchema(today), [today]);
  const { form, state, pending, formRef, formAction, onSubmit } = useActionForm<typeof schema, CreatePatientState>(
    schema,
    createPatient,
    INITIAL_FORM_STATE,
    {
      facilityId: facilities.length === 1 ? facilities[0]?.id : "",
      noticeDeliveredOn: today,
      ...(defaultValues as Partial<CreatePatientInput> | undefined),
      // Jamais coché par défaut, même depuis un brouillon.
      noticeDelivered: false,
      duplicatesAcknowledged: false,
    },
  );
  const [step, setStep] = useState<WizardStep>(initialStep ?? "identite");
  const [currentDraftId, setCurrentDraftId] = useState(draftId ?? "");
  const [draftState, setDraftState] = useState<DraftState>(INITIAL_FORM_STATE);
  const [saving, startSaving] = useTransition();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const ids = { heading: useId() };

  const facilityId = form.watch("facilityId");
  const notice = facilityId ? notices[facilityId] : undefined;
  const stepIndex = WIZARD_STEPS.indexOf(step);

  const goTo = (next: WizardStep) => {
    setStep(next);
    // Le focus suit le changement d'étape (lecteurs d'écran, clavier).
    requestAnimationFrame(() => headingRef.current?.focus());
  };

  const next = async () => {
    const fields = step === "verification" ? [] : STEP_FIELDS[step];
    const valid = await form.trigger([...fields]);
    const following = WIZARD_STEPS[stepIndex + 1];
    if (valid && following) goTo(following);
  };

  const previous = () => {
    const preceding = WIZARD_STEPS[stepIndex - 1];
    if (preceding) goTo(preceding);
  };

  const save = () => {
    if (!formRef.current) return;
    const data = new FormData(formRef.current);
    startSaving(async () => {
      const result = await saveDraft(INITIAL_FORM_STATE, data);
      setDraftState(result);
      if (result.draftId) setCurrentDraftId(result.draftId);
    });
  };

  return (
    <form ref={formRef} action={formAction} onSubmit={onSubmit} noValidate className="grid gap-6">
      <input type="hidden" name="step" value={step} />
      <input type="hidden" name="draftId" value={currentDraftId} />

      <nav aria-label="Étapes de la création">
        <ol className="grid gap-2 sm:grid-cols-4">
          {WIZARD_STEPS.map((s, i) => (
            <li
              key={s}
              aria-current={s === step ? "step" : undefined}
              className={cn(
                "rounded-md border px-3 py-2 text-sm",
                s === step ? "border-primary bg-primary/5 font-medium" : "text-muted-foreground",
              )}
            >
              {i + 1}. {STEP_TITLES[s]}
            </li>
          ))}
        </ol>
      </nav>

      <h2 ref={headingRef} id={ids.heading} tabIndex={-1} className="text-lg font-semibold outline-none">
        {STEP_TITLES[step]}
      </h2>

      {/* Toutes les étapes restent dans le formulaire (masquées) : leurs valeurs sont envoyées ensemble. */}
      <Section hidden={step !== "identite"}>
        <SelectField id="facilityId" label="Établissement" error={form.formState.errors.facilityId?.message}>
          <select
            id="facilityId"
            className={selectClass}
            aria-invalid={form.formState.errors.facilityId ? true : undefined}
            {...form.register("facilityId")}
          >
            {facilities.length > 1 ? <option value="">Choisir…</option> : null}
            {facilities.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </SelectField>
        <Field form={form} name="lastName" label="Nom de l'enfant" autoComplete="off" required />
        <Field form={form} name="firstName" label="Prénom (facultatif si non encore choisi)" autoComplete="off" />
        <RadioGroup
          legend="Sexe"
          name="sex"
          options={SEX_LABELS}
          register={form.register("sex")}
          error={form.formState.errors.sex?.message}
        />
        <Field form={form} name="birthDate" label="Date de naissance" type="date" max={today} required />
        <Field form={form} name="birthTime" label="Heure de naissance (facultatif)" type="time" />
        <Field form={form} name="birthPlace" label="Lieu de naissance (facultatif)" autoComplete="off" />
      </Section>

      <Section hidden={step !== "responsable"}>
        <SelectField
          id="guardianRelationship"
          label="Lien avec l'enfant"
          error={form.formState.errors.guardianRelationship?.message}
        >
          <select
            id="guardianRelationship"
            className={selectClass}
            aria-invalid={form.formState.errors.guardianRelationship ? true : undefined}
            {...form.register("guardianRelationship")}
          >
            <option value="">Choisir…</option>
            {Object.entries(RELATIONSHIP_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </SelectField>
        <Field
          form={form}
          name="guardianRelationshipDetail"
          label="Précision du lien (si « Autre »)"
          autoComplete="off"
        />
        <Field form={form} name="guardianLastName" label="Nom du responsable" autoComplete="off" required />
        <Field form={form} name="guardianFirstName" label="Prénom du responsable" autoComplete="off" />
        <Field
          form={form}
          name="guardianPhone"
          label="Téléphone"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          hint="9 chiffres pour un numéro du Sénégal, sinon le format international (+…)."
        />
        <Field
          form={form}
          name="guardianPhoneSecondary"
          label="Second téléphone (facultatif)"
          type="tel"
          inputMode="tel"
          autoComplete="off"
        />
        <Field form={form} name="guardianEmail" label="E-mail (facultatif)" type="email" autoComplete="off" />
        <Field form={form} name="guardianAddress" label="Adresse (facultatif)" autoComplete="off" />
      </Section>

      <Section hidden={step !== "notice"}>
        <input type="hidden" name="noticeDocumentId" value={notice?.id ?? ""} />
        {notice ? (
          <>
            <p className="text-sm">
              Notice en vigueur : <strong>{notice.title}</strong>, version <strong>{notice.version}</strong>.
            </p>
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <input type="checkbox" className="size-5" {...form.register("noticeDelivered")} />
              La notice d&apos;information a été remise et expliquée au responsable.
            </label>
            {form.formState.errors.noticeDelivered?.message ? (
              <p className="text-destructive text-sm">{form.formState.errors.noticeDelivered.message}</p>
            ) : null}
            <Field form={form} name="noticeDeliveredOn" label="Date de remise" type="date" max={today} />
          </>
        ) : (
          <Alert>
            <AlertTriangle aria-hidden="true" />
            <AlertTitle>Aucune notice approuvée pour cet établissement</AlertTitle>
            <AlertDescription>
              Le dossier peut être créé. La remise de la notice pourra être enregistrée dès qu&apos;un administrateur
              aura publié une notice approuvée.
            </AlertDescription>
          </Alert>
        )}
      </Section>

      <Section hidden={step !== "verification"}>
        <Summary values={form.watch()} facilities={facilities} notice={notice} />
        <p className="text-muted-foreground text-sm">
          Les étapes cliniques (traitement anténatal, accouchement, mensurations, signes de danger, hospitalisation) se
          complètent ensuite dans le dossier.
        </p>
        {state.duplicates && state.duplicates.length > 0 ? (
          <Alert variant="destructive">
            <AlertTriangle aria-hidden="true" />
            <AlertTitle>Dossier proche déjà enregistré</AlertTitle>
            <AlertDescription>
              <ul className="mt-2 grid gap-1">
                {state.duplicates.map((d) => (
                  <li key={d.id}>
                    <a
                      href={`/patients/${d.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="underline underline-offset-4 hover:no-underline"
                    >
                      {d.patientNumber}
                    </a>{" "}
                    — {d.lastName} {d.firstName ?? ""}, né(e) le {formatDate(d.birthDate)}
                    {d.archived ? " (archivé)" : ""}
                  </li>
                ))}
              </ul>
              <label className="mt-3 flex min-h-11 items-center gap-3">
                <input type="checkbox" className="size-5" {...form.register("duplicatesAcknowledged")} />
                J&apos;ai vérifié : il s&apos;agit d&apos;un autre enfant.
              </label>
            </AlertDescription>
          </Alert>
        ) : null}
      </Section>

      <div aria-live="polite">
        {step === "verification" && !state.duplicates ? <FormMessage state={state} /> : null}
        <FormMessage state={draftState} />
      </div>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
        <div className="flex gap-3">
          {stepIndex > 0 ? (
            <Button type="button" variant="outline" className="h-11" onClick={previous}>
              Précédent
            </Button>
          ) : null}
          <Button type="button" variant="ghost" className="h-11" onClick={save} disabled={saving} aria-busy={saving}>
            <Save className="size-4" aria-hidden="true" />
            {saving ? "Enregistrement…" : "Enregistrer le brouillon"}
          </Button>
        </div>
        {step === "verification" ? (
          <Button type="submit" className="h-11 text-base" disabled={pending} aria-busy={pending}>
            {pending ? "Création…" : "Créer le dossier"}
          </Button>
        ) : (
          <Button type="button" className="h-11 text-base" onClick={() => void next()}>
            Suivant
          </Button>
        )}
      </div>
    </form>
  );
}

function Section({ hidden, children }: { hidden: boolean; children: ReactNode }) {
  return (
    <div hidden={hidden} className="grid max-w-xl gap-4">
      {children}
    </div>
  );
}

function SelectField({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? <p className="text-destructive text-sm">{error}</p> : null}
    </div>
  );
}

function RadioGroup({
  legend,
  name,
  options,
  register,
  error,
}: {
  legend: string;
  name: string;
  options: Record<string, string>;
  register: UseFormRegisterReturn;
  error?: string;
}) {
  return (
    <fieldset className="grid gap-1.5" aria-invalid={error ? true : undefined}>
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-x-6">
        {Object.entries(options).map(([value, label]) => (
          <label key={value} className="flex min-h-11 items-center gap-2 text-sm">
            <input type="radio" className="size-5" value={value} {...register} name={name} />
            {label}
          </label>
        ))}
      </div>
      {error ? <p className="text-destructive text-sm">{error}</p> : null}
    </fieldset>
  );
}

function Summary({
  values,
  facilities,
  notice,
}: {
  values: Partial<CreatePatientInput>;
  facilities: FacilityOption[];
  notice?: NoticeOption;
}) {
  const sex = values.sex as keyof typeof SEX_LABELS | undefined;
  const relationship = values.guardianRelationship as keyof typeof RELATIONSHIP_LABELS | undefined;
  const rows: [string, string][] = [
    ["Établissement", facilities.find((f) => f.id === values.facilityId)?.name ?? ""],
    ["Enfant", [values.lastName?.toUpperCase(), values.firstName].filter(Boolean).join(" ")],
    ["Sexe", sex ? SEX_LABELS[sex] : ""],
    ["Naissance", [formatDate(values.birthDate), values.birthTime, values.birthPlace].filter(Boolean).join(" · ")],
    [
      "Responsable",
      [
        relationship ? RELATIONSHIP_LABELS[relationship] : "",
        values.guardianRelationshipDetail,
        values.guardianLastName?.toUpperCase(),
        values.guardianFirstName,
      ]
        .filter(Boolean)
        .join(" · "),
    ],
    ["Téléphone", formatPhone(normalizePhone(values.guardianPhone)) || "—"],
    [
      "Notice",
      values.noticeDelivered && notice
        ? `${notice.title}, version ${notice.version}, remise le ${formatDate(values.noticeDeliveredOn)}`
        : "Non remise",
    ],
  ];
  return (
    <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[10rem_1fr]">
      {rows.map(([term, value]) => (
        <div key={term} className="contents">
          <dt className="text-muted-foreground">{term}</dt>
          <dd className="font-medium">{value || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
