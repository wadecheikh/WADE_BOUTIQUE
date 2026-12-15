import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth/session";
import { errorCode, logger } from "@/lib/security/logger";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIGNED_URL_SECONDS = 60;

function notFound() {
  return new NextResponse("Document introuvable.", { status: 404, headers: { "Cache-Control": "no-store" } });
}

/**
 * Téléchargement d'un document joint (ADR-004) : droits vérifiés sous RLS,
 * téléchargement journalisé AVANT la génération d'une URL signée de 60 secondes,
 * puis redirection. Le navigateur n'a jamais d'accès direct au stockage.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; documentId: string }> }) {
  const snapshot = await requireStaff();
  const { id, documentId } = await params;
  if (!UUID.test(id) || !UUID.test(documentId)) return notFound();
  const supabase = await createSupabaseServerClient();

  const { data: doc } = await supabase
    .from("clinical_documents")
    .select("id, patient_id, storage_path")
    .eq("id", documentId)
    .eq("patient_id", id)
    .is("archived_at", null)
    .maybeSingle();
  if (!doc) return notFound();

  const log = await supabase.rpc("log_access", {
    p_patient_id: id,
    p_action: "document_download",
    p_context: { document_id: doc.id },
  });
  if (log.error) {
    logger.error({ event: "documents.download_log_failed", userId: snapshot.userId, errorCode: errorCode(log.error) });
    return new NextResponse("Téléchargement impossible.", { status: 500, headers: { "Cache-Control": "no-store" } });
  }

  const signed = await supabase.storage
    .from("clinical-documents")
    .createSignedUrl(doc.storage_path, SIGNED_URL_SECONDS);
  if (signed.error || !signed.data) {
    logger.warn({ event: "documents.signed_url_failed", userId: snapshot.userId, errorCode: "storage" });
    return notFound();
  }
  return NextResponse.redirect(signed.data.signedUrl, { status: 303, headers: { "Cache-Control": "no-store" } });
}
