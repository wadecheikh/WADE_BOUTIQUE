"use client";

import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Field, FormMessage, useActionForm } from "@/features/auth/components/form-kit";
import { inviteMember } from "@/features/members/actions";
import { inviteMemberSchema, ROLE_LABELS } from "@/features/members/schemas";

const selectClass =
  "border-input bg-transparent focus-visible:border-ring focus-visible:ring-ring/50 h-11 w-full rounded-lg border px-2.5 text-base outline-none focus-visible:ring-3 aria-invalid:border-destructive";

export type FacilityOption = { id: string; name: string };

export function InviteMemberForm({ facilities }: { facilities: FacilityOption[] }) {
  const { form, state, pending, formRef, formAction, onSubmit } = useActionForm(inviteMemberSchema, inviteMember);
  const ids = { facility: useId(), role: useId(), schedule: useId(), exportId: useId() };
  const errors = form.formState.errors;

  return (
    <form ref={formRef} action={formAction} onSubmit={onSubmit} noValidate className="grid max-w-xl gap-4">
      <FormMessage state={state} />
      <Field form={form} name="email" label="Adresse e-mail professionnelle" type="email" autoComplete="off" required />
      <Field form={form} name="displayName" label="Nom affiché" autoComplete="off" required />
      <Field form={form} name="jobTitle" label="Fonction (facultatif)" autoComplete="off" />

      <div className="grid gap-1.5">
        <Label htmlFor={ids.facility}>Établissement</Label>
        <select
          id={ids.facility}
          className={selectClass}
          defaultValue={facilities.length === 1 ? facilities[0]?.id : ""}
          aria-invalid={errors.facilityId ? true : undefined}
          {...form.register("facilityId")}
        >
          {facilities.length > 1 ? <option value="">Choisir…</option> : null}
          {facilities.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
        {errors.facilityId?.message ? <p className="text-destructive text-sm">{errors.facilityId.message}</p> : null}
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor={ids.role}>Rôle</Label>
        <select
          id={ids.role}
          className={selectClass}
          defaultValue=""
          aria-invalid={errors.role ? true : undefined}
          {...form.register("role")}
        >
          <option value="">Choisir…</option>
          {Object.entries(ROLE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {errors.role?.message ? <p className="text-destructive text-sm">{errors.role.message}</p> : null}
      </div>

      {/* Cases jamais cochées par défaut. */}
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">Autorisations complémentaires</legend>
        <label htmlFor={ids.schedule} className="flex min-h-11 items-center gap-3 text-sm">
          <input id={ids.schedule} type="checkbox" className="size-5" {...form.register("canSchedule")} />
          Peut gérer les rendez-vous (sage-femme, infirmier ou agent de saisie)
        </label>
        <label htmlFor={ids.exportId} className="flex min-h-11 items-center gap-3 text-sm">
          <input id={ids.exportId} type="checkbox" className="size-5" {...form.register("canExport")} />
          Peut exporter des données (médecin, soins ou administrateur)
        </label>
      </fieldset>

      <p className="text-muted-foreground text-sm">
        La personne reçoit un e-mail pour choisir son mot de passe. La double authentification lui sera demandée si
        l&apos;établissement l&apos;exige.
      </p>
      <Button type="submit" className="h-11 w-full text-base sm:w-auto" disabled={pending} aria-busy={pending}>
        {pending ? "Envoi…" : "Envoyer l'invitation"}
      </Button>
    </form>
  );
}
