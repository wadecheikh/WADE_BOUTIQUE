-- =============================================================================
-- Migration 0300 — Données médicales.
-- Lecture : médecin, sage-femme / infirmier, lecture seule, ou accès accordé.
-- Écriture : médecin, sage-femme / infirmier. Diagnostic et prescription :
-- médecin uniquement. Aucune suppression ; les corrections sont versionnées.
--
-- Les bornes inscrites ici sont des contrôles de saisie (types, unités, ordre
-- des dates, Apgar 0–10, terme 22–45 SA retenu dans l'architecture validée).
-- Les plages de plausibilité cliniques ne sont PAS codées : elles sont
-- configurables (validation_rules) et validées par le pédiatre référent.
-- =============================================================================

create type public.delivery_mode as enum ('voie_basse', 'voie_basse_instrumentale', 'cesarienne', 'inconnu');
create type public.measurement_kind as enum ('weight', 'length', 'height', 'head_circumference', 'mid_upper_arm_circumference');
create type public.measurement_context as enum ('birth', 'consultation', 'hospitalization', 'followup');
create type public.measurement_position as enum ('recumbent', 'standing');
create type public.feeding_mode as enum ('allaitement_exclusif', 'allaitement_mixte', 'lait_artificiel', 'diversification', 'autre');
create type public.patient_outcome_kind as enum ('suivi_en_cours', 'sortie_du_programme', 'transfere', 'perdu_de_vue', 'decede');
create type public.lbw_followup_kind as enum ('methode_kangourou', 'suivi_nutritionnel', 'autre');
create type public.quality_flag_status as enum ('ouvert', 'confirme', 'corrige');

-- -----------------------------------------------------------------------------
-- Naissance
-- -----------------------------------------------------------------------------
create table public.prenatal_treatments (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null unique references public.patients (id) on delete restrict,
  facility_id uuid not null references public.facilities (id) on delete restrict,
  antenatal_corticosteroids boolean,
  antenatal_visits_count integer check (antenatal_visits_count is null or antenatal_visits_count between 0 and 50),
  notes text check (notes is null or length(notes) <= 4000),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);

create table public.deliveries (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null unique references public.patients (id) on delete restrict,
  facility_id uuid not null references public.facilities (id) on delete restrict,
  gestational_age_weeks integer check (gestational_age_weeks is null or gestational_age_weeks between 22 and 45),
  gestational_age_days integer check (gestational_age_days is null or gestational_age_days between 0 and 6),
  gestational_age_total_days integer generated always as (gestational_age_weeks * 7 + coalesce(gestational_age_days, 0)) stored,
  gestational_age_method text check (gestational_age_method is null or gestational_age_method in ('ddr', 'echographie_precoce', 'echographie_tardive', 'examen_clinique', 'inconnu')),
  mode public.delivery_mode not null default 'inconnu',
  is_multiple_birth boolean,
  birth_order integer check (birth_order is null or birth_order between 1 and 8),
  resuscitation_performed boolean,
  notes text check (notes is null or length(notes) <= 4000),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id),
  check (gestational_age_days is null or gestational_age_weeks is not null)
);

create table public.birth_measurements (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null unique references public.patients (id) on delete restrict,
  facility_id uuid not null references public.facilities (id) on delete restrict,
  apgar_1 integer check (apgar_1 is null or apgar_1 between 0 and 10),
  apgar_5 integer check (apgar_5 is null or apgar_5 between 0 and 10),
  apgar_10 integer check (apgar_10 is null or apgar_10 between 0 and 10),
  temperature_celsius numeric(4, 1) check (temperature_celsius is null or temperature_celsius > 0),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);

-- Catalogue des signes de danger : global (facility_id null) ou propre à un
-- établissement. Libellés saisis par l'établissement, aucun texte médical imposé.
create table public.danger_signs (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid references public.facilities (id) on delete restrict,
  code text not null check (code ~ '^[a-z0-9_]{2,40}$'),
  label text not null check (length(trim(label)) between 2 and 200),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);
create unique index danger_signs_code_unique on public.danger_signs (coalesce(facility_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

create table public.patient_danger_signs (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete restrict,
  facility_id uuid not null references public.facilities (id) on delete restrict,
  danger_sign_id uuid not null references public.danger_signs (id) on delete restrict,
  observed_at timestamptz not null,
  notes text check (notes is null or length(notes) <= 2000),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);
create index patient_danger_signs_patient_idx on public.patient_danger_signs (patient_id, observed_at);

-- -----------------------------------------------------------------------------
-- Hospitalisations et suivi du faible poids de naissance
-- -----------------------------------------------------------------------------
create table public.hospitalizations (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete restrict,
  facility_id uuid not null references public.facilities (id) on delete restrict,
  service_id uuid references public.services (id) on delete restrict,
  admitted_at timestamptz not null,
  discharged_at timestamptz,
  reason text check (reason is null or length(reason) <= 2000),
  discharge_notes text check (discharge_notes is null or length(discharge_notes) <= 4000),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id),
  check (discharged_at is null or discharged_at >= admitted_at)
);
create index hospitalizations_patient_idx on public.hospitalizations (patient_id, admitted_at);

create table public.lbw_followups (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete restrict,
  facility_id uuid not null references public.facilities (id) on delete restrict,
  kind public.lbw_followup_kind not null,
  started_on date not null,
  ended_on date,
  notes text check (notes is null or length(notes) <= 4000),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id),
  check (ended_on is null or ended_on >= started_on)
);
create index lbw_followups_patient_idx on public.lbw_followups (patient_id);

create table public.lbw_followup_events (
  id uuid primary key default gen_random_uuid(),
  followup_id uuid not null references public.lbw_followups (id) on delete restrict,
  patient_id uuid not null references public.patients (id) on delete restrict,
  facility_id uuid not null references public.facilities (id) on delete restrict,
  occurred_at timestamptz not null,
  event_type text not null check (length(trim(event_type)) between 2 and 80),
  notes text check (notes is null or length(notes) <= 2000),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);
create index lbw_followup_events_followup_idx on public.lbw_followup_events (followup_id, occurred_at);

-- -----------------------------------------------------------------------------
-- Consultations et mensurations
-- -----------------------------------------------------------------------------
create table public.consultations (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete restrict,
  facility_id uuid not null references public.facilities (id) on delete restrict,
  service_id uuid references public.services (id) on delete restrict,
  consulted_at timestamptz not null,
  consultation_type text not null check (length(trim(consultation_type)) between 2 and 80),
  reason text check (reason is null or length(reason) <= 2000),
  clinical_notes text check (clinical_notes is null or length(clinical_notes) <= 10000),
  -- Réservés au médecin (déclencheur ci-dessous).
  diagnosis text check (diagnosis is null or length(diagnosis) <= 4000),
  prescription text check (prescription is null or length(prescription) <= 4000),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);
create index consultations_patient_idx on public.consultations (patient_id, consulted_at);

create function private.consultations_physician_fields() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Les écritures système (clé service_role, sans utilisateur) ne sont pas
  -- concernées ; pour un utilisateur, seul un médecin de l'établissement peut
  -- renseigner ou modifier diagnostic et prescription.
  if auth.uid() is null then
    return new;
  end if;
  if (tg_op = 'INSERT' and (new.diagnosis is not null or new.prescription is not null))
     or (tg_op = 'UPDATE' and (new.diagnosis is distinct from old.diagnosis or new.prescription is distinct from old.prescription)) then
    if not (new.facility_id = any (private.physician_facilities())) then
      perform private.deny('Diagnostic et prescription sont réservés au médecin.');
    end if;
  end if;
  return new;
end;
$$;

-- Source unique des courbes. Valeur et unité d'origine conservées ; valeur
-- normalisée en g (poids) ou cm (longueurs).
create table public.measurements (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete restrict,
  facility_id uuid not null references public.facilities (id) on delete restrict,
  consultation_id uuid references public.consultations (id) on delete restrict,
  hospitalization_id uuid references public.hospitalizations (id) on delete restrict,
  context public.measurement_context not null,
  kind public.measurement_kind not null,
  measured_at timestamptz not null,
  raw_value numeric not null check (raw_value > 0),
  raw_unit text not null check (raw_unit in ('g', 'kg', 'cm', 'mm', 'm')),
  value_normalized numeric not null check (value_normalized > 0),
  normalized_unit text not null check (normalized_unit in ('g', 'cm')),
  position public.measurement_position,
  notes text check (notes is null or length(notes) <= 1000),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id),
  check ((kind = 'weight') = (normalized_unit = 'g')),
  check ((kind = 'weight') = (raw_unit in ('g', 'kg'))),
  check (position is null or kind in ('length', 'height'))
);
create index measurements_patient_idx on public.measurements (patient_id, kind, measured_at);

-- La valeur normalisée est recalculée par la base à partir de la valeur saisie :
-- elle ne peut pas diverger de la valeur d'origine.
create function private.measurements_normalize() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.value_normalized := case new.raw_unit
    when 'g' then new.raw_value
    when 'kg' then new.raw_value * 1000
    when 'cm' then new.raw_value
    when 'mm' then new.raw_value / 10
    when 'm' then new.raw_value * 100
  end;
  new.normalized_unit := case when new.kind = 'weight' then 'g' else 'cm' end;
  if new.consultation_id is not null and not exists (
    select 1 from public.consultations c where c.id = new.consultation_id and c.patient_id = new.patient_id
  ) then
    perform private.deny('La consultation n''appartient pas à ce patient.');
  end if;
  return new;
end;
$$;

create table public.feeding_history (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete restrict,
  facility_id uuid not null references public.facilities (id) on delete restrict,
  mode public.feeding_mode not null,
  valid_from date not null,
  valid_to date,
  notes text check (notes is null or length(notes) <= 1000),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id),
  check (valid_to is null or valid_to >= valid_from)
);
create index feeding_history_patient_idx on public.feeding_history (patient_id, valid_from);

create table public.patient_outcomes (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete restrict,
  facility_id uuid not null references public.facilities (id) on delete restrict,
  outcome public.patient_outcome_kind not null,
  occurred_on date not null,
  notes text check (notes is null or length(notes) <= 2000),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);
create index patient_outcomes_patient_idx on public.patient_outcomes (patient_id, occurred_on);

-- Valeurs inhabituelles : jamais supprimées, signalées puis confirmées ou corrigées.
create table public.data_quality_flags (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete restrict,
  facility_id uuid not null references public.facilities (id) on delete restrict,
  measurement_id uuid references public.measurements (id) on delete restrict,
  rule_code text not null check (length(rule_code) between 2 and 80),
  status public.quality_flag_status not null default 'ouvert',
  resolution_reason text check (resolution_reason is null or length(resolution_reason) <= 2000),
  resolved_at timestamptz,
  resolved_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id),
  check (status = 'ouvert' or (resolution_reason is not null and length(trim(resolution_reason)) >= 5))
);
create index data_quality_flags_patient_idx on public.data_quality_flags (patient_id, status);

-- Règles de plausibilité configurables (vides par défaut : à renseigner et
-- valider par le pédiatre référent, jamais inventées).
create table public.validation_rules (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.facilities (id) on delete restrict,
  kind public.measurement_kind not null,
  unit text not null check (unit in ('g', 'cm')),
  warn_min numeric,
  warn_max numeric,
  block_min numeric,
  block_max numeric,
  source text not null check (length(trim(source)) >= 3),
  is_active boolean not null default false,
  validated_by uuid references auth.users (id),
  validated_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id),
  check (warn_min is null or warn_max is null or warn_min < warn_max),
  check (block_min is null or block_max is null or block_min < block_max),
  check (not is_active or validated_at is not null)
);

-- Documents cliniques : métadonnées ; le fichier est dans le bucket privé
-- clinical-documents, chemin {facility_id}/{patient_id}/{uuid}.
create table public.clinical_documents (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete restrict,
  facility_id uuid not null references public.facilities (id) on delete restrict,
  storage_path text not null unique,
  mime_type text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png')),
  size_bytes integer not null check (size_bytes > 0),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  title text not null check (length(trim(title)) between 2 and 200),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);
create index clinical_documents_patient_idx on public.clinical_documents (patient_id);

-- -----------------------------------------------------------------------------
-- Historique des versions : contenu des lignes AVANT chaque modification, pour
-- l'onglet « Historique » du dossier. Même RLS que la donnée d'origine ; écrit
-- uniquement par déclencheur. Le journal d'audit, lui, ne contient jamais de valeur.
-- -----------------------------------------------------------------------------
create table public.record_versions (
  id bigint generated always as identity primary key,
  patient_id uuid not null references public.patients (id) on delete restrict,
  facility_id uuid not null references public.facilities (id) on delete restrict,
  source_table text not null,
  record_id uuid not null,
  sensitivity text not null check (sensitivity in ('identity', 'clinical')),
  previous_data jsonb not null,
  changed_at timestamptz not null default now(),
  changed_by uuid
);
create index record_versions_record_idx on public.record_versions (source_table, record_id, changed_at);
create index record_versions_patient_idx on public.record_versions (patient_id);

create trigger record_versions_append_only before update or delete on public.record_versions
  for each row execute function private.forbid_update_delete();

create function private.capture_version() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  old_json jsonb := to_jsonb(old);
  pid uuid;
begin
  if (old_json - 'updated_at' - 'updated_by') = (to_jsonb(new) - 'updated_at' - 'updated_by') then
    return new;
  end if;
  pid := case when tg_table_name = 'patients' then (old_json ->> 'id')::uuid else (old_json ->> 'patient_id')::uuid end;
  insert into public.record_versions (patient_id, facility_id, source_table, record_id, sensitivity, previous_data, changed_by)
  values (pid, (old_json ->> 'facility_id')::uuid, tg_table_name, (old_json ->> 'id')::uuid, tg_argv[0], old_json, auth.uid());
  return new;
end;
$$;

create trigger patients_versions after update on public.patients
  for each row execute function private.capture_version('identity');
create trigger guardians_versions after update on public.guardians
  for each row execute function private.capture_version('identity');

-- -----------------------------------------------------------------------------
-- Déclencheurs et RLS communs aux tables cliniques
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'prenatal_treatments', 'deliveries', 'birth_measurements', 'patient_danger_signs', 'hospitalizations',
    'lbw_followups', 'lbw_followup_events', 'consultations', 'measurements', 'feeding_history',
    'patient_outcomes', 'data_quality_flags', 'clinical_documents'
  ] loop
    execute format('create trigger %1$s_0_facility before insert or update on public.%1$I
                      for each row execute function private.enforce_patient_facility()', t);
    execute format('create trigger %1$s_metadata before insert or update on public.%1$I
                      for each row execute function private.set_row_metadata()', t);
    execute format('create trigger %1$s_immutable before update on public.%1$I
                      for each row execute function private.forbid_column_change(''patient_id'', ''facility_id'')', t);
    execute format('create trigger %1$s_versions after update on public.%1$I
                      for each row execute function private.capture_version(''clinical'')', t);

    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format($p$create policy %1$s_select on public.%1$I for select to authenticated
      using (facility_id = any ((select private.clinical_reader_facilities())::uuid[])
             or patient_id = any ((select private.granted_patient_ids())::uuid[]))$p$, t);
    execute format($p$create policy %1$s_insert on public.%1$I for insert to authenticated
      with check (facility_id = any ((select private.clinical_writer_facilities())::uuid[]))$p$, t);
    execute format($p$create policy %1$s_update on public.%1$I for update to authenticated
      using (facility_id = any ((select private.clinical_writer_facilities())::uuid[]))
      with check (facility_id = any ((select private.clinical_writer_facilities())::uuid[]))$p$, t);
  end loop;
end $$;

create trigger consultations_physician_fields before insert or update on public.consultations
  for each row execute function private.consultations_physician_fields();
create trigger measurements_normalize before insert or update on public.measurements
  for each row execute function private.measurements_normalize();
-- Chemin du fichier calculé par la base, jamais fourni par le client.
create function private.clinical_documents_path() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.storage_path := new.facility_id::text || '/' || new.patient_id::text || '/' || new.id::text;
  return new;
end;
$$;
create trigger clinical_documents_path before insert on public.clinical_documents
  for each row execute function private.clinical_documents_path();
create trigger clinical_documents_frozen before update on public.clinical_documents
  for each row execute function private.forbid_column_change('id', 'storage_path', 'sha256', 'mime_type', 'size_bytes');

-- Événement de suivi : patient identique à celui du suivi.
create function private.lbw_event_consistency() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.lbw_followups f where f.id = new.followup_id and f.patient_id = new.patient_id) then
    perform private.deny('Le suivi n''appartient pas à ce patient.');
  end if;
  return new;
end;
$$;
create trigger lbw_followup_events_consistency before insert or update on public.lbw_followup_events
  for each row execute function private.lbw_event_consistency();

-- Signes de danger : catalogue
create trigger danger_signs_metadata before insert or update on public.danger_signs
  for each row execute function private.set_row_metadata();
create trigger danger_signs_immutable before update on public.danger_signs
  for each row execute function private.forbid_column_change('facility_id', 'code');
alter table public.danger_signs enable row level security;
alter table public.danger_signs force row level security;
create policy danger_signs_select on public.danger_signs for select to authenticated
  using (
    (facility_id is null and (select private.has_active_session()))
    or facility_id = any ((select private.member_facilities())::uuid[])
  );
create policy danger_signs_insert on public.danger_signs for insert to authenticated
  with check (facility_id = any ((select private.admin_facilities())::uuid[]));
create policy danger_signs_update on public.danger_signs for update to authenticated
  using (facility_id = any ((select private.admin_facilities())::uuid[]))
  with check (facility_id = any ((select private.admin_facilities())::uuid[]));

-- Règles de plausibilité : lues par les membres, gérées par l'administrateur ;
-- l'activation exige une validation datée (validated_at).
create trigger validation_rules_metadata before insert or update on public.validation_rules
  for each row execute function private.set_row_metadata();
create trigger validation_rules_immutable before update on public.validation_rules
  for each row execute function private.forbid_column_change('facility_id');
alter table public.validation_rules enable row level security;
alter table public.validation_rules force row level security;
create policy validation_rules_select on public.validation_rules for select to authenticated
  using (facility_id = any ((select private.member_facilities())::uuid[]));
create policy validation_rules_insert on public.validation_rules for insert to authenticated
  with check (facility_id = any ((select private.admin_facilities())::uuid[]));
create policy validation_rules_update on public.validation_rules for update to authenticated
  using (facility_id = any ((select private.admin_facilities())::uuid[]))
  with check (facility_id = any ((select private.admin_facilities())::uuid[]));

-- Historique des versions
alter table public.record_versions enable row level security;
alter table public.record_versions force row level security;
create policy record_versions_select on public.record_versions for select to authenticated
  using (
    patient_id = any ((select private.granted_patient_ids())::uuid[])
    or (sensitivity = 'clinical' and facility_id = any ((select private.clinical_reader_facilities())::uuid[]))
    or (sensitivity = 'identity' and facility_id = any ((select private.member_facilities())::uuid[]))
  );
