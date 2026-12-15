/**
 * Contrôle d'un document joint avant dépôt (fonctions pures, testées).
 * Le type est déduit du CONTENU (signature binaire), jamais du nom ni du type
 * annoncé par le navigateur ; l'empreinte SHA-256 est calculée par le serveur.
 *
 * Taille : 4 Mo au plus, sous la limite de 4,5 Mo des requêtes sur Vercel
 * (le compartiment accepterait 10 Mo ; voir RA-33).
 */
export const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;

export type DocumentMime = "application/pdf" | "image/jpeg" | "image/png";

export const DOCUMENT_MIME_LABELS: Record<DocumentMime, string> = {
  "application/pdf": "PDF",
  "image/jpeg": "JPEG",
  "image/png": "PNG",
};

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  return signature.every((b, i) => bytes[i] === b);
}

export function detectDocumentMime(bytes: Uint8Array): DocumentMime | null {
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf"; // %PDF-
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  return null;
}

export type DocumentCheck = { ok: true; mime: DocumentMime } | { ok: false; error: string };

export function checkDocument(bytes: Uint8Array): DocumentCheck {
  if (bytes.byteLength === 0) return { ok: false, error: "Le fichier est vide." };
  if (bytes.byteLength > MAX_DOCUMENT_BYTES) return { ok: false, error: "Fichier trop volumineux (4 Mo au plus)." };
  const mime = detectDocumentMime(bytes);
  if (!mime) return { ok: false, error: "Format non accepté : PDF, JPEG ou PNG uniquement." };
  return { ok: true, mime };
}

export async function sha256Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
