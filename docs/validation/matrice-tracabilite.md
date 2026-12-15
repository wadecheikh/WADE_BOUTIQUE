# Matrice de traçabilité

> Fichier généré par `npm run traceability`. Ne pas modifier à la main.

| Exigence | Risque | Phase | Statut | Tests | Résultat |
|---|---|---|---|---|---|
| REQ-SEC-001 | critique | 1 | implemente | tests/unit/security/secret-boundary.test.ts | non_teste |
| REQ-SEC-002 | critique | 3 | implemente | supabase/tests/pgtap/010_rls_matrix.test.sql<br>supabase/tests/pgtap/020_structure.test.sql<br>supabase/tests/pgtap/040_dossier.test.sql<br>supabase/tests/pgtap/090_registre.test.sql<br>supabase/tests/pgtap/100_naissance.test.sql<br>supabase/tests/pgtap/110_kangourou.test.sql<br>supabase/tests/pgtap/120_consultations.test.sql<br>supabase/tests/rls/matrix.ts<br>tests/unit/auth/access.test.ts<br>tests/unit/clinical/naissance.test.ts<br>tests/unit/patients/registre.test.ts | non_teste |
| REQ-SEC-003 | eleve | 1 | implemente | tests/e2e/shell.spec.ts<br>tests/unit/security/csp.test.ts | non_teste |
| REQ-SEC-004 | eleve | 1 | implemente | tests/unit/security/logger.test.ts | non_teste |
| REQ-SEC-005 | moyen | 1 | implemente | tests/unit/security/mask.test.ts | non_teste |
| REQ-SEC-006 | moyen | 1 | implemente | tests/unit/config/env.test.ts | non_teste |
| REQ-SEC-007 | critique | 4 | implemente | supabase/tests/pgtap/080_double_authentification.test.sql<br>tests/e2e/shell.spec.ts<br>tests/unit/auth/access.test.ts | non_teste |
| REQ-SEC-008 | critique | 3 | implemente | supabase/tests/pgtap/030_audit.test.sql | non_teste |
| REQ-SEC-009 | eleve | 3 | implemente | supabase/tests/pgtap/010_rls_matrix.test.sql<br>supabase/tests/pgtap/040_dossier.test.sql | non_teste |
| REQ-SEC-010 | eleve | 5 | implemente | supabase/tests/pgtap/090_registre.test.sql<br>tests/unit/patients/registre.test.ts | non_teste |
| REQ-SEC-011 | critique | 2 | implemente | tests/unit/supabase/config.test.ts | non_teste |
| REQ-SEC-012 | eleve | 2 | implemente | tests/unit/security/secret-boundary.test.ts<br>tests/unit/supabase/config.test.ts<br>tests/unit/supabase/proxy-session.test.ts | non_teste |
| REQ-SEC-013 | critique | 3 | implemente | supabase/tests/pgtap/020_structure.test.sql<br>supabase/tests/pgtap/040_dossier.test.sql<br>supabase/tests/pgtap/100_naissance.test.sql<br>supabase/tests/pgtap/110_kangourou.test.sql<br>supabase/tests/pgtap/120_consultations.test.sql | non_teste |
| REQ-SEC-014 | critique | 3 | implemente | supabase/tests/pgtap/040_dossier.test.sql | non_teste |
| REQ-SEC-015 | eleve | 4 | implemente | tests/e2e/shell.spec.ts<br>tests/unit/auth/access.test.ts<br>tests/unit/auth/schemas.test.ts | non_teste |
| REQ-SEC-016 | eleve | 4 | implemente | tests/unit/auth/inactivity-guard.test.tsx | non_teste |
| REQ-SEC-017 | eleve | 5 | implemente | supabase/tests/pgtap/090_registre.test.sql | non_teste |
| REQ-SEC-018 | eleve | 5 | implemente | supabase/tests/pgtap/090_registre.test.sql<br>tests/unit/patients/new-patient-wizard.test.tsx<br>tests/unit/patients/registre.test.ts | non_teste |
| REQ-CLI-001 | eleve | 6 | implemente | supabase/tests/pgtap/100_naissance.test.sql<br>tests/unit/clinical/birth-sections.test.tsx<br>tests/unit/clinical/naissance.test.ts | non_teste |
| REQ-CLI-002 | eleve | 6 | implemente | supabase/tests/pgtap/100_naissance.test.sql<br>tests/unit/clinical/birth-sections.test.tsx | non_teste |
| REQ-CLI-003 | eleve | 6 | implemente | supabase/tests/pgtap/100_naissance.test.sql<br>tests/unit/clinical/birth-sections.test.tsx<br>tests/unit/clinical/naissance.test.ts | non_teste |
| REQ-CLI-004 | eleve | 6 | implemente | supabase/tests/pgtap/110_kangourou.test.sql<br>tests/unit/clinical/kangourou.test.ts<br>tests/unit/clinical/lbw-sections.test.tsx | non_teste |
| REQ-CLI-005 | moyen | 6 | implemente | supabase/tests/pgtap/110_kangourou.test.sql<br>tests/unit/clinical/kangourou.test.ts<br>tests/unit/clinical/lbw-sections.test.tsx | non_teste |
| REQ-CLI-006 | eleve | 7 | implemente | supabase/tests/pgtap/120_consultations.test.sql<br>tests/unit/clinical/consultation-sections.test.tsx<br>tests/unit/clinical/consultations.test.ts | non_teste |
| REQ-CLI-007 | eleve | 7 | implemente | supabase/tests/pgtap/120_consultations.test.sql<br>tests/unit/clinical/consultations.test.ts | non_teste |
| REQ-CALC-001 | eleve | 6 | implemente | tests/unit/clinical/naissance.test.ts | non_teste |
| REQ-CALC-002 | eleve | 7 | implemente | tests/unit/growth/engine.test.ts | non_teste |
| REQ-CALC-003 | eleve | 7 | implemente | tests/unit/growth/engine.test.ts | non_teste |
| REQ-CALC-004 | critique | 8 | implemente | tests/unit/growth/engine.test.ts | non_teste |
| REQ-CALC-005 | critique | 8 | implemente | supabase/tests/pgtap/050_croissance.test.sql<br>tests/unit/growth/engine.test.ts | non_teste |
| REQ-CALC-006 | critique | 3 | implemente | supabase/tests/pgtap/050_croissance.test.sql<br>supabase/tests/pgtap/070_import_referentiels.test.sql | non_teste |
| REQ-CALC-007 | critique | 3b | implemente | supabase/tests/pgtap/070_import_referentiels.test.sql<br>tests/unit/growth/engine.test.ts<br>tests/unit/growth/import-pipeline.test.ts | non_teste |
| REQ-CALC-008 | critique | 8 | implemente | tests/unit/growth/engine.test.ts | non_teste |
| REQ-CALC-009 | critique | 3b | implemente | tests/unit/growth/reference-cases.test.ts | non_teste |
| REQ-NOT-001 | critique | 10a | planifie | — | non_teste |
| REQ-NOT-002 | critique | 10a | planifie | — | non_teste |
| REQ-NOT-003 | eleve | 10a | planifie | — | non_teste |
| REQ-NOT-004 | critique | 10a | planifie | — | non_teste |
| REQ-JUR-001 | moyen | 5 | implemente | supabase/tests/pgtap/090_registre.test.sql<br>tests/unit/patients/new-patient-wizard.test.tsx<br>tests/unit/patients/registre.test.ts | non_teste |
| REQ-JUR-002 | eleve | 11b | planifie | supabase/tests/pgtap/060_gouvernance_rdv.test.sql | non_teste |
| REQ-JUR-010 | moyen | 1 | implemente | tests/unit/compliance/vocabulary.test.ts | non_teste |
| REQ-UX-001 | moyen | 1 | implemente | tests/e2e/shell.spec.ts | non_teste |
