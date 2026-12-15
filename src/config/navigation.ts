import { CalendarDays, LayoutDashboard, type LucideIcon, Settings, ShieldCheck, Users } from "lucide-react";
import type { StaffRole } from "@/lib/auth/access";

export type NavHref = "/tableau-de-bord" | "/patients" | "/rendez-vous" | "/administration" | "/confidentialite";

export type NavItem = {
  href: NavHref;
  label: string;
  icon: LucideIcon;
};

type NavEntry = NavItem & {
  /** Visibilité selon les rôles actifs. Simple confort d'affichage : la base refuse de toute façon l'accès. */
  visibleFor: (roles: readonly StaffRole[]) => boolean;
};

const always = () => true;

/** Navigation principale, alignée sur la matrice RLS (docs/securite/matrice-rls.md). */
const NAV: readonly NavEntry[] = [
  { href: "/tableau-de-bord", label: "Tableau de bord", icon: LayoutDashboard, visibleFor: always },
  { href: "/patients", label: "Patients", icon: Users, visibleFor: always },
  {
    href: "/rendez-vous",
    label: "Rendez-vous",
    icon: CalendarDays,
    // Lecteurs des rendez-vous : médecin, soins, lecture seule, ou saisie avec can_schedule.
    visibleFor: (roles) =>
      roles.some((r) => ["medecin", "sage_femme_infirmier", "lecture_seule"].includes(r.role) || r.canSchedule),
  },
  {
    href: "/administration",
    label: "Administration",
    icon: Settings,
    visibleFor: (roles) => roles.some((r) => r.role === "admin"),
  },
  { href: "/confidentialite", label: "Confidentialité", icon: ShieldCheck, visibleFor: always },
];

/** Liens visibles pour ces rôles (calculé côté serveur, transmis au menu). */
export function visibleNavHrefs(roles: readonly StaffRole[]): NavHref[] {
  return NAV.filter((entry) => entry.visibleFor(roles)).map((entry) => entry.href);
}

/** Entrées du menu, dans l'ordre, restreintes aux liens autorisés. */
export function navItems(hrefs: readonly NavHref[]): NavItem[] {
  return NAV.filter((entry) => hrefs.includes(entry.href)).map(({ href, label, icon }) => ({ href, label, icon }));
}
