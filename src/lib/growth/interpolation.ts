/**
 * Référentiels publiés sous forme de lignes (z ou centiles) sans paramètres LMS.
 * Interpolation linéaire ENTRE deux lignes publiées à la même abscisse ; jamais
 * d'extrapolation au-delà des lignes extrêmes (résultat borné et signalé).
 * L'écart avec la méthode officielle (équations INTERGROWTH-21st) n'est accepté
 * qu'après le contrôle official_tool_comparison.
 */
import { normalQuantile } from "./normal";

export interface ReferenceLine {
  /** z-score de la ligne (les centiles sont convertis par Φ⁻¹). */
  z: number;
  value: number;
}

export type LineResult =
  { kind: "within"; z: number } | { kind: "below"; boundZ: number } | { kind: "above"; boundZ: number };

export function linesFromCentiles(centiles: { centile: number; value: number }[]): ReferenceLine[] {
  return centiles.map(({ centile, value }) => ({ z: normalQuantile(centile / 100), value }));
}

export function zFromLines(y: number, lines: ReferenceLine[]): LineResult {
  if (lines.length < 2) throw new RangeError("Au moins deux lignes de référence sont nécessaires.");
  const sorted = [...lines].sort((a, b) => a.z - b.z);
  for (let i = 1; i < sorted.length; i += 1) {
    if (!(sorted[i]!.value > sorted[i - 1]!.value)) throw new RangeError("Lignes de référence non croissantes.");
  }
  const first = sorted[0]!;
  const last = sorted[sorted.length - 1]!;
  if (y < first.value) return { kind: "below", boundZ: first.z };
  if (y > last.value) return { kind: "above", boundZ: last.z };
  for (let i = 1; i < sorted.length; i += 1) {
    const a = sorted[i - 1]!;
    const b = sorted[i]!;
    if (y <= b.value) return { kind: "within", z: a.z + ((y - a.value) * (b.z - a.z)) / (b.value - a.value) };
  }
  return { kind: "within", z: last.z };
}
