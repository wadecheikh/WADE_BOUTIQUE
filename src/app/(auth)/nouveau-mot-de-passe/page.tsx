import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCard } from "@/features/auth/components/auth-card";
import { NewPasswordForm } from "@/features/auth/components/forms";
import { AUTH_PATHS, pathForDecision } from "@/lib/auth/access";
import { requireSession } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Nouveau mot de passe" };

/** Atteinte depuis un lien d'invitation ou de réinitialisation (session ouverte par /auth/confirmer). */
export default async function NewPasswordPage() {
  const snapshot = await requireSession();
  // Compte déjà protégé par un second facteur : il doit être validé avant le changement.
  if (snapshot.hasVerifiedFactor && snapshot.aal !== "aal2") {
    redirect(pathForDecision({ kind: "mfa-verify" }, AUTH_PATHS.newPassword) ?? AUTH_PATHS.mfaVerify);
  }
  return (
    <AuthCard
      title="Choisir un mot de passe"
      description="Ce mot de passe est personnel : ne le communiquez à personne."
    >
      <NewPasswordForm />
    </AuthCard>
  );
}
