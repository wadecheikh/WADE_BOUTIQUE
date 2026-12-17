import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard } from "@/features/auth/components/auth-card";
import { PasswordResetRequestForm } from "@/features/auth/components/forms";

export const metadata: Metadata = { title: "Mot de passe oublié" };

export default function ForgotPasswordPage() {
  return (
    <AuthCard
      title="Mot de passe oublié"
      description="Saisissez l'adresse de votre compte : vous recevrez un lien pour choisir un nouveau mot de passe."
    >
      <div className="grid gap-4">
        <PasswordResetRequestForm />
        <p className="text-muted-foreground text-sm">
          Si vous avez activé la double authentification, votre code vous sera demandé avant le changement de mot de
          passe.
        </p>
        <Link href="/connexion" className="text-primary text-sm underline underline-offset-4 hover:no-underline">
          Retour à la connexion
        </Link>
      </div>
    </AuthCard>
  );
}
