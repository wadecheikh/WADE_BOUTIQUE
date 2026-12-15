-- Naissance (étapes C à G) : mensurations, plausibilité, signes de danger, hospitalisation.
-- REQ-SEC-002 · REQ-SEC-013 · REQ-CLI-001 · REQ-CLI-002 · REQ-CLI-003
-- Toutes les valeurs et limites ci-dessous sont FICTIVES (tests techniques).
begin;
\ir ../support/fixtures.sql
select plan(30);

create function tests.birth_sql(p uuid) returns text
language sql immutable as $$
  select format('select count(*)::text from public.save_birth_measurements(p_patient_id => %L, p_weight_g => 1450,'
    ' p_length_cm => 40, p_head_circumference_cm => 29, p_chest_circumference_cm => 27, p_temperature_celsius => 36.5,'
    ' p_apgar_1 => 7, p_apgar_5 => 8, p_apgar_10 => 9)', p)
$$;

-- -----------------------------------------------------------------------------
-- E. Mensurations de naissance
-- -----------------------------------------------------------------------------
select is(tests.value_as('medecin', tests.birth_sql(tests.uid('patient2_A'))), '4',
  'médecin : quatre mensurations de naissance enregistrées');
select is((select count(*)::int from public.measurements where patient_id = tests.uid('patient2_A') and context = 'birth'), 4,
  'une ligne par grandeur, contexte naissance');
select is((select value_normalized from public.measurements where patient_id = tests.uid('patient2_A') and context = 'birth' and kind = 'weight'),
  1450::numeric, 'poids saisi en grammes, conservé tel quel');
select is((select position::text from public.measurements where patient_id = tests.uid('patient2_A') and context = 'birth' and kind = 'length'),
  'recumbent', 'taille de naissance mesurée couchée');
select is((select normalized_unit from public.measurements where patient_id = tests.uid('patient2_A') and context = 'birth' and kind = 'chest_circumference'),
  'cm', 'périmètre thoracique en centimètres');
select is((select apgar_10 from public.birth_measurements where patient_id = tests.uid('patient2_A')), 9, 'Apgar à 10 minutes enregistré');
select is((select measured_at from public.measurements where patient_id = tests.uid('patient2_A') and context = 'birth' and kind = 'weight'),
  timestamptz '2026-02-20 00:00+00', 'mesure datée de la naissance du patient');

select is(tests.value_as('sf', format('select count(*)::text from public.save_birth_measurements(p_patient_id => %L, p_weight_g => 1460)',
  tests.uid('patient2_A'))), '1', 'sage-femme : correction du poids');
select is((select value_normalized from public.measurements where patient_id = tests.uid('patient2_A') and context = 'birth' and kind = 'weight'),
  1460::numeric, 'valeur corrigée');
select ok(exists (select 1 from public.record_versions where source_table = 'measurements' and patient_id = tests.uid('patient2_A')),
  'ancienne valeur conservée dans l''historique des versions');
select is((select count(*)::int from public.measurements where patient_id = tests.uid('patient2_A') and context = 'birth'), 4,
  'une grandeur non resaisie n''est jamais supprimée');

select is(tests.value_as(a, tests.birth_sql(tests.uid('patient1_A'))), 'error:42501', format('%s : saisie refusée', a))
from unnest(array['agent', 'lecture', 'medecin_b', 'medecin1']) a;

-- -----------------------------------------------------------------------------
-- Plausibilité : règles de l'établissement uniquement (limites fictives).
-- -----------------------------------------------------------------------------
update public.validation_rules
set warn_min = 1000, warn_max = 5000, block_min = 100, block_max = 9000, context = 'birth',
    is_active = true, validated_at = now()
where id = tests.uid('vrule_A');

select is(tests.value_as('medecin', format('select count(*)::text from public.save_birth_measurements(p_patient_id => %L, p_weight_g => 50)',
  tests.uid('patient1_A'))), 'error:WBBLK', 'hors limites bloquantes : refus');
select is(tests.value_as('medecin', format('select count(*)::text from public.save_birth_measurements(p_patient_id => %L, p_weight_g => 900)',
  tests.uid('patient1_A'))), 'error:WBWRN', 'hors limites d''alerte : confirmation exigée');
select is((select count(*)::int from public.measurements where patient_id = tests.uid('patient1_A') and context = 'birth'), 0,
  'rien n''est écrit sans confirmation');
select is(tests.value_as('medecin', format('select flagged::text from public.save_birth_measurements(p_patient_id => %L, p_weight_g => 900, p_confirm_unusual => true)',
  tests.uid('patient1_A'))), 'true', 'valeur inhabituelle confirmée : enregistrée et signalée');
select is((select f.status::text from public.data_quality_flags f join public.measurements m on m.id = f.measurement_id
           where m.patient_id = tests.uid('patient1_A') and m.context = 'birth'), 'ouvert',
  'signalement ouvert pour revue, valeur conservée');

update public.validation_rules set context = 'consultation' where id = tests.uid('vrule_A');
select is(tests.value_as('medecin', format('select count(*)::text from public.save_birth_measurements(p_patient_id => %L, p_weight_g => 50)',
  tests.uid('patient1_A'))), '1', 'une règle d''un autre contexte ne s''applique pas à la naissance');

-- -----------------------------------------------------------------------------
-- F. Signes de danger
-- -----------------------------------------------------------------------------
select is(tests.value_as('medecin', $$ select count(*)::text from public.danger_signs where facility_id is null $$), '10',
  'catalogue global (liste du cahier des charges) lisible');
select is(tests.value_as('sf', format($$ select public.record_danger_signs(%L, '2026-02-21 08:00+00', %L)::text $$,
  tests.uid('patient2_A'), jsonb_build_array(
    jsonb_build_object('sign_id', (select id from public.danger_signs where facility_id is null and code = 'cyanose'),
                       'present', true, 'severity', 'moderee', 'action_taken', 'Action fictive'),
    jsonb_build_object('sign_id', tests.uid('dsign_A'), 'present', false, 'severity', 'severe')))), '2',
  'évaluation enregistrée : un signe présent, un signe absent');
select is((select severity::text from public.patient_danger_signs where patient_id = tests.uid('patient2_A') and not is_present), null,
  'signe absent : aucune gravité conservée');
select is(tests.value_as('sf', format($$ select public.record_danger_signs(%L, '2026-02-21 08:00+00', %L)::text $$,
  tests.uid('patient2_A'), jsonb_build_array(jsonb_build_object('sign_id', tests.uid('dsign_B'), 'present', true)))), 'error:22023',
  'signe du catalogue d''un autre établissement refusé');
select is(tests.value_as('sf', format($$ select public.record_danger_signs(%L, now() + interval '1 day', %L)::text $$,
  tests.uid('patient2_A'), jsonb_build_array(jsonb_build_object('sign_id', tests.uid('dsign_A'), 'present', true)))), 'error:23514',
  'observation dans le futur refusée');

-- -----------------------------------------------------------------------------
-- D et G. Accouchement, hospitalisation
-- -----------------------------------------------------------------------------
select throws_ok($$ update public.deliveries set resuscitation_details = 'détail fictif', resuscitation_performed = false
                    where id = tests.uid('delivery_A') $$, '23514', null, 'détails de réanimation sans réanimation refusés');
select tests.set_claims('sf');
select throws_ok($$ update public.hospitalizations set clinical_diagnosis = 'diagnostic fictif' where id = tests.uid('hosp_A') $$,
  '42501', null, 'diagnostic clinique de l''hospitalisation : refusé à la sage-femme');
select tests.set_claims('medecin');
select lives_ok($$ update public.hospitalizations set clinical_diagnosis = 'diagnostic fictif' where id = tests.uid('hosp_A') $$,
  'diagnostic clinique de l''hospitalisation : saisi par le médecin');
select tests.clear_claims();
select throws_ok($$ update public.hospitalizations set discharge_mode = 'domicile' where id = tests.uid('hosp_A') $$,
  '23514', null, 'mode de sortie sans date de sortie refusé');

select * from finish();
rollback;
