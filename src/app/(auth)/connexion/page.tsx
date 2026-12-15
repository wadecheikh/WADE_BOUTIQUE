import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AuthCard } from "@/features/auth/components/auth-card";
import { LoginForm } from "@/features/auth/components/forms";
import { decideAccess, pathForDecision, sanitizeNextPath } from "@/lib/auth/access";
import { getAuthSnapshot, isAuthConfigured } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Connexion" };

const REASONS: Record<string, string> = {
  inactivite: "Vous avez été déconnecté après une période d'inactivité.",
  deconnexion: "Vous êtes déconnecté.",
  "lien-invalide": "Ce lien est invalide ou a expiré. Demandez-en un nouveau.",
};

export default async function LoginPage({ searchParams }: PageProps<"/connexion">) {
  const params = await searchParams;
  const suite = sanitizeNextPath(params.suite);

  if (!isAuthConfigured()) {
    return (
      <AuthCard title="Connexion indisponible">
        <p className="text-muted-foreground text-sm">
          Le service d&apos;authentification n&apos;est pas configuré pour cet environnement.
        </p>
      </AuthCard>
    );
  }

  // Déjà connecté : poursuivre à l'étape suivante plutôt que redemander le mot de passe.
  const decision = decideAccess(await getAuthSnapshot());
  if (decision.kind !== "login") redirect(pathForDecision(decision, suite) ?? suite);

  const reason = typeof params.raison === "string" ? REASONS[params.raison] : undefined;
  return (
    <AuthCard title="Connexion" description="Espace réservé au personnel de l'établissement.">
      <div className="grid gap-4">
        {reason ? (
          <Alert role="status">
            <AlertDescription>{reason}</AlertDescription>
          </Alert>
        ) : null}
        <LoginForm suite={suite} />
        <Link
          href="/mot-de-passe-oublie"
          className="text-primary text-sm underline underline-offset-4 hover:no-underline"
        >
          Mot de passe oublié ?
        </Link>
      </div>
    </AuthCard>
  );
}
