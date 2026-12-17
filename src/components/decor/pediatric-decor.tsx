import { Baby } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Décorations pédiatriques (SVG en ligne) : purement visuelles, ignorées par les
 * lecteurs d'écran et masquées à l'impression.
 */

export function Cloud({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 70" className={cn("fill-current", className)} aria-hidden="true" focusable="false">
      <circle cx="36" cy="44" r="18" />
      <circle cx="60" cy="31" r="24" />
      <circle cx="87" cy="42" r="19" />
      <rect x="18" y="42" width="88" height="22" rx="11" />
    </svg>
  );
}

export function Star({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("fill-current", className)} aria-hidden="true" focusable="false">
      <path d="M12 2.5l2.6 6.1 6.6.5-5 4.3 1.6 6.4L12 16.4l-5.8 3.4 1.6-6.4-5-4.3 6.6-.5z" />
    </svg>
  );
}

export function Heart({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("fill-current", className)} aria-hidden="true" focusable="false">
      <path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.8 4.5c2.1 0 3.6 1.1 5.2 3 1.6-1.9 3.1-3 5.2-3 3.8 0 5.9 3.9 4.4 7.3C19.5 16.4 12 21 12 21z" />
    </svg>
  );
}

/** Empreinte de petit pied (paire). */
export function Footprints({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("fill-current", className)} aria-hidden="true" focusable="false">
      <g>
        <ellipse cx="20" cy="40" rx="7" ry="11" />
        <circle cx="14" cy="25" r="2.4" />
        <circle cx="18.5" cy="22.5" r="2.2" />
        <circle cx="23" cy="22.5" r="2" />
        <circle cx="26.8" cy="24.5" r="1.8" />
      </g>
      <g transform="translate(22 -14)">
        <ellipse cx="22" cy="40" rx="7" ry="11" />
        <circle cx="28" cy="25" r="2.4" />
        <circle cx="23.5" cy="22.5" r="2.2" />
        <circle cx="19" cy="22.5" r="2" />
        <circle cx="15.2" cy="24.5" r="1.8" />
      </g>
    </svg>
  );
}

export function Balloon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 80" className={cn(className)} aria-hidden="true" focusable="false">
      <ellipse cx="20" cy="20" rx="15" ry="18" className="fill-current" />
      <path d="M17 37h6l-3 4z" className="fill-current" />
      <path d="M20 41c-4 8 4 14 0 22s3 12 0 16" fill="none" stroke="currentColor" strokeWidth="1.2" opacity=".6" />
      <ellipse cx="14" cy="13" rx="3.5" ry="5" fill="white" opacity=".35" />
    </svg>
  );
}

/** Logo de l'application : bébé dans une pastille dégradée. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "from-primary to-mint inline-flex size-9 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-sm",
        className,
      )}
      aria-hidden="true"
    >
      <Baby className="size-5" strokeWidth={2.2} />
    </span>
  );
}

/** Ciel décoratif (nuages, étoiles) placé en arrière-plan d'un bloc positionné. */
export function SkyBackdrop({ className, dense = false }: { className?: string; dense?: boolean }) {
  return (
    <div
      className={cn("pointer-events-none absolute inset-0 overflow-hidden print:hidden", className)}
      aria-hidden="true"
    >
      <Cloud className="absolute -top-3 right-8 w-28 text-white/80" />
      <Cloud className="absolute top-10 right-40 w-16 text-white/60" />
      <Star className="text-sun absolute top-4 right-28 size-4" />
      <Star className="text-peach absolute right-6 bottom-4 size-3" />
      <Heart className="text-peach/70 absolute right-52 bottom-3 size-3.5" />
      {dense ? (
        <>
          <Cloud className="absolute bottom-6 left-6 w-24 text-white/70" />
          <Star className="text-sun absolute top-12 left-16 size-3" />
          <Balloon className="text-peach absolute top-6 left-4 w-6" />
          <Footprints className="text-primary/15 absolute right-14 bottom-8 w-14 -rotate-12" />
        </>
      ) : null}
    </div>
  );
}
