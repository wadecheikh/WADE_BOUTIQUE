"use client";

import { startTransition, useActionState, useId, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormMessage } from "@/features/auth/components/form-kit";
import type { ClinicalState } from "@/features/clinical/actions";
import { cn } from "@/lib/utils";

export const selectClass =
  "border-input bg-transparent focus-visible:border-ring focus-visible:ring-ring/50 h-11 w-full rounded-lg border px-2.5 text-base outline-none focus-visible:ring-3 aria-invalid:border-destructive disabled:opacity-60";

const textareaClass =
  "border-input bg-transparent focus-visible:border-ring focus-visible:ring-ring/50 min-h-20 w-full rounded-lg border px-2.5 py-2 text-base outline-none focus-visible:ring-3 aria-invalid:border-destructive disabled:opacity-60";

type Action = (prev: ClinicalState, formData: FormData) => Promise<ClinicalState>;

/**
 * Formulaire d'une section clinique : envoi à une action serveur qui valide et
 * enregistre sous RLS. En lecture seule, les champs sont désactivés et le bouton masqué.
 */
export function ClinicalForm({
  action,
  patientId,
  readOnly,
  submitLabel,
  children,
}: {
  action: Action;
  patientId: string;
  readOnly: boolean;
  submitLabel: string;
  children: (state: ClinicalState) => ReactNode;
}) {
  const [state, formAction, pending] = useActionState<ClinicalState, FormData>(action, {});
  // Envoi manuel : React ne vide pas les champs après l'action (utile quand la base
  // demande une confirmation ou refuse une valeur). Sans JavaScript, `action` suffit.
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  };
  return (
    <form action={formAction} onSubmit={onSubmit} className="grid gap-4">
      <input type="hidden" name="patientId" value={patientId} />
      <fieldset disabled={readOnly || pending} className="grid gap-4 sm:grid-cols-2">
        {children(state)}
      </fieldset>
      <div aria-live="polite">
        <FormMessage state={state} />
      </div>
      {readOnly ? null : (
        <Button
          type="submit"
          className="h-11 w-full text-base sm:w-auto sm:justify-self-start"
          disabled={pending}
          aria-busy={pending}
        >
          {pending ? "Enregistrement…" : submitLabel}
        </Button>
      )}
    </form>
  );
}

type Common = { name: string; label: string; error?: string; hint?: string; className?: string };

function Wrapper({ id, label, error, hint, className, children }: Common & { id: string; children: ReactNode }) {
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint ? (
        <p id={`${id}-aide`} className="text-muted-foreground text-sm">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-erreur`} className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function described(id: string, hint?: string, error?: string) {
  return [hint ? `${id}-aide` : null, error ? `${id}-erreur` : null].filter(Boolean).join(" ") || undefined;
}

export function TextField({
  name,
  label,
  error,
  hint,
  className,
  ...props
}: Common & Omit<ComponentProps<"input">, "name">) {
  const id = useId();
  return (
    <Wrapper id={id} name={name} label={label} error={error} hint={hint} className={className}>
      <Input
        id={id}
        name={name}
        className="h-11 text-base"
        aria-invalid={error ? true : undefined}
        aria-describedby={described(id, hint, error)}
        {...props}
      />
    </Wrapper>
  );
}

/** Nombre saisi en texte (clavier numérique sur mobile, virgule acceptée). */
export function NumberField({
  unit,
  defaultValue,
  ...props
}: Common & { unit?: string; defaultValue?: number | null } & Omit<ComponentProps<"input">, "name" | "defaultValue">) {
  return (
    <TextField
      {...props}
      label={unit ? `${props.label} (${unit})` : props.label}
      inputMode="decimal"
      autoComplete="off"
      defaultValue={defaultValue ?? ""}
    />
  );
}

export function TextAreaField({
  name,
  label,
  error,
  hint,
  className,
  defaultValue,
  maxLength,
}: Common & { defaultValue?: string | null; maxLength?: number }) {
  const id = useId();
  return (
    <Wrapper id={id} name={name} label={label} error={error} hint={hint} className={cn("sm:col-span-2", className)}>
      <textarea
        id={id}
        name={name}
        className={textareaClass}
        defaultValue={defaultValue ?? ""}
        maxLength={maxLength}
        aria-invalid={error ? true : undefined}
        aria-describedby={described(id, hint, error)}
      />
    </Wrapper>
  );
}

export function SelectField({
  name,
  label,
  error,
  hint,
  className,
  options,
  defaultValue,
  emptyLabel = "Non renseigné",
}: Common & { options: Record<string, string>; defaultValue?: string | null; emptyLabel?: string }) {
  const id = useId();
  return (
    <Wrapper id={id} name={name} label={label} error={error} hint={hint} className={className}>
      <select
        id={id}
        name={name}
        className={selectClass}
        defaultValue={defaultValue ?? ""}
        aria-invalid={error ? true : undefined}
        aria-describedby={described(id, hint, error)}
      >
        <option value="">{emptyLabel}</option>
        {Object.entries(options).map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </Wrapper>
  );
}

/** Oui / Non / non renseigné (jamais présélectionné à « oui » ou « non » sans donnée). */
export function TriStateField({ defaultValue, ...props }: Common & { defaultValue?: boolean | null }) {
  return (
    <SelectField
      {...props}
      options={{ oui: "Oui", non: "Non" }}
      defaultValue={defaultValue === true ? "oui" : defaultValue === false ? "non" : ""}
    />
  );
}
