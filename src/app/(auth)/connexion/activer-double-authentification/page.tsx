import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCard } from "@/features/auth/components/auth-card";
import { MfaEnrollPanel } from "@/features/auth/components/forms";
import { SignOutLink } from "@/features/auth/components/sign-out-link";
import { AUTH_PATHS, pathForDecision, sanitizeNextPath } from "@/lib/auth/access";
import { requireSession } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Activer la double authentification" };

export default async function MfaEnrollPage({ searchParams }: PageProps<"/connexion/activer-double-authentification">) {
  const suite = sanitizeNextPath((await searchParams).suite);
  const snapshot = await requireSession();
  if (snapshot.hasVerifiedFactor) redirect(pathForDecision({ kind: "mfa-verify" }, suite) ?? AUTH_PATHS.mfaVerify);

  return (
    <AuthCard
      title="Activer la double authentification"
      description="Obligatoire pour tout le personnel : sans elle, aucun dossier n'est accessible."
    >
      <div className="grid gap-4">
        <MfaEnrollPanel suite={suite} />
        <SignOutLink />
      </div>
    </AuthCard>
  );
}
