-- Double authentification configurable (migration 20261224000100, ADR-017, RA-48).
-- REQ-SEC-007
begin;
\ir ../support/fixtures.sql
select plan(12);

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

-- Réglage exigé (fixtures) : aal1 refusé.
select is(tests.value_with_aal('u_medecin', 'aal1', 'select public.is_mfa_required()::text'), 'true',
  'réglage lisible par l''application : exigée');
select is(tests.value_with_aal('u_medecin', 'aal1', 'select cardinality(private.member_facilities())::text'), '0',
  'exigée : aucun établissement en aal1');

-- Passage en mot de passe seul : journalisé.
select lives_ok($$update private.security_settings set mfa_required = false$$, 'le propriétaire peut changer le réglage');
select is((select reason from public.audit_logs where resource_type = 'security_settings' order by id desc limit 1),
  'Double authentification non exigée', 'changement journalisé');

select is(tests.value_with_aal('u_medecin', 'aal1', 'select public.is_mfa_required()::text'), 'false',
  'réglage lisible par l''application : non exigée');
select is(tests.value_with_aal('u_medecin', 'aal1', 'select cardinality(private.member_facilities())::text'), '1',
  'non exigée : le médecin accède à son établissement en aal1');
select is(tests.value_with_aal('u_admin', 'aal1', 'select cardinality(private.admin_facilities())::text'), '1',
  'non exigée : l''administrateur est reconnu en aal1');
select is(tests.value_with_aal('u_lecture', 'aal1',
  format('select count(*)::text from public.patients where facility_id = %L', tests.uid('fac_B'))), '0',
  'non exigée : toujours aucun accès à un autre établissement');
select is(tests.value_with_aal('u_norole', 'aal1', 'select cardinality(private.member_facilities())::text'), '0',
  'non exigée : un compte sans rôle n''accède à rien');

-- Les utilisateurs ne peuvent ni lire ni modifier le réglage.
select throws_ok($$select tests.value_with_aal('u_admin', 'aal2', 'update private.security_settings set mfa_required = false returning 1')$$,
  '42501', null, 'un administrateur de l''application ne peut pas modifier le réglage');
select throws_ok($$delete from private.security_settings$$, '42501', null, 'suppression du réglage interdite');

select is((select private.mfa_required()), false, 'valeur courante lue par la base');

select * from finish();
rollback;
