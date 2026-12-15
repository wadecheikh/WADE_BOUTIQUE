import { AppShell } from "@/components/layout/app-shell";

/**
 * Espace authentifié. Le contrôle de session et de rôle sera ajouté en phase 4 ;
 * aucune donnée réelle n'est servie avant cette phase.
 */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return <AppShell>{children}</AppShell>;
}
