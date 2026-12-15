import "server-only";
import type { ConsultationMeasures } from "@/features/clinical/components/consultation-sections";
import type { createSupabaseServerClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export type MeasureRow = { consultation_id: string | null; kind: string; raw_value: number; position: string | null };

/** Mensurations d'une consultation, regroupées pour l'affichage et le formulaire. */
export function measuresOf(rows: MeasureRow[], consultationId: string): ConsultationMeasures {
  const mine = rows.filter((r) => r.consultation_id === consultationId);
  const get = (kind: string) => {
    const row = mine.find((r) => r.kind === kind);
    return row ? Number(row.raw_value) : null;
  };
  const height = mine.find((r) => r.kind === "height");
  return {
    weightG: get("weight"),
    lengthCm: height ? Number(height.raw_value) : get("length"),
    lengthPosition: height ? "standing" : "recumbent",
    headCircumferenceCm: get("head_circumference"),
    muacCm: get("mid_upper_arm_circumference"),
  };
}

export async function loadClinicians(supabase: Supabase, facilityId: string) {
  const { data } = await supabase.rpc("list_facility_clinicians", { p_facility_id: facilityId });
  return data ?? [];
}
