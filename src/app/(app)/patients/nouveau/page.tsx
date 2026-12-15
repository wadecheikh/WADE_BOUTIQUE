import type { Metadata } from "next";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { deleteDraft } from "@/features/patients/actions";
import {
  NewPatientWizard,
  type FacilityOption,
  type NoticeOption,
} from "@/features/patients/components/new-patient-wizard";
import { formatDate } from "@/features/patients/labels";
import { draftSchema, todayIso, type DraftPayload } from "@/features/patients/schemas";
import { identityWriterFacilityIds } from "@/lib/auth/access";
import { requireStaff } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Nouveau patient" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function NewPatientPage({ searchParams }: { searchParams: Promise<{ brouillon?: string }> }) {
  const snapshot = await requireStaff();
  const facilityIds = identityWriterFacilityIds(snapshot.roles);
  if (facilityIds.length === 0) {
    return (
      <>
        <PageHeader title="Nouveau patient" />
        <Alert>
          <AlertDescription>Votre rôle ne permet pas de créer un dossier patient.</AlertDescription>
        </Alert>
      </>
    );
  }

  const supabase = await createSupabaseServerClient();
  const [facilitiesResult, noticesResult, draftsResult] = await Promise.all([
    supabase.from("facilities").select("id, name").in("id", facilityIds).is("archived_at", null).order("name"),
    supabase
      .from("governance_documents")
      .select("id, facility_id, title, version, approved_on")
      .in("facility_id", facilityIds)
      .eq("doc_type", "notice_information")
      .eq("status", "approuve")
      .order("approved_on", { ascending: false, nullsFirst: false }),
    // Brouillons de l'utilisateur uniquement (RLS) et non expirés.
    supabase
      .from("patient_drafts")
      .select("id, facility_id, payload, updated_at")
      .gt("expires_at", new Date().toISOString())
      .order("updated_at", { ascending: false })
      .limit(20),
  ]);

  const facilities: FacilityOption[] = facilitiesResult.data ?? [];
  const notices: Record<string, NoticeOption> = {};
  for (const doc of noticesResult.data ?? []) {
    notices[doc.facility_id] ??= { id: doc.id, title: doc.title, version: doc.version };
  }
  const drafts = (draftsResult.data ?? []).map((d) => ({
    id: d.id,
    facilityId: d.facility_id,
    updatedAt: d.updated_at,
    payload: draftSchema.parse(d.payload ?? {}) as DraftPayload,
  }));

  const requested = (await searchParams).brouillon;
  const current = requested && UUID.test(requested) ? drafts.find((d) => d.id === requested) : undefined;
  const others = drafts.filter((d) => d.id !== current?.id);

  return (
    <>
      <PageHeader
        title="Nouveau patient"
        description="Identité de l'enfant, responsable principal et notice d'information."
      />
      <div className="grid gap-8">
        {others.length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Brouillons en cours</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="grid gap-2">
                {others.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center gap-3 text-sm">
                    <Link
                      href={`/patients/nouveau?brouillon=${d.id}`}
                      className="text-primary underline underline-offset-4 hover:no-underline"
                    >
                      {d.payload.values.lastName ? d.payload.values.lastName.toUpperCase() : "Sans nom"}
                      {d.payload.values.firstName ? ` ${d.payload.values.firstName}` : ""}
                    </Link>
                    <span className="text-muted-foreground">modifié le {formatDate(d.updatedAt)}</span>
                    <form action={deleteDraft}>
                      <input type="hidden" name="draftId" value={d.id} />
                      <Button type="submit" variant="ghost" size="sm" aria-label="Supprimer ce brouillon">
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    </form>
                  </li>
                ))}
              </ul>
              <p className="text-muted-foreground mt-3 text-sm">
                Les brouillons ne sont visibles que par vous et sont supprimés automatiquement après 30 jours.
              </p>
            </CardContent>
          </Card>
        ) : null}

        <NewPatientWizard
          key={current?.id ?? "nouveau"}
          facilities={facilities}
          notices={notices}
          today={todayIso()}
          draftId={current?.id}
          initialStep={current?.payload.step === "verification" ? "notice" : current?.payload.step}
          defaultValues={current ? { ...current.payload.values, facilityId: current.facilityId } : undefined}
        />
      </div>
    </>
  );
}
