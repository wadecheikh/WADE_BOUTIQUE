import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCard } from "@/features/auth/components/auth-card";
import { SignOutLink } from "@/features/auth/components/sign-out-link";
import { decideAccess, pathForDecision } from "@/lib/auth/access";
import { getAuthSnapshot } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Accès en attente" };

export default async function PendingAccessPage() {
  const decision = decideAccess(await getAuthSnapshot());
  if (decision.kind !== "pending") redirect(pathForDecision(decision) ?? "/tableau-de-bord");
  return (
    <AuthCard title="Accès en attente">
      <div className="grid gap-4">
        <p className="text-sm">
          Votre compte n&apos;a pas de rôle actif dans un établissement, ou il a été désactivé. Contactez
          l&apos;administrateur de votre établissement.
        </p>
        <SignOutLink />
      </div>
    </AuthCard>
  );
}
