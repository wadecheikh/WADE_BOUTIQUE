-- Dossier : identité, contrôles cliniques, élévation de privilèges, sessions.
-- REQ-SEC-002 · REQ-SEC-009 · REQ-SEC-013 · REQ-SEC-014 · TST-SEC-09 · TST-SEC-10
begin;
\ir ../support/fixtures.sql
select plan(17);

-- Numéro de dossier attribué par la base.
select matches((select patient_number from public.patients where id = tests.uid('patient1_A')), '^FICTA-[0-9]{4}-[0-9]{6}$',
  'numéro de dossier au format CODE-AAAA-000000');
select isnt((select patient_number from public.patients where id = tests.uid('patient1_A')),
            (select patient_number from public.patients where id = tests.uid('patient2_A')), 'numéros distincts');
select throws_ok($$ insert into public.patients (facility_id, patient_number, last_name, sex, birth_date)
                    values (tests.uid('fac_A'), 'x', 'FICTIF', 'feminin', current_date + 10) $$,
  '23514', null, 'date de naissance future refusée');

-- Auteur imposé par la base (pas d'usurpation de created_by).
select tests.set_claims('medecin');
insert into public.feeding_history (id, patient_id, mode, valid_from, created_by)
values (tests.uid('feeding_x'), tests.uid('patient1_A'), 'allaitement_mixte', current_date, tests.uid('u_admin'));
select tests.clear_claims();
select is((select created_by from public.feeding_history where id = tests.uid('feeding_x')), tests.uid('u_medecin'),
  'created_by forcé à l''utilisateur connecté');

-- Cohérence établissement / patient.
select throws_ok($$ insert into public.consultations (patient_id, facility_id, consulted_at, consultation_type)
                    values (tests.uid('patient1_A'), tests.uid('fac_B'), now(), 'suivi') $$,
  '42501', null, 'facility_id différent de celui du patient refusé');
select throws_ok($$ update public.measurements set patient_id = tests.uid('patient2_A') where id = tests.uid('measure_A') $$,
  '42501', null, 'une mesure ne change pas de patient');

-- Diagnostic et prescription : médecin uniquement.
select tests.set_claims('sf');
select throws_ok($$ update public.consultations set diagnosis = 'diagnostic fictif' where id = tests.uid('consult_A') $$,
  '42501', null, 'la sage-femme ne peut pas saisir de diagnostic');
select lives_ok($$ update public.consultations set clinical_notes = 'note fictive' where id = tests.uid('consult_A') $$,
  'la sage-femme peut compléter la consultation');
select tests.set_claims('medecin');
select lives_ok($$ update public.consultations set diagnosis = 'diagnostic fictif' where id = tests.uid('consult_A') $$,
  'le médecin peut saisir un diagnostic');
select tests.clear_claims();

-- Mesures : valeur normalisée recalculée par la base.
select is((select value_normalized from public.measurements where id = tests.uid('measure_A')), 1234.000::numeric,
  '1,234 kg normalisé en 1234 g (valeur fournie ignorée)');

-- Élévation de privilèges.
select tests.set_claims('admin');
select throws_ok($$ insert into public.user_roles (user_id, facility_id, role) values (tests.uid('u_admin'), tests.uid('fac_A'), 'medecin') $$,
  '42501', null, 'un administrateur ne peut pas s''attribuer un rôle');
select throws_ok($$ update public.profiles set is_active = false where id = tests.uid('u_admin') $$,
  '42501', null, 'personne ne modifie l''état de son propre compte');
update public.user_roles set revoked_at = now() where id = tests.uid('r_lecture');
select throws_ok($$ update public.user_roles set revoked_at = null where id = tests.uid('r_lecture') $$,
  '42501', null, 'un rôle révoqué ne peut pas être réactivé');
select tests.clear_claims();
select is(tests.run_as('lecture', $$ select count(*) from public.patients $$), 'denied',
  'rôle révoqué : plus aucun accès');

-- Session révoquée : accès coupé immédiatement.
select is(tests.run_as('medecin', $$ select count(*) from public.measurements $$), 'allowed', 'médecin connecté : accès');
delete from auth.sessions where id = tests.uid('s2_u_medecin');
select is(tests.run_as('medecin', $$ select count(*) from public.measurements $$), 'denied',
  'session révoquée : accès refusé dès la requête suivante');

-- Compte désactivé.
update public.profiles set is_active = false where id = tests.uid('u_sf');
select is(tests.run_as('sf', $$ select count(*) from public.measurements $$), 'denied', 'compte désactivé : accès refusé');

select * from finish();
rollback;
