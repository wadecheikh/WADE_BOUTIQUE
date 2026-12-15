/** Mention obligatoire de la source et de la version sur chaque graphique et export. */
export interface ReferenceIdentity {
  code: string;
  name: string;
  publisher: string;
  version: string;
  validationStatus: string;
}

export function formatReferenceAttribution(ref: ReferenceIdentity): string {
  for (const key of ["code", "name", "publisher", "version"] as const) {
    if (!ref[key]?.trim()) throw new Error(`Attribution impossible : « ${key} » manquant.`);
  }
  const status = ref.validationStatus === "clinically_validated" ? "" : " — NON VALIDÉ, usage interdit";
  return `Référence : ${ref.name} (${ref.publisher}), version ${ref.version} [${ref.code}]${status}`;
}

export const CLINICAL_DISCLAIMER =
  "Aide au suivi clinique : ces courbes ne posent aucun diagnostic et doivent être interprétées par un professionnel de santé.";
