import { ExternalLink } from "lucide-react";
import { APP_AUTHOR, APP_NAME, FACILITY_LINK } from "@/config/app";
import { FacilityLogo } from "@/components/layout/facility-logo";
import { cn } from "@/lib/utils";

/** Lien vers la page de l'établissement : lien simple, nouvel onglet, sans référent. */
function FacilityLink({ className }: { className?: string }) {
  return (
    <a
      href={FACILITY_LINK.href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "group text-foreground hover:text-primary inline-flex items-center gap-1 font-semibold transition-colors",
        className,
      )}
    >
      {FACILITY_LINK.label}
      <ExternalLink className="text-muted-foreground group-hover:text-primary size-3" aria-hidden="true" />
      <span className="sr-only">(page Facebook, nouvel onglet)</span>
    </a>
  );
}

function Credit() {
  return (
    <p className="text-muted-foreground">
      Conception et développement : <span className="text-foreground font-semibold">{APP_AUTHOR}</span>
    </p>
  );
}

/**
 * Pied de page : établissement (logo, lien) et crédit de conception.
 * `app` : bandeau sous le contenu ; `auth` : carte compacte sous la connexion.
 * Aucun contenu tiers chargé ; masqué à l'impression.
 */
export function AppFooter({ variant = "app", className }: { variant?: "app" | "auth"; className?: string }) {
  const year = new Date().getFullYear();

  if (variant === "auth") {
    return (
      <footer
        className={cn(
          "grid w-full max-w-md gap-2 rounded-2xl bg-white/75 px-5 py-3 text-center text-xs shadow-sm ring-1 ring-black/5 backdrop-blur print:hidden",
          className,
        )}
      >
        <div className="flex items-center justify-center gap-2">
          <FacilityLogo size={24} decorative />
          <FacilityLink />
        </div>
        <div className="bg-border mx-auto h-px w-16" aria-hidden="true" />
        <Credit />
      </footer>
    );
  }

  return (
    <footer className={cn("bg-card/60 border-t px-4 py-4 text-xs md:px-6 lg:px-8 print:hidden", className)}>
      <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
        <div className="flex items-center gap-3">
          <FacilityLogo size={32} decorative />
          <div className="grid leading-tight">
            <FacilityLink />
            <span className="text-muted-foreground">
              {APP_NAME} · © {year}
            </span>
          </div>
        </div>
        <Credit />
      </div>
    </footer>
  );
}
