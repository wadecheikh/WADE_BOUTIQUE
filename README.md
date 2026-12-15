# Dossier pédiatrique

Application web de dossier médical pour le suivi des nouveau-nés et des enfants,
notamment ceux de faible poids de naissance.

> **Statut : en développement (phase 1).** Aucune donnée réelle ne doit être saisie.
> L'application ne peut être mise en production qu'après validation clinique, audit de
> sécurité indépendant, vérification juridique et approbation de l'établissement.

## Démarrage

Prérequis : Node.js 22.

```bash
npm ci
cp .env.example .env.local
npm run dev
```

L'application est servie sur http://localhost:3000.

## Commandes

| Commande                                                      | Rôle                                                          |
| ------------------------------------------------------------- | ------------------------------------------------------------- |
| `npm run dev`                                                 | Serveur de développement                                      |
| `npm run build` / `npm start`                                 | Build et serveur de production                                |
| `npm run lint` / `npm run typecheck` / `npm run format:check` | Qualité du code                                               |
| `npm test`                                                    | Tests unitaires (Vitest)                                      |
| `npm run test:e2e`                                            | Tests de bout en bout (Playwright, après `npm run build`)     |
| `npm run traceability`                                        | Régénère la matrice de traçabilité des exigences              |
| `npm run check:bundle`                                        | Vérifie l'absence de secret dans le code client (après build) |

Les tests marqués `@critique` ne sont jamais relancés automatiquement en cas d'échec.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Registre des exigences](docs/validation/exigences.yaml) et
  [matrice de traçabilité](docs/validation/matrice-tracabilite.md)
