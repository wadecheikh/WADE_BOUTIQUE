-- Journal d'audit : ajout seul, chaînage, aucune valeur, log_access.
-- REQ-SEC-008 · TST-SEC-08
begin;
\ir ../support/fixtures.sql
select plan(14);

-- Une modification est journalisée avec les NOMS de champs, jamais les valeurs.
select tests.set_claims('medecin');
update public.consultations set clinical_notes = 'note clinique fictive', reason = 'motif fictif'
where id = tests.uid('consult_A');
select tests.clear_claims();

select is(
  (select changed_fields from public.audit_logs where resource_type = 'consultations'
     and resource_id = tests.uid('consult_A')::text and action = 'update' order by id desc limit 1),
  array['clinical_notes', 'reason'], 'champs modifiés journalisés par leur nom');
select is(
  (select actor_id from public.audit_logs where resource_type = 'consultations' and action = 'update' order by id desc limit 1),
  tests.uid('u_medecin'), 'auteur de la modification journalisé');
select is(
  (select count(*)::int from public.audit_logs a
   where a::text ilike '%note clinique fictive%' or a::text ilike '%motif fictif%'),
  0, 'aucune valeur clinique dans le journal');
select is(
  (select previous_data ->> 'clinical_notes' from public.record_versions
   where source_table = 'consultations' and record_id = tests.uid('consult_A') order by id desc limit 1),
  null, 'la version précédente (sans note) est conservée dans record_versions');

-- Inviolabilité, même pour le propriétaire / superutilisateur.
select throws_ok($$ update public.audit_logs set reason = 'x' $$, '42501', null, 'UPDATE du journal refusé au propriétaire');
select throws_ok($$ delete from public.audit_logs $$, '42501', null, 'DELETE du journal refusé au propriétaire');
select throws_ok($$ truncate public.audit_logs $$, '42501', null, 'TRUNCATE du journal refusé au propriétaire');
select throws_ok($$ insert into public.audit_logs (action, resource_type, prev_hash, row_hash, context)
                    values ('export', 'patients', 'x', 'y', '{"diagnostic":"x"}') $$,
  '23514', null, 'contexte limité à une liste blanche de clés');

-- Chaîne intacte, puis rupture détectée.
select is((select first_broken_id from private.verify_audit_chain()), null, 'chaîne de hachage intacte');
alter table public.audit_logs disable trigger audit_logs_append_only;
update public.audit_logs set resource_id = 'altere' where id = (select min(id) + 3 from public.audit_logs);
alter table public.audit_logs enable trigger audit_logs_append_only;
select is((select first_broken_id from private.verify_audit_chain()), (select min(id) + 3 from public.audit_logs),
  'une altération est détectée à la bonne entrée');

-- log_access : lecture journalisée, dédoublonnée ; refus hors périmètre ; motif.
select is(tests.value_as('medecin', $$ select public.log_access('$$ || tests.uid('patient1_A') || $$', 'read_record')::text $$), '',
  'log_access autorisé sur un dossier de son établissement');
select tests.value_as('medecin', $$ select public.log_access('$$ || tests.uid('patient1_A') || $$', 'read_record')::text $$);
select is((select count(*)::int from public.audit_logs where action = 'read_record' and actor_id = tests.uid('u_medecin')), 1,
  'lecture dédoublonnée sur 15 minutes');
select is(tests.value_as('medecin', $$ select public.log_access('$$ || tests.uid('patient1_B') || $$', 'read_record')::text $$), 'error:42501',
  'log_access refusé hors périmètre (même réponse qu''un dossier inexistant)');
select is(tests.value_as('medecin', $$ select public.log_access('$$ || tests.uid('patient1_A') || $$', 'export')::text $$), 'error:23514',
  'export sans motif refusé');

select * from finish();
rollback;
