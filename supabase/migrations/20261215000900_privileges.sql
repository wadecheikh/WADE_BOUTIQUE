-- =============================================================================
-- Migration 0900 — Privilèges (moindre privilège, en plus de la RLS).
-- Supabase accorde par défaut tous les droits sur « public » à anon et
-- authenticated : ils sont retirés puis réaccordés au strict nécessaire.
-- anon n'a accès à rien. Aucune suppression, sauf ses propres brouillons.
-- =============================================================================

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from public, anon, authenticated;

-- Lecture seule pour l'utilisateur
grant select on
  public.organizations, public.record_versions, public.appointment_events, public.audit_logs,
  public.growth_reference_sets, public.growth_reference_series, public.growth_reference_values,
  public.growth_reference_rules
to authenticated;

-- Lecture et modification, sans création
grant select, update on public.facilities, public.profiles, public.facility_settings to authenticated;

-- Lecture et création (ajout seul)
grant select, insert on public.policy_acceptances, public.patient_information_records to authenticated;

-- Lecture, création, modification
grant select, insert, update on
  public.services, public.user_roles,
  public.patients, public.guardians, public.patient_access_grants,
  public.prenatal_treatments, public.deliveries, public.birth_measurements, public.danger_signs,
  public.patient_danger_signs, public.hospitalizations, public.lbw_followups, public.lbw_followup_events,
  public.consultations, public.measurements, public.feeding_history, public.patient_outcomes,
  public.data_quality_flags, public.validation_rules, public.clinical_documents,
  public.appointments, public.growth_results,
  public.governance_documents, public.go_live_approvals, public.processing_activities, public.processors,
  public.data_subject_requests
to authenticated;

-- Brouillons : seule table avec suppression (par leur auteur).
grant select, insert, update, delete on public.patient_drafts to authenticated;

grant execute on function public.log_access(uuid, public.audit_action, text, jsonb) to authenticated;

-- Schéma private : les politiques et déclencheurs appellent ses fonctions avec
-- les droits de l'utilisateur. Les fonctions d'écriture et de vérification du
-- journal restent réservées au serveur.
revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated;
revoke execute on function private.append_audit(public.audit_action, text, text, uuid, uuid, public.audit_outcome, text, jsonb, text[]) from authenticated;
revoke execute on function private.verify_audit_chain() from authenticated;
grant usage on schema private to service_role;
grant execute on function private.verify_audit_chain() to service_role;
alter default privileges in schema private revoke all on functions from public;
