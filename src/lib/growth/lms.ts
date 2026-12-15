/**
 * Méthode LMS (Cole). Les paramètres L, M, S viennent EXCLUSIVEMENT d'un
 * référentiel officiel importé ; ce module ne contient aucune valeur de référence.
 *
 * Option « restricted » : application restreinte de la LMS décrite par l'OMS pour
 * les indicateurs fondés sur le poids — au-delà de ±3, la distance entre les
 * lignes ±2 et ±3 est prolongée linéairement. À confirmer par comparaison avec
 * WHO Anthro / AnthroPlus (contrôle official_tool_comparison).
 */

export interface Lms {
  l: number;
  m: number;
  s: number;
}

function assertLms({ l, m, s }: Lms): void {
  if (![l, m, s].every(Number.isFinite) || m <= 0 || s <= 0) {
    throw new RangeError("Paramètres LMS invalides.");
  }
}

/** Valeur de la mesure correspondant au z-score z (courbe LMS non restreinte). */
function rawValue({ l, m, s }: Lms, z: number): number {
  if (l === 0) return m * Math.exp(s * z);
  const base = 1 + l * s * z;
  if (base <= 0) return Number.NaN;
  return m * base ** (1 / l);
}

function rawZ({ l, m, s }: Lms, y: number): number {
  if (l === 0) return Math.log(y / m) / s;
  return ((y / m) ** l - 1) / (l * s);
}

export function zFromLms(y: number, lms: Lms, options: { restricted: boolean }): number {
  assertLms(lms);
  if (!Number.isFinite(y) || y <= 0) throw new RangeError("La mesure doit être un nombre strictement positif.");
  const z = rawZ(lms, y);
  if (!options.restricted || Math.abs(z) <= 3) return z;
  if (z > 3) {
    const sd3 = rawValue(lms, 3);
    const sd23 = sd3 - rawValue(lms, 2);
    return 3 + (y - sd3) / sd23;
  }
  const sd3neg = rawValue(lms, -3);
  const sd23neg = rawValue(lms, -2) - sd3neg;
  return -3 + (y - sd3neg) / sd23neg;
}

/** Mesure correspondant à un z-score cible (tracé des lignes de courbe). */
export function valueFromLms(z: number, lms: Lms, options: { restricted: boolean }): number {
  assertLms(lms);
  if (!Number.isFinite(z)) throw new RangeError("z-score invalide.");
  if (!options.restricted || Math.abs(z) <= 3) return rawValue(lms, z);
  if (z > 3) {
    const sd3 = rawValue(lms, 3);
    return sd3 + (z - 3) * (sd3 - rawValue(lms, 2));
  }
  const sd3neg = rawValue(lms, -3);
  return sd3neg + (z + 3) * (rawValue(lms, -2) - sd3neg);
}
