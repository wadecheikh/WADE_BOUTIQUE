-- Jeu de données de test ENTIÈREMENT FICTIF, chargé dans une transaction annulée
-- à la fin de chaque fichier de test. Aucun nom, téléphone ou valeur réelle.
--
-- Établissements : A (organisation X), B (organisation Y), C (organisation Z).
-- Acteurs : un compte par rôle dans A, un compte sans rôle, des comptes de C
-- avec un accès accordé (valide ou expiré) à un patient de A, un compte dont la
-- session a été révoquée.

set local search_path = public, extensions;

-- Les tests d'accès vérifient le mode le plus strict : double authentification
-- exigée (réglage global, migration 20261224000100). Le mode « mot de passe
-- seul » est testé à part (150_double_authentification_optionnelle).
update private.security_settings set mfa_required = true;
create schema if not exists tests;

create or replace function tests.uid(label text) returns uuid
language sql immutable as $$ select md5('fixture:' || label)::uuid $$;

create table if not exists tests.fx (tbl text not null, scope text not null, id text not null, primary key (tbl, scope));

-- Utilisateurs et sessions ----------------------------------------------------
insert into auth.users (id, email)
select tests.uid(u), u || '@exemple.invalid'
from unnest(array['u_admin', 'u_medecin', 'u_sf', 'u_agent', 'u_agent_sched', 'u_lecture', 'u_multi', 'u_norole',
                  'u_grantee', 'u_grantee_exp', 'u_revoked', 'u_fixture', 'u_medecin_b', 'u_admin_b']) u;

insert into public.profiles (id, display_name)
select id, 'Compte fictif ' || split_part(email, '@', 1) from auth.users where email like '%@exemple.invalid';

-- Une session active par compte (aal1 et aal2 selon le besoin), sauf u_revoked.
insert into auth.sessions (id, user_id, aal)
select tests.uid('s1_' || split_part(email, '@', 1)), id, 'aal1' from auth.users
where email like '%@exemple.invalid' and email <> 'u_revoked@exemple.invalid';
insert into auth.sessions (id, user_id, aal)
select tests.uid('s2_' || split_part(email, '@', 1)), id, 'aal2' from auth.users
where email like '%@exemple.invalid' and email <> 'u_revoked@exemple.invalid';

-- Établissements --------------------------------------------------------------
insert into public.organizations (id, name) values
  (tests.uid('org_X'), 'Organisation fictive X'),
  (tests.uid('org_Y'), 'Organisation fictive Y'),
  (tests.uid('org_Z'), 'Organisation fictive Z');
insert into public.facilities (id, organization_id, code, name) values
  (tests.uid('fac_A'), tests.uid('org_X'), 'FICTA', 'Établissement fictif A'),
  (tests.uid('fac_B'), tests.uid('org_Y'), 'FICTB', 'Établissement fictif B'),
  (tests.uid('fac_C'), tests.uid('org_Z'), 'FICTC', 'Établissement fictif C');
insert into public.facility_settings (facility_id)
select tests.uid('fac_' || k) from unnest(array['A', 'B', 'C']) k;

-- Rôles -----------------------------------------------------------------------
insert into public.user_roles (id, user_id, facility_id, role, can_schedule) values
  (tests.uid('r_admin'), tests.uid('u_admin'), tests.uid('fac_A'), 'admin', false),
  (tests.uid('r_medecin'), tests.uid('u_medecin'), tests.uid('fac_A'), 'medecin', false),
  (tests.uid('r_sf'), tests.uid('u_sf'), tests.uid('fac_A'), 'sage_femme_infirmier', false),
  (tests.uid('r_agent'), tests.uid('u_agent'), tests.uid('fac_A'), 'agent_saisie', false),
  (tests.uid('r_agent_sched'), tests.uid('u_agent_sched'), tests.uid('fac_A'), 'agent_saisie', true),
  (tests.uid('r_lecture'), tests.uid('u_lecture'), tests.uid('fac_A'), 'lecture_seule', false),
  (tests.uid('r_multi_admin'), tests.uid('u_multi'), tests.uid('fac_A'), 'admin', false),
  (tests.uid('r_multi_med'), tests.uid('u_multi'), tests.uid('fac_A'), 'medecin', false),
  (tests.uid('r_grantee'), tests.uid('u_grantee'), tests.uid('fac_C'), 'medecin', false),
  (tests.uid('r_grantee_exp'), tests.uid('u_grantee_exp'), tests.uid('fac_C'), 'medecin', false),
  (tests.uid('r_revoked'), tests.uid('u_revoked'), tests.uid('fac_A'), 'medecin', false),
  (tests.uid('r_fixture_A'), tests.uid('u_fixture'), tests.uid('fac_A'), 'medecin', false),
  (tests.uid('r_fixture_B'), tests.uid('u_medecin_b'), tests.uid('fac_B'), 'medecin', false),
  (tests.uid('r_admin_b'), tests.uid('u_admin_b'), tests.uid('fac_B'), 'admin', false);

-- Données par établissement (A et B), toutes fictives -------------------------
create or replace function tests.seed_facility(k text) returns void
language plpgsql as $$
declare
  fac uuid := tests.uid('fac_' || k);
  owner uuid := case k when 'A' then tests.uid('u_fixture') else tests.uid('u_medecin_b') end;
  p1 uuid := tests.uid('patient1_' || k);
  p2 uuid := tests.uid('patient2_' || k);
  v_id uuid;
begin
  insert into public.services (id, facility_id, name) values (tests.uid('service_' || k), fac, 'Service fictif');
  insert into public.patients (id, facility_id, patient_number, last_name, first_name, sex, birth_date)
  values (p1, fac, 'x', 'FICTIF', 'Patient un', 'feminin', date '2026-01-15'),
         (p2, fac, 'x', 'FICTIF', 'Patient deux', 'masculin', date '2026-02-20');
  insert into public.guardians (id, patient_id, relationship, last_name, first_name, phone_e164, is_primary)
  values (tests.uid('guardian_' || k), p1, 'mere', 'FICTIF', 'Responsable', '+221770000000', true);
  insert into public.reminder_consents (id, patient_id, guardian_id, channel, collection_method)
  values (tests.uid('rconsent_' || k), p1, tests.uid('guardian_' || k), 'sms', 'oral');
  insert into public.patient_drafts (id, owner_id, facility_id, payload)
  values (tests.uid('draft_' || k), owner, fac, '{"etape":"A"}');

  insert into public.prenatal_treatments (id, patient_id, antenatal_corticosteroids) values (tests.uid('prenatal_' || k), p1, true);
  insert into public.deliveries (id, patient_id, gestational_age_weeks, gestational_age_days, mode)
  values (tests.uid('delivery_' || k), p1, 32, 3, 'voie_basse');
  insert into public.birth_measurements (id, patient_id, apgar_1, apgar_5) values (tests.uid('birthm_' || k), p1, 7, 9);
  insert into public.danger_signs (id, facility_id, code, label) values (tests.uid('dsign_' || k), fac, 'signe_fictif', 'Signe fictif');
  insert into public.patient_danger_signs (id, patient_id, danger_sign_id, observed_at)
  values (tests.uid('pdsign_' || k), p1, tests.uid('dsign_' || k), timestamptz '2026-01-15 10:00+00');
  insert into public.hospitalizations (id, patient_id, admitted_at) values (tests.uid('hosp_' || k), p1, timestamptz '2026-01-15 10:00+00');
  insert into public.lbw_followups (id, patient_id, kind, started_on) values (tests.uid('lbwf_' || k), p1, 'methode_kangourou', date '2026-01-16');
  insert into public.lbw_followup_events (id, followup_id, patient_id, occurred_at, event_type)
  values (tests.uid('lbwe_' || k), tests.uid('lbwf_' || k), p1, timestamptz '2026-01-17 10:00+00', 'seance');
  insert into public.consultations (id, patient_id, consulted_at, consultation_type)
  values (tests.uid('consult_' || k), p1, timestamptz '2026-02-01 09:00+00', 'suivi');
  insert into public.measurements (id, patient_id, consultation_id, context, kind, measured_at, raw_value, raw_unit, value_normalized, normalized_unit)
  values (tests.uid('measure_' || k), p1, tests.uid('consult_' || k), 'consultation', 'weight', timestamptz '2026-02-01 09:10+00', 1.234, 'kg', 1, 'g');
  insert into public.feeding_history (id, patient_id, mode, valid_from) values (tests.uid('feeding_' || k), p1, 'allaitement_exclusif', date '2026-01-15');
  insert into public.patient_outcomes (id, patient_id, outcome, occurred_on) values (tests.uid('outcome_' || k), p1, 'suivi_en_cours', date '2026-02-01');
  insert into public.data_quality_flags (id, patient_id, measurement_id, rule_code)
  values (tests.uid('dqf_' || k), p1, tests.uid('measure_' || k), 'regle_fictive');
  insert into public.validation_rules (id, facility_id, kind, unit, source) values (tests.uid('vrule_' || k), fac, 'weight', 'g', 'Règle fictive de test');
  insert into public.clinical_documents (id, patient_id, storage_path, mime_type, size_bytes, sha256, title)
  values (tests.uid('doc_' || k), p1, 'x', 'application/pdf', 1000, repeat('a', 64), 'Document fictif');
  insert into public.growth_results (id, measurement_id, patient_id, indicator, age_type, status, engine_version)
  values (tests.uid('gres_' || k), tests.uid('measure_' || k), p1, 'weight_for_age', 'chronological_age', 'no_reference', 'test');

  -- Une modification crée une version (historique).
  update public.measurements set notes = 'correction fictive' where id = tests.uid('measure_' || k);

  insert into public.appointments (id, patient_id, professional_id, start_at, end_at, backdated_reason)
  values (tests.uid('appt_' || k), p1, owner, timestamptz '2026-03-01 09:00+00', timestamptz '2026-03-01 09:30+00', 'saisie de test');

  insert into public.governance_documents (id, facility_id, doc_type, title, version)
  values (tests.uid('gdoc_' || k), fac, 'autre', 'Document de gouvernance fictif', 'v0');
  insert into public.governance_documents (id, facility_id, doc_type, title, version, status, approver_name, approver_function, decision, approved_on)
  values (tests.uid('charte_' || k), fac, 'charte_personnel', 'Charte fictive', 'v1', 'approuve', 'Approbateur fictif', 'Fonction fictive', 'approuve', date '2026-01-01'),
         (tests.uid('notice_' || k), fac, 'notice_information', 'Notice fictive', 'v1', 'approuve', 'Approbateur fictif', 'Fonction fictive', 'approuve', date '2026-01-01');
  insert into public.go_live_approvals (id, facility_id, kind, approver_name, approver_function, reviewed_version, decided_on, decision)
  values (tests.uid('golive_' || k), fac, 'clinique', 'Approbateur fictif', 'Fonction fictive', '0.3.0', date '2026-01-01', 'approuve');
  insert into public.processing_activities (id, facility_id, name, purpose) values (tests.uid('proc_' || k), fac, 'Traitement fictif', 'Finalité fictive');
  insert into public.processors (id, facility_id, name, service) values (tests.uid('processor_' || k), fac, 'Prestataire fictif', 'Service fictif');
  insert into public.data_subject_requests (id, facility_id, patient_id, request_type, received_on, due_on)
  values (tests.uid('dsr_' || k), fac, p1, 'acces', date '2026-02-01', date '2026-03-01');
  insert into public.policy_acceptances (id, facility_id, user_id, document_id) values (tests.uid('accept_' || k), fac, owner, tests.uid('charte_' || k));
  insert into public.patient_information_records (id, patient_id, document_id, delivered_on)
  values (tests.uid('info_' || k), p1, tests.uid('notice_' || k), date '2026-01-15');

  insert into tests.fx (tbl, scope, id) values
    ('organizations', k, (select organization_id::text from public.facilities where id = fac)),
    ('facilities', k, fac::text), ('services', k, tests.uid('service_' || k)::text),
    ('facility_settings', k, fac::text),
    ('profiles', k, owner::text),
    ('user_roles', k, (case k when 'A' then tests.uid('r_fixture_A') else tests.uid('r_fixture_B') end)::text),
    ('patients', k, p1::text), ('guardians', k, tests.uid('guardian_' || k)::text),
    ('patient_drafts', k, tests.uid('draft_' || k)::text),
    ('prenatal_treatments', k, tests.uid('prenatal_' || k)::text), ('deliveries', k, tests.uid('delivery_' || k)::text),
    ('birth_measurements', k, tests.uid('birthm_' || k)::text), ('danger_signs', k, tests.uid('dsign_' || k)::text),
    ('patient_danger_signs', k, tests.uid('pdsign_' || k)::text), ('hospitalizations', k, tests.uid('hosp_' || k)::text),
    ('lbw_followups', k, tests.uid('lbwf_' || k)::text), ('lbw_followup_events', k, tests.uid('lbwe_' || k)::text),
    ('consultations', k, tests.uid('consult_' || k)::text), ('measurements', k, tests.uid('measure_' || k)::text),
    ('feeding_history', k, tests.uid('feeding_' || k)::text), ('patient_outcomes', k, tests.uid('outcome_' || k)::text),
    ('data_quality_flags', k, tests.uid('dqf_' || k)::text), ('validation_rules', k, tests.uid('vrule_' || k)::text),
    ('clinical_documents', k, tests.uid('doc_' || k)::text), ('growth_results', k, tests.uid('gres_' || k)::text),
    ('record_versions', k, (select max(id)::text from public.record_versions where record_id = tests.uid('measure_' || k))),
    ('appointments', k, tests.uid('appt_' || k)::text),
    ('reminder_consents', k, tests.uid('rconsent_' || k)::text),
    ('appointment_events', k, (select min(id)::text from public.appointment_events where appointment_id = tests.uid('appt_' || k))),
    ('audit_logs', k, (select min(id)::text from public.audit_logs where patient_id = p1)),
    ('governance_documents', k, tests.uid('gdoc_' || k)::text), ('go_live_approvals', k, tests.uid('golive_' || k)::text),
    ('processing_activities', k, tests.uid('proc_' || k)::text), ('processors', k, tests.uid('processor_' || k)::text),
    ('data_subject_requests', k, tests.uid('dsr_' || k)::text), ('policy_acceptances', k, tests.uid('accept_' || k)::text),
    ('patient_information_records', k, tests.uid('info_' || k)::text);
end;
$$;

select tests.seed_facility('A');
select tests.seed_facility('B');

-- Accès accordés à des médecins de C sur le patient 1 de A ---------------------
insert into public.patient_access_grants (id, patient_id, grantee_id, kind, reason, expires_at)
values (tests.uid('grant_A'), tests.uid('patient1_A'), tests.uid('u_grantee'), 'transfert', 'Transfert fictif pour test', now() + interval '2 days'),
       (tests.uid('grant_B'), tests.uid('patient1_B'), tests.uid('u_admin_b'), 'avis', 'Avis fictif pour test B', now() + interval '2 days');
-- Accès expiré : inséré sans déclencheurs pour antidater la création.
set local session_replication_role = replica;
insert into public.patient_access_grants (id, patient_id, facility_id, grantee_id, kind, reason, granted_at, expires_at)
values (tests.uid('grant_exp'), tests.uid('patient1_A'), tests.uid('fac_A'), tests.uid('u_grantee_exp'), 'avis',
        'Avis fictif expiré pour test', now() - interval '3 days', now() - interval '1 day');
set local session_replication_role = origin;
insert into tests.fx values ('patient_access_grants', 'A', tests.uid('grant_A')::text), ('patient_access_grants', 'B', tests.uid('grant_B')::text);

-- Référentiel de croissance FICTIF (aucune valeur réelle : uniquement pour tester
-- les droits et l'immuabilité ; jamais utilisable cliniquement).
insert into public.growth_reference_sets (id, code, name, publisher, version, population, reference_type, source_url, file_sha256)
values (tests.uid('gset'), 'FICTIF_TEST', 'Référentiel fictif de test', 'Aucun', '0', 'fictive', 'test', 'https://exemple.invalid', repeat('b', 64));
insert into public.growth_reference_series (id, reference_set_id, indicator, sex, age_basis, age_unit, measurement_unit)
values (tests.uid('gseries'), tests.uid('gset'), 'indicateur_fictif', 'combined', 'chronological_age', 'day', 'g');
insert into public.growth_reference_values (series_id, x_value, l_value, m_value, s_value)
values (tests.uid('gseries'), 0, 1, 1, 1);
insert into public.growth_reference_rules (id, context, age_basis, reference_set_code, reference_version)
values (tests.uid('grule'), 'postnatal', 'chronological_age', 'FICTIF_TEST', '0');
insert into public.growth_reference_sources (id, series_id, original_name, sha256, storage_path, import_report_sha256)
values (tests.uid('gsource'), tests.uid('gseries'), 'fichier-fictif.csv', repeat('c', 64), 'fictif/fichier-fictif.csv', repeat('d', 64));
insert into public.growth_reference_sets (id, code, name, publisher, version, population, reference_type, source_url, file_sha256)
values (tests.uid('gset_ctrl'), 'FICTIF_CONTROLE', 'Référentiel fictif contrôlé', 'Aucun', '0', 'fictive', 'test', 'https://exemple.invalid', repeat('b', 64));
insert into public.growth_reference_validations (id, reference_set_id, gate, outcome, evidence, decided_on, recorded_by)
values (tests.uid('gvalid'), tests.uid('gset_ctrl'), 'import_report', 'passed', 'Rapport d''import fictif sans erreur', current_date, tests.uid('u_fixture'));
-- Validateur clinique désigné FICTIF : u_medecin (pédiatre).
insert into public.growth_reference_validators (id, user_id, specialty, designated_by_label, designation_evidence)
values (tests.uid('gvalidator'), tests.uid('u_medecin'), 'pediatre', 'Direction médicale fictive', 'Décision de désignation fictive n° 0');
insert into tests.fx values
  ('growth_reference_validators', 'G', tests.uid('gvalidator')::text),
  ('growth_reference_sources', 'G', tests.uid('gsource')::text),
  ('growth_reference_validations', 'G', tests.uid('gvalid')::text),
  ('growth_reference_sets', 'G', tests.uid('gset')::text),
  ('growth_reference_series', 'G', tests.uid('gseries')::text),
  ('growth_reference_values', 'G', (select min(id)::text from public.growth_reference_values)),
  ('growth_reference_rules', 'G', tests.uid('grule')::text);

-- Exécution d'une instruction avec l'identité d'un acteur ---------------------
-- Résultat : 'allowed' | 'denied' | 'error:<code>' (toute autre erreur fait échouer).
create or replace function tests.claims(actor text) returns jsonb
language sql stable as $$
  select case actor
    when 'anon' then null
    when 'admin1' then jsonb_build_object('sub', tests.uid('u_admin'), 'role', 'authenticated', 'aal', 'aal1', 'session_id', tests.uid('s1_u_admin'))
    when 'admin' then jsonb_build_object('sub', tests.uid('u_admin'), 'role', 'authenticated', 'aal', 'aal2', 'session_id', tests.uid('s2_u_admin'))
    when 'multi' then jsonb_build_object('sub', tests.uid('u_multi'), 'role', 'authenticated', 'aal', 'aal2', 'session_id', tests.uid('s2_u_multi'))
    when 'medecin_aal2' then jsonb_build_object('sub', tests.uid('u_medecin'), 'role', 'authenticated', 'aal', 'aal2', 'session_id', tests.uid('s2_u_medecin'))
    -- Sans second facteur (aal1) : depuis la migration 20261217000100, plus aucun accès aux dossiers.
    when 'medecin1' then jsonb_build_object('sub', tests.uid('u_medecin'), 'role', 'authenticated', 'aal', 'aal1', 'session_id', tests.uid('s1_u_medecin'))
    when 'revoked' then jsonb_build_object('sub', tests.uid('u_revoked'), 'role', 'authenticated', 'aal', 'aal2', 'session_id', tests.uid('s2_u_revoked'))
    -- Par défaut, le personnel est en session aal2 (mot de passe + TOTP).
    else jsonb_build_object('sub', tests.uid('u_' || actor), 'role', 'authenticated', 'aal', 'aal2', 'session_id', tests.uid('s2_u_' || actor))
  end
$$;

create or replace function tests.run_as(actor text, stmt text) returns text
language plpgsql as $$
declare
  n bigint;
  result text;
begin
  perform set_config('request.jwt.claims', coalesce(tests.claims(actor)::text, ''), true);
  if actor = 'anon' then set local role anon; else set local role authenticated; end if;
  begin
    execute stmt into n;
    if coalesce(n, 0) > 0 then
      raise exception using errcode = 'P0001', message = '__allowed__';
    end if;
    result := 'denied';
  exception
    when others then
      if sqlerrm = '__allowed__' then result := 'allowed';
      elsif sqlstate = '42501' then result := 'denied';
      else result := 'error:' || sqlstate || ' ' || sqlerrm;
      end if;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return result;
end;
$$;

-- Instruction de test pour une opération sur la ligne témoin d'une table.
create or replace function tests.op_sql(tbl text, op text, row_id text, overrides jsonb, update_col text) returns text
language plpgsql as $$
declare
  id_literal text := quote_literal(row_id);
  template jsonb;
  cols text;
  pk text;
begin
  select a.attname into pk
  from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
  where i.indrelid = ('public.' || tbl)::regclass and i.indisprimary;
  if op = 'select' then
    return format('select count(*) from public.%I where %I::text = %s', tbl, pk, id_literal);
  elsif op = 'update' then
    return format('with u as (update public.%1$I set %2$I = %2$I where %4$I::text = %3$s returning 1) select count(*) from u', tbl, update_col, id_literal, pk);
  elsif op = 'delete' then
    return format('with d as (delete from public.%I where %I::text = %s returning 1) select count(*) from d', tbl, pk, id_literal);
  end if;
  -- insert : copie de la ligne témoin, nouvel identifiant, champs écrasés.
  execute format('select to_jsonb(t) from public.%I t where %I::text = %s', tbl, pk, id_literal) into template;
  template := template || coalesce(overrides, '{}'::jsonb);
  select string_agg(quote_ident(c.column_name), ', ' order by c.ordinal_position) into cols
  from information_schema.columns c
  where c.table_schema = 'public' and c.table_name = tbl
    and c.is_generated = 'NEVER' and coalesce(c.identity_generation, '') <> 'ALWAYS'
    and (c.column_name <> 'id' or c.data_type <> 'uuid');
  return format(
    'with i as (insert into public.%1$I (%2$s) select %2$s from jsonb_populate_record(null::public.%1$I, %3$L::jsonb) returning 1) select count(*) from i',
    tbl, cols, template - 'id');
end;
$$;

-- Identité de l'acteur sans changer de rôle Postgres (tests de déclencheurs).
create or replace function tests.set_claims(actor text) returns void
language sql as $$ select set_config('request.jwt.claims', coalesce(tests.claims(actor)::text, ''), true) $$;

create or replace function tests.clear_claims() returns void
language sql as $$ select set_config('request.jwt.claims', '', true) $$;

-- Valeur renvoyée par une requête exécutée avec l'identité et le rôle de l'acteur.
create or replace function tests.value_as(actor text, stmt text) returns text
language plpgsql as $$
declare
  v text;
begin
  perform set_config('request.jwt.claims', coalesce(tests.claims(actor)::text, ''), true);
  if actor = 'anon' then set local role anon; else set local role authenticated; end if;
  begin
    execute stmt into v;
  exception when others then
    v := 'error:' || sqlstate;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- Validation clinique enregistrée comme dans l'application : compte du
-- pédiatre désigné (u_medecin), session aal2.
create or replace function tests.clinical_validate(p_set uuid, p_outcome text default 'passed') returns uuid
language plpgsql as $$
declare
  v uuid;
begin
  perform set_config('request.jwt.claims', tests.claims('medecin_aal2')::text, true);
  v := public.record_clinical_validation(p_set, p_outcome, 'Validation écrite fictive (test)', repeat('c', 64), current_date);
  perform set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
