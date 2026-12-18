"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, Menu } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { APP_DESCRIPTION, APP_NAME, FACILITY_LINK } from "@/config/app";
import { BrandMark, Cloud, Footprints, Heart, Star } from "@/components/decor/pediatric-decor";
import { navItems, type NavHref } from "@/config/navigation";
import { InactivityGuard } from "@/components/auth/inactivity-guard";
import { AppFooter } from "@/components/layout/app-footer";
import { FacilityLogo } from "@/components/layout/facility-logo";
import { signOut } from "@/features/auth/actions";
import { cn } from "@/lib/utils";

function NavLinks({ hrefs, onNavigate }: { hrefs: readonly NavHref[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Navigation principale" className="flex flex-col gap-1">
      {navItems(hrefs).map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-h-11 items-center gap-3 rounded-full px-4 text-sm font-semibold transition-colors",
              "focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none",
              active
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

function Brand() {
  return (
    <Link href="/tableau-de-bord" className="flex items-center gap-3 rounded-xl">
      <BrandMark />
      <span className="grid leading-tight">
        <span className="font-heading text-base font-extrabold">{APP_NAME}</span>
        <span className="text-muted-foreground hidden text-xs font-normal min-[420px]:block lg:block">
          {APP_DESCRIPTION}
        </span>
      </span>
    </Link>
  );
}

function SignOutButton({ compact = false }: { compact?: boolean }) {
  return (
    <form action={signOut}>
      <Button
        type="submit"
        variant="ghost"
        size={compact ? "icon" : "default"}
        aria-label={compact ? "Se déconnecter" : undefined}
        className={compact ? undefined : "w-full justify-start gap-3"}
      >
        <LogOut className="size-4" aria-hidden="true" />
        {compact ? null : "Se déconnecter"}
      </Button>
    </form>
  );
}

/** Établissement : logo et nom. */
function FacilityCard() {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-white/70 p-2.5 shadow-sm">
      <FacilityLogo size={44} decorative />
      <span className="text-xs leading-snug font-semibold">{FACILITY_LINK.label}</span>
    </div>
  );
}

/** Petite scène décorative au bas du menu : nuages, étoiles, empreintes. */
function SidebarDecor() {
  return (
    <div className="pointer-events-none relative mt-auto h-28" aria-hidden="true">
      <Cloud className="absolute bottom-6 left-2 w-24 text-white" />
      <Cloud className="absolute right-4 bottom-12 w-14 text-white/80" />
      <Star className="text-sun absolute top-2 left-10 size-4" />
      <Star className="text-sun/80 absolute top-8 right-10 size-3" />
      <Heart className="text-peach absolute right-16 bottom-2 size-3.5" />
      <Footprints className="text-primary/15 absolute right-1 bottom-0 w-12 rotate-12" />
    </div>
  );
}

export type AppShellProps = {
  children: ReactNode;
  /** Liens autorisés pour les rôles de l'utilisateur (calculés côté serveur). */
  navHrefs: readonly NavHref[];
  displayName: string;
  inactivityMinutes: number;
};

export function AppShell({ children, navHrefs, displayName, inactivityMinutes }: AppShellProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className="flex min-h-dvh flex-1">
      <a
        href="#contenu"
        className="focus:bg-background sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-1/2 focus:z-50 focus:-translate-x-1/2 focus:rounded-md focus:px-3 focus:py-2 focus:shadow"
      >
        Aller au contenu
      </a>

      <aside className="from-sidebar to-secondary/60 relative hidden w-68 shrink-0 overflow-hidden border-r bg-gradient-to-b p-4 lg:flex lg:flex-col lg:gap-6 print:hidden">
        <Brand />
        <FacilityCard />
        <NavLinks hrefs={navHrefs} />
        <SidebarDecor />
        <div className="relative mt-auto flex flex-col gap-2 border-t pt-4">
          <p className="truncate px-3 text-sm font-medium" title={displayName}>
            {displayName}
          </p>
          <SignOutButton />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="bg-sidebar/90 flex h-16 items-center gap-3 border-b px-4 backdrop-blur lg:hidden print:hidden">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Ouvrir le menu">
                <Menu className="size-5" aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72 p-4">
              <SheetHeader className="p-0 pb-4">
                <SheetTitle>
                  <Brand />
                </SheetTitle>
              </SheetHeader>
              <div className="pb-4">
                <FacilityCard />
              </div>
              <NavLinks hrefs={navHrefs} onNavigate={() => setOpen(false)} />
              <div className="mt-6 border-t pt-4">
                <p className="truncate px-3 pb-2 text-sm font-medium">{displayName}</p>
                <SignOutButton />
              </div>
            </SheetContent>
          </Sheet>
          <Brand />
          <div className="ml-auto">
            <SignOutButton compact />
          </div>
        </header>

        <main id="contenu" tabIndex={-1} className="flex-1 p-4 outline-none md:p-6 lg:p-8">
          {children}
        </main>
        <AppFooter />
        <InactivityGuard timeoutMinutes={inactivityMinutes} />
      </div>
    </div>
  );
}
