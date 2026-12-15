import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCard } from "@/features/auth/components/auth-card";
import { MfaVerifyForm } from "@/features/auth/components/forms";
import { SignOutLink } from "@/features/auth/components/sign-out-link";
import { AUTH_PATHS, decideAccess, pathForDecision, sanitizeNextPath } from "@/lib/auth/access";
import { requireSession } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Double authentification" };

export default async function MfaVerifyPage({ searchParams }: PageProps<"/connexion/double-authentification">) {
  const suite = sanitizeNextPath((await searchParams).suite);
  const snapshot = await requireSession();
  if (!snapshot.hasVerifiedFactor) redirect(pathForDecision({ kind: "mfa-enroll" }, suite) ?? AUTH_PATHS.mfaEnroll);
  if (snapshot.aal === "aal2") redirect(pathForDecision(decideAccess(snapshot), suite) ?? suite);

  return (
    <AuthCard title="Double authentification" description="Une seconde vérification protège l'accès aux dossiers.">
      <div className="grid gap-4">
        <MfaVerifyForm suite={suite} />
        <p className="text-muted-foreground text-sm">
          Téléphone perdu ou changé ? Contactez l&apos;administrateur de votre établissement : il fera réinitialiser
          votre double authentification après vérification de votre identité.
        </p>
        <SignOutLink />
      </div>
    </AuthCard>
  );
}
