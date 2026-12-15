import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InviteMemberForm } from "@/features/members/components/invite-member-form";
import { adminFacilityIds } from "@/lib/auth/access";
import { requireAdmin } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Administration" };

export default async function AdministrationPage() {
  const snapshot = await requireAdmin();
  const supabase = await createSupabaseServerClient();
  const { data: facilities } = await supabase
    .from("facilities")
    .select("id, name")
    .in("id", adminFacilityIds(snapshot.roles))
    .is("archived_at", null)
    .order("name");

  return (
    <>
      <PageHeader
        title="Administration"
        description="Établissements, utilisateurs, paramètres, référentiels, notifications, gouvernance et audit."
      />
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Inviter un membre du personnel</h2>
          </CardTitle>
          <CardDescription>
            Les comptes ne se créent que sur invitation : il n&apos;existe pas d&apos;inscription libre.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <InviteMemberForm facilities={facilities ?? []} />
        </CardContent>
      </Card>
    </>
  );
}
