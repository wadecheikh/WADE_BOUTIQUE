# Matrice RLS

> Document **généré** par `npm run rls:matrix` depuis `supabase/tests/rls/matrix.ts`. Ne pas modifier à la main.
> Chaque case est vérifiée par un test pgTAP (`supabase/tests/pgtap/010_rls_matrix.test.sql`).
> Cette matrice décrit le comportement attendu et testé ; elle ne vaut pas validation par l'auditeur de sécurité.

## Acteurs testés

| Code | Acteur |
|---|---|
| `anon` | Visiteur non connecté (clé publique seule) |
| `norole` | Compte actif sans aucun rôle |
| `admin1` | Administrateur de A sans MFA (aal1) |
| `admin` | Administrateur de A avec MFA (aal2) |
| `medecin` | Médecin de A |
| `sf` | Sage-femme / infirmier de A (sans can_schedule) |
| `agent` | Agent de saisie de A (sans can_schedule) |
| `agent_sched` | Agent de saisie de A avec can_schedule |
| `lecture` | Lecture seule de A |
| `multi` | Administrateur (aal2) et médecin de A |
| `grantee` | Médecin de C avec accès accordé valide au patient de A |
| `grantee_exp` | Médecin de C avec accès accordé expiré |
| `revoked` | Médecin de A dont la session a été révoquée |

Règles transversales :

- toute ligne d'un **autre établissement** (portée B) est refusée à tous les acteurs, pour les quatre opérations ;
- le rôle administrateur n'est pris en compte qu'avec une session **MFA (aal2)** ;
- une session **révoquée** n'a plus accès à rien, immédiatement ;
- aucune **suppression** n'est permise, sauf ses propres brouillons ;
- le visiteur non connecté (`anon`) n'a aucun privilège sur aucune table.

## Accès sur une ligne de son établissement

### Socle

| Table | Lecture | Création | Modification | Suppression | Remarque |
|---|---|---|---|---|---|
| `organizations` | `admin` `medecin` `sf` `agent` `agent_sched` `lecture` `multi` | — | — | — |  |
| `facilities` | `admin` `medecin` `sf` `agent` `agent_sched` `lecture` `multi` | — | `admin` `multi` | — |  |
| `services` | `admin` `medecin` `sf` `agent` `agent_sched` `lecture` `multi` | `admin` `multi` | `admin` `multi` | — |  |
| `facility_settings` | `admin` `medecin` `sf` `agent` `agent_sched` `lecture` `multi` | — | `admin` `multi` | — | Créés avec l'établissement (clé service_role). |
| `profiles` | `admin` `medecin` `sf` `agent` `agent_sched` `lecture` `multi` | — | `admin` `multi` | — | Chacun voit aussi son propre profil ; création par invitation (service_role). |
| `user_roles` | `admin` `multi` | `admin` `multi` | `admin` `multi` | — | Chacun voit aussi ses propres rôles ; personne ne modifie les siens. |

### Identité

| Table | Lecture | Création | Modification | Suppression | Remarque |
|---|---|---|---|---|---|
| `patients` | `admin` `medecin` `sf` `agent` `agent_sched` `lecture` `multi` `grantee` | `admin` `medecin` `sf` `agent` `agent_sched` `multi` | `admin` `medecin` `sf` `agent` `agent_sched` `multi` | — |  |
| `guardians` | `admin` `medecin` `sf` `agent` `agent_sched` `lecture` `multi` `grantee` | `admin` `medecin` `sf` `agent` `agent_sched` `multi` | `admin` `medecin` `sf` `agent` `agent_sched` `multi` | — |  |
| `patient_access_grants` | `admin` `multi` `grantee` | `admin` `multi` | `admin` `multi` | — | Le bénéficiaire voit ses propres accès. |
| `patient_drafts` | — | `admin` `medecin` `sf` `agent` `agent_sched` `multi` | — | — | Visible et supprimable par son seul auteur (la ligne témoin appartient à un tiers). |
| `patient_information_records` | `admin` `medecin` `sf` `agent` `agent_sched` `lecture` `multi` `grantee` | `admin` `medecin` `sf` `agent` `agent_sched` `multi` | — | — | Ajout seul. |

### Données médicales

| Table | Lecture | Création | Modification | Suppression | Remarque |
|---|---|---|---|---|---|
| `prenatal_treatments` | `medecin` `sf` `lecture` `multi` `grantee` | `medecin` `sf` `multi` | `medecin` `sf` `multi` | — |  |
| `deliveries` | `medecin` `sf` `lecture` `multi` `grantee` | `medecin` `sf` `multi` | `medecin` `sf` `multi` | — |  |
| `birth_measurements` | `medecin` `sf` `lecture` `multi` `grantee` | `medecin` `sf` `multi` | `medecin` `sf` `multi` | — |  |
| `patient_danger_signs` | `medecin` `sf` `lecture` `multi` `grantee` | `medecin` `sf` `multi` | `medecin` `sf` `multi` | — |  |
| `hospitalizations` | `medecin` `sf` `lecture` `multi` `grantee` | `medecin` `sf` `multi` | `medecin` `sf` `multi` | — |  |
| `lbw_followups` | `medecin` `sf` `lecture` `multi` `grantee` | `medecin` `sf` `multi` | `medecin` `sf` `multi` | — |  |
| `lbw_followup_events` | `medecin` `sf` `lecture` `multi` `grantee` | `medecin` `sf` `multi` | `medecin` `sf` `multi` | — |  |
| `consultations` | `medecin` `sf` `lecture` `multi` `grantee` | `medecin` `sf` `multi` | `medecin` `sf` `multi` | — | Diagnostic et prescription : médecin uniquement (déclencheur). |
| `measurements` | `medecin` `sf` `lecture` `multi` `grantee` | `medecin` `sf` `multi` | `medecin` `sf` `multi` | — |  |
| `feeding_history` | `medecin` `sf` `lecture` `multi` `grantee` | `medecin` `sf` `multi` | `medecin` `sf` `multi` | — |  |
| `patient_outcomes` | `medecin` `sf` `lecture` `multi` `grantee` | `medecin` `sf` `multi` | `medecin` `sf` `multi` | — |  |
| `data_quality_flags` | `medecin` `sf` `lecture` `multi` `grantee` | `medecin` `sf` `multi` | `medecin` `sf` `multi` | — |  |
| `clinical_documents` | `medecin` `sf` `lecture` `multi` `grantee` | `medecin` `sf` `multi` | `medecin` `sf` `multi` | — |  |
| `growth_results` | `medecin` `sf` `lecture` `multi` `grantee` | `medecin` `sf` `multi` | — | — | Résultat figé : seul son remplacement (superseded_by) est permis. |
| `record_versions` | `medecin` `sf` `lecture` `multi` `grantee` | — | — | — | Écrit uniquement par déclencheur ; ajout seul. |

### Paramétrage

| Table | Lecture | Création | Modification | Suppression | Remarque |
|---|---|---|---|---|---|
| `danger_signs` | `admin` `medecin` `sf` `agent` `agent_sched` `lecture` `multi` | `admin` `multi` | `admin` `multi` | — |  |
| `validation_rules` | `admin` `medecin` `sf` `agent` `agent_sched` `lecture` `multi` | `admin` `multi` | `admin` `multi` | — |  |

### Rendez-vous

| Table | Lecture | Création | Modification | Suppression | Remarque |
|---|---|---|---|---|---|
| `appointments` | `medecin` `sf` `lecture` `multi` `agent_sched` | `medecin` `multi` `agent_sched` | `medecin` `multi` `agent_sched` | — |  |
| `appointment_events` | `medecin` `sf` `lecture` `multi` `agent_sched` | — | — | — |  |

### Référentiels de croissance

| Table | Lecture | Création | Modification | Suppression | Remarque |
|---|---|---|---|---|---|
| `growth_reference_sets` | `norole` `admin1` `admin` `medecin` `sf` `agent` `agent_sched` `lecture` `multi` `grantee` `grantee_exp` | — | — | — | Données globales.  |
| `growth_reference_series` | `norole` `admin1` `admin` `medecin` `sf` `agent` `agent_sched` `lecture` `multi` `grantee` `grantee_exp` | — | — | — | Données globales.  |
| `growth_reference_values` | `norole` `admin1` `admin` `medecin` `sf` `agent` `agent_sched` `lecture` `multi` `grantee` `grantee_exp` | — | — | — | Données globales.  |
| `growth_reference_sources` | `norole` `admin1` `admin` `medecin` `sf` `agent` `agent_sched` `lecture` `multi` `grantee` `grantee_exp` | — | — | — | Données globales. Fichier officiel d'origine et empreinte ; ajout seul. |
| `growth_reference_validators` | `norole` `admin1` `admin` `medecin` `sf` `agent` `agent_sched` `lecture` `multi` `grantee` `grantee_exp` | — | — | — | Données globales. Pédiatres / néonatologistes désignés ; écrits par l'administration technique, révocation seule. |
| `growth_reference_validations` | `norole` `admin1` `admin` `medecin` `sf` `agent` `agent_sched` `lecture` `multi` `grantee` `grantee_exp` | — | — | — | Données globales. Les 6 contrôles ; ajout seul. La validation clinique passe par record_clinical_validation (compte du pédiatre désigné). |
| `growth_reference_rules` | `norole` `admin1` `admin` `medecin` `sf` `agent` `agent_sched` `lecture` `multi` `grantee` `grantee_exp` | — | — | — | Données globales.  |

### Audit

| Table | Lecture | Création | Modification | Suppression | Remarque |
|---|---|---|---|---|---|
| `audit_logs` | `admin` `multi` `medecin` `sf` `lecture` `multi` `grantee` | — | — | — | Ajout seul, y compris pour le propriétaire ; écrit par déclencheur ou log_access(). |

### Gouvernance

| Table | Lecture | Création | Modification | Suppression | Remarque |
|---|---|---|---|---|---|
| `governance_documents` | `admin` `multi` | `admin` `multi` | `admin` `multi` | — |  |
| `go_live_approvals` | `admin` `multi` | `admin` `multi` | — | — | Validation figée : seul son remplacement est permis. |
| `processing_activities` | `admin` `multi` | `admin` `multi` | `admin` `multi` | — |  |
| `processors` | `admin` `multi` | `admin` `multi` | `admin` `multi` | — |  |
| `data_subject_requests` | `admin` `multi` | `admin` `multi` | `admin` `multi` | — |  |
| `policy_acceptances` | `admin` `multi` | `admin` `medecin` `sf` `agent` `agent_sched` `lecture` `multi` | — | — | Chacun accepte pour lui-même et voit ses acceptations ; ajout seul. |
