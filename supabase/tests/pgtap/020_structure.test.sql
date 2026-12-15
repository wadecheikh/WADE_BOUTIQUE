-- Contrôles structurels : RLS partout, moindre privilège, fonctions sûres.
-- REQ-SEC-002 · REQ-SEC-013
begin;
\ir ../support/fixtures.sql
select plan(9);

select is(
  array(select relname::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind in ('r', 'p') and not (c.relrowsecurity and c.relforcerowsecurity) order by 1),
  array[]::text[], 'RLS activée et forcée sur toutes les tables du schéma public');

select is(
  array(select table_name::text from information_schema.role_table_grants
        where table_schema = 'public' and grantee = 'anon' order by 1),
  array[]::text[], 'anon n''a aucun privilège sur les tables');

select is(
  array(select distinct table_name::text from information_schema.role_table_grants
        where table_schema = 'public' and grantee = 'authenticated' and privilege_type in ('DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER')
        order by 1),
  array['patient_drafts']::text[], 'authenticated ne peut supprimer que ses brouillons, et jamais TRUNCATE');

select is(
  array(select p.proname::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'EXECUTE') order by 1),
  array[]::text[], 'anon ne peut exécuter aucune fonction du schéma public');

select is(
  array(select p.proname::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.prosecdef order by 1),
  array['log_access', 'record_clinical_validation']::text[],
  'seules log_access et record_clinical_validation (contrôles internes : aal2, désignation) sont security definer dans le schéma exposé');

select is(
  array(select n.nspname || '.' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname in ('public', 'private') and p.prolang = (select oid from pg_language where lanname in ('plpgsql'))
          and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
        union
        select n.nspname || '.' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname in ('public', 'private') and p.prosecdef
          and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
        order by 1),
  array[]::text[], 'toutes les fonctions fixent search_path');

select ok(not has_function_privilege('authenticated', 'private.append_audit(public.audit_action, text, text, uuid, uuid, public.audit_outcome, text, jsonb, text[])', 'EXECUTE'),
  'authenticated ne peut pas écrire directement dans le journal');

select is((select public from storage.buckets where id = 'clinical-documents'), false, 'le bucket des documents est privé');

select is(
  array(select tablename::text from pg_policies where schemaname = 'public' and cmd = 'DELETE' order by 1),
  array['patient_drafts']::text[], 'aucune politique DELETE hors brouillons');

select * from finish();
rollback;
