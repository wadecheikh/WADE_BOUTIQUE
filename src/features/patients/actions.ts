"use server";

import { redirect } from "next/navigation";
import type { FormState } from "@/features/auth/schemas";
import { createPatientSchema, draftFromFormData, searchSchema } from "@/features/patients/schemas";
import { identityWriterFacilityIds } from "@/lib/auth/access";
import { requireStaff } from "@/lib/auth/session";
import { errorCode, logger } from "@/lib/security/logger";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";

type Enums = Database["public"]["Enums"];

export type PatientSummary = {
  id: string;
  patientNumber: string;
  lastName: string;
  firstName: string | null;
  sex: Enums["patient_sex"];
  birthDate: string;
  status?: Enums["patient_status"];
  archived: boolean;
};

export type SearchState = FormState & { results?: PatientSummary[]; limitReached?: boolean };
export type CreatePatientState = FormState & { duplicates?: PatientSummary[] };
export type DraftState = FormState & { draftId?: string };

const SEARCH_LIMIT = 50;
/** Code d'erreur propre à l'application, levé par create_patient_record. */
const DUPLICATE_CODE = "WBDUP";

/**
 * Recherche dans le registre. Appelée en POST par le formulaire : le texte
 * recherché n'apparaît jamais dans une URL ni dans les journaux (REQ-SEC-010).
 * La fonction de base s'exécute avec les droits de l'utilisateur (RLS).
 */
export async function searchPatients(_prev: SearchState, formData: FormData): Promise<SearchState> {
  const snapshot = await requireStaff();
  const parsed = searchSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Recherche invalide." };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("search_patients", {
    p_query: parsed.data.query,
    p_status: parsed.data.status,
    p_include_archived: parsed.data.includeArchived,
    p_limit: SEARCH_LIMIT,
  });
  if (error) {
    logger.warn({ event: "patients.search_failed", userId: snapshot.userId, errorCode: errorCode(error) });
    return { error: "La recherche n'a pas pu aboutir. Réessayez." };
  }
  const results = data.map((row) => ({
    id: row.id,
    patientNumber: row.patient_number,
    lastName: row.last_name,
    firstName: row.first_name,
    sex: row.sex,
    birthDate: row.birth_date,
    status: row.status,
    archived: row.archived_at !== null,
  }));
  return { results, limitReached: results.length >= SEARCH_LIMIT };
}

/**
 * Création d'un dossier : patient, responsable principal et remise de la notice
 * dans une seule transaction (create_patient_record, sous RLS).
 * Un dossier proche (même date de naissance, nom voisin) bloque la création tant
 * que l'utilisateur n'a pas confirmé explicitement qu'il s'agit d'un autre enfant.
 */
export async function createPatient(_prev: CreatePatientState, formData: FormData): Promise<CreatePatientState> {
  const snapshot = await requireStaff();
  const parsed = createPatientSchema().safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Formulaire invalide." };
  const v = parsed.data;
  if (!identityWriterFacilityIds(snapshot.roles).includes(v.facilityId)) {
    return { error: "Votre rôle ne permet pas de créer un dossier dans cet établissement." };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("create_patient_record", {
    p_facility_id: v.facilityId,
    p_last_name: v.lastName,
    p_first_name: v.firstName,
    p_sex: v.sex,
    p_birth_date: v.birthDate,
    p_birth_time: v.birthTime,
    p_birth_place: v.birthPlace,
    p_guardian_relationship: v.guardianRelationship,
    p_guardian_relationship_detail: v.guardianRelationshipDetail,
    p_guardian_last_name: v.guardianLastName,
    p_guardian_first_name: v.guardianFirstName,
    p_guardian_phone: v.guardianPhone,
    p_guardian_phone_secondary: v.guardianPhoneSecondary,
    p_guardian_email: v.guardianEmail,
    p_guardian_address: v.guardianAddress,
    p_notice_document_id: v.noticeDelivered ? v.noticeDocumentId : undefined,
    p_notice_delivered_on: v.noticeDelivered ? v.noticeDeliveredOn : undefined,
    p_duplicates_acknowledged: v.duplicatesAcknowledged,
    p_draft_id: v.draftId,
  });

  if (error) {
    const code = errorCode(error);
    if (code === DUPLICATE_CODE) {
      const { data: rows } = await supabase.rpc("find_possible_duplicates", {
        p_facility_id: v.facilityId,
        p_last_name: v.lastName,
        p_first_name: v.firstName ?? "",
        p_birth_date: v.birthDate,
      });
      return {
        error:
          "Un dossier proche existe déjà dans cet établissement. Vérifiez qu'il ne s'agit pas du même enfant avant de continuer.",
        duplicates: (rows ?? []).map((row) => ({
          id: row.id,
          patientNumber: row.patient_number,
          lastName: row.last_name,
          firstName: row.first_name,
          sex: row.sex,
          birthDate: row.birth_date,
          archived: row.archived_at !== null,
        })),
      };
    }
    logger.warn({ event: "patients.create_failed", userId: snapshot.userId, errorCode: code });
    if (code === "42501") return { error: "Création refusée : vérifiez vos droits et la notice choisie." };
    if (code === "23514" || code === "22007" || code === "22008") {
      return { error: "Certaines informations sont invalides. Vérifiez la saisie." };
    }
    return { error: "Le dossier n'a pas pu être créé. Réessayez." };
  }

  const created = data[0];
  if (!created) return { error: "Le dossier n'a pas pu être créé. Réessayez." };
  logger.info({ event: "patients.created", userId: snapshot.userId, facilityId: v.facilityId });
  redirect(`/patients/${created.patient_id}`);
}

/**
 * Brouillon du parcours de création, conservé en base (jamais dans le navigateur),
 * visible par son seul auteur et supprimé automatiquement après 30 jours.
 */
export async function saveDraft(_prev: DraftState, formData: FormData): Promise<DraftState> {
  const snapshot = await requireStaff();
  const facilityId = formData.get("facilityId");
  if (typeof facilityId !== "string" || !identityWriterFacilityIds(snapshot.roles).includes(facilityId)) {
    return { error: "Choisissez d'abord l'établissement." };
  }
  const step = formData.get("step");
  const payload = draftFromFormData(formData, typeof step === "string" ? step : "identite");
  const draftId = formData.get("draftId");

  const supabase = await createSupabaseServerClient();
  if (typeof draftId === "string" && /^[0-9a-f-]{36}$/i.test(draftId)) {
    const { data, error } = await supabase
      .from("patient_drafts")
      .update({ payload })
      .eq("id", draftId)
      .select("id")
      .maybeSingle();
    if (!error && data) return { info: "Brouillon enregistré.", draftId: data.id };
    if (error)
      logger.warn({ event: "patients.draft_update_failed", userId: snapshot.userId, errorCode: errorCode(error) });
  }
  const { data, error } = await supabase
    .from("patient_drafts")
    .insert({ facility_id: facilityId, payload })
    .select("id")
    .single();
  if (error) {
    logger.warn({ event: "patients.draft_insert_failed", userId: snapshot.userId, errorCode: errorCode(error) });
    return { error: "Le brouillon n'a pas pu être enregistré." };
  }
  return { info: "Brouillon enregistré.", draftId: data.id };
}

/** Suppression d'un brouillon par son auteur (la RLS refuse tout autre brouillon). */
export async function deleteDraft(formData: FormData): Promise<void> {
  await requireStaff();
  const draftId = formData.get("draftId");
  if (typeof draftId !== "string" || !/^[0-9a-f-]{36}$/i.test(draftId)) return;
  const supabase = await createSupabaseServerClient();
  await supabase.from("patient_drafts").delete().eq("id", draftId);
  redirect("/patients/nouveau");
}
