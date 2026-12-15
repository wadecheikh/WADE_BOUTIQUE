-- Suivi du faible poids de naissance et méthode kangourou (§6).
-- REQ-SEC-002 · REQ-SEC-013 · REQ-CLI-004 · REQ-CLI-005
-- Toutes les valeurs et limites ci-dessous sont FICTIVES (tests techniques).
begin;
\ir ../support/fixtures.sql
select plan(34);

-- Ouverture d'un suivi pour patient2_A (né le 2026-02-20).
create function tests.start_sql(p uuid, kind text, started date, weight numeric default null,
                                weighed timestamptz default null, confirm boolean default false) returns text
language sql immutable as $$
  select format('select (public.start_lbw_followup(%L, %L, %L, %L, %L, null, %L) is not null)::text',
    p, kind, started, weight, weighed, confirm)
$$;

-- Insertion d'un événement (renvoie le nombre de lignes insérées).
create function tests.event_sql(followup uuid, p uuid, occurred timestamptz, category text,
                                status text default null, minutes integer default null,
                                practitioner text default null) returns text
language sql immutable as $$
  select format('with i as (insert into public.lbw_followup_events (followup_id, patient_id, occurred_at, event_type,'
    ' category, kmc_status, kmc_daily_minutes, kmc_practitioner) values (%L, %L, %L, %L, %L, %L, %L, %L) returning 1)'
    ' select count(*)::text from i', followup, p, occurred, category, category, status, minutes, practitioner)
$$;

-- -----------------------------------------------------------------------------
-- Ouverture du suivi et pesée initiale
-- -----------------------------------------------------------------------------
select is(tests.value_as('medecin', tests.start_sql(tests.uid('patient2_A'), 'methode_kangourou', '2026-03-01', 1500,
  '2026-03-01 09:00+00')), 'true', 'médecin : suivi ouvert avec pesée initiale');
select is((select m.value_normalized from public.lbw_followups f join public.measurements m on m.id = f.initial_measurement_id
           where f.patient_id = tests.uid('patient2_A')), 1500::numeric, 'pesée initiale enregistrée comme mesure');
select is((select m.context::text from public.lbw_followups f join public.measurements m on m.id = f.initial_measurement_id
           where f.patient_id = tests.uid('patient2_A')), 'followup', 'mesure rattachée au contexte du suivi');
select is(tests.value_as('sf', tests.start_sql(tests.uid('patient2_A'), 'methode_kangourou', '2026-03-02')), 'error:23505',
  'un seul suivi en cours par type');
select is(tests.value_as('sf', tests.start_sql(tests.uid('patient2_A'), 'suivi_nutritionnel', '2026-03-02')), 'true',
  'sage-femme : suivi d''un autre type, sans pesée');

select is(tests.value_as(a, tests.start_sql(tests.uid('patient2_A'), 'autre', '2026-03-02')), 'error:42501',
  format('%s : ouverture refusée', a))
from unnest(array['agent', 'lecture', 'medecin_b', 'medecin1', 'grantee']) a;

select is(tests.value_as('medecin', tests.start_sql(tests.uid('patient2_A'), 'autre', '2026-02-19')), 'error:23514',
  'début avant la naissance refusé');
select is(tests.value_as('medecin', tests.start_sql(tests.uid('patient2_A'), 'autre', (current_date + 2)::date)), 'error:23514',
  'début dans le futur refusé');
select is(tests.value_as('medecin', tests.start_sql(tests.uid('patient2_A'), 'autre', '2026-03-02', null, '2026-03-02 09:00+00')),
  'error:22023', 'date de pesée sans poids refusée');
select is(tests.value_as('medecin', tests.start_sql(tests.uid('patient2_A'), 'autre', '2026-03-02', 1500, now() + interval '1 day')),
  'error:23514', 'pesée dans le futur refusée');

-- Règles de plausibilité de l'établissement (limites fictives).
update public.validation_rules
set warn_min = 1000, warn_max = 5000, block_min = 100, block_max = 9000, context = 'followup',
    is_active = true, validated_at = now()
where id = tests.uid('vrule_A');
select is(tests.value_as('medecin', tests.start_sql(tests.uid('patient2_A'), 'autre', '2026-03-02', 50, '2026-03-02 09:00+00')),
  'error:WBBLK', 'hors limites bloquantes : refus');
select is(tests.value_as('medecin', tests.start_sql(tests.uid('patient2_A'), 'autre', '2026-03-02', 900, '2026-03-02 09:00+00')),
  'error:WBWRN', 'hors limites d''alerte : confirmation exigée');
select is(tests.value_as('medecin', tests.start_sql(tests.uid('patient2_A'), 'autre', '2026-03-02', 900, '2026-03-02 09:00+00', true)),
  'true', 'valeur inhabituelle confirmée : enregistrée');
select is((select f.status::text from public.data_quality_flags f join public.lbw_followups l on l.initial_measurement_id = f.measurement_id
           where l.patient_id = tests.uid('patient2_A') and l.kind = 'autre'), 'ouvert', 'et signalée pour revue');
update public.validation_rules set context = 'birth' where id = tests.uid('vrule_A');

-- -----------------------------------------------------------------------------
-- Événements du suivi (fixture : suivi lbwf_A ouvert le 2026-01-16, patient1_A)
-- -----------------------------------------------------------------------------
select is(tests.value_as('sf', tests.event_sql(tests.uid('lbwf_A'), tests.uid('patient1_A'), '2026-01-20 10:00+00',
  'observation_kangourou', 'intermittente', 360, 'mere')), '1', 'observation kangourou enregistrée');
select is(tests.value_as('sf', tests.event_sql(tests.uid('lbwf_A'), tests.uid('patient1_A'), '2026-01-20 10:00+00',
  'observation_kangourou')), 'error:23514', 'observation kangourou sans statut refusée');
select is(tests.value_as('sf', tests.event_sql(tests.uid('lbwf_A'), tests.uid('patient1_A'), '2026-01-20 10:00+00',
  'probleme', 'continue')), 'error:23514', 'statut kangourou réservé aux observations kangourou');
select is(tests.value_as('sf', tests.event_sql(tests.uid('lbwf_A'), tests.uid('patient1_A'), '2026-01-20 10:00+00',
  'observation_kangourou', 'non_commencee', 60)), 'error:23514', 'durée impossible si la méthode n''a pas commencé');
select is(tests.value_as('sf', tests.event_sql(tests.uid('lbwf_A'), tests.uid('patient1_A'), '2026-01-20 10:00+00',
  'observation_kangourou', 'continue', 1500)), 'error:23514', 'durée quotidienne supérieure à une journée refusée');
select is(tests.value_as('sf', tests.event_sql(tests.uid('lbwf_A'), tests.uid('patient1_A'), '2026-01-15 10:00+00',
  'probleme')), 'error:23514', 'événement antérieur au début du suivi refusé');
select is(tests.value_as('sf', tests.event_sql(tests.uid('lbwf_A'), tests.uid('patient1_A'), now() + interval '1 day',
  'probleme')), 'error:23514', 'événement dans le futur refusé');
select is(tests.value_as('lecture', tests.event_sql(tests.uid('lbwf_A'), tests.uid('patient1_A'), '2026-01-21 10:00+00',
  'conseil')), 'error:42501', 'lecture seule : ajout refusé');

-- -----------------------------------------------------------------------------
-- Arrêt du suivi
-- -----------------------------------------------------------------------------
select throws_ok($$ update public.lbw_followups set ended_on = '2026-02-01' where id = tests.uid('lbwf_A') $$,
  '23514', null, 'arrêt sans motif refusé');
select throws_ok($$ update public.lbw_followups set ended_on = '2026-01-18', end_reason = 'transfert' where id = tests.uid('lbwf_A') $$,
  '23514', null, 'arrêt antérieur à un événement enregistré refusé');
select throws_ok(format($$ update public.lbw_followups set ended_on = %L, end_reason = 'transfert' where id = %L $$,
  current_date + 2, tests.uid('lbwf_A')), '23514', null, 'arrêt dans le futur refusé');
select is(tests.value_as('medecin', format($$ with u as (update public.lbw_followups set ended_on = '2026-02-01',
  end_reason = 'fin_decidee_par_equipe', end_reason_details = 'Motif fictif' where id = %L returning 1) select count(*)::text from u $$,
  tests.uid('lbwf_A'))), '1', 'arrêt avec date et motif');
select is(tests.value_as('sf', tests.event_sql(tests.uid('lbwf_A'), tests.uid('patient1_A'), '2026-02-03 10:00+00', 'conseil')),
  'error:23514', 'événement postérieur à l''arrêt refusé');
select ok(exists (select 1 from public.record_versions where source_table = 'lbw_followups' and record_id = tests.uid('lbwf_A')),
  'ancienne version du suivi conservée');
select throws_ok(format($$ update public.lbw_followups set initial_measurement_id = %L where id = %L $$,
  tests.uid('measure_A'), tests.uid('lbwf_A')), '42501', null, 'une mesure de consultation ne peut pas servir de pesée initiale');

select ok(not has_function_privilege('anon',
  'public.start_lbw_followup(uuid, public.lbw_followup_kind, date, numeric, timestamptz, text, boolean)', 'execute'),
  'fonction d''ouverture inaccessible sans connexion');

select * from finish();
rollback;
