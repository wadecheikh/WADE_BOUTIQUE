import { ExternalLink, Heart } from "lucide-react";
import { APP_AUTHOR, FACILITY_LINK } from "@/config/app";
import { cn } from "@/lib/utils";
import { FacilityLogo } from "@/components/layout/facility-logo";

/**
 * Pied de page : auteur de l'application et lien vers la page de l'établissement.
 * Lien externe simple (aucun script ni contenu tiers chargé), ouvert dans un nouvel
 * onglet sans transmettre l'adresse de la page en cours. Masqué à l'impression.
 */
export function AppFooter({ className }: { className?: string }) {
  return (
    <footer
      className={cn(
        "text-muted-foreground flex flex-col items-center gap-1 px-4 py-4 text-center text-xs sm:flex-row sm:justify-center sm:gap-3 print:hidden",
        className,
      )}
    >
      <span className="inline-flex items-center gap-1">
        Application créée par <strong className="text-foreground font-semibold">{APP_AUTHOR}</strong>
        <Heart className="text-peach size-3 fill-current" aria-hidden="true" />
      </span>
      <span className="hidden sm:inline" aria-hidden="true">
        ·
      </span>
      <a
        href={FACILITY_LINK.href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-primary inline-flex items-center gap-1.5 underline underline-offset-4 hover:no-underline"
      >
        <FacilityLogo size={20} className="ring-0" decorative />
        {FACILITY_LINK.label}
        <ExternalLink className="size-3" aria-hidden="true" />
        <span className="sr-only">(page Facebook, nouvel onglet)</span>
      </a>
    </footer>
  );
}
