"use client";

import Image from "next/image";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  confirmEnrollment,
  requestPasswordReset,
  setNewPassword,
  signIn,
  startEnrollment,
  verifyCode,
  type EnrollmentState,
} from "@/features/auth/actions";
import { Field, FormMessage, useActionForm } from "@/features/auth/components/form-kit";
import {
  loginSchema,
  newPasswordSchema,
  passwordResetRequestSchema,
  PASSWORD_MIN_LENGTH,
  totpCodeSchema,
} from "@/features/auth/schemas";

function SubmitButton({ pending, children }: { pending: boolean; children: string }) {
  return (
    <Button type="submit" className="h-11 w-full text-base" disabled={pending} aria-busy={pending}>
      {pending ? "Veuillez patienter…" : children}
    </Button>
  );
}

export function LoginForm({ suite }: { suite: string }) {
  const { form, state, pending, formRef, formAction, onSubmit } = useActionForm(loginSchema, signIn);
  return (
    <form ref={formRef} action={formAction} onSubmit={onSubmit} noValidate className="grid gap-4">
      <input type="hidden" name="suite" value={suite} />
      <FormMessage state={state} />
      <Field form={form} name="email" label="Adresse e-mail" type="email" autoComplete="username" required />
      <Field
        form={form}
        name="password"
        label="Mot de passe"
        type="password"
        autoComplete="current-password"
        required
      />
      <SubmitButton pending={pending}>Se connecter</SubmitButton>
    </form>
  );
}

const codeInputProps = {
  inputMode: "numeric",
  autoComplete: "one-time-code",
  pattern: "[0-9]{6}",
  maxLength: 6,
  required: true,
} as const;

export function MfaVerifyForm({ suite }: { suite: string }) {
  const { form, state, pending, formRef, formAction, onSubmit } = useActionForm(totpCodeSchema, verifyCode);
  return (
    <form ref={formRef} action={formAction} onSubmit={onSubmit} noValidate className="grid gap-4">
      <input type="hidden" name="suite" value={suite} />
      <FormMessage state={state} />
      <Field
        form={form}
        name="code"
        label="Code à 6 chiffres"
        hint="Ouvrez votre application d'authentification et saisissez le code affiché pour ce compte."
        autoFocus
        {...codeInputProps}
      />
      <SubmitButton pending={pending}>Valider</SubmitButton>
    </form>
  );
}

function EnrollConfirmForm({ factorId, suite }: { factorId: string; suite: string }) {
  const { form, state, pending, formRef, formAction, onSubmit } = useActionForm(totpCodeSchema, confirmEnrollment);
  return (
    <form ref={formRef} action={formAction} onSubmit={onSubmit} noValidate className="grid gap-4">
      <input type="hidden" name="suite" value={suite} />
      <input type="hidden" name="factorId" value={factorId} />
      <FormMessage state={state} />
      <Field
        form={form}
        name="code"
        label="Code affiché par l'application"
        hint="Le code change toutes les 30 secondes."
        {...codeInputProps}
      />
      <SubmitButton pending={pending}>Activer la double authentification</SubmitButton>
    </form>
  );
}

/** Activation du second facteur : QR code (ou clé à saisir) puis premier code. */
export function MfaEnrollPanel({ suite }: { suite: string }) {
  const [enrollment, setEnrollment] = useState<EnrollmentState | null>(null);
  const [pending, startTransition] = useTransition();

  if (!enrollment?.factorId || !enrollment.qrCode) {
    return (
      <div className="grid gap-4">
        {enrollment?.error ? <FormMessage state={{ error: enrollment.error }} /> : null}
        <ol className="text-muted-foreground list-decimal space-y-1 pl-5 text-sm">
          <li>Installez une application d&apos;authentification sur votre téléphone professionnel.</li>
          <li>Affichez le QR code ci-dessous et scannez-le avec l&apos;application.</li>
          <li>Saisissez le code à 6 chiffres qu&apos;elle affiche.</li>
        </ol>
        <Button
          className="h-11 w-full text-base"
          disabled={pending}
          aria-busy={pending}
          onClick={() => startTransition(async () => setEnrollment(await startEnrollment()))}
        >
          {pending ? "Préparation…" : "Afficher le QR code"}
        </Button>
      </div>
    );
  }

  return (
    <div className="grid gap-5">
      <figure className="grid justify-items-center gap-2">
        {/* QR code fourni par Supabase Auth (image SVG en data: URI). */}
        <Image
          src={enrollment.qrCode}
          alt="QR code à scanner avec l'application d'authentification"
          width={192}
          height={192}
          unoptimized
          className="rounded-md border bg-white p-2"
        />
        <figcaption className="text-muted-foreground text-center text-sm">
          Impossible de scanner ? Saisissez cette clé dans l&apos;application :
          <code className="bg-muted mt-1 block rounded px-2 py-1 font-mono text-sm break-all select-all">
            {enrollment.secret}
          </code>
        </figcaption>
      </figure>
      <EnrollConfirmForm factorId={enrollment.factorId} suite={suite} />
    </div>
  );
}

export function PasswordResetRequestForm() {
  const { form, state, pending, formRef, formAction, onSubmit } = useActionForm(
    passwordResetRequestSchema,
    requestPasswordReset,
  );
  return (
    <form ref={formRef} action={formAction} onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormMessage state={state} />
      <Field form={form} name="email" label="Adresse e-mail" type="email" autoComplete="username" required />
      <SubmitButton pending={pending}>Recevoir un lien</SubmitButton>
    </form>
  );
}

export function NewPasswordForm() {
  const { form, state, pending, formRef, formAction, onSubmit } = useActionForm(newPasswordSchema, setNewPassword);
  return (
    <form ref={formRef} action={formAction} onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormMessage state={state} />
      <Field
        form={form}
        name="password"
        label="Nouveau mot de passe"
        type="password"
        autoComplete="new-password"
        hint={`Au moins ${PASSWORD_MIN_LENGTH} caractères. Une phrase de plusieurs mots est plus simple à retenir.`}
        required
      />
      <Field
        form={form}
        name="confirmation"
        label="Confirmer le mot de passe"
        type="password"
        autoComplete="new-password"
        required
      />
      <SubmitButton pending={pending}>Enregistrer le mot de passe</SubmitButton>
    </form>
  );
}
