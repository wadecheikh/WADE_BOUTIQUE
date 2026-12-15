-- =============================================================================
-- Migration 20261216000100 — Import des référentiels officiels de croissance.
--
-- Chaîne : fichier officiel téléchargé à la main → empreinte SHA-256 → zone de
-- staging (schéma reference_staging, jamais exposé) → rapport d'import →
-- publication à l'état « pending » → 6 contrôles enregistrés → validation
-- clinique (compte du pédiatre / néonatologiste désigné) → activation.
-- Le schéma growth_reference_* fourni par le porteur du projet n'est pas
-- modifié : les empreintes par fichier et les contrôles sont dans des tables
-- ajoutées à côté.
-- =============================================================================

create schema if not exists reference_staging;
revoke all on schema reference_staging from public;
-- Aucun accès pour anon / authenticated : seuls les scripts d'import, avec une
-- connexion d'administration, y écrivent.

create table reference_staging.import_batches (
  id uuid primary key default gen_random_uuid(),
  family text not null check (family in ('who-0-5', 'who-5-19', 'intergrowth-newborn', 'intergrowth-very-preterm', 'intergrowth-preterm-postnatal')),
  set_code text not null unique check (set_code ~ '^[a-z0-9-]+@[A-Za-z0-9._-]+$'),
  set_version text not null,
  name text not null,
  publisher text not null,
  population text not null,
  reference_type text not null,
  source_url text not null check (source_url ~ '^https://(www\.who\.int|intergrowth21\.com)/'),
  license_name text,
  license_url text,
  valid_from date,
  importer_user_id uuid not null references auth.users (id),
  importer_label text not null check (length(trim(importer_label)) >= 2),
  status text not null default 'staged' check (status in ('staged', 'rejected', 'published')),
  published_set_id uuid references public.growth_reference_sets (id),
  created_at timestamptz not null default now(),
  unique (family, set_version)
);

create table reference_staging.import_files (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references reference_staging.import_batches (id),
  original_name text not null,
  extension text not null check (extension in ('xlsx', 'csv')),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  size_bytes bigint not null check (size_bytes > 0),
  storage_path text not null,
  sheet_name text,
  indicator text not null check (indicator ~ '^[a-z0-9_]+$'),
  sex text not null check (sex in ('female', 'male', 'combined')),
  age_basis text not null,
  age_unit text not null,
  measurement_unit text not null,
  min_x numeric not null,
  max_x numeric not null,
  row_count integer not null check (row_count > 0),
  report jsonb not null,
  report_sha256 text not null check (report_sha256 ~ '^[0-9a-f]{64}$'),
  imported_at timestamptz not null default now(),
  unique (batch_id, indicator, sex)
);

create table reference_staging.staged_values (
  file_id uuid not null references reference_staging.import_files (id),
  row_number integer not null,
  x_value numeric not null,
  gestational_days integer,
  l_value numeric, m_value numeric, s_value numeric,
  z_minus_3 numeric, z_minus_2 numeric, z_minus_1 numeric, z_0 numeric, z_plus_1 numeric, z_plus_2 numeric, z_plus_3 numeric,
  p3 numeric, p10 numeric, p50 numeric, p90 numeric, p97 numeric,
  source_row text not null,
  primary key (file_id, x_value)
);

-- Un lot publié ou rejeté est figé ; ses fichiers et valeurs aussi.
create function private.staging_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  batch_status text;
  row_data jsonb := to_jsonb(coalesce(new, old));
begin
  if tg_table_name = 'import_batches' then
    if tg_op = 'DELETE' then
      perform private.deny('Un lot d''import n''est jamais supprimé : le rejeter.');
    end if;
    if old.status <> 'staged' then
      perform private.deny('Lot figé.');
    end if;
    if (to_jsonb(new) - 'status' - 'published_set_id') is distinct from (to_jsonb(old) - 'status' - 'published_set_id') then
      perform private.deny('Les métadonnées d''un lot ne changent pas : créer une nouvelle version.');
    end if;
    return new;
  end if;
  if tg_table_name = 'import_files' then
    select b.status into batch_status from reference_staging.import_batches b where b.id = (row_data ->> 'batch_id')::uuid;
  else
    select b.status into batch_status
    from reference_staging.import_files f join reference_staging.import_batches b on b.id = f.batch_id
    where f.id = (row_data ->> 'file_id')::uuid;
  end if;
  if tg_op <> 'INSERT' then
    perform private.deny('Les fichiers et valeurs importés ne sont jamais modifiés : réimporter dans une nouvelle version.');
  end if;
  if batch_status is distinct from 'staged' then
    perform private.deny('Lot figé.');
  end if;
  return new;
end;
$$;
create trigger import_batches_guard before update or delete on reference_staging.import_batches
  for each row execute function private.staging_guard();
create trigger import_files_guard before insert or update or delete on reference_staging.import_files
  for each row execute function private.staging_guard();
create trigger staged_values_guard before insert or update or delete on reference_staging.staged_values
  for each row execute function private.staging_guard();

-- -----------------------------------------------------------------------------
-- Fichiers sources d'une série publiée (empreinte, chemin de stockage).
-- -----------------------------------------------------------------------------
create table public.growth_reference_sources (
  id uuid primary key default gen_random_uuid(),
  series_id uuid not null unique references public.growth_reference_series (id),
  original_name text not null,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  storage_path text not null,
  sheet_name text,
  import_report_sha256 text not null check (import_report_sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
create trigger growth_reference_sources_append_only before update or delete on public.growth_reference_sources
  for each row execute function private.forbid_update_delete();

-- -----------------------------------------------------------------------------
-- Validateurs cliniques désignés (pédiatre ou néonatologiste). La désignation
-- est une décision de la direction médicale, enregistrée par un administrateur
-- technique (connexion d'administration) ; elle n'est jamais supprimée, seulement
-- révoquée. Le rôle « medecin » seul ne suffit pas : il n'atteste pas la spécialité.
-- -----------------------------------------------------------------------------
create table public.growth_reference_validators (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id),
  specialty text not null check (specialty in ('pediatre', 'neonatologiste')),
  designated_by_label text not null check (length(trim(designated_by_label)) >= 2),
  designation_evidence text not null check (length(trim(designation_evidence)) >= 10),
  designated_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_reason text,
  check ((revoked_at is null) = (revoked_reason is null))
);
create unique index growth_reference_validators_active on public.growth_reference_validators (user_id) where revoked_at is null;

create function private.growth_reference_validators_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    perform private.deny('Une désignation n''est jamais supprimée : la révoquer.');
  end if;
  if old.revoked_at is not null
     or (to_jsonb(new) - 'revoked_at' - 'revoked_reason') is distinct from (to_jsonb(old) - 'revoked_at' - 'revoked_reason') then
    perform private.deny('Seule la révocation d''une désignation active est possible.');
  end if;
  return new;
end;
$$;
create trigger growth_reference_validators_guard before update or delete on public.growth_reference_validators
  for each row execute function private.growth_reference_validators_guard();

-- -----------------------------------------------------------------------------
-- Les 6 contrôles obligatoires avant validation clinique et activation.
-- -----------------------------------------------------------------------------
create type public.growth_reference_gate as enum (
  'import_report',            -- rapport d'import sans erreur
  'sha256_check',             -- empreinte des fichiers vérifiée
  'automated_tests',          -- tests automatisés de l'application réussis
  'official_tool_comparison', -- comparaison avec WHO Anthro / AnthroPlus / calculateurs INTERGROWTH-21st
  'clinical_validation',      -- validation écrite du pédiatre ou néonatologiste
  'license_check'             -- vérification des droits d'utilisation
);

create table public.growth_reference_validations (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity unique,
  reference_set_id uuid not null references public.growth_reference_sets (id),
  gate public.growth_reference_gate not null,
  outcome text not null check (outcome in ('passed', 'failed')),
  evidence text not null check (length(trim(evidence)) >= 10),
  evidence_sha256 text check (evidence_sha256 is null or evidence_sha256 ~ '^[0-9a-f]{64}$'),
  approver_name text,
  approver_function text,
  decided_on date not null,
  recorded_by uuid not null references auth.users (id),
  recorded_at timestamptz not null default now(),
  -- Décisions humaines : nom, fonction et pièce signée (empreinte) obligatoires.
  check (gate not in ('clinical_validation', 'license_check', 'official_tool_comparison')
         or (approver_name is not null and approver_function is not null and evidence_sha256 is not null))
);
create index growth_reference_validations_set_idx on public.growth_reference_validations (reference_set_id, gate, recorded_at);
create trigger growth_reference_validations_append_only before update or delete on public.growth_reference_validations
  for each row execute function private.forbid_update_delete();

create function private.growth_reference_validations_stamp() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.recorded_at := clock_timestamp();
  if new.decided_on > current_date then
    raise exception using errcode = '23514', message = 'La date de décision ne peut pas être dans le futur.';
  end if;
  if not exists (select 1 from public.growth_reference_sets s where s.id = new.reference_set_id and s.validation_status = 'pending') then
    perform private.deny('Les contrôles ne s''enregistrent que sur un référentiel en attente.');
  end if;
  -- La validation clinique ne passe que par public.record_clinical_validation,
  -- appelée depuis le compte du pédiatre / néonatologiste désigné.
  if new.gate = 'clinical_validation' and (
       current_setting('app.clinical_validation', true) is distinct from 'on'
       or new.recorded_by is distinct from auth.uid()
       or not exists (select 1 from public.growth_reference_validators v
                      where v.user_id = new.recorded_by and v.revoked_at is null)) then
    perform private.deny('La validation clinique s''enregistre uniquement depuis le compte du pédiatre ou néonatologiste désigné.');
  end if;
  return new;
end;
$$;
create trigger growth_reference_validations_stamp before insert on public.growth_reference_validations
  for each row execute function private.growth_reference_validations_stamp();

-- Contrôles manquants ou en échec (dernier enregistrement par contrôle).
create function private.growth_reference_missing_gates(p_set uuid) returns public.growth_reference_gate[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(g order by g), '{}')
  from unnest(enum_range(null::public.growth_reference_gate)) g
  where coalesce((
    select v.outcome from public.growth_reference_validations v
    where v.reference_set_id = p_set and v.gate = g
    order by v.seq desc limit 1
  ), 'missing') <> 'passed'
$$;

-- Validation clinique depuis le compte du validateur désigné : session active,
-- double authentification (aal2), rôle médecin actif, désignation en cours,
-- et séparation des tâches (l'importateur du référentiel ne le valide pas).
-- Nom et fonction proviennent du profil et de la désignation, jamais du client.
create function public.record_clinical_validation(
  p_set uuid, p_outcome text, p_evidence text, p_evidence_sha256 text, p_decided_on date
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_validator public.growth_reference_validators;
  v_name text;
  v_importer uuid;
  v_id uuid;
begin
  if not private.has_active_session() or not private.is_aal2() then
    perform private.deny('Validation clinique : session active avec double authentification requise.');
  end if;
  if cardinality(private.physician_facilities()) = 0 then
    perform private.deny('Validation clinique : rôle médecin actif requis.');
  end if;
  select * into v_validator from public.growth_reference_validators
  where user_id = auth.uid() and revoked_at is null;
  if v_validator.id is null then
    perform private.deny('Ce compte n''est pas désigné comme validateur clinique des référentiels.');
  end if;
  select s.imported_by into v_importer from public.growth_reference_sets s where s.id = p_set;
  if v_importer = auth.uid() then
    perform private.deny('Séparation des tâches : l''importateur d''un référentiel ne peut pas le valider.');
  end if;
  select p.display_name into v_name from public.profiles p where p.id = auth.uid();

  perform set_config('app.clinical_validation', 'on', true);
  insert into public.growth_reference_validations (reference_set_id, gate, outcome, evidence, evidence_sha256,
                                                   approver_name, approver_function, decided_on, recorded_by)
  values (p_set, 'clinical_validation', p_outcome, p_evidence, p_evidence_sha256, v_name,
          case v_validator.specialty when 'pediatre' then 'Pédiatre' else 'Néonatologiste' end,
          p_decided_on, auth.uid())
  returning id into v_id;
  perform set_config('app.clinical_validation', '', true);
  return v_id;
end;
$$;
revoke all on function public.record_clinical_validation(uuid, text, text, text, date) from public, anon;
grant execute on function public.record_clinical_validation(uuid, text, text, text, date) to authenticated;

-- -----------------------------------------------------------------------------
-- Garde renforcée des référentiels :
--   * validation clinique impossible sans les 6 contrôles réussis ;
--   * un référentiel cité par un résultat de patient n'est plus jamais modifié
--     (seul son retrait reste possible) ;
--   * aucune suppression d'un référentiel qui a été publié.
-- -----------------------------------------------------------------------------
create or replace function private.growth_sets_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  missing public.growth_reference_gate[];
  used boolean;
begin
  if tg_op = 'DELETE' then
    if old.validation_status <> 'pending'
       or exists (select 1 from public.growth_results r where r.reference_set_id = old.id)
       or exists (select 1 from public.growth_reference_validations v where v.reference_set_id = old.id) then
      perform private.deny('Ce référentiel ne peut pas être supprimé : le retirer ou le rejeter.');
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    used := exists (select 1 from public.growth_results r where r.reference_set_id = old.id)
            -- dès le premier contrôle enregistré, la fiche est figée comme ses valeurs
            or exists (select 1 from public.growth_reference_validations v where v.reference_set_id = old.id);
    if (old.validation_status <> 'pending' or used)
       and (to_jsonb(new) - 'validation_status' - 'is_active') is distinct from (to_jsonb(old) - 'validation_status' - 'is_active') then
      perform private.deny('Référentiel figé : importer une nouvelle version.');
    end if;
    if new.validation_status is distinct from old.validation_status then
      if not (
        (old.validation_status = 'pending' and new.validation_status in ('clinically_validated', 'rejected'))
        or (old.validation_status = 'clinically_validated' and new.validation_status = 'retired')
      ) then
        perform private.deny(format('Transition de statut interdite : %s → %s.', old.validation_status, new.validation_status));
      end if;
      if new.validation_status = 'clinically_validated' then
        missing := private.growth_reference_missing_gates(new.id);
        if cardinality(missing) > 0 then
          perform private.deny('Validation refusée, contrôles manquants ou en échec : ' || array_to_string(missing, ', '));
        end if;
      end if;
    end if;
  end if;

  if tg_op = 'INSERT' and new.validation_status <> 'pending' then
    perform private.deny('Un référentiel est toujours importé à l''état « pending ».');
  end if;
  if new.is_active and new.validation_status <> 'clinically_validated' then
    perform private.deny('Seul un référentiel cliniquement validé peut être actif.');
  end if;
  if new.file_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '23514', message = 'file_sha256 doit être une empreinte sha256 hexadécimale.';
  end if;
  return new;
end;
$$;

create or replace function private.growth_children_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  set_id uuid;
  set_status text;
  row_data jsonb := to_jsonb(coalesce(new, old));
begin
  if tg_table_name = 'growth_reference_series' then
    set_id := (row_data ->> 'reference_set_id')::uuid;
  else
    select r.reference_set_id into set_id from public.growth_reference_series r where r.id = (row_data ->> 'series_id')::uuid;
  end if;
  select s.validation_status into set_status from public.growth_reference_sets s where s.id = set_id;
  if set_status is distinct from 'pending'
     or exists (select 1 from public.growth_results r where r.reference_set_id = set_id)
     or exists (select 1 from public.growth_reference_validations v where v.reference_set_id = set_id) then
    perform private.deny('Les séries et valeurs d''un référentiel publié, contrôlé ou utilisé ne peuvent pas être modifiées.');
  end if;
  if tg_op = 'UPDATE' and (
    (to_jsonb(new) -> 'reference_set_id') is distinct from (to_jsonb(old) -> 'reference_set_id')
    or (to_jsonb(new) -> 'series_id') is distinct from (to_jsonb(old) -> 'series_id')
  ) then
    perform private.deny('Une série ou une valeur ne peut pas changer de rattachement.');
  end if;
  return coalesce(new, old);
end;
$$;

-- -----------------------------------------------------------------------------
-- Publication d'un lot : copie fidèle du staging vers les tables de référence,
-- à l'état « pending » et inactif. Exécutée par le script de publication.
-- -----------------------------------------------------------------------------
create function reference_staging.publish_batch(p_batch uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  b reference_staging.import_batches;
  f record;
  v_set uuid;
  v_series uuid;
  v_manifest text;
begin
  select * into b from reference_staging.import_batches where id = p_batch for update;
  if b.id is null or b.status <> 'staged' then
    raise exception 'Lot introuvable ou déjà traité.';
  end if;
  if not exists (select 1 from reference_staging.import_files where batch_id = p_batch) then
    raise exception 'Lot vide.';
  end if;
  -- La base vérifie elle-même ce que le script a contrôlé (défense en profondeur).
  if exists (select 1 from reference_staging.import_files
             where batch_id = p_batch and coalesce(report ->> 'status', '') <> 'success') then
    raise exception 'Publication refusée : au moins un rapport d''import n''est pas réussi.';
  end if;
  if exists (select 1 from reference_staging.import_files imp
             where imp.batch_id = p_batch
               and imp.row_count <> (select count(*) from reference_staging.staged_values sv where sv.file_id = imp.id)) then
    raise exception 'Publication refusée : le nombre de lignes chargées diffère du rapport d''import.';
  end if;
  -- Empreinte du lot : SHA-256 de la liste triée des empreintes de fichiers.
  select encode(sha256(convert_to(string_agg(sha256, E'\n' order by sha256), 'UTF8')), 'hex') into v_manifest
  from reference_staging.import_files where batch_id = p_batch;

  insert into public.growth_reference_sets (code, name, publisher, version, population, reference_type, source_url,
                                            license_name, license_url, valid_from, imported_by, file_sha256)
  values (b.set_code, b.name, b.publisher, b.set_version, b.population, b.reference_type, b.source_url,
          b.license_name, b.license_url, b.valid_from, b.importer_user_id, v_manifest)
  returning id into v_set;

  for f in select * from reference_staging.import_files where batch_id = p_batch order by indicator, sex loop
    insert into public.growth_reference_series (reference_set_id, indicator, sex, age_basis, age_unit, measurement_unit, min_age, max_age)
    values (v_set, f.indicator, f.sex, f.age_basis, f.age_unit, f.measurement_unit, f.min_x, f.max_x)
    returning id into v_series;
    insert into public.growth_reference_values (series_id, x_value, gestational_days, l_value, m_value, s_value,
      z_minus_3, z_minus_2, z_minus_1, z_0, z_plus_1, z_plus_2, z_plus_3, p3, p10, p50, p90, p97, source_row)
    select v_series, x_value, gestational_days, l_value, m_value, s_value,
      z_minus_3, z_minus_2, z_minus_1, z_0, z_plus_1, z_plus_2, z_plus_3, p3, p10, p50, p90, p97, source_row
    from reference_staging.staged_values where file_id = f.id order by x_value;
    insert into public.growth_reference_sources (series_id, original_name, sha256, storage_path, sheet_name, import_report_sha256)
    values (v_series, f.original_name, f.sha256, f.storage_path, f.sheet_name, f.report_sha256);
  end loop;

  update reference_staging.import_batches set status = 'published', published_set_id = v_set where id = p_batch;
  return v_set;
end;
$$;
revoke all on function reference_staging.publish_batch(uuid) from public;

-- -----------------------------------------------------------------------------
-- Stockage des fichiers officiels et des pièces signées : bucket privé, sans
-- aucune politique (accès réservé à la clé service_role des scripts).
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('reference-sources', 'reference-sources', false, 52428800,
        array['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/csv', 'application/pdf', 'application/json'])
on conflict (id) do update set public = false;

-- -----------------------------------------------------------------------------
-- RLS et audit
-- -----------------------------------------------------------------------------
alter table public.growth_reference_sources enable row level security;
alter table public.growth_reference_sources force row level security;
create policy growth_reference_sources_select on public.growth_reference_sources for select to authenticated
  using ((select private.has_active_session()));

alter table public.growth_reference_validations enable row level security;
alter table public.growth_reference_validations force row level security;
-- Noms et fonctions des validateurs : administrateurs (aal2) uniquement.
create policy growth_reference_validations_select on public.growth_reference_validations for select to authenticated
  using (cardinality((select private.admin_facilities())::uuid[]) > 0);

create trigger growth_reference_validations_audit after insert on public.growth_reference_validations
  for each row execute function private.audit_row_change();

alter table public.growth_reference_validators enable row level security;
alter table public.growth_reference_validators force row level security;
-- Noms et fonctions des validateurs : administrateurs (aal2) uniquement.
create policy growth_reference_validators_select on public.growth_reference_validators for select to authenticated
  using (cardinality((select private.admin_facilities())::uuid[]) > 0);
create trigger growth_reference_validators_audit after insert or update on public.growth_reference_validators
  for each row execute function private.audit_row_change();
revoke all on public.growth_reference_validators from anon, authenticated;
grant select on public.growth_reference_validators to authenticated;

revoke all on public.growth_reference_sources, public.growth_reference_validations from anon, authenticated;
grant select on public.growth_reference_sources, public.growth_reference_validations to authenticated;
-- Liste des contrôles manquants (sans noms) : utile à l'écran du validateur.
grant execute on function private.growth_reference_missing_gates(uuid) to authenticated;
