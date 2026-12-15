-- Import des référentiels : staging figé, publication fidèle, 6 contrôles.
-- REQ-CALC-006 · REQ-CALC-007
begin;
\ir ../support/fixtures.sql
select plan(29);

-- Lot et fichier FICTIFS (valeurs sans signification clinique).
insert into reference_staging.import_batches (id, family, set_code, set_version, name, publisher, population, reference_type,
  source_url, importer_user_id, importer_label)
values (tests.uid('batch'), 'who-0-5', 'who-0-5@test-1', 'test-1', 'Lot fictif', 'Test', 'fictive', 'standard',
  'https://www.who.int/tools/child-growth-standards/standards', tests.uid('u_fixture'), 'Importateur fictif');
insert into reference_staging.import_files (id, batch_id, original_name, extension, sha256, size_bytes, storage_path, indicator, sex,
  age_basis, age_unit, measurement_unit, min_x, max_x, row_count, report, report_sha256)
values (tests.uid('file'), tests.uid('batch'), 'fictif.csv', 'csv', repeat('1', 64), 100, 'who-0-5/test-1/fictif.csv',
  'indicateur_fictif', 'female', 'chronological_age', 'day', 'g', 0, 2, 3, '{"status": "success"}', repeat('2', 64));
insert into reference_staging.staged_values (file_id, row_number, x_value, l_value, m_value, s_value, source_row)
values (tests.uid('file'), 2, 0, 1, 10, 0.1, 'ligne 2'),
       (tests.uid('file'), 3, 1, 1, 11, 0.1, 'ligne 3'),
       (tests.uid('file'), 4, 2, 1, 12, 0.1, 'ligne 4');

select throws_ok($$ insert into reference_staging.import_batches (family, set_code, set_version, name, publisher, population, reference_type,
                    source_url, importer_user_id, importer_label)
                    values ('who-0-5', 'who-0-5@x', 'x', 'x', 'x', 'x', 'x', 'https://exemple.invalid/x', tests.uid('u_fixture'), 'x') $$,
  '23514', null, 'source limitée aux sites officiels OMS et INTERGROWTH-21st');
select throws_ok($$ update reference_staging.staged_values set m_value = 9 where file_id = tests.uid('file') $$,
  '42501', null, 'une valeur importée n''est jamais modifiée');
select throws_ok($$ insert into reference_staging.staged_values (file_id, row_number, x_value, source_row) values (tests.uid('file'), 5, 2, 'doublon') $$,
  '23505', null, 'doublon de x refusé');

-- La base revérifie le rapport et le nombre de lignes avant publication.
insert into reference_staging.import_batches (id, family, set_code, set_version, name, publisher, population, reference_type,
  source_url, importer_user_id, importer_label)
values (tests.uid('batch_ko'), 'who-0-5', 'who-0-5@test-ko', 'test-ko', 'Lot fictif KO', 'Test', 'fictive', 'standard',
        'https://www.who.int/tools/child-growth-standards/standards', tests.uid('u_fixture'), 'Importateur fictif'),
       (tests.uid('batch_nb'), 'who-0-5', 'who-0-5@test-nb', 'test-nb', 'Lot fictif NB', 'Test', 'fictive', 'standard',
        'https://www.who.int/tools/child-growth-standards/standards', tests.uid('u_fixture'), 'Importateur fictif');
insert into reference_staging.import_files (id, batch_id, original_name, extension, sha256, size_bytes, storage_path, indicator, sex,
  age_basis, age_unit, measurement_unit, min_x, max_x, row_count, report, report_sha256)
values (tests.uid('file_ko'), tests.uid('batch_ko'), 'ko.csv', 'csv', repeat('5', 64), 1, 'x', 'indicateur_fictif', 'female',
        'chronological_age', 'day', 'g', 0, 0, 1, '{"status": "failed"}', repeat('6', 64)),
       (tests.uid('file_nb'), tests.uid('batch_nb'), 'nb.csv', 'csv', repeat('7', 64), 1, 'x', 'indicateur_fictif', 'female',
        'chronological_age', 'day', 'g', 0, 1, 2, '{"status": "success"}', repeat('8', 64));
insert into reference_staging.staged_values (file_id, row_number, x_value, l_value, m_value, s_value, source_row)
values (tests.uid('file_ko'), 2, 0, 1, 10, 0.1, 'ligne 2'),
       (tests.uid('file_nb'), 2, 0, 1, 10, 0.1, 'ligne 2');
select throws_like($$ select reference_staging.publish_batch(tests.uid('batch_ko')) $$,
  '%rapport d''import n''est pas réussi%', 'publication refusée si un rapport d''import a échoué');
select throws_like($$ select reference_staging.publish_batch(tests.uid('batch_nb')) $$,
  '%nombre de lignes%', 'publication refusée si des lignes manquent par rapport au rapport');

select lives_ok($$ select reference_staging.publish_batch(tests.uid('batch')) $$, 'publication du lot');
select is((select status from reference_staging.import_batches where id = tests.uid('batch')), 'published', 'lot marqué publié');
select is((select validation_status || '/' || is_active from public.growth_reference_sets where code = 'who-0-5@test-1'), 'pending/false',
  'référentiel publié à l''état pending, inactif');
select is((select count(*)::int from public.growth_reference_values v join public.growth_reference_series r on r.id = v.series_id
           join public.growth_reference_sets s on s.id = r.reference_set_id where s.code = 'who-0-5@test-1'), 3, 'toutes les lignes copiées');
select results_eq(
  $$ select v.x_value, v.l_value, v.m_value, v.s_value from public.growth_reference_values v
     join public.growth_reference_series r on r.id = v.series_id join public.growth_reference_sets s on s.id = r.reference_set_id
     where s.code = 'who-0-5@test-1' order by v.x_value $$,
  $$ select x_value, l_value, m_value, s_value from reference_staging.staged_values where file_id = tests.uid('file') order by x_value $$,
  'valeurs copiées sans aucune modification');
select is((select sha256 from public.growth_reference_sources s join public.growth_reference_series r on r.id = s.series_id
           join public.growth_reference_sets g on g.id = r.reference_set_id where g.code = 'who-0-5@test-1'), repeat('1', 64),
  'empreinte du fichier source conservée');
select throws_ok($$ select reference_staging.publish_batch(tests.uid('batch')) $$, 'P0001', null, 'publication idempotente : un lot publié n''est pas republié');
select throws_ok($$ insert into reference_staging.import_files (batch_id, original_name, extension, sha256, size_bytes, storage_path, indicator, sex,
                    age_basis, age_unit, measurement_unit, min_x, max_x, row_count, report, report_sha256)
                    values (tests.uid('batch'), 'x.csv', 'csv', repeat('3', 64), 1, 'x', 'autre', 'male', 'a', 'day', 'g', 0, 1, 1, '{}', repeat('4', 64)) $$,
  '42501', null, 'lot publié figé');

-- Contrôles : validation impossible tant qu'un contrôle manque ou échoue.
select is(array_length(private.growth_reference_missing_gates((select id from public.growth_reference_sets where code = 'who-0-5@test-1')), 1), 6,
  '6 contrôles manquants après publication');
select throws_ok($$ insert into public.growth_reference_validations (reference_set_id, gate, outcome, evidence, decided_on, recorded_by)
                    values ((select id from public.growth_reference_sets where code = 'who-0-5@test-1'), 'license_check', 'passed',
                            'Licence sans nom ni pièce', current_date, tests.uid('u_fixture')) $$,
  '23514', null, 'décision humaine (licence) sans nom, fonction et pièce signée refusée');
select throws_ok($$ insert into public.growth_reference_validations (reference_set_id, gate, outcome, evidence, decided_on, recorded_by)
                    values ((select id from public.growth_reference_sets where code = 'who-0-5@test-1'), 'automated_tests', 'passed',
                            'Exécution fictive datée du futur', current_date + 1, tests.uid('u_fixture')) $$,
  '23514', null, 'date de décision dans le futur refusée');
select is((select count(*)::int from reference_staging.import_batches where id in (tests.uid('batch_ko'), tests.uid('batch_nb')) and status = 'staged'), 2,
  'les lots refusés restent en attente, rien n''est publié');
insert into public.growth_reference_validations (reference_set_id, gate, outcome, evidence, evidence_sha256, approver_name, approver_function, decided_on, recorded_by)
select (select id from public.growth_reference_sets where code = 'who-0-5@test-1'), g, 'passed', 'Pièce fictive ' || g, repeat('e', 64),
       'Validateur fictif', 'Fonction fictive', current_date, tests.uid('u_fixture')
from unnest(enum_range(null::public.growth_reference_gate)) g
where g <> 'clinical_validation';

-- Validation clinique : uniquement depuis le compte du pédiatre désigné.
select throws_ok($$ insert into public.growth_reference_validations (reference_set_id, gate, outcome, evidence, evidence_sha256,
                    approver_name, approver_function, decided_on, recorded_by)
                    values ((select id from public.growth_reference_sets where code = 'who-0-5@test-1'), 'clinical_validation', 'passed',
                            'Saisie directe par l''opérateur', repeat('e', 64), 'Nom saisi', 'Pédiatre', current_date, tests.uid('u_fixture')) $$,
  '42501', null, 'validation clinique saisie directement (opérateur, script) refusée');
select is(tests.value_as('medecin1',
            format('select public.record_clinical_validation(%L, ''passed'', ''Pièce fictive aal1'', repeat(''c'', 64), current_date)',
                   (select id from public.growth_reference_sets where code = 'who-0-5@test-1'))), 'error:42501',
  'validation clinique refusée sans double authentification');
select is(tests.value_as('multi',
            format('select public.record_clinical_validation(%L, ''passed'', ''Pièce fictive non désigné'', repeat(''c'', 64), current_date)',
                   (select id from public.growth_reference_sets where code = 'who-0-5@test-1'))), 'error:42501',
  'validation clinique refusée à un médecin non désigné, même en aal2');
select throws_ok($$ update public.growth_reference_sets set file_sha256 = repeat('9', 64) where code = 'who-0-5@test-1' $$,
  '42501', null, 'fiche du référentiel figée dès le premier contrôle enregistré');
insert into public.growth_reference_sets (id, code, name, publisher, version, population, reference_type, source_url, file_sha256, imported_by)
values (tests.uid('gset_sep'), 'FICTIF_SEPARATION', 'Référentiel fictif', 'Aucun', '0', 'fictive', 'test', 'https://exemple.invalid',
        repeat('b', 64), tests.uid('u_medecin'));
select throws_ok($$ select tests.clinical_validate(tests.uid('gset_sep')) $$,
  '42501', null, 'séparation des tâches : l''importateur ne valide pas');
select lives_ok($$ select tests.clinical_validate((select id from public.growth_reference_sets where code = 'who-0-5@test-1')) $$,
  'validation clinique enregistrée depuis le compte du pédiatre désigné (aal2)');
select is((select approver_name || ' / ' || approver_function from public.growth_reference_validations
           where gate = 'clinical_validation' and reference_set_id = (select id from public.growth_reference_sets where code = 'who-0-5@test-1')),
  (select display_name from public.profiles where id = tests.uid('u_medecin')) || ' / Pédiatre',
  'nom et fonction issus du profil et de la désignation, pas du client');
update public.growth_reference_validators set revoked_at = now(), revoked_reason = 'Révocation fictive (test)' where id = tests.uid('gvalidator');
select throws_ok($$ select tests.clinical_validate((select id from public.growth_reference_sets where code = 'who-0-5@test-1')) $$,
  '42501', null, 'désignation révoquée : plus aucune validation possible');
select throws_ok($$ delete from public.growth_reference_validators where id = tests.uid('gvalidator') $$,
  '42501', null, 'une désignation n''est jamais supprimée');
insert into public.growth_reference_validations (reference_set_id, gate, outcome, evidence, decided_on, recorded_by)
values ((select id from public.growth_reference_sets where code = 'who-0-5@test-1'), 'automated_tests', 'failed', 'Nouvelle exécution en échec', current_date, tests.uid('u_fixture'));
select throws_ok($$ update public.growth_reference_sets set validation_status = 'clinically_validated' where code = 'who-0-5@test-1' $$,
  '42501', null, 'le dernier résultat d''un contrôle fait foi (échec après réussite)');
insert into public.growth_reference_validations (reference_set_id, gate, outcome, evidence, decided_on, recorded_by)
values ((select id from public.growth_reference_sets where code = 'who-0-5@test-1'), 'automated_tests', 'passed', 'Nouvelle exécution réussie', current_date, tests.uid('u_fixture'));
select lives_ok($$ update public.growth_reference_sets set validation_status = 'clinically_validated', is_active = true where code = 'who-0-5@test-1' $$,
  'validation et activation possibles quand les 6 contrôles sont réussis');
select throws_ok($$ update public.growth_reference_values set m_value = 1 where series_id in (
                    select r.id from public.growth_reference_series r join public.growth_reference_sets s on s.id = r.reference_set_id where s.code = 'who-0-5@test-1') $$,
  '42501', null, 'référence validée : valeurs figées');

select * from finish();
rollback;
