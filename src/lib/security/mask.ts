/**
 * Masquage des données personnelles pour l'affichage en liste et les journaux.
 * REQ-SEC-005.
 */

/** "+221 77 123 45 12" → "+221 77 *** ** 12" ; garde l'indicatif, 2 chiffres et les 2 derniers. */
export function maskPhone(phone: string | null | undefined): string {
  if (!phone) return "";
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 6) return "***";
  const tail = digits.slice(-2);
  const isSenegal = phone.trim().startsWith("+") && digits.startsWith("221");
  if (isSenegal) {
    return `+221 ${digits.slice(3, 5)} *** ** ${tail}`;
  }
  // Indicatif inconnu : on ne révèle que les deux derniers chiffres.
  return `*** *** ** ${tail}`;
}

/** "fatou.diallo@exemple.sn" → "f***@exemple.sn" */
export function maskEmail(email: string | null | undefined): string {
  if (!email) return "";
  const at = email.indexOf("@");
  if (at < 1) return "***";
  return `${email[0]}***${email.slice(at)}`;
}
