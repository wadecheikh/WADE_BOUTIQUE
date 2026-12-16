-- Gouvernance (mise en production) et rendez-vous.
-- REQ-JUR-002
begin;
\ir ../support/fixtures.sql
select plan(10);

select throws_ok($$ update public.facilities set status = 'production' where id = tests.uid('fac_A') $$,
  '42501', null, 'mise en production refusée sans les 9 validations');

insert into public.go_live_approvals (facility_id, kind, approver_name, approver_function, reviewed_version, decided_on, decision, reservations)
select tests.uid('fac_A'), k, 'Approbateur fictif', 'Fonction fictive', '0.3.0', current_date, 'approuve_avec_reserves', 'Réserve fictive'
from unnest(enum_range(null::public.go_live_kind)) k where k <> 'clinique';
select lives_ok($$ update public.facilities set status = 'production' where id = tests.uid('fac_A') $$,
  'mise en production possible avec les 9 validations (réserves comprises)');

insert into public.go_live_approvals (id, facility_id, kind, approver_name, approver_function, reviewed_version, decided_on, decision, valid_until)
values (tests.uid('golive_old'), tests.uid('fac_B'), 'formation', 'Approbateur fictif', 'Fonction fictive', '0.1', current_date - 400, 'approuve', current_date - 1);
select ok('formation' = any (private.go_live_missing(tests.uid('fac_B'))), 'une validation expirée ne compte pas');
update public.facility_settings set require_go_live_approvals = false where facility_id = tests.uid('fac_B');
select lives_ok($$ update public.facilities set status = 'production' where id = tests.uid('fac_B') $$,
  'pilote encadré : contrôle désactivable explicitement (journalisé)');
select is((select count(*)::int from public.audit_logs where resource_type = 'facility_settings' and 'require_go_live_approvals' = any (changed_fields)), 1,
  'la désactivation du contrôle est journalisée');

select throws_ok($$ update public.governance_documents set title = 'modifié' where id = tests.uid('charte_A') $$,
  '42501', null, 'un document approuvé est figé');
select throws_ok($$ update public.go_live_approvals set decision = 'refuse' where id = tests.uid('golive_A') $$,
  '42501', null, 'une validation est figée');

-- Rendez-vous
select throws_ok($$ insert into public.appointments (patient_id, professional_id, start_at, end_at)
                    values (tests.uid('patient2_A'), tests.uid('u_fixture'), timestamptz '2026-03-01 09:15+00', timestamptz '2026-03-01 09:45+00') $$,
  '23514', null, 'rendez-vous dans le passé sans motif refusé');
select throws_ok($$ insert into public.appointments (patient_id, professional_id, start_at, end_at, backdated_reason)
                    values (tests.uid('patient2_A'), tests.uid('u_fixture'), timestamptz '2026-03-01 09:15+00', timestamptz '2026-03-01 09:45+00', 'saisie de test') $$,
  '23P01', null, 'chevauchement d''agenda refusé par la base');
update public.appointments set status = 'annule', cancel_reason = 'annulation de test' where id = tests.uid('appt_A');
select is((select count(*)::int from public.appointment_events where appointment_id = tests.uid('appt_A')), 2,
  'historique du rendez-vous : création puis changement de statut');

select * from finish();
rollback;
