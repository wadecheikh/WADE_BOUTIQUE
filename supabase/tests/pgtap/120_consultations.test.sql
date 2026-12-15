-- Consultations et visites de suivi (§7).
-- REQ-SEC-002 · REQ-SEC-013 · REQ-CLI-006 · REQ-CLI-007
-- Toutes les valeurs et limites ci-dessous sont FICTIVES (tests techniques).
begin;
\ir ../support/fixtures.sql
select plan(35);

-- Consultation de patient2_A (né le 2026-02-20). Renvoie 'ok' si un identifiant est rendu.
create function tests.consult_sql(extra text default '', weight numeric default 1800, spo2 integer default 97) returns text
language sql immutable as $$
  select format('select case when public.save_consultation(p_patient_id => %L, p_consulted_at => ''2026-03-10 09:00+00'','
    ' p_consultation_type => ''Suivi fictif'', p_weight_g => %s, p_length_cm => 42, p_head_circumference_cm => 31,'
    ' p_temperature_celsius => 36.8, p_heart_rate => 140, p_oxygen_saturation => %s%s) is not null then ''ok'' end',
    tests.uid('patient2_A'), weight, spo2, extra)
$$;

-- -----------------------------------------------------------------------------
-- Création
-- -----------------------------------------------------------------------------
select is(tests.value_as('sf', tests.consult_sql()), 'ok', 'sage-femme : consultation enregistrée');
select is((select practitioner_id from public.consultations where patient_id = tests.uid('patient2_A')), tests.uid('u_sf'),
  'professionnel : l''auteur par défaut');
select is((select count(*)::int from public.measurements m join public.consultations c on c.id = m.consultation_id
           where c.patient_id = tests.uid('patient2_A') and m.context = 'consultation'), 3,
  'trois mensurations rattachées à la consultation');
select is((select m.measured_at from public.measurements m join public.consultations c on c.id = m.consultation_id
           where c.patient_id = tests.uid('patient2_A') and m.kind = 'weight'), timestamptz '2026-03-10 09:00+00',
  'mesures datées de la consultation');
select is((select position::text from public.measurements m join public.consultations c on c.id = m.consultation_id
           where c.patient_id = tests.uid('patient2_A') and m.kind = 'length'), 'recumbent', 'longueur couchée par défaut');

select is(tests.value_as(a, tests.consult_sql()), 'error:42501', format('%s : saisie refusée', a))
from unnest(array['agent', 'lecture', 'medecin_b', 'medecin1', 'grantee']) a;

select is(tests.value_as('sf', tests.consult_sql(', p_set_physician_fields => true, p_prescription => ''Prescription fictive''')),
  'error:42501', 'prescription refusée à la sage-femme');
select is(tests.value_as('medecin', tests.consult_sql(', p_set_physician_fields => true, p_diagnosis => ''Diagnostic fictif'','
  ' p_prescription => ''Prescription fictive''')), 'ok', 'médecin : diagnostic et prescription');
select is(tests.value_as('medecin', tests.consult_sql(format(', p_practitioner_id => %L', tests.uid('u_agent')))), 'error:42501',
  'un agent de saisie ne peut pas être désigné comme professionnel');
select is(tests.value_as('sf', tests.consult_sql(format(', p_practitioner_id => %L', tests.uid('u_medecin')))), 'ok',
  'un médecin de l''établissement peut être désigné');
select is(tests.value_as('medecin', tests.consult_sql('', 1800, 101)), 'error:23514',
  'saturation au-delà de 100 % refusée');
select is(tests.value_as('medecin', tests.consult_sql(', p_next_appointment_on => ''2026-03-09''')), 'error:23514',
  'prochain rendez-vous antérieur à la consultation refusé');
select is(tests.value_as('medecin', format($$ select public.save_consultation(%L, '2026-02-19 09:00+00', 'Suivi fictif')::text $$,
  tests.uid('patient2_A'))), 'error:23514', 'consultation avant la naissance refusée');
select is(tests.value_as('medecin', format($$ select public.save_consultation(%L, now() + interval '1 day', 'Suivi fictif')::text $$,
  tests.uid('patient2_A'))), 'error:23514', 'consultation dans le futur refusée');

-- -----------------------------------------------------------------------------
-- Correction
-- -----------------------------------------------------------------------------
create temp table c1 as
  select id from public.consultations where patient_id = tests.uid('patient2_A') and prescription is not null;
grant select on c1 to authenticated;
select is(tests.value_as('sf', format($$ select case when public.save_consultation(p_patient_id => %L,
  p_consulted_at => '2026-03-10 10:00+00', p_consultation_type => 'Suivi fictif', p_consultation_id => %L,
  p_length_cm => 43, p_length_position => 'standing', p_clinical_notes => 'Examen fictif') is not null then 'ok' end $$,
  tests.uid('patient2_A'), (select id from c1))), 'ok', 'sage-femme : correction sans toucher la prescription');
select is((select prescription from public.consultations where id = (select id from c1)), 'Prescription fictive',
  'prescription du médecin conservée');
select is((select count(*)::int from public.measurements where consultation_id = (select id from c1) and kind in ('length', 'height')), 1,
  'une seule taille par consultation');
select is((select kind::text || ' ' || position::text || ' ' || raw_value from public.measurements
           where consultation_id = (select id from c1) and kind in ('length', 'height')), 'height standing 43',
  'taille corrigée et mesurée debout');
select is((select count(*)::int from public.measurements where consultation_id = (select id from c1) and kind = 'weight'), 1,
  'une grandeur non resaisie est conservée');
select is((select measured_at from public.measurements where consultation_id = (select id from c1) and kind = 'weight'),
  timestamptz '2026-03-10 10:00+00', 'mesures redatées avec la consultation');
select ok(exists (select 1 from public.record_versions where source_table = 'consultations' and record_id = (select id from c1)),
  'ancienne version conservée');

-- -----------------------------------------------------------------------------
-- Plausibilité (règle fictive, contexte consultation)
-- -----------------------------------------------------------------------------
update public.validation_rules
set warn_min = 1000, warn_max = 5000, block_min = 100, block_max = 9000, context = 'consultation',
    is_active = true, validated_at = now()
where id = tests.uid('vrule_A');
select is(tests.value_as('medecin', tests.consult_sql('', 50)), 'error:WBBLK', 'hors limites bloquantes : refus');
select is(tests.value_as('medecin', tests.consult_sql('', 900)), 'error:WBWRN', 'hors limites d''alerte : confirmation');
select is(tests.value_as('medecin', tests.consult_sql(', p_confirm_unusual => true', 900)), 'ok',
  'valeur inhabituelle confirmée : enregistrée');
select ok(exists (select 1 from public.data_quality_flags f join public.measurements m on m.id = f.measurement_id
                  where m.context = 'consultation' and m.raw_value = 900 and f.status = 'ouvert'), 'et signalée pour revue');

-- -----------------------------------------------------------------------------
-- Annulation, professionnels, documents
-- -----------------------------------------------------------------------------
select throws_ok(format($$ update public.consultations set archived_at = now() where id = %L $$, (select id from c1)),
  '23514', null, 'annulation sans motif refusée');
update public.consultations set archived_at = now(), archive_reason = 'Saisie fictive en double' where id = (select id from c1);
select is(tests.value_as('medecin', format($$ select public.save_consultation(p_patient_id => %L, p_consulted_at => '2026-03-10 10:00+00',
  p_consultation_type => 'Suivi fictif', p_consultation_id => %L)::text $$, tests.uid('patient2_A'), (select id from c1))),
  'error:42501', 'une consultation annulée ne se corrige plus');

select is(tests.value_as('lecture', format($$ select string_agg(distinct role::text, ',') from public.list_facility_clinicians(%L) $$,
  tests.uid('fac_A'))), 'medecin,sage_femme_infirmier', 'professionnels proposés : médecins et sages-femmes de l''établissement');
select is(tests.value_as('agent', format($$ select count(*)::text from public.list_facility_clinicians(%L) $$, tests.uid('fac_A'))), '0',
  'rien pour un agent de saisie');

select throws_ok(format($$ insert into public.clinical_documents (patient_id, consultation_id, mime_type, size_bytes, sha256, title)
  values (%L, %L, 'application/pdf', 10, repeat('a', 64), 'Document fictif') $$, tests.uid('patient2_A'), tests.uid('consult_A')),
  '42501', null, 'document rattaché à la consultation d''un autre patient refusé');

select ok(not has_function_privilege('anon', 'public.list_facility_clinicians(uuid)', 'execute'),
  'liste des professionnels inaccessible sans connexion');

select * from finish();
rollback;
