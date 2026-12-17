import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type Tone = "sky" | "mint" | "peach" | "lavender" | "sun";

const TONES: Record<Tone, string> = {
  sky: "bg-sky/45 text-primary",
  mint: "bg-mint/25 text-secondary-foreground",
  peach: "bg-peach/35 text-[oklch(0.45_0.1_40)]",
  lavender: "bg-lavender/45 text-[oklch(0.42_0.1_295)]",
  sun: "bg-sun/40 text-[oklch(0.45_0.09_75)]",
};

/** Pastille d'icône colorée (décorative). */
export function IconBubble({
  icon: Icon,
  tone = "sky",
  className,
}: {
  icon: LucideIcon;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex size-9 shrink-0 items-center justify-center rounded-xl print:hidden",
        TONES[tone],
        className,
      )}
      aria-hidden="true"
    >
      <Icon className="size-5" />
    </span>
  );
}

/** Titre de carte (h2) précédé d'une pastille d'icône. */
export function SectionTitle({ icon, tone, children }: { icon: LucideIcon; tone?: Tone; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-3">
      <IconBubble icon={icon} tone={tone} />
      <h2>{children}</h2>
    </span>
  );
}
