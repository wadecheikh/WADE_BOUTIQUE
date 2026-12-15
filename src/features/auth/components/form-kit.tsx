"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, Info } from "lucide-react";
import { startTransition, useActionState, useId, useRef, type ComponentProps, type FormEvent } from "react";
import { useForm, type DefaultValues, type FieldValues, type Path, type UseFormReturn } from "react-hook-form";
import type { z } from "zod";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { INITIAL_FORM_STATE, type FormState } from "@/features/auth/schemas";

type Action<St extends FormState> = (prev: St, formData: FormData) => Promise<St>;

/**
 * Formulaire validé dans le navigateur (React Hook Form + Zod), puis envoyé à une
 * action serveur qui revalide. Les champs gardent leur attribut `name` : le
 * formulaire fonctionne aussi sans JavaScript (l'action serveur valide seule).
 */
export function useActionForm<S extends z.ZodType<FieldValues, FieldValues>, St extends FormState = FormState>(
  schema: S,
  action: Action<St>,
  initialState: St = INITIAL_FORM_STATE as St,
  defaultValues?: DefaultValues<z.input<S>>,
) {
  const [state, formAction, pending] = useActionState<St, FormData>(action, initialState as Awaited<St>);
  const formRef = useRef<HTMLFormElement>(null);
  const form = useForm<z.input<S>, unknown, z.output<S>>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues,
  });

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void form.handleSubmit(() => {
      if (!formRef.current) return;
      const data = new FormData(formRef.current);
      startTransition(() => formAction(data));
    })(event);
  };

  return { form, state, pending, formRef, formAction, onSubmit };
}

type FieldProps<T extends FieldValues> = {
  form: UseFormReturn<T, unknown, FieldValues>;
  name: Path<T>;
  label: string;
  hint?: string;
} & Omit<ComponentProps<"input">, "name" | "form">;

/** Champ libellé, avec aide et message d'erreur reliés pour les lecteurs d'écran. */
export function Field<T extends FieldValues>({ form, name, label, hint, ...inputProps }: FieldProps<T>) {
  const id = useId();
  const error = form.formState.errors[name]?.message;
  const describedBy = [hint ? `${id}-aide` : null, error ? `${id}-erreur` : null].filter(Boolean).join(" ");
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        className="h-11 text-base"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        {...inputProps}
        {...form.register(name)}
      />
      {hint ? (
        <p id={`${id}-aide`} className="text-muted-foreground text-sm">
          {hint}
        </p>
      ) : null}
      {typeof error === "string" ? (
        <p id={`${id}-erreur`} className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Message général renvoyé par l'action serveur. */
export function FormMessage({ state }: { state: FormState }) {
  if (state.error) {
    return (
      <Alert variant="destructive">
        <AlertCircle aria-hidden="true" />
        <AlertDescription>{state.error}</AlertDescription>
      </Alert>
    );
  }
  if (state.info) {
    return (
      <Alert role="status">
        <Info aria-hidden="true" />
        <AlertDescription>{state.info}</AlertDescription>
      </Alert>
    );
  }
  return null;
}
