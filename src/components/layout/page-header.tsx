import type { ReactNode } from "react";
import { SkyBackdrop } from "@/components/decor/pediatric-decor";

/**
 * En-tête de page : bandeau doux (ciel, nuages, étoiles), titre et actions.
 * À l'impression, seul le texte reste.
 */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="from-sky/55 via-accent to-lavender/30 relative mb-6 overflow-hidden rounded-3xl bg-gradient-to-r px-5 py-6 sm:px-7 print:bg-none print:p-0">
      <SkyBackdrop />
      <div className="relative flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h1>
          {description ? <div className="text-foreground/70 text-sm">{description}</div> : null}
        </div>
        {actions ? (
          <div className="flex flex-wrap gap-2 [&_[data-slot=badge]]:bg-white/85 [&_[data-slot=badge]]:shadow-sm">
            {actions}
          </div>
        ) : null}
      </div>
    </div>
  );
}
