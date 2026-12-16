-- Module rendez-vous : planification, conflits, statuts, report, historique,
-- consentement au rappel.
-- REQ-RDV-001 · REQ-RDV-002 · REQ-RDV-003 · REQ-RDV-004 · REQ-RDV-005
begin;
\ir ../support/fixtures.sql
select plan(37);

create temporary table t (k text primary key, v text);

-- Les instructions exécutées sous l'identité d'un acteur ne peuvent pas appeler
-- le schéma tests : identifiants et résultats intermédiaires y sont remplacés
-- par des littéraux.
create function pg_temp.q(stmt text) returns text language plpgsql as $f$
declare
  m text[];
begin
  for m in select regexp_matches(stmt, $r$tests\.uid\('([^']+)'\)$r$, 'g') loop
    stmt := replace(stmt, format('tests.uid(%L)', m[1]), format('%L::uuid', tests.uid(m[1])));
  end loop;
  for m in select regexp_matches(stmt, $r$\(select v::uuid from t where k = '([^']+)'\)$r$, 'g') loop
    stmt := replace(stmt, format('(select v::uuid from t where k = %L)', m[1]),
                    format('%L::uuid', (select v from t where k = m[1])));
  end loop;
  return stmt;
end;
$f$;

-- Création -------------------------------------------------------------------
insert into t values ('r1', tests.value_as('medecin', pg_temp.q($$
  select public.save_appointment(tests.uid('patient2_A'), timestamptz '2030-01-10 09:00+00', timestamptz '2030-01-10 09:30+00',
    p_professional_id => tests.uid('u_medecin'), p_service_id => tests.uid('service_A'), p_reason => 'Motif interne fictif')::text $$)));
select ok((select v from t where k = 'r1') !~ '^error', 'un médecin crée un rendez-vous');
select is((select status::text from public.appointments where id = (select v::uuid from t where k = 'r1')), 'planifie',
  'statut initial : planifié');
select is(tests.value_as('agent_sched', pg_temp.q($$
  select left(public.save_appointment(tests.uid('patient2_A'), timestamptz '2030-01-11 09:00+00', timestamptz '2030-01-11 09:30+00',
    p_professional_id => tests.uid('u_sf'))::text, 0) $$)), '', 'un agent autorisé à planifier crée un rendez-vous');
select is(tests.value_as('agent', pg_temp.q($$
  select public.save_appointment(tests.uid('patient2_A'), timestamptz '2030-01-12 09:00+00', timestamptz '2030-01-12 09:30+00')::text $$)),
  'error:42501', 'un agent sans autorisation de planifier est refusé');
select is(tests.value_as('lecture', pg_temp.q($$
  select public.save_appointment(tests.uid('patient2_A'), timestamptz '2030-01-12 09:00+00', timestamptz '2030-01-12 09:30+00')::text $$)),
  'error:42501', 'la lecture seule ne planifie pas');
select is(tests.value_as('medecin_b', pg_temp.q($$
  select public.save_appointment(tests.uid('patient2_A'), timestamptz '2030-01-12 09:00+00', timestamptz '2030-01-12 09:30+00')::text $$)),
  'error:42501', 'un autre établissement ne planifie pas');
select is(tests.value_as('medecin', pg_temp.q($$
  select public.save_appointment(tests.uid('patient2_A'), timestamptz '2030-01-12 09:00+00', timestamptz '2030-01-12 09:30+00',
    p_professional_id => tests.uid('u_agent'))::text $$)),
  'error:42501', 'le professionnel doit être un soignant de l''établissement');
select is(tests.value_as('medecin', pg_temp.q($$
  select public.save_appointment(tests.uid('patient2_A'), timestamptz '2030-01-12 09:00+00', timestamptz '2030-01-12 09:30+00',
    p_service_id => tests.uid('service_B'))::text $$)),
  'error:42501', 'le service doit appartenir à l''établissement');
select is(tests.value_as('medecin', pg_temp.q($$
  select public.save_appointment(tests.uid('patient2_A'), timestamptz '2030-01-12 09:00+00', timestamptz '2030-01-12 09:30+00',
    p_status => 'realise')::text $$)),
  'error:22023', 'la création ne fixe pas un statut clos');

-- Conflits -------------------------------------------------------------------
select is(tests.value_as('medecin', pg_temp.q($$
  select public.save_appointment(tests.uid('patient1_A'), timestamptz '2030-01-10 09:15+00', timestamptz '2030-01-10 09:45+00',
    p_professional_id => tests.uid('u_medecin'))::text $$)),
  'error:23P01', 'conflit d''horaire du professionnel refusé');
select is(tests.value_as('medecin', pg_temp.q($$
  select public.save_appointment(tests.uid('patient2_A'), timestamptz '2030-01-10 09:15+00', timestamptz '2030-01-10 09:45+00',
    p_professional_id => tests.uid('u_sf'))::text $$)),
  'error:WBWRN', 'chevauchement pour le même patient : confirmation demandée');
select ok(tests.value_as('medecin', pg_temp.q($$
  select public.save_appointment(tests.uid('patient2_A'), timestamptz '2030-01-10 09:15+00', timestamptz '2030-01-10 09:45+00',
    p_professional_id => tests.uid('u_sf'), p_confirm_patient_overlap => true)::text $$)) !~ '^error',
  'chevauchement pour le patient accepté après confirmation explicite');

-- Modification et historique ------------------------------------------------
select ok(tests.value_as('medecin', pg_temp.q($$
  select public.save_appointment(tests.uid('patient2_A'), timestamptz '2030-01-10 14:00+00', timestamptz '2030-01-10 14:20+00',
    p_appointment_id => (select v::uuid from t where k = 'r1'), p_professional_id => tests.uid('u_medecin'),
    p_service_id => tests.uid('service_A'), p_reason => 'Motif interne fictif', p_status => 'confirme')::text $$)) !~ '^error',
  'modification et confirmation');
select is((select changed_fields from public.appointment_events
           where appointment_id = (select v::uuid from t where k = 'r1') and event = 'statut'),
  array['end_at', 'start_at', 'status'], 'historique : noms des champs modifiés, sans valeurs');
select is((select actor_id from public.appointment_events
           where appointment_id = (select v::uuid from t where k = 'r1') and event = 'statut'),
  tests.uid('u_medecin'), 'historique : auteur du changement');

-- Statuts --------------------------------------------------------------------
select is(tests.value_as('medecin', pg_temp.q($$
  with u as (update public.appointments set status = 'realise' where id = (select v::uuid from t where k = 'r1') returning 1)
  select count(*)::text from u $$)),
  'error:23514', 'pas de « réalisé » avant l''heure du rendez-vous');
select is(tests.value_as('medecin', pg_temp.q($$
  with u as (update public.appointments set status = 'annule' where id = (select v::uuid from t where k = 'r1') returning 1)
  select count(*)::text from u $$)),
  'error:23514', 'annulation sans motif refusée');
select is(tests.value_as('medecin', pg_temp.q($$
  with u as (update public.appointments set status = 'absent' where id = tests.uid('appt_A') returning 1)
  select count(*)::text from u $$)), '1', 'absence enregistrée après l''heure du rendez-vous');
select is(tests.value_as('medecin', pg_temp.q($$
  with u as (update public.appointments set status = 'realise' where id = tests.uid('appt_A') returning 1)
  select count(*)::text from u $$)), '1', 'correction de la présence (absent → réalisé)');
select is(tests.value_as('medecin', pg_temp.q($$
  with u as (update public.appointments set status = 'planifie' where id = tests.uid('appt_A') returning 1)
  select count(*)::text from u $$)), 'error:23514', 'un rendez-vous réalisé ne redevient pas planifié');

-- Report ---------------------------------------------------------------------
set constraints appointments_rescheduled_successor immediate;
select throws_ok($$ update public.appointments set status = 'reporte' where id = (select v::uuid from t where k = 'r1') $$,
  '23514', null, 'un report sans nouveau rendez-vous est refusé');
set constraints appointments_rescheduled_successor deferred;
insert into t values ('r2', tests.value_as('medecin', pg_temp.q($$
  select public.reschedule_appointment((select v::uuid from t where k = 'r1'),
    timestamptz '2030-01-17 14:00+00', timestamptz '2030-01-17 14:20+00')::text $$)));
select ok((select v from t where k = 'r2') !~ '^error', 'report : nouveau rendez-vous créé');
select is((select status::text from public.appointments where id = (select v::uuid from t where k = 'r1')), 'reporte',
  'report : l''ancien rendez-vous est « reporté »');
select is((select rescheduled_from from public.appointments where id = (select v::uuid from t where k = 'r2')),
  (select v::uuid from t where k = 'r1'), 'report : le nouveau rendez-vous est relié à l''ancien');
select is((select reason || '|' || professional_id::text from public.appointments where id = (select v::uuid from t where k = 'r2')),
  'Motif interne fictif|' || tests.uid('u_medecin')::text, 'report : motif et professionnel repris');
select is(tests.value_as('medecin', pg_temp.q($$
  with u as (update public.appointments set start_at = start_at + interval '1 hour', end_at = end_at + interval '1 hour'
             where id = (select v::uuid from t where k = 'r1') returning 1)
  select count(*)::text from u $$)), 'error:42501', 'un rendez-vous clos n''est plus modifiable');
select is(tests.value_as('medecin', pg_temp.q($$
  with u as (update public.appointments set status = 'annule', cancel_reason = 'Annulation fictive'
             where id = (select v::uuid from t where k = 'r2') returning 1)
  select count(*)::text from u $$)), '1', 'annulation motivée');

-- Consentement au rappel -----------------------------------------------------
insert into public.guardians (id, patient_id, relationship, last_name, first_name, email)
values (tests.uid('guardian2_A'), tests.uid('patient2_A'), 'pere', 'FICTIF', 'Responsable deux', 'responsable@example.invalid');
select is(tests.value_as('medecin', pg_temp.q($$
  select public.save_appointment(tests.uid('patient2_A'), timestamptz '2030-02-01 09:00+00', timestamptz '2030-02-01 09:30+00',
    p_reminder_channel => 'email', p_reminder_guardian_id => tests.uid('guardian2_A'))::text $$)),
  'error:23514', 'rappel refusé sans consentement actif');
select is(tests.value_as('medecin', pg_temp.q($$
  select public.save_appointment(tests.uid('patient2_A'), timestamptz '2030-02-01 09:00+00', timestamptz '2030-02-01 09:30+00',
    p_reminder_channel => 'email', p_reminder_guardian_id => tests.uid('guardian_A'))::text $$)),
  'error:42501', 'rappel refusé vers le responsable d''un autre patient');
select is(tests.value_as('lecture', pg_temp.q($$
  with i as (insert into public.reminder_consents (patient_id, guardian_id, channel, collection_method)
             values (tests.uid('patient2_A'), tests.uid('guardian2_A'), 'email', 'ecrit') returning 1)
  select count(*)::text from i $$)), 'error:42501', 'la lecture seule n''enregistre pas de consentement');
insert into t values ('c1', tests.value_as('agent', pg_temp.q($$
  with i as (insert into public.reminder_consents (patient_id, guardian_id, channel, collection_method)
             values (tests.uid('patient2_A'), tests.uid('guardian2_A'), 'email', 'ecrit') returning id)
  select id::text from i $$)));
select is((select recorded_by from public.reminder_consents where id = (select v::uuid from t where k = 'c1')),
  tests.uid('u_agent'), 'consentement attribué à la personne qui l''a saisi');
select ok(tests.value_as('medecin', pg_temp.q($$
  select public.save_appointment(tests.uid('patient2_A'), timestamptz '2030-02-01 09:00+00', timestamptz '2030-02-01 09:30+00',
    p_reminder_channel => 'email', p_reminder_guardian_id => tests.uid('guardian2_A'))::text $$)) !~ '^error',
  'rappel accepté avec un consentement actif');
select is(tests.value_as('sf', pg_temp.q($$
  with u as (update public.reminder_consents set withdrawn_at = now() where id = (select v::uuid from t where k = 'c1') returning withdrawn_by)
  select withdrawn_by::text from u $$)), tests.uid('u_sf')::text, 'retrait du consentement, attribué');
select is(tests.value_as('sf', pg_temp.q($$
  with u as (update public.reminder_consents set channel = 'sms' where id = (select v::uuid from t where k = 'c1') returning 1)
  select count(*)::text from u $$)), 'error:42501', 'un consentement ne se modifie pas');
select is((select count(*)::int from public.reminder_consents where id = (select v::uuid from t where k = 'c1')), 1,
  'le consentement retiré est conservé');
select is((select count(*)::int from public.audit_logs
           where resource_type = 'reminder_consents' and resource_id = (select v from t where k = 'c1')), 2,
  'recueil et retrait du consentement journalisés');

-- Professionnels proposés ----------------------------------------------------
select is(tests.value_as('agent_sched', pg_temp.q($$ select count(*)::text from public.list_appointment_professionals(tests.uid('fac_A')) $$))::int > 0,
  true, 'un agent autorisé à planifier voit les soignants proposés');

select * from finish();
rollback;
