-- Double authentification exigée pour tout le personnel (migration 20261217000100).
-- REQ-SEC-007
begin;
\ir ../support/fixtures.sql
select plan(16);

-- Exécute une requête en tant que `who`, avec une session aal1 (mot de passe seul) ou aal2.
create function tests.value_with_aal(who text, aal text, stmt text) returns text
language plpgsql as $$
declare
  result text;
begin
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', tests.uid(who), 'role', 'authenticated', 'aal', aal,
    'session_id', tests.uid(case aal when 'aal1' then 's1_' else 's2_' end || who))::text, true);
  set local role authenticated;
  execute stmt into result;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return result;
end;
$$;

-- Aucun rôle n'est pris en compte en aal1.
select is(tests.value_with_aal(u, 'aal1', 'select cardinality(private.member_facilities())::text'), '0',
          format('%s en aal1 : aucun établissement', u))
from unnest(array['u_admin', 'u_medecin', 'u_sf', 'u_agent_sched', 'u_lecture', 'u_multi']) u;

select is(tests.value_with_aal('u_agent_sched', 'aal1', 'select cardinality(private.scheduling_facilities())::text'), '0',
  'gestion des rendez-vous refusée en aal1');
update public.user_roles set can_export = true where id = tests.uid('r_medecin');
select is(tests.value_with_aal('u_medecin', 'aal1', 'select cardinality(private.export_facilities())::text'), '0',
  'export refusé en aal1');
select is(tests.value_with_aal('u_medecin', 'aal2', 'select cardinality(private.export_facilities())::text'), '1',
  'export possible en aal2 avec l''autorisation');
select is(tests.value_with_aal('u_grantee', 'aal1', 'select cardinality(private.granted_patient_ids())::text'), '0',
  'accès accordé à un autre établissement ignoré en aal1');
select is(tests.value_with_aal('u_grantee', 'aal2', 'select cardinality(private.granted_patient_ids())::text'), '1',
  'accès accordé pris en compte en aal2');

-- Les mêmes comptes en aal2 retrouvent leurs accès.
select is(tests.value_with_aal('u_sf', 'aal2', 'select cardinality(private.member_facilities())::text'), '1',
  'soignant en aal2 : son établissement');
select is(tests.value_with_aal('u_medecin', 'aal1', 'select count(*)::text from public.patients'), '0',
  'aucun patient visible en aal1');

-- Pour activer ou vérifier le second facteur, l'application lit en aal1 le profil et les rôles du compte.
select is(tests.value_with_aal('u_medecin', 'aal1', format('select count(*)::text from public.profiles where id = %L', tests.uid('u_medecin'))), '1',
  'son propre profil reste lisible en aal1');
select is(tests.value_with_aal('u_medecin', 'aal1', format('select count(*)::text from public.user_roles where user_id = %L', tests.uid('u_medecin'))), '1',
  'ses propres rôles restent lisibles en aal1');
select is(tests.value_with_aal('u_medecin', 'aal1', format('select count(*)::text from public.profiles where id = %L', tests.uid('u_sf'))), '0',
  'le profil d''un collègue n''est pas lisible en aal1');

select * from finish();
rollback;
