import { formatDate } from "@/features/patients/labels";

/** Date et heure en UTC (heure du Sénégal) : « 10/03/2026 09:00 ». */
export function formatDateTime(iso: string): string {
  const d = new Date(iso).toISOString();
  return `${formatDate(d.slice(0, 10))} ${d.slice(11, 16)}`;
}

/** 1800 → « 1 800 g ». */
export function formatGrams(value: number): string {
  return `${new Intl.NumberFormat("fr-FR").format(value)} g`;
}

/** 42.5 → « 42,5 cm ». */
export function formatCm(value: number): string {
  return `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(value)} cm`;
}
