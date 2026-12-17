import { AppShell } from "@/components/layout/app-shell";
import { visibleNavHrefs } from "@/config/navigation";
import { requireStaff } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Durée d'inactivité par défaut si aucun réglage n'est lisible (valeur par défaut de facility_settings). */
const DEFAULT_INACTIVITY_MINUTES = 15;

/**
 * Espace authentifié : membre du personnel, double authentification validée quand elle est exigée,
 * compte actif avec au moins un rôle. Chaque page et chaque action serveur refait le
 * contrôle (requireStaff), et la base l'applique de son côté (RLS).
 */
export default async function AppLayout({ children }: LayoutProps<"/">) {
  const snapshot = await requireStaff();
  const supabase = await createSupabaseServerClient();
  const [profile, settings] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("id", snapshot.userId).maybeSingle(),
    supabase.from("facility_settings").select("inactivity_timeout_minutes"),
  ]);
  // Plusieurs établissements : la durée la plus courte s'applique.
  const minutes = (settings.data ?? []).map((s) => s.inactivity_timeout_minutes);
  const inactivityMinutes = minutes.length > 0 ? Math.min(...minutes) : DEFAULT_INACTIVITY_MINUTES;

  return (
    <AppShell
      navHrefs={visibleNavHrefs(snapshot.roles)}
      displayName={profile.data?.display_name ?? "Compte"}
      inactivityMinutes={inactivityMinutes}
    >
      {children}
    </AppShell>
  );
}
