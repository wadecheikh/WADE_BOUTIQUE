import type { NextConfig } from "next";

/**
 * Choix de sécurité (voir docs/ARCHITECTURE.md, ADR-001) :
 * - `cacheComponents` / `partialPrefetching` sont désactivés : le pré-rendu partiel
 *   est incompatible avec une Content-Security-Policy à nonce. Toutes les pages sont
 *   rendues à la demande et aucune donnée patient n'est mise en cache côté serveur.
 * - La CSP (avec nonce) est posée par `src/proxy.ts`. Les en-têtes ci-dessous
 *   s'appliquent à toutes les réponses, y compris les fichiers statiques.
 * - Actions serveur limitées à 4,5 Mo (documents joints de 4 Mo au plus) : c'est
 *   la limite des requêtes sur Vercel ; le contenu est revérifié par le serveur.
 */
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
  },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  productionBrowserSourceMaps: false,
  experimental: {
    serverActions: { bodySizeLimit: "4.5mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
