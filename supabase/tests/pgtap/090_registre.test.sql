-- Registre des patients : recherche, doublons possibles, création atomique.
-- REQ-SEC-002 · REQ-SEC-010 · REQ-SEC-017 · REQ-SEC-018 · REQ-JUR-001 · TST-JUR-01
begin;
\ir ../support/fixtures.sql
select plan(30);

-- Appel de create_patient_record avec des valeurs fictives ; `o` remplace les
-- paramètres voulus. Renvoie le texte SQL à exécuter avec l'identité d'un acteur.
create function tests.create_sql(o jsonb) returns text
language sql immutable as $$
  select format(
    'select patient_number from public.create_patient_record(p_facility_id => %L, p_last_name => %L, p_first_name => %L,'
    ' p_sex => %L, p_birth_date => %L, p_birth_time => null, p_birth_place => null,'
    ' p_guardian_relationship => %L, p_guardian_relationship_detail => %L, p_guardian_last_name => %L,'
    ' p_guardian_first_name => %L, p_guardian_phone => %L, p_guardian_phone_secondary => null, p_guardian_email => null,'
    ' p_guardian_address => null, p_notice_document_id => %L, p_notice_delivered_on => %L,'
    ' p_duplicates_acknowledged => %L, p_draft_id => %L)',
    coalesce(o->>'facility', tests.uid('fac_A')::text), coalesce(o->>'last_name', 'CREATION'),
    coalesce(o->>'first_name', 'Enfant fictif'), coalesce(o->>'sex', 'feminin'), coalesce(o->>'birth_date', '2026-11-01'),
    coalesce(o->>'relationship', 'mere'), o->>'relationship_detail', 'FICTIF', 'Responsable fictif',
    coalesce(o->>'phone', '+221770000001'), o->>'notice', o->>'notice_on',
    coalesce(o->>'ack', 'false'), o->>'draft')
$$;

-- -----------------------------------------------------------------------------
-- Recherche (sous la RLS de l'utilisateur)
-- -----------------------------------------------------------------------------
select is(tests.value_as('medecin', $$ select count(*)::text from public.search_patients('fictif') $$), '2',
  'médecin de A : trouve les deux patients de A');
select is(tests.value_as('medecin_b', format($$ select count(*)::text from public.search_patients('fictif') where facility_id <> %L $$,
  tests.uid('fac_B'))), '0', 'médecin de B : aucun patient de A dans les résultats');
select is(tests.value_as('grantee', $$ select count(*)::text from public.search_patients('fictif') $$), '1',
  'accès accordé : seul le patient concerné est trouvé');
select is(tests.value_as('medecin1', $$ select count(*)::text from public.search_patients('fictif') $$), '0',
  'session sans second facteur : aucun résultat');
select is(tests.value_as('lecture', $$ select count(*)::text from public.search_patients('patient un') $$), '1',
  'lecture seule : la recherche est possible');
select is(tests.value_as('medecin', format($$ select id::text from public.search_patients(%L) limit 1 $$,
  (select lower(patient_number) from public.patients where id = tests.uid('patient2_A')))),
  tests.uid('patient2_A')::text, 'recherche par numéro de dossier exact (casse ignorée)');
select is(tests.value_as('medecin', $$ select count(*)::text from public.search_patients('%_') $$), '0',
  'les caractères spéciaux de LIKE sont recherchés littéralement');
select is(tests.value_as('medecin', $$ select count(*)::text from public.search_patients('f') $$), 'error:22023',
  'recherche trop courte refusée');
select is(tests.value_as('medecin', $$ select count(*)::text from public.search_patients('fictif', 'decede') $$), '0',
  'filtre par statut');

update public.patients set archived_at = now(), archive_reason = 'Archivage fictif de test'
where id = tests.uid('patient2_A');
select is(tests.value_as('medecin', $$ select count(*)::text from public.search_patients('patient deux') $$), '0',
  'dossier archivé masqué par défaut');
select is(tests.value_as('medecin', $$ select count(*)::text from public.search_patients('patient deux', null, true) $$), '1',
  'dossier archivé visible sur demande');

select ok(not has_function_privilege('anon', 'public.search_patients(text, public.patient_status, boolean, integer)', 'EXECUTE'),
  'anon ne peut pas rechercher');

-- -----------------------------------------------------------------------------
-- Doublons possibles
-- -----------------------------------------------------------------------------
select is(tests.value_as('agent', format($$ select count(*)::text from public.find_possible_duplicates(%L, 'Fictif', 'Patient un', '2026-01-15') $$,
  tests.uid('fac_A'))), '1', 'même nom et même date de naissance : doublon possible signalé');
select is(tests.value_as('agent', format($$ select count(*)::text from public.find_possible_duplicates(%L, 'FICTIFF', null, '2026-01-15') $$,
  tests.uid('fac_A'))), '1', 'nom proche (faute de frappe) : doublon possible signalé');
select is(tests.value_as('agent', format($$ select count(*)::text from public.find_possible_duplicates(%L, 'Fictif', 'Patient un', '2026-01-16') $$,
  tests.uid('fac_A'))), '0', 'autre date de naissance : rien');
select is(tests.value_as('medecin_b', format($$ select count(*)::text from public.find_possible_duplicates(%L, 'Fictif', 'Patient un', '2026-01-15') $$,
  tests.uid('fac_A'))), '0', 'un autre établissement ne voit pas les doublons de A');

-- -----------------------------------------------------------------------------
-- Création atomique
-- -----------------------------------------------------------------------------
select matches(tests.value_as('agent', tests.create_sql(jsonb_build_object(
  'notice', tests.uid('notice_A'), 'notice_on', '2026-11-02'))), '^FICTA-[0-9]{4}-[0-9]{6}$',
  'agent de saisie : dossier créé avec un numéro attribué par la base');
select is((select count(*)::int from public.guardians g join public.patients p on p.id = g.patient_id
           where p.last_name = 'CREATION' and g.is_primary), 1, 'responsable principal créé avec le dossier');
select is((select r.document_id from public.patient_information_records r join public.patients p on p.id = r.patient_id
           where p.last_name = 'CREATION'), tests.uid('notice_A'), 'version de la notice remise enregistrée (TST-JUR-01)');

select is(tests.value_as('agent', tests.create_sql('{}')), 'error:WBDUP',
  'doublon possible : création bloquée sans confirmation explicite');
select matches(tests.value_as('agent', tests.create_sql('{"ack": "true", "first_name": "Jumeau fictif"}')), '^FICTA-',
  'doublon possible confirmé : création autorisée');

select is(tests.value_as('lecture', tests.create_sql('{"last_name": "REFUS"}')), 'error:42501', 'lecture seule : création refusée');
select is(tests.value_as('medecin_b', tests.create_sql('{"last_name": "REFUS"}')), 'error:42501',
  'création refusée dans un autre établissement');

select is(tests.value_as('agent', tests.create_sql(jsonb_build_object('last_name', 'ATOMIQUE', 'ack', true,
  'notice', tests.uid('notice_B'), 'notice_on', '2026-11-02'))), 'error:42501',
  'notice d''un autre établissement refusée');
select is((select count(*)::int from public.patients where last_name = 'ATOMIQUE'), 0,
  'échec de la notice : ni patient ni responsable conservés (transaction unique)');

insert into public.patient_drafts (id, owner_id, facility_id, payload)
values (tests.uid('draft_agent'), tests.uid('u_agent'), tests.uid('fac_A'), '{"etape":"B"}');
select tests.value_as('agent', tests.create_sql(jsonb_build_object('last_name', 'BROUILLON', 'ack', true, 'draft', tests.uid('draft_agent'))));
select is((select count(*)::int from public.patient_drafts where id = tests.uid('draft_agent')), 0,
  'le brouillon de l''auteur est supprimé après création');
select tests.value_as('agent', tests.create_sql(jsonb_build_object('last_name', 'AUTRE', 'ack', true, 'draft', tests.uid('draft_A'))));
select is((select count(*)::int from public.patient_drafts where id = tests.uid('draft_A')), 1,
  'le brouillon d''un autre utilisateur n''est jamais supprimé');

-- -----------------------------------------------------------------------------
-- Consultation d'une fiche (REQ-SEC-017) : journalisée, réponse identique pour
-- un dossier absent ou interdit.
-- -----------------------------------------------------------------------------
select is(tests.value_as('medecin', format($$ select public.log_access(%L, 'read_record')::text $$, tests.uid('patient1_A'))), '',
  'ouverture de fiche par un membre : acceptée');
select ok(exists (select 1 from public.audit_logs where actor_id = tests.uid('u_medecin') and patient_id = tests.uid('patient1_A')
                    and action = 'read_record'), 'ouverture de fiche inscrite au journal d''audit');
select is(
  array[tests.value_as('medecin_b', format($$ select public.log_access(%L, 'read_record')::text $$, tests.uid('patient1_A'))),
        tests.value_as('medecin_b', $$ select public.log_access('00000000-0000-4000-8000-000000000000', 'read_record')::text $$)],
  array['error:42501', 'error:42501'], 'dossier interdit ou inexistant : même refus');

select * from finish();
rollback;
