/**
 * Normalisation des numéros de téléphone au format E.164 (« +221771234567 »),
 * format exigé par la base (contrainte guardians.phone_e164).
 *
 * Règles volontairement simples et explicites :
 * - espaces, points, tirets et parenthèses sont ignorés ;
 * - « 00 » en tête équivaut à « + » ;
 * - un numéro sans indicatif de 9 chiffres reçoit l'indicatif par défaut (Sénégal, +221) ;
 * - tout le reste doit déjà commencer par « + ».
 * Aucune vérification d'existence du numéro : seule la forme est contrôlée.
 */
export const DEFAULT_COUNTRY_CODE = "221";

const E164 = /^\+[1-9][0-9]{7,14}$/;

export function normalizePhone(input: string | null | undefined, countryCode = DEFAULT_COUNTRY_CODE): string | null {
  if (input == null) return null;
  const compact = input.trim().replace(/[\s.\-()]/g, "");
  if (compact === "") return null;
  let candidate: string;
  if (compact.startsWith("+")) candidate = compact;
  else if (compact.startsWith("00")) candidate = `+${compact.slice(2)}`;
  else if (/^\d{9}$/.test(compact)) candidate = `+${countryCode}${compact}`;
  else return null;
  return E164.test(candidate) ? candidate : null;
}

/** « +221771234567 » → « +221 77 123 45 67 » (lecture), autre indicatif inchangé. */
export function formatPhone(e164: string | null | undefined): string {
  if (!e164) return "";
  const sn = /^\+221(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(e164);
  return sn ? `+221 ${sn[1]} ${sn[2]} ${sn[3]} ${sn[4]}` : e164;
}
