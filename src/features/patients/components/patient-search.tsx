"use client";

import Link from "next/link";
import { useId } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Field, FormMessage, useActionForm } from "@/features/auth/components/form-kit";
import { INITIAL_FORM_STATE } from "@/features/auth/schemas";
import { searchPatients, type PatientSummary, type SearchState } from "@/features/patients/actions";
import { formatDate, SEX_LABELS, STATUS_LABELS } from "@/features/patients/labels";
import { searchSchema } from "@/features/patients/schemas";

export const selectClass =
  "border-input bg-transparent focus-visible:border-ring focus-visible:ring-ring/50 h-11 w-full rounded-lg border px-2.5 text-base outline-none focus-visible:ring-3 aria-invalid:border-destructive";

/**
 * Recherche par nom ou numéro de dossier. Envoi en POST vers une action serveur :
 * le texte saisi n'est jamais placé dans l'URL (REQ-SEC-010).
 */
export function PatientSearch() {
  const { form, state, pending, formRef, formAction, onSubmit } = useActionForm<typeof searchSchema, SearchState>(
    searchSchema,
    searchPatients,
    INITIAL_FORM_STATE,
  );
  const ids = { status: useId(), archived: useId(), results: useId() };

  return (
    <section aria-labelledby={ids.results} className="grid gap-4">
      <form
        ref={formRef}
        action={formAction}
        onSubmit={onSubmit}
        method="post"
        noValidate
        role="search"
        className="grid gap-4 md:grid-cols-[1fr_12rem_auto] md:items-end"
      >
        <Field
          form={form}
          name="query"
          label="Nom, prénom ou numéro de dossier"
          autoComplete="off"
          spellCheck={false}
          required
        />
        <div className="grid gap-1.5">
          <Label htmlFor={ids.status}>Statut</Label>
          <select id={ids.status} className={selectClass} defaultValue="" {...form.register("status")}>
            <option value="">Tous</option>
            {Object.entries(STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" className="h-11 text-base" disabled={pending} aria-busy={pending}>
          {pending ? "Recherche…" : "Rechercher"}
        </Button>
        <label htmlFor={ids.archived} className="flex min-h-11 items-center gap-3 text-sm md:col-span-3">
          <input id={ids.archived} type="checkbox" className="size-5" {...form.register("includeArchived")} />
          Inclure les dossiers archivés
        </label>
      </form>

      <FormMessage state={state} />
      <h2 id={ids.results} className="sr-only">
        Résultats de la recherche
      </h2>
      {state.results ? <SearchResults results={state.results} limitReached={state.limitReached === true} /> : null}
    </section>
  );
}

function SearchResults({ results, limitReached }: { results: PatientSummary[]; limitReached: boolean }) {
  if (results.length === 0) {
    return (
      <p role="status" className="text-muted-foreground text-sm">
        Aucun dossier ne correspond à cette recherche.
      </p>
    );
  }
  return (
    <div className="grid gap-2">
      <p role="status" className="text-muted-foreground text-sm">
        {results.length} dossier{results.length > 1 ? "s" : ""}
        {limitReached ? " (premiers résultats seulement : précisez la recherche)" : ""}
      </p>
      <PatientTable patients={results} />
    </div>
  );
}

/** Tableau de dossiers (recherche, derniers dossiers). Le lien mène à la fiche, journalisée. */
export function PatientTable({ patients }: { patients: PatientSummary[] }) {
  return (
    <>
      {/* Téléphone : une carte par dossier, sans défilement horizontal. */}
      <ul className="grid gap-2 sm:hidden">
        {patients.map((p) => (
          <li key={p.id}>
            <Link
              href={`/patients/${p.id}`}
              className="bg-card hover:border-primary/40 focus-visible:ring-ring/50 block rounded-xl border p-3 shadow-xs outline-none focus-visible:ring-3"
            >
              <span className="flex items-start justify-between gap-2">
                <span className="min-w-0">
                  <span className="block font-medium">
                    <span className="uppercase">{p.lastName}</span> {p.firstName ?? ""}
                  </span>
                  <span className="text-primary block font-mono text-sm underline underline-offset-4">
                    {p.patientNumber}
                  </span>
                </span>
                <span className="flex shrink-0 flex-wrap justify-end gap-1">
                  {p.status ? <Badge variant="secondary">{STATUS_LABELS[p.status]}</Badge> : null}
                  {p.archived ? <Badge variant="outline">Archivé</Badge> : null}
                </span>
              </span>
              <span className="text-muted-foreground mt-1 block text-sm">
                {SEX_LABELS[p.sex]} · né(e) le {formatDate(p.birthDate)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="hidden sm:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">N° de dossier</TableHead>
              <TableHead scope="col">Nom</TableHead>
              <TableHead scope="col">Sexe</TableHead>
              <TableHead scope="col">Naissance</TableHead>
              <TableHead scope="col">Statut</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {patients.map((p) => (
              <TableRow key={p.id}>
                <TableCell className="font-mono">
                  <Link
                    href={`/patients/${p.id}`}
                    className="text-primary underline underline-offset-4 hover:no-underline"
                  >
                    {p.patientNumber}
                  </Link>
                </TableCell>
                <TableCell>
                  <span className="font-medium uppercase">{p.lastName}</span> {p.firstName ?? ""}
                </TableCell>
                <TableCell>{SEX_LABELS[p.sex]}</TableCell>
                <TableCell>{formatDate(p.birthDate)}</TableCell>
                <TableCell>
                  <span className="flex flex-wrap gap-1">
                    {p.status ? <Badge variant="secondary">{STATUS_LABELS[p.status]}</Badge> : null}
                    {p.archived ? <Badge variant="outline">Archivé</Badge> : null}
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
