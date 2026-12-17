import Image from "next/image";
import logo from "../../../public/images/logo-chn-pikine.png";
import { FACILITY_LINK } from "@/config/app";
import { cn } from "@/lib/utils";

/** Logo du Centre hospitalier national de Pikine (fichier local, aucun chargement externe). */
export function FacilityLogo({
  size = 40,
  className,
  decorative = false,
}: {
  size?: number;
  className?: string;
  /** À côté du nom écrit en toutes lettres : texte alternatif vide (pas de répétition). */
  decorative?: boolean;
}) {
  return (
    <Image
      src={logo}
      alt={decorative ? "" : `Logo du ${FACILITY_LINK.label}`}
      width={size}
      height={size}
      className={cn("shrink-0 rounded-full bg-white ring-1 ring-black/5", className)}
    />
  );
}
