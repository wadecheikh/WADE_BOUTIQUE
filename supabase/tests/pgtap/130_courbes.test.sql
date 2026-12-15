-- Courbes de croissance : résultats par (mesure, indicateur), remplacement atomique (§9).
-- REQ-CALC-005 · REQ-CALC-006 · REQ-CLI-008
-- Référentiel, valeurs et z-scores FICTIFS (tests techniques, aucun usage clinique).
begin;
\ir ../support/fixtures.sql
select plan(25);

-- Enregistrement par un acteur ; renvoie l'identifiant du résultat courant.
create function tests.record_sql(indicator text, engine text default 'croissance-1.0.0', extra text default '') returns text
language sql immutable as $$
  select format('select public.record_growth_result(p_measurement_id => %L, p_indicator => %L,'
    ' p_age_type => ''chronological_age'', p_status => ''no_reference'', p_engine_version => %L%s)::text',
    tests.uid('measure_A'), indicator, engine, extra)
$$;

-- -----------------------------------------------------------------------------
-- Structure
-- -----------------------------------------------------------------------------
select is((select attnotnull from pg_attribute where attrelid = 'public.growth_results'::regclass and attname = 'indicator'), true,
  'indicateur obligatoire');
select is((select condeferrable and condeferred from pg_constraint where conname = 'growth_results_current'), true,
  'unicité du résultat courant vérifiée en fin de transaction');
select is((select prosecdef from pg_proc where oid = 'public.record_growth_result(uuid, text, text, text, text, uuid, uuid, uuid, numeric, text, numeric, numeric, text)'::regprocedure),
  false, 'record_growth_result : security invoker');

-- -----------------------------------------------------------------------------
-- Droits
-- -----------------------------------------------------------------------------
select is(tests.value_as(a, tests.record_sql('weight_for_age')), 'error:42501', format('%s : enregistrement refusé', a))
from unnest(array['agent', 'lecture', 'medecin_b', 'medecin1', 'grantee', 'admin']) a;

-- -----------------------------------------------------------------------------
-- Idempotence et remplacement
-- -----------------------------------------------------------------------------
select is(tests.value_as('medecin', tests.record_sql('weight_for_age', 'test')), tests.uid('gres_A')::text,
  'calcul identique au résultat courant : aucun nouveau résultat');
select isnt(tests.value_as('sf', tests.record_sql('weight_for_age')), tests.uid('gres_A')::text,
  'sage-femme : nouveau calcul enregistré');
select is((select count(*)::int from public.growth_results where measurement_id = tests.uid('measure_A')
           and indicator = 'weight_for_age' and superseded_by is null), 1, 'un seul résultat courant par mesure et indicateur');
select isnt((select superseded_by from public.growth_results where id = tests.uid('gres_A')), null,
  'l''ancien résultat est conservé et marqué remplacé');
select lives_ok($$ set constraints public.growth_results_current immediate $$, 'contrainte respectée après remplacement');
set constraints public.growth_results_current deferred;

select throws_ok($$ do $x$ begin
    insert into public.growth_results (measurement_id, patient_id, indicator, age_type, status, engine_version)
    values (tests.uid('measure_A'), tests.uid('patient1_A'), 'weight_for_age', 'corrected_age', 'no_reference', 'test');
    set constraints public.growth_results_current immediate;
  end $x$ $$, '23P01', null, 'deux résultats courants pour la même mesure et le même indicateur : refusé');
set constraints public.growth_results_current deferred;

select is(tests.value_as('medecin', tests.record_sql('bmi_for_age')) is not null, true,
  'indicateur distinct sur la même mesure : résultat séparé');

-- -----------------------------------------------------------------------------
-- Cohérence indicateur / mesure / série
-- -----------------------------------------------------------------------------
select is(tests.value_as('medecin', tests.record_sql('head_circumference_for_age')), 'error:42501',
  'indicateur incompatible avec la nature de la mesure');
select is(tests.value_as('medecin', tests.record_sql('Mauvais indicateur')), 'error:23514', 'format d''indicateur contrôlé');
select is(tests.value_as('medecin', tests.record_sql('weight_for_age', 'croissance-1.0.0',
  format(', p_series_id => %L', tests.uid('gseries')))), 'error:42501', 'série sans référentiel : refusée');
select is(tests.value_as('medecin', tests.record_sql('weight_for_age', 'croissance-1.0.0',
  format(', p_reference_set_id => %L, p_series_id => %L', tests.uid('gset'), tests.uid('gseries')))), 'error:42501',
  'indicateur différent de celui de la série : refusé');
select throws_ok($$ update public.growth_results set superseded_by =
    (select id from public.growth_results where measurement_id = tests.uid('measure_A') and indicator = 'bmi_for_age')
  where measurement_id = tests.uid('measure_A') and indicator = 'weight_for_age' and superseded_by is null $$,
  '42501', null, 'remplacement par un résultat d''un autre indicateur : refusé');

-- -----------------------------------------------------------------------------
-- Résultat calculé sur un référentiel validé (fictif) : référence et version figées
-- -----------------------------------------------------------------------------
insert into public.growth_reference_validations (reference_set_id, gate, outcome, evidence, evidence_sha256, approver_name, approver_function, decided_on, recorded_by)
select tests.uid('gset'), g, 'passed', 'Pièce fictive pour le test ' || g, repeat('e', 64), 'Validateur fictif', 'Fonction fictive', current_date, tests.uid('u_fixture')
from unnest(enum_range(null::public.growth_reference_gate)) g
where g <> 'clinical_validation';
select tests.clinical_validate(tests.uid('gset'));
update public.growth_reference_sets set validation_status = 'clinically_validated', is_active = true where id = tests.uid('gset');

create function tests.computed_sql(z numeric) returns text
language sql immutable as $$
  select format('select public.record_growth_result(p_measurement_id => %L, p_indicator => ''indicateur_fictif'','
    ' p_age_type => ''chronological_age'', p_status => ''computed'', p_engine_version => ''croissance-1.0.0'','
    ' p_reference_set_id => %L, p_series_id => %L, p_x_value => 0, p_x_unit => ''day'', p_z_score => %s,'
    ' p_percentile => 50, p_method => ''lms'')::text', tests.uid('measure_A'), tests.uid('gset'), tests.uid('gseries'), z)
$$;
create temp table rec as select tests.value_as('medecin', tests.computed_sql(0.5)) as first_id;
select is((select reference_code || '@' || reference_version from public.growth_results where id::text = (select first_id from rec)),
  'FICTIF_TEST@0', 'code et version du référentiel enregistrés avec le résultat');
select is(tests.value_as('medecin', tests.computed_sql(0.5)), (select first_id from rec), 'même calcul : même résultat');
select isnt(tests.value_as('medecin', tests.computed_sql(0.6)), (select first_id from rec), 'calcul différent : nouveau résultat');
select is((select count(*)::int from public.growth_results where measurement_id = tests.uid('measure_A') and indicator = 'indicateur_fictif'),
  2, 'historique conservé (aucune suppression)');

select * from finish();
rollback;
