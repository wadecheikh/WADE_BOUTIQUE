"use server";

import { revalidatePath } from "next/cache";
import type { ClinicalState } from "@/features/clinical/actions";
import { loadGrowthData } from "@/features/growth/data";
import { recordOf, sameAsStored } from "@/features/growth/model";
import { clinicalWriterFacilityIds } from "@/lib/auth/access";
import { requireStaff } from "@/lib/auth/session";
import { errorCode, logger } from "@/lib/security/logger";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Enregistre les calculs de croissance du dossier : chaque résultat porte la
 * règle, le référentiel, sa version et la version du moteur. Un calcul qui
 * diffère du résultat enregistré le remplace (l'ancien est conservé). Les points
 * sans référentiel applicable ne sont pas enregistrés : rien n'a été calculé.
 */
export async function recordGrowthResults(_prev: ClinicalState, formData: FormData): Promise<ClinicalState> {
  const snapshot = await requireStaff();
  const patientId = String(formData.get("patientId") ?? "");
  if (!UUID.test(patientId)) return { error: "Dossier introuvable." };
  const supabase = await createSupabaseServerClient();
  const { data: patient } = await supabase
    .from("patients")
    .select("id, facility_id, birth_date, sex")
    .eq("id", patientId)
    .maybeSingle();
  if (!patient || !clinicalWriterFacilityIds(snapshot.roles).includes(patient.facility_id)) {
    return { error: "Votre rôle ne permet pas d'enregistrer des calculs pour ce dossier." };
  }

  let recorded = 0;
  try {
    const data = await loadGrowthData(supabase, patient);
    const seen = new Set<string>();
    for (const e of data.evaluated) {
      const record = recordOf(e);
      if (!record) continue;
      const key = `${record.measurementId}/${record.indicator}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const stored = data.stored.find(
        (s) => s.measurementId === record.measurementId && s.indicator === record.indicator,
      );
      if (sameAsStored(record, stored)) continue;
      const { error } = await supabase.rpc("record_growth_result", {
        p_measurement_id: record.measurementId,
        p_indicator: record.indicator,
        p_age_type: record.ageType,
        p_status: record.status,
        p_engine_version: record.engineVersion,
        p_rule_id: record.ruleId,
        p_reference_set_id: record.referenceSetId,
        p_series_id: record.seriesId,
        p_x_value: record.xValue,
        p_x_unit: record.xUnit,
        ...(record.zScore === null ? {} : { p_z_score: record.zScore }),
        ...(record.percentile === null ? {} : { p_percentile: record.percentile }),
        ...(record.method === null ? {} : { p_method: record.method }),
      });
      if (error) throw error;
      recorded += 1;
    }
  } catch (error) {
    const code = errorCode(error);
    logger.warn({ event: "growth.record_failed", userId: snapshot.userId, errorCode: code });
    if (code === "42501") return { error: "Enregistrement refusé : droits insuffisants." };
    return { error: "Les calculs n'ont pas pu être enregistrés. Réessayez." };
  }

  logger.info({ event: "growth.results_recorded", userId: snapshot.userId, count: recorded });
  revalidatePath(`/patients/${patientId}/croissance`);
  revalidatePath(`/patients/${patientId}`);
  return {
    info:
      recorded === 0
        ? "Aucun nouveau calcul à enregistrer."
        : `${recorded} résultat${recorded > 1 ? "s" : ""} enregistré${recorded > 1 ? "s" : ""} avec la référence et sa version.`,
  };
}
