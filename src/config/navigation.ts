import { CalendarDays, LayoutDashboard, type LucideIcon, Settings, ShieldCheck, Users } from "lucide-react";

export type NavItem = {
  href: "/tableau-de-bord" | "/patients" | "/rendez-vous" | "/administration" | "/confidentialite";
  label: string;
  icon: LucideIcon;
};

/** Navigation principale. Le filtrage par rôle sera ajouté en phase 4. */
export const MAIN_NAV: readonly NavItem[] = [
  { href: "/tableau-de-bord", label: "Tableau de bord", icon: LayoutDashboard },
  { href: "/patients", label: "Patients", icon: Users },
  { href: "/rendez-vous", label: "Rendez-vous", icon: CalendarDays },
  { href: "/administration", label: "Administration", icon: Settings },
  { href: "/confidentialite", label: "Confidentialité", icon: ShieldCheck },
];
