import { signOut } from "@/features/auth/actions";

/** Bouton discret pour abandonner la connexion en cours (révoque la session). */
export function SignOutLink() {
  return (
    <form action={signOut}>
      <button type="submit" className="text-primary text-sm underline underline-offset-4 hover:no-underline">
        Se déconnecter
      </button>
    </form>
  );
}
