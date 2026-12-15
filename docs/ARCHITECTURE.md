# Architecture — Dossier pédiatrique

Version 0.1 (phase 1). Ce document résume l'architecture validée ; le détail (schéma
relationnel, RLS, notifications, gouvernance) est versionné au fil des phases.

## Pile technique

| Couche        | Choix                                                                        |
| ------------- | ---------------------------------------------------------------------------- |
| Application   | Next.js 16 (App Router), React 19, TypeScript strict                         |
| Interface     | Tailwind CSS 4, shadcn/ui (Radix), lucide-react                              |
| Formulaires   | React Hook Form + Zod (mêmes schémas côté client et serveur)                 |
| Données       | Supabase : Postgres + RLS, Auth, Storage (phases 2-3)                        |
| Hébergement   | Vercel ; tâches planifiées toutes les 15 min (plan Pro, ou pg_cron en repli) |
| Notifications | Interface `NotificationProvider` ; SMS Orange en principal (phase 10)        |
| Graphiques    | Recharts (phase 8)                                                           |
| Tests         | Vitest, fast-check, Playwright, pgTAP (phase 3)                              |

## Principes

1. **La RLS est la barrière d'accès.** Toute lecture ou écriture utilisateur passe par un
   client Supabase authentifié. La clé `service_role` est réservée aux tâches système
   dans des modules `server-only`.
2. **Séparation administratif / médical** : identité et coordonnées d'un côté, données
   cliniques dans des tables distinctes.
3. **Aucune suppression physique** d'un dossier médical : archivage.
4. **Logique clinique pure et testée** (`src/lib/domain/`), comparée aux outils officiels.
5. **Aucune donnée personnelle dans les URL ni dans les journaux techniques.**

## Arborescence

```
src/
├── app/            # routes : (auth)/connexion, (app)/tableau-de-bord, patients, rendez-vous, …
├── components/     # ui/ (shadcn), layout/, feedback/, forms/, charts/
├── config/         # nom de l'application, navigation
├── features/       # un dossier par module métier (à partir de la phase 5)
├── lib/            # env, security/ (csp, logger, masquage), domain/, supabase/, notifications/
└── proxy.ts        # CSP à nonce par requête (anciennement « middleware »)
tests/              # unit/ (Vitest), e2e/ (Playwright)
scripts/            # traçabilité, analyse du bundle client
docs/               # architecture, validation, juridique (projets)
supabase/           # migrations, seed fictif, tests pgTAP (phase 3)
```

## Décisions d'architecture

### ADR-001 — Rendu à la demande, sans Cache Components

Next.js 16 propose le pré-rendu partiel (`cacheComponents`). Sa documentation indique
qu'il est **incompatible avec une CSP à nonce**. Pour une application de données de
santé, la CSP stricte est prioritaire : `cacheComponents` est désactivé et toutes les
pages sont rendues à la demande (`await connection()` dans le layout racine). Aucune
donnée patient n'est mise en cache côté serveur ; les réponses portent
`Cache-Control: private, no-store`.

À réévaluer lors de la prochaine version majeure de Next.js, qui doit rendre ces
options obligatoires.

### ADR-002 — CSP : scripts par nonce, styles en ligne autorisés

- `script-src 'self' 'nonce-…' 'strict-dynamic'` : aucun script en ligne non signé.
- `style-src 'self' 'unsafe-inline'` : nécessaire car Radix (verrouillage du défilement)
  et Sonner injectent des balises `<style>` sans nonce, et Recharts utilise des
  attributs `style`. Le risque résiduel (injection CSS) est faible comparé aux scripts.
- `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`.

### ADR-003 — Application non indexable

`X-Robots-Tag: noindex`, métadonnées `robots` et `robots.txt` interdisent l'indexation.

## Environnements

|               | Développement      | Préproduction                    | Production        |
| ------------- | ------------------ | -------------------------------- | ----------------- |
| Branche       | `feat/*`           | `preprod`                        | `main` (protégée) |
| Supabase      | projet dev         | projet preprod                   | projet prod       |
| Données       | fictives           | fictives                         | réelles           |
| Notifications | fournisseur simulé | numéros de test en liste blanche | réelles           |

Les connecteurs de l'assistant de développement ne sont jamais reliés à la production.
