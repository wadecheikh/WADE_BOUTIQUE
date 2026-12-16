"use client";

import { startTransition, useActionState, useId, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { FormMessage } from "@/features/auth/components/form-kit";
import {
  changeAppointmentStatus,
  recordReminderConsent,
  rescheduleAppointment,
  saveAppointment,
  withdrawReminderConsent,
  type AppointmentState,
} from "@/features/appointments/actions";
import {
  CATEGORY_LABELS,
  CHANNEL_LABELS,
  CONSENT_METHOD_LABELS,
  CRITICAL_STATUSES,
  DURATION_OPTIONS,
  STATUS_ACTION_LABELS,
  type AppointmentStatus,
  type ReminderChannel,
} from "@/features/appointments/model";
import { selectClass, SelectField, TextAreaField, TextField } from "@/features/clinical/components/fields";

type Action = (prev: AppointmentState, formData: FormData) => Promise<AppointmentState>;
type Option = { id: string; label: string };
export type GuardianOption = {
  id: string;
  label: string;
  hasEmail: boolean;
  hasPhone: boolean;
  consented: ("email" | "sms")[];
};

/** Envoi à une action serveur sans vider les champs (confirmation, refus). */
function ActionForm({
  action,
  hidden,
  submitLabel,
  submitVariant = "default",
  className = "grid gap-4",
  children,
}: {
  action: Action;
  hidden: Record<string, string>;
  submitLabel: string;
  submitVariant?: "default" | "destructive" | "outline";
  className?: string;
  children?: (state: AppointmentState) => ReactNode;
}) {
  const [state, formAction, pending] = useActionState<AppointmentState, FormData>(action, {});
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  };
  return (
    <form action={formAction} onSubmit={onSubmit} className={className}>
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {children ? (
        <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
          {children(state)}
        </fieldset>
      ) : null}
      <div aria-live="polite">
        <FormMessage state={state} />
      </div>
      <Button
        type="submit"
        variant={submitVariant}
        className="h-11 w-full text-base sm:w-auto sm:justify-self-start"
        disabled={pending}
        aria-busy={pending}
      >
        {pending ? "Enregistrement…" : submitLabel}
      </Button>
    </form>
  );
}

/** Case jamais cochée par défaut ; l'erreur éventuelle est annoncée. */
function ConfirmBox({ name, label, error }: { name: string; label: string; error?: string }) {
  const id = useId();
  return (
    <div className="grid gap-1 sm:col-span-2">
      <div className="flex items-start gap-3">
        <input
          id={id}
          type="checkbox"
          name={name}
          className="mt-1 size-5 shrink-0"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-erreur` : undefined}
        />
        <Label htmlFor={id} className="leading-snug font-normal">
          {label}
        </Label>
      </div>
      {error ? (
        <p id={`${id}-erreur`} className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function optionsOf(list: readonly Option[]): Record<string, string> {
  return Object.fromEntries(list.map((o) => [o.id, o.label]));
}

function DurationField({ defaultValue, error }: { defaultValue: number; error?: string }) {
  const values = DURATION_OPTIONS.includes(defaultValue as (typeof DURATION_OPTIONS)[number])
    ? DURATION_OPTIONS
    : [...DURATION_OPTIONS, defaultValue].sort((a, b) => a - b);
  return (
    <SelectField
      name="durationMin"
      label="Durée"
      error={error}
      options={Object.fromEntries(values.map((m) => [String(m), `${m} min`]))}
      defaultValue={String(defaultValue)}
      emptyLabel="Choisir"
    />
  );
}

// -----------------------------------------------------------------------------
// Création et modification
// -----------------------------------------------------------------------------
export type AppointmentDefaults = {
  date: string;
  time: string;
  durationMin: number;
  professionalId: string | null;
  serviceId: string | null;
  category: string;
  reason: string | null;
  internalNotes: string | null;
  status: "planifie" | "confirme";
  reminderChannel: ReminderChannel;
  reminderGuardianId: string | null;
};

export function AppointmentForm({
  patientId,
  appointmentId,
  consultationId,
  defaults,
  professionals,
  services,
  guardians,
  timezone,
  submitLabel,
}: {
  patientId: string;
  appointmentId?: string;
  consultationId?: string;
  defaults: AppointmentDefaults;
  professionals: Option[];
  services: Option[];
  guardians: GuardianOption[];
  timezone: string;
  submitLabel: string;
}) {
  const [channel, setChannel] = useState<ReminderChannel>(defaults.reminderChannel);
  const eligible = guardians.filter(
    (g) => channel !== "aucun" && g.consented.includes(channel) && (channel === "email" ? g.hasEmail : g.hasPhone),
  );
  const hidden: Record<string, string> = { patientId };
  if (appointmentId) hidden.appointmentId = appointmentId;
  if (consultationId) hidden.consultationId = consultationId;
  const channelId = useId();
  return (
    <ActionForm action={saveAppointment} hidden={hidden} submitLabel={submitLabel}>
      {(state) => (
        <>
          <TextField
            name="date"
            label="Date"
            type="date"
            required
            defaultValue={defaults.date}
            error={state.fieldErrors?.date}
          />
          <TextField
            name="time"
            label="Heure"
            type="time"
            required
            step={300}
            defaultValue={defaults.time}
            error={state.fieldErrors?.time}
            hint={`Heure de l'établissement (${timezone}).`}
          />
          <DurationField defaultValue={defaults.durationMin} error={state.fieldErrors?.durationMin} />
          <SelectField
            name="category"
            label="Type"
            options={CATEGORY_LABELS}
            defaultValue={defaults.category}
            emptyLabel="Choisir"
            error={state.fieldErrors?.category}
            hint="Catégorie neutre : elle ne décrit pas l'état de santé."
          />
          <SelectField
            name="professionalId"
            label="Professionnel"
            options={optionsOf(professionals)}
            defaultValue={defaults.professionalId}
            emptyLabel="Non attribué"
            error={state.fieldErrors?.professionalId}
          />
          <SelectField
            name="serviceId"
            label="Service"
            options={optionsOf(services)}
            defaultValue={defaults.serviceId}
            emptyLabel="Non précisé"
            error={state.fieldErrors?.serviceId}
          />
          <SelectField
            name="status"
            label="Statut"
            options={{ planifie: "Planifié", confirme: "Confirmé" }}
            defaultValue={defaults.status}
            emptyLabel="Planifié"
          />
          <TextField
            name="reason"
            label="Motif (interne)"
            maxLength={500}
            defaultValue={defaults.reason ?? ""}
            error={state.fieldErrors?.reason}
            hint="Jamais repris dans un rappel."
          />
          <TextAreaField
            name="internalNotes"
            label="Notes internes"
            maxLength={2000}
            defaultValue={defaults.internalNotes}
            error={state.fieldErrors?.internalNotes}
          />

          <fieldset className="grid gap-4 rounded-md border p-4 sm:col-span-2 sm:grid-cols-2">
            <legend className="px-1 text-sm font-medium">Rappel</legend>
            <div className="grid gap-1.5">
              <Label htmlFor={channelId}>Canal de rappel</Label>
              <select
                id={channelId}
                name="reminderChannel"
                className={selectClass}
                value={channel}
                onChange={(e) => setChannel(e.target.value as ReminderChannel)}
              >
                {Object.entries(CHANNEL_LABELS).map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
              </select>
            </div>
            {channel === "aucun" ? (
              <p className="text-muted-foreground self-end text-sm">Aucun rappel ne sera envoyé.</p>
            ) : eligible.length === 0 ? (
              <p className="text-destructive self-end text-sm" role="status">
                Aucun responsable n&apos;a donné son consentement pour ce canal, ou sa coordonnée manque. Enregistrez
                d&apos;abord le consentement dans la page Rendez-vous du patient.
              </p>
            ) : (
              <SelectField
                key={channel}
                name="reminderGuardianId"
                label="Responsable destinataire"
                options={optionsOf(eligible)}
                defaultValue={
                  eligible.some((g) => g.id === defaults.reminderGuardianId) ? defaults.reminderGuardianId : ""
                }
                emptyLabel="Choisir"
                error={state.fieldErrors?.reminderGuardianId}
              />
            )}
            <p className="text-muted-foreground text-xs sm:col-span-2">
              Seuls les responsables ayant consenti pour ce canal sont proposés. Le rappel ne contiendra ni motif, ni
              information médicale (envoi mis en place en phase 10).
            </p>
          </fieldset>

          <TextField
            name="backdatedReason"
            label="Motif de saisie a posteriori"
            maxLength={500}
            error={state.fieldErrors?.backdatedReason}
            hint="Seulement pour enregistrer un rendez-vous déjà passé."
          />
          {state.overlap ? (
            <ConfirmBox
              name="confirmOverlap"
              label="Je confirme : le patient a déjà un rendez-vous sur ce créneau, j'en ajoute un second."
            />
          ) : null}
        </>
      )}
    </ActionForm>
  );
}

// -----------------------------------------------------------------------------
// Report
// -----------------------------------------------------------------------------
export function RescheduleForm({
  patientId,
  appointmentId,
  defaults,
  professionals,
  timezone,
}: {
  patientId: string;
  appointmentId: string;
  defaults: { date: string; time: string; durationMin: number };
  professionals: Option[];
  timezone: string;
}) {
  const [keep, setKeep] = useState(true);
  const keepId = useId();
  return (
    <ActionForm action={rescheduleAppointment} hidden={{ patientId, appointmentId }} submitLabel="Reporter">
      {(state) => (
        <>
          <TextField
            name="date"
            label="Nouvelle date"
            type="date"
            required
            defaultValue={defaults.date}
            error={state.fieldErrors?.date}
          />
          <TextField
            name="time"
            label="Nouvelle heure"
            type="time"
            required
            step={300}
            defaultValue={defaults.time}
            error={state.fieldErrors?.time}
            hint={`Heure de l'établissement (${timezone}).`}
          />
          <DurationField defaultValue={defaults.durationMin} error={state.fieldErrors?.durationMin} />
          <div className="flex items-center gap-3 self-end">
            <input
              id={keepId}
              type="checkbox"
              name="keepProfessional"
              className="size-5"
              checked={keep}
              onChange={(e) => setKeep(e.target.checked)}
            />
            <Label htmlFor={keepId} className="font-normal">
              Garder le même professionnel
            </Label>
          </div>
          {keep ? null : (
            <SelectField
              name="professionalId"
              label="Professionnel"
              options={optionsOf(professionals)}
              emptyLabel="Non attribué"
            />
          )}
          {state.overlap ? (
            <ConfirmBox
              name="confirmOverlap"
              label="Je confirme : le patient a déjà un rendez-vous sur ce créneau, je reporte quand même."
            />
          ) : null}
          <p className="text-muted-foreground text-xs sm:col-span-2">
            Le rendez-vous actuel passe au statut « Reporté » et reste visible ; un nouveau rendez-vous lui est relié.
          </p>
        </>
      )}
    </ActionForm>
  );
}

// -----------------------------------------------------------------------------
// Statut
// -----------------------------------------------------------------------------
export function StatusActions({
  patientId,
  appointmentId,
  actions,
}: {
  patientId: string;
  appointmentId: string;
  actions: AppointmentStatus[];
}) {
  const simple = actions.filter((s) => !CRITICAL_STATUSES.includes(s));
  const critical = actions.filter((s) => CRITICAL_STATUSES.includes(s));
  return (
    <div className="grid gap-4">
      {simple.length > 0 ? (
        <div className="flex flex-wrap gap-3">
          {simple.map((status) => (
            <ActionForm
              key={status}
              action={changeAppointmentStatus}
              hidden={{ patientId, appointmentId, status }}
              submitLabel={STATUS_ACTION_LABELS[status] ?? status}
              submitVariant="outline"
              className="grid gap-2"
            />
          ))}
        </div>
      ) : null}
      {critical.map((status) => (
        <details key={status} className="rounded-md border p-4">
          <summary className="cursor-pointer font-medium">{STATUS_ACTION_LABELS[status]}</summary>
          <div className="mt-4">
            <ActionForm
              action={changeAppointmentStatus}
              hidden={{ patientId, appointmentId, status }}
              submitLabel={STATUS_ACTION_LABELS[status] ?? status}
              submitVariant="destructive"
            >
              {(state) => (
                <>
                  {status === "annule" ? (
                    <TextField
                      name="cancelReason"
                      label="Motif d'annulation"
                      required
                      minLength={5}
                      maxLength={500}
                      error={state.fieldErrors?.cancelReason}
                      className="sm:col-span-2"
                    />
                  ) : null}
                  <ConfirmBox
                    name="confirmCritical"
                    label={
                      status === "annule"
                        ? "Je confirme l'annulation de ce rendez-vous."
                        : "Je confirme que le patient ne s'est pas présenté."
                    }
                    error={state.fieldErrors?.confirmCritical}
                  />
                </>
              )}
            </ActionForm>
          </div>
        </details>
      ))}
    </div>
  );
}

// -----------------------------------------------------------------------------
// Consentement au rappel
// -----------------------------------------------------------------------------
export function ConsentForm({ patientId, guardians }: { patientId: string; guardians: GuardianOption[] }) {
  return (
    <ActionForm action={recordReminderConsent} hidden={{ patientId }} submitLabel="Enregistrer le consentement">
      {(state) => (
        <>
          <SelectField
            name="guardianId"
            label="Responsable"
            options={optionsOf(guardians)}
            emptyLabel="Choisir"
            error={state.fieldErrors?.guardianId}
          />
          <SelectField
            name="channel"
            label="Canal"
            options={{ email: CHANNEL_LABELS.email, sms: CHANNEL_LABELS.sms }}
            emptyLabel="Choisir"
            error={state.fieldErrors?.channel}
          />
          <SelectField
            name="collectionMethod"
            label="Recueil"
            options={CONSENT_METHOD_LABELS}
            emptyLabel="Choisir"
            error={state.fieldErrors?.collectionMethod}
            className="sm:col-span-2"
          />
          <ConfirmBox
            name="attestation"
            label="Le responsable a accepté de recevoir des rappels de rendez-vous sur ce canal, après avoir été informé qu'ils ne contiendront aucune information médicale et qu'il peut retirer son accord à tout moment."
            error={state.fieldErrors?.attestation}
          />
        </>
      )}
    </ActionForm>
  );
}

export function WithdrawConsentForm({ patientId, consentId }: { patientId: string; consentId: string }) {
  return (
    <details className="rounded-md border p-3">
      <summary className="cursor-pointer text-sm font-medium">Retirer ce consentement</summary>
      <div className="mt-3">
        <ActionForm
          action={withdrawReminderConsent}
          hidden={{ patientId, consentId }}
          submitLabel="Retirer"
          submitVariant="destructive"
        >
          {(state) => (
            <ConfirmBox
              name="confirmCritical"
              label="Je confirme le retrait : plus aucun rappel sur ce canal."
              error={state.fieldErrors?.confirmCritical}
            />
          )}
        </ActionForm>
      </div>
    </details>
  );
}
