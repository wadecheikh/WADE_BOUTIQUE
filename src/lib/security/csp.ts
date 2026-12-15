/**
 * Construction de la Content-Security-Policy.
 * Fonction pure, testée dans tests/unit/security/csp.test.ts (REQ-SEC-003).
 */
export type CspOptions = {
  nonce: string;
  isDev: boolean;
  /** Origine Supabase autorisée pour les appels navigateur (Auth, Storage). */
  supabaseOrigin?: string;
};

export function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

export function buildCsp({ nonce, isDev, supabaseOrigin }: CspOptions): string {
  const connect = ["'self'"];
  if (supabaseOrigin) {
    connect.push(supabaseOrigin, supabaseOrigin.replace(/^https:/, "wss:"));
  }

  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(isDev ? ["'unsafe-eval'"] : [])],
    // Styles : 'unsafe-inline' requis car Radix (verrouillage du défilement) et Sonner
    // injectent des balises <style> sans nonce, et Recharts utilise des attributs style="".
    // Les scripts restent strictement contrôlés par nonce (ADR-002).
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "blob:", "data:"],
    "font-src": ["'self'"],
    "connect-src": connect,
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
    "worker-src": ["'self'"],
    "manifest-src": ["'self'"],
  };

  const parts = Object.entries(directives).map(([name, values]) => `${name} ${values.join(" ")}`);
  if (!isDev) parts.push("upgrade-insecure-requests");
  return parts.join("; ");
}
