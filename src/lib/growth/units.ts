/** Conversions d'unités : facteurs exacts, aucune valeur de référence. */
export type MassUnit = "g" | "kg";
export type LengthUnit = "mm" | "cm";

export function toKilograms(value: number, unit: MassUnit): number {
  if (!Number.isFinite(value)) throw new RangeError("Masse invalide.");
  return unit === "kg" ? value : value / 1000;
}

export function toCentimetres(value: number, unit: LengthUnit): number {
  if (!Number.isFinite(value)) throw new RangeError("Longueur invalide.");
  return unit === "cm" ? value : value / 10;
}

export function toReferenceUnit(value: number, from: string, to: string): number {
  if (from === to) return value;
  if (to === "kg" && (from === "g" || from === "kg")) return toKilograms(value, from);
  if (to === "cm" && (from === "mm" || from === "cm")) return toCentimetres(value, from);
  throw new RangeError(`Conversion non prise en charge : ${from} → ${to}.`);
}

/** IMC (kg/m²) à partir du poids en kg et de la taille en cm. */
export function bodyMassIndex(weightKg: number, heightCm: number): number {
  if (!(weightKg > 0 && heightCm > 0)) throw new RangeError("Poids et taille doivent être positifs.");
  const m = heightCm / 100;
  return weightKg / (m * m);
}
