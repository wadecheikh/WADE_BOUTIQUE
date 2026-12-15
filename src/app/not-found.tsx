import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-xl font-semibold">Page introuvable</h1>
      <p className="text-muted-foreground text-sm">Cette page n&apos;existe pas ou vous n&apos;y avez pas accès.</p>
      <Button asChild variant="outline">
        <Link href="/tableau-de-bord">Retour au tableau de bord</Link>
      </Button>
    </div>
  );
}
