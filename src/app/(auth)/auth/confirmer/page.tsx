import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { confirmEmailLink } from "@/features/auth/actions";
import { AuthCard } from "@/features/auth/components/auth-card";
import { EMAIL_LINK_TYPES, type EmailLinkType } from "@/features/auth/schemas";

export const metadata: Metadata = { title: "Confirmation" };

const TITLES: Record<EmailLinkType, string> = {
  invite: "Activer votre compte",
  recovery: "Réinitialiser votre mot de passe",
};

/**
 * Page d'arrivée des liens envoyés par e-mail (invitation, réinitialisation).
 * Le jeton n'est utilisé qu'après un clic : les antivirus de messagerie qui ouvrent
 * les liens automatiquement ne peuvent pas le consommer à la place de la personne.
 */
export default async function ConfirmEmailLinkPage({ searchParams }: PageProps<"/auth/confirmer">) {
  const params = await searchParams;
  const tokenHash = typeof params.token_hash === "string" ? params.token_hash : "";
  const type = EMAIL_LINK_TYPES.find((t) => t === params.type);

  if (!tokenHash || !type) {
    return (
      <AuthCard title="Lien invalide">
        <div className="grid gap-4">
          <p className="text-sm">Ce lien est incomplet ou a expiré.</p>
          <Link
            href="/mot-de-passe-oublie"
            className="text-primary text-sm underline underline-offset-4 hover:no-underline"
          >
            Demander un nouveau lien
          </Link>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard title={TITLES[type]} description="Cliquez sur « Continuer » pour choisir votre mot de passe.">
      <form action={confirmEmailLink}>
        <input type="hidden" name="token_hash" value={tokenHash} />
        <input type="hidden" name="type" value={type} />
        <Button type="submit" className="h-11 w-full text-base">
          Continuer
        </Button>
      </form>
    </AuthCard>
  );
}
