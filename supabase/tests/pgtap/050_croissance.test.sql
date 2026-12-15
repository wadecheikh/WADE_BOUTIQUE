-- Référentiels de croissance : immuabilité, activation, résultats figés.
-- REQ-CALC-005 · REQ-CALC-006
begin;
\ir ../support/fixtures.sql
select plan(16);

select throws_ok($$ insert into public.growth_reference_sets (code, name, publisher, version, population, reference_type, source_url, file_sha256, validation_status)
                    values ('X2', 'x', 'x', '1', 'x', 'x', 'https://exemple.invalid', repeat('c', 64), 'clinically_validated') $$,
  '42501', null, 'un référentiel est importé à l''état pending');
select throws_ok($$ insert into public.growth_reference_sets (code, name, publisher, version, population, reference_type, source_url, file_sha256)
                    values ('X3', 'x', 'x', '1', 'x', 'x', 'https://exemple.invalid', 'pas-un-hash') $$,
  '23514', null, 'empreinte sha256 obligatoire');
select throws_ok($$ update public.growth_reference_sets set is_active = true where id = tests.uid('gset') $$,
  '42501', null, 'un référentiel non validé ne peut pas être activé');
select lives_ok($$ update public.growth_reference_values set m_value = 2 where series_id = tests.uid('gseries') $$,
  'valeurs modifiables tant que le référentiel est pending');

-- Résultat calculé sur un référentiel non validé : refusé.
select throws_ok($$ insert into public.growth_results (measurement_id, patient_id, indicator, reference_set_id, series_id, age_type, z_score, method, status, engine_version)
                    values (tests.uid('measure_A'), tests.uid('patient1_A'), 'indicateur_fictif', tests.uid('gset'), tests.uid('gseries'), 'chronological_age', 0, 'lms', 'computed', 'test') $$,
  '42501', null, 'aucun z-score avec un référentiel non validé');

select throws_ok($$ update public.growth_reference_sets set validation_status = 'clinically_validated' where id = tests.uid('gset') $$,
  '42501', null, 'validation refusée tant que les 6 contrôles ne sont pas réussis');
insert into public.growth_reference_validations (reference_set_id, gate, outcome, evidence, evidence_sha256, approver_name, approver_function, decided_on, recorded_by)
select tests.uid('gset'), g, 'passed', 'Pièce fictive pour le test ' || g, repeat('e', 64), 'Validateur fictif', 'Fonction fictive', current_date, tests.uid('u_fixture')
from unnest(enum_range(null::public.growth_reference_gate)) g
where g <> 'clinical_validation';
select tests.clinical_validate(tests.uid('gset'));
update public.growth_reference_sets set validation_status = 'clinically_validated', is_active = true where id = tests.uid('gset');

select throws_ok($$ update public.growth_reference_values set m_value = 3 where series_id = tests.uid('gseries') $$,
  '42501', null, 'valeurs figées après validation');
select throws_ok($$ insert into public.growth_reference_values (series_id, x_value, m_value) values (tests.uid('gseries'), 5, 1) $$,
  '42501', null, 'aucune valeur ajoutée après validation');
select throws_ok($$ delete from public.growth_reference_values where series_id = tests.uid('gseries') $$,
  '42501', null, 'aucune valeur supprimée après validation');
select throws_ok($$ update public.growth_reference_sets set version = '1' where id = tests.uid('gset') $$,
  '42501', null, 'identité du référentiel figée');
select throws_ok($$ update public.growth_reference_sets set validation_status = 'pending' where id = tests.uid('gset') $$,
  '42501', null, 'pas de retour à pending');

-- Résultat figé : code et version copiés, jamais fournis par le client.
insert into public.growth_results (id, measurement_id, patient_id, indicator, reference_set_id, series_id, reference_code, reference_version, age_type, z_score, percentile, method, status, engine_version)
values (tests.uid('gres_new'), tests.uid('measure_A'), tests.uid('patient1_A'), 'indicateur_fictif', tests.uid('gset'), tests.uid('gseries'), 'FAUX', '99', 'chronological_age', 0.5, 69.1, 'lms', 'computed', 'test');
select results_eq($$ select reference_code, reference_version from public.growth_results where id = tests.uid('gres_new') $$,
  $$ values ('FICTIF_TEST'::text, '0'::text) $$, 'référence et version copiées depuis le référentiel');
select throws_ok($$ update public.growth_results set z_score = 1 where id = tests.uid('gres_new') $$,
  '42501', null, 'un résultat n''est jamais modifié');
insert into public.growth_results (id, measurement_id, patient_id, indicator, age_type, status, engine_version)
values (tests.uid('gres_new2'), tests.uid('measure_A'), tests.uid('patient1_A'), 'indicateur_fictif', 'corrected_age', 'out_of_range', 'test');
select lives_ok($$ update public.growth_results set superseded_by = tests.uid('gres_new2') where id = tests.uid('gres_new') $$,
  'remplacement explicite d''un résultat');

-- Règles : pas de chevauchement entre règles validées.
update public.growth_reference_rules set validation_status = 'clinically_validated', validated_by = tests.uid('u_medecin'), validated_at = now(),
  age_min = 0, age_max = 60, age_unit = 'month' where id = tests.uid('grule');
insert into public.growth_reference_rules (id, context, age_basis, age_min, age_max, age_unit, reference_set_code, reference_version)
values (tests.uid('grule2'), 'postnatal', 'chronological_age', 50, 70, 'month', 'FICTIF_TEST', '0');
select throws_ok($$ update public.growth_reference_rules set validation_status = 'clinically_validated', validated_by = tests.uid('u_medecin'), validated_at = now()
                    where id = tests.uid('grule2') $$, '42501', null, 'deux règles validées ne peuvent pas se chevaucher');
select throws_ok($$ update public.growth_reference_rules set age_max = 61 where id = tests.uid('grule') $$,
  '42501', null, 'une règle validée est figée');

select * from finish();
rollback;
