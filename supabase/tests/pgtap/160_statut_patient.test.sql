-- Changement du statut de suivi d'un patient (migration 20261225000100).
-- REQ-PAT-005
begin;
\ir ../support/fixtures.sql
select plan(20);

create function pg_temp.q(stmt text) returns text language plpgsql as $f$
declare
  m text[];
begin
  for m in select regexp_matches(stmt, $r$tests\.uid\('([^']+)'\)$r$, 'g') loop
    stmt := replace(stmt, format('tests.uid(%L)', m[1]), format('%L::uuid', tests.uid(m[1])));
  end loop;
  return stmt;
end;
$f$;

create function pg_temp.change(actor text, patient text, status text, occurred date, reason text, confirm boolean default false)
returns text language sql as $f$
  select tests.value_as(actor, format(
    'select left(public.change_patient_status(%L::uuid, %L::public.patient_status, %L::date, %L, %L)::text, 0)',
    tests.uid(patient), status, occurred, reason, confirm))
$f$;

-- Modification directe interdite, même pour un rôle qui écrit l'identité.
select is(tests.value_as('agent', pg_temp.q($$
  update public.patients set status = 'sorti' where id = tests.uid('patient2_A') returning 1 $$)), 'error:42501',
  'modification directe du statut refusée');
select is(tests.value_as('agent', pg_temp.q($$
  insert into public.patients (facility_id, patient_number, last_name, sex, birth_date, status)
  values (tests.uid('fac_A'), 'x', 'FICTIF', 'feminin', date '2026-01-01', 'decede') returning 1 $$)), 'error:42501',
  'création d''un dossier à un autre statut que « actif » refusée');

-- Droits.
select is(pg_temp.change('agent', 'patient2_A', 'sorti', date '2026-06-01', 'Fin du suivi fictive'), 'error:42501',
  'agent de saisie : refusé');
select is(pg_temp.change('lecture', 'patient2_A', 'sorti', date '2026-06-01', 'Fin du suivi fictive'), 'error:42501',
  'lecture seule : refusé');
select is(pg_temp.change('medecin', 'patient2_B', 'sorti', date '2026-06-01', 'Fin du suivi fictive'), 'error:42501',
  'autre établissement : refusé');
select is(pg_temp.change('sf', 'patient2_A', 'decede', date '2026-06-01', 'Motif fictif de test', true), 'error:42501',
  'décès réservé au médecin');

-- Contrôles.
select is(pg_temp.change('sf', 'patient2_A', 'actif', date '2026-06-01', 'Motif fictif'), 'error:22023',
  'statut identique refusé');
select is(pg_temp.change('sf', 'patient2_A', 'sorti', date '2026-06-01', '  '), 'error:23514', 'motif obligatoire');
select is(pg_temp.change('sf', 'patient2_A', 'sorti', date '2026-01-01', 'Motif fictif'), 'error:23514',
  'date avant la naissance refusée');
select is(pg_temp.change('sf', 'patient2_A', 'sorti', current_date + 30, 'Motif fictif'), 'error:23514',
  'date future refusée');

-- Changement valide par une sage-femme / infirmière.
select is(pg_temp.change('sf', 'patient2_A', 'perdu_de_vue', date '2026-06-01', 'Ne vient plus, injoignable (fictif)'), '',
  'sage-femme / infirmier : changement enregistré');
select is((select status::text from public.patients where id = tests.uid('patient2_A')), 'perdu_de_vue', 'statut mis à jour');
select results_eq(
  $$select previous_status::text, new_status::text, outcome::text, occurred_on, created_by
    from public.patient_outcomes where patient_id = tests.uid('patient2_A')$$,
  $$values ('actif', 'perdu_de_vue', 'perdu_de_vue', date '2026-06-01', tests.uid('u_sf'))$$,
  'historique : ancien et nouveau statut, date, auteur');
select ok(exists (select 1 from public.audit_logs where resource_type = 'patients' and resource_id = tests.uid('patient2_A')::text
  and changed_fields @> array['status']), 'changement journalisé (nom du champ)');

-- Décès : confirmation explicite, rendez-vous à venir annulés.
insert into public.appointments (id, patient_id, professional_id, start_at, end_at)
values (tests.uid('appt_futur'), tests.uid('patient2_A'), tests.uid('u_medecin'), now() + interval '10 days', now() + interval '10 days 30 minutes');
select is(pg_temp.change('medecin', 'patient2_A', 'decede', date '2026-06-02', 'Motif fictif de test'), 'error:WBWRN',
  'décès sans confirmation : refusé');
select is(pg_temp.change('medecin', 'patient2_A', 'decede', date '2026-06-02', 'Motif fictif de test', true), '',
  'décès confirmé par un médecin');
select is((select status::text from public.appointments where id = tests.uid('appt_futur')), 'annule',
  'rendez-vous à venir annulé');
select is(pg_temp.change('sf', 'patient2_A', 'actif', date '2026-06-03', 'Erreur de saisie fictive'), 'error:42501',
  'correction d''un décès réservée au médecin');

-- Dossier archivé.
update public.patients set archived_at = now(), archive_reason = 'Archivage fictif de test' where id = tests.uid('patient1_A');
select is(pg_temp.change('medecin', 'patient1_A', 'sorti', date '2026-06-01', 'Motif fictif'), 'error:42501',
  'dossier archivé : refusé');
select is((select count(*)::int from public.patient_outcomes where patient_id = tests.uid('patient2_A')), 2,
  'deux changements dans l''historique');

select * from finish();
rollback;
