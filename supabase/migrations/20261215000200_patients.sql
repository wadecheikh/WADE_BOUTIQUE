-- =============================================================================
-- Migration 0200 — Identité du patient, responsables légaux, accès accordés,
-- brouillons. Données administratives séparées des données médicales.
-- =============================================================================

create type public.patient_sex as enum ('feminin', 'masculin', 'indetermine');
create type public.patient_status as enum ('actif', 'transfere', 'perdu_de_vue', 'sorti', 'decede');
create type public.guardian_relationship as enum ('mere', 'pere', 'tuteur_legal', 'autre');
create type public.access_grant_kind as enum ('transfert', 'avis', 'urgence');

-- -----------------------------------------------------------------------------
-- Patients
-- -----------------------------------------------------------------------------
create table public.patients (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.facilities (id) on delete restrict,
  service_id uuid references public.services (id) on delete restrict,
  patient_number text not null,
  last_name text not null check (length(trim(last_name)) between 1 and 100),
  first_name text check (first_name is null or length(trim(first_name)) between 1 and 100),
  sex public.patient_sex not null,
  birth_date date not null,
  birth_time time,
  birth_place text check (birth_place is null or length(birth_place) <= 200),
  status public.patient_status not null default 'actif',
  search_text text generated always as (lower(last_name || ' ' || coalesce(first_name, ''))) stored,
  archived_at timestamptz,
  archived_by uuid references auth.users (id),
  archive_reason text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id),
  unique (facility_id, patient_number),
  check (archived_at is null or (archive_reason is not null and length(trim(archive_reason)) >= 5))
);
create index patients_facility_idx on public.patients (facility_id, last_name);
create index patients_search_trgm on public.patients using gin (search_text extensions.gin_trgm_ops);

-- Numéro de dossier CODE-AAAA-000123, attribué par la base, sans doublon même en
-- cas de créations simultanées (verrou de ligne sur le compteur).
create function private.assign_patient_number() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  fac_code text;
  yr integer := extract(year from now() at time zone 'UTC')::integer;
  next_value integer;
begin
  select code into fac_code from public.facilities where id = new.facility_id;
  insert into private.facility_counters as c (facility_id, year, last_value)
    values (new.facility_id, yr, 1)
    on conflict (facility_id, year) do update set last_value = c.last_value + 1
    returning last_value into next_value;
  new.patient_number := format('%s-%s-%s', fac_code, yr, lpad(next_value::text, 6, '0'));
  return new;
end;
$$;

create function private.patients_checks() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.birth_date > (now() at time zone 'UTC')::date + 1 then
    raise exception using errcode = '23514', message = 'La date de naissance ne peut pas être dans le futur.';
  end if;
  if tg_op = 'UPDATE' and new.archived_at is distinct from old.archived_at then
    if old.archived_at is not null and new.archived_at is not null then
      perform private.deny('La date d''archivage ne peut pas être modifiée.');
    end if;
    new.archived_by := case when new.archived_at is null then null else auth.uid() end;
    if new.archived_at is not null then new.archived_at := now(); end if;
  end if;
  if new.service_id is not null and not exists (
    select 1 from public.services s where s.id = new.service_id and s.facility_id = new.facility_id
  ) then
    perform private.deny('Le service n''appartient pas à l''établissement du patient.');
  end if;
  return new;
end;
$$;

create trigger patients_number before insert on public.patients
  for each row execute function private.assign_patient_number();
create trigger patients_metadata before insert or update on public.patients
  for each row execute function private.set_row_metadata();
create trigger patients_checks before insert or update on public.patients
  for each row execute function private.patients_checks();
create trigger patients_immutable before update on public.patients
  for each row execute function private.forbid_column_change('facility_id', 'patient_number');

-- -----------------------------------------------------------------------------
-- Cohérence établissement / patient pour toutes les tables rattachées à un
-- patient : facility_id est recopié depuis le patient et ne peut pas diverger.
-- -----------------------------------------------------------------------------
create function private.enforce_patient_facility() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  patient_facility uuid;
begin
  select facility_id into patient_facility from public.patients where id = new.patient_id;
  if patient_facility is null then
    raise exception using errcode = '23503', message = 'Patient inconnu.';
  end if;
  if new.facility_id is null then
    new.facility_id := patient_facility;
  elsif new.facility_id <> patient_facility then
    perform private.deny('facility_id doit être celui du patient.');
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Accès accordés hors établissement (transfert, avis, urgence) : motivés,
-- limités dans le temps, révocables, journalisés.
-- -----------------------------------------------------------------------------
create table public.patient_access_grants (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete restrict,
  facility_id uuid not null references public.facilities (id) on delete restrict,
  grantee_id uuid not null references public.profiles (id) on delete restrict,
  kind public.access_grant_kind not null,
  reason text not null check (length(trim(reason)) >= 10),
  expires_at timestamptz not null,
  granted_by uuid references auth.users (id),
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references auth.users (id),
  check (expires_at > granted_at),
  check (expires_at <= granted_at + interval '90 days')
);
create index patient_access_grants_grantee_idx on public.patient_access_grants (grantee_id) where revoked_at is null;
create index patient_access_grants_patient_idx on public.patient_access_grants (patient_id);

create function private.access_grants_stamp() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.granted_at := now();
    new.granted_by := coalesce(auth.uid(), new.granted_by);
    new.revoked_at := null;
    new.revoked_by := null;
    if auth.uid() is not null and new.grantee_id = auth.uid() then
      perform private.deny('Un utilisateur ne peut pas s''accorder un accès à lui-même.');
    end if;
  else
    -- Seule la révocation est possible après création.
    if (to_jsonb(new) - 'revoked_at' - 'revoked_by') is distinct from (to_jsonb(old) - 'revoked_at' - 'revoked_by') then
      perform private.deny('Un accès accordé ne peut qu''être révoqué.');
    end if;
    if old.revoked_at is not null then
      perform private.deny('Accès déjà révoqué.');
    end if;
    if new.revoked_at is not null then
      new.revoked_at := now();
      new.revoked_by := auth.uid();
    end if;
  end if;
  return new;
end;
$$;
create trigger patient_access_grants_0_facility before insert or update on public.patient_access_grants
  for each row execute function private.enforce_patient_facility();
create trigger patient_access_grants_stamp before insert or update on public.patient_access_grants
  for each row execute function private.access_grants_stamp();

create function private.granted_patient_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct g.patient_id), '{}')
  from public.patient_access_grants g
  join public.profiles p on p.id = g.grantee_id and p.is_active
  where private.session_is_active()
    and g.grantee_id = auth.uid()
    and g.revoked_at is null
    and g.expires_at > now()
$$;

-- -----------------------------------------------------------------------------
-- Responsables légaux
-- -----------------------------------------------------------------------------
create table public.guardians (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete restrict,
  facility_id uuid not null references public.facilities (id) on delete restrict,
  relationship public.guardian_relationship not null,
  relationship_detail text check (relationship_detail is null or length(relationship_detail) <= 100),
  last_name text not null check (length(trim(last_name)) between 1 and 100),
  first_name text check (first_name is null or length(trim(first_name)) between 1 and 100),
  phone_e164 text check (phone_e164 is null or phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  phone_secondary_e164 text check (phone_secondary_e164 is null or phone_secondary_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  email text check (email is null or (length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  address text check (address is null or length(address) <= 300),
  is_primary boolean not null default false,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);
create index guardians_patient_idx on public.guardians (patient_id);
create index guardians_facility_idx on public.guardians (facility_id);
create index guardians_phone_idx on public.guardians (phone_e164) where phone_e164 is not null;
create unique index guardians_one_primary on public.guardians (patient_id) where is_primary and archived_at is null;

create trigger guardians_0_facility before insert or update on public.guardians
  for each row execute function private.enforce_patient_facility();
create trigger guardians_metadata before insert or update on public.guardians
  for each row execute function private.set_row_metadata();
create trigger guardians_immutable before update on public.guardians
  for each row execute function private.forbid_column_change('patient_id', 'facility_id');

-- -----------------------------------------------------------------------------
-- Brouillons de création de dossier (jamais dans le navigateur : postes partagés)
-- -----------------------------------------------------------------------------
create table public.patient_drafts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete restrict,
  facility_id uuid not null references public.facilities (id) on delete restrict,
  payload jsonb not null default '{}'::jsonb check (pg_column_size(payload) <= 65536),
  expires_at timestamptz not null default now() + interval '30 days',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index patient_drafts_owner_idx on public.patient_drafts (owner_id);

create function private.drafts_owner() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null then
    new.owner_id := auth.uid();
  end if;
  if tg_op = 'UPDATE' then
    new.owner_id := old.owner_id;
    new.facility_id := old.facility_id;
  end if;
  return new;
end;
$$;
create trigger patient_drafts_owner before insert or update on public.patient_drafts
  for each row execute function private.drafts_owner();
create trigger patient_drafts_metadata before insert or update on public.patient_drafts
  for each row execute function private.set_row_metadata();

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.patients enable row level security;
alter table public.patients force row level security;
create policy patients_select on public.patients for select to authenticated
  using (
    facility_id = any ((select private.member_facilities())::uuid[])
    or id = any ((select private.granted_patient_ids())::uuid[])
  );
create policy patients_insert on public.patients for insert to authenticated
  with check (facility_id = any ((select private.identity_writer_facilities())::uuid[]));
create policy patients_update on public.patients for update to authenticated
  using (facility_id = any ((select private.identity_writer_facilities())::uuid[]))
  with check (facility_id = any ((select private.identity_writer_facilities())::uuid[]));

alter table public.guardians enable row level security;
alter table public.guardians force row level security;
create policy guardians_select on public.guardians for select to authenticated
  using (
    facility_id = any ((select private.member_facilities())::uuid[])
    or patient_id = any ((select private.granted_patient_ids())::uuid[])
  );
create policy guardians_insert on public.guardians for insert to authenticated
  with check (facility_id = any ((select private.identity_writer_facilities())::uuid[]));
create policy guardians_update on public.guardians for update to authenticated
  using (facility_id = any ((select private.identity_writer_facilities())::uuid[]))
  with check (facility_id = any ((select private.identity_writer_facilities())::uuid[]));

alter table public.patient_access_grants enable row level security;
alter table public.patient_access_grants force row level security;
create policy patient_access_grants_select on public.patient_access_grants for select to authenticated
  using (
    facility_id = any ((select private.admin_facilities())::uuid[])
    or (grantee_id = (select auth.uid()) and (select private.session_is_active()))
  );
create policy patient_access_grants_insert on public.patient_access_grants for insert to authenticated
  with check (facility_id = any ((select private.admin_facilities())::uuid[]));
create policy patient_access_grants_update on public.patient_access_grants for update to authenticated
  using (facility_id = any ((select private.admin_facilities())::uuid[]))
  with check (facility_id = any ((select private.admin_facilities())::uuid[]));

alter table public.patient_drafts enable row level security;
alter table public.patient_drafts force row level security;
create policy patient_drafts_select on public.patient_drafts for select to authenticated
  using (owner_id = (select auth.uid()) and facility_id = any ((select private.identity_writer_facilities())::uuid[]));
create policy patient_drafts_insert on public.patient_drafts for insert to authenticated
  with check (owner_id = (select auth.uid()) and facility_id = any ((select private.identity_writer_facilities())::uuid[]));
create policy patient_drafts_update on public.patient_drafts for update to authenticated
  using (owner_id = (select auth.uid()) and facility_id = any ((select private.identity_writer_facilities())::uuid[]))
  with check (owner_id = (select auth.uid()) and facility_id = any ((select private.identity_writer_facilities())::uuid[]));
-- Seule table où l'utilisateur peut supprimer : ses propres brouillons.
create policy patient_drafts_delete on public.patient_drafts for delete to authenticated
  using (owner_id = (select auth.uid()) and facility_id = any ((select private.identity_writer_facilities())::uuid[]));
