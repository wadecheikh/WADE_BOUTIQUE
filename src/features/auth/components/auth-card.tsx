import type { ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Balloon, BrandMark, Cloud, Footprints, Heart, Star } from "@/components/decor/pediatric-decor";
import { APP_DESCRIPTION, APP_NAME } from "@/config/app";
import { AppFooter } from "@/components/layout/app-footer";
import { FacilityLogo } from "@/components/layout/facility-logo";

/** Cadre commun des pages de connexion, sur un ciel décoré. */
export function AuthCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main
      id="contenu"
      className="from-sky/70 via-background to-secondary relative flex flex-1 flex-col items-center justify-center overflow-hidden bg-gradient-to-b p-4"
    >
      <div className="pointer-events-none absolute inset-0 print:hidden" aria-hidden="true">
        <Cloud className="absolute top-10 left-[6%] w-40 text-white" />
        <Cloud className="absolute top-28 right-[8%] w-32 text-white/90" />
        <Cloud className="absolute bottom-16 left-[12%] w-28 text-white/80" />
        <Star className="text-sun absolute top-16 left-[38%] size-5" />
        <Star className="text-sun/80 absolute top-1/3 right-[22%] size-4" />
        <Star className="text-peach absolute right-[30%] bottom-1/4 size-3" />
        <Heart className="text-peach absolute top-1/2 left-[8%] size-5" />
        <Balloon className="text-peach absolute right-[6%] bottom-[18%] hidden w-10 sm:block" />
        <Balloon className="text-mint absolute right-[10%] bottom-[24%] hidden w-8 sm:block" />
        <Footprints className="text-primary/15 absolute bottom-6 left-[40%] w-20 -rotate-12" />
      </div>
      <Card className="relative w-full max-w-md shadow-lg">
        <CardHeader>
          <div className="flex items-center gap-3">
            <BrandMark className="size-11" />
            <span className="grid leading-tight">
              <span className="font-heading text-lg font-extrabold">{APP_NAME}</span>
              <span className="text-muted-foreground text-xs">{APP_DESCRIPTION}</span>
            </span>
            <FacilityLogo size={56} className="ml-auto" />
          </div>
          <CardTitle className="pt-3">
            <h1 className="text-xl">{title}</h1>
          </CardTitle>
          {description ? <CardDescription>{description}</CardDescription> : null}
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
      <AppFooter className="relative mt-6 rounded-full bg-white/70 px-5 py-2 backdrop-blur" />
    </main>
  );
}
