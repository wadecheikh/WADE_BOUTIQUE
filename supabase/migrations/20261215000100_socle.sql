-- =============================================================================
-- Migration 0100 — Socle : extensions, types, établissements, utilisateurs, rôles,
-- fonctions d'autorisation (schéma private, non exposé par l'API).
--
-- Principes (docs/ARCHITECTURE.md, docs/securite/matrice-rls.md) :
--   * RLS activée et forcée sur toutes les tables du schéma public ;
--   * aucune politique DELETE pour les utilisateurs (archivage logique) ;
--   * l'administrateur n'a pas accès au contenu clinique et son rôle n'est
--     pris en compte qu'avec une session MFA (aal2) ;
--   * toute autorisation exige une session Supabase encore active
--     (révocation immédiate).
-- =============================================================================

create extension if not exists btree_gist with schema extensions;
create extension if not exists pg_trgm with schema extensions;

create schema if not exists private;
revoke all on schema private from public;
-- Les politiques RLS appellent des fonctions de ce schéma avec les droits de
-- l'utilisateur : il faut l'usage du schéma, jamais l'accès aux tables internes.
grant usage on schema private to authenticated;

-- -----------------------------------------------------------------------------
-- Types
-- -----------------------------------------------------------------------------
create type public.app_role as enum ('admin', 'medecin', 'sage_femme_infirmier', 'agent_saisie', 'lecture_seule');
create type public.facility_status as enum ('configuration', 'pilote', 'production', 'suspendu');

-- -----------------------------------------------------------------------------
-- Fonctions techniques communes
-- -----------------------------------------------------------------------------

-- Refus explicite avec le code « insufficient_privilege » (42501), utilisé par
-- tous les déclencheurs de sécurité : les tests distinguent ainsi un refus d'une
-- erreur de données.
create function private.deny(message text) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = '42501', message = message;
end;
$$;

-- created_at / created_by / updated_at / updated_by maintenus par la base :
-- un client ne peut pas usurper l'auteur d'une ligne.
create function private.set_row_metadata() returns trigger
language plpgsql set search_path = '' as $$
declare
  actor uuid := auth.uid();
  row_json jsonb := to_jsonb(new);
begin
  if tg_op = 'INSERT' then
    if row_json ? 'created_at' then new := jsonb_populate_record(new, jsonb_build_object('created_at', now())); end if;
    if row_json ? 'created_by' and actor is not null then
      new := jsonb_populate_record(new, jsonb_build_object('created_by', actor));
    end if;
  else
    if row_json ? 'created_at' then new := jsonb_populate_record(new, jsonb_build_object('created_at', (to_jsonb(old) ->> 'created_at'))); end if;
    if row_json ? 'created_by' then new := jsonb_populate_record(new, jsonb_build_object('created_by', (to_jsonb(old) ->> 'created_by'))); end if;
  end if;
  if row_json ? 'updated_at' then new := jsonb_populate_record(new, jsonb_build_object('updated_at', now())); end if;
  if row_json ? 'updated_by' and actor is not null then
    new := jsonb_populate_record(new, jsonb_build_object('updated_by', actor));
  end if;
  return new;
end;
$$;

-- Colonnes non modifiables après création (rattachement à un établissement ou à
-- un patient) : un déplacement de dossier passe par une procédure dédiée.
create function private.forbid_column_change() returns trigger
language plpgsql set search_path = '' as $$
declare
  col text;
begin
  foreach col in array tg_argv loop
    if (to_jsonb(old) -> col) is distinct from (to_jsonb(new) -> col) then
      perform private.deny(format('La colonne %s de %s ne peut pas être modifiée.', col, tg_table_name));
    end if;
  end loop;
  return new;
end;
$$;

-- Tables en ajout seul : aucune modification ni suppression, même par le
-- propriétaire de la table.
create function private.forbid_update_delete() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform private.deny(format('La table %s est en ajout seul.', tg_table_name));
  return null;
end;
$$;

create function private.forbid_delete() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform private.deny(format('Suppression interdite sur %s : utiliser l''archivage.', tg_table_name));
  return null;
end;
$$;

-- -----------------------------------------------------------------------------
-- Organisations et établissements
-- -----------------------------------------------------------------------------
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 200),
  country_code text not null default 'SN' check (country_code ~ '^[A-Z]{2}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.facilities (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  code text not null unique check (code ~ '^[A-Z0-9]{2,12}$'),
  name text not null check (length(trim(name)) between 2 and 200),
  -- Nom neutre utilisé dans les SMS (ne doit révéler ni service ni spécialité).
  sms_display_name text check (sms_display_name is null or length(sms_display_name) between 2 and 40),
  timezone text not null default 'Africa/Dakar',
  status public.facility_status not null default 'configuration',
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id),
  archived_at timestamptz
);
create index facilities_organization_idx on public.facilities (organization_id);

create table public.services (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.facilities (id) on delete restrict,
  name text not null check (length(trim(name)) between 2 and 120),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id),
  unique (facility_id, name)
);

-- Paramètres de l'établissement. Les seuils sont des CONVENTIONS configurables,
-- à valider par le pédiatre référent : ce ne sont pas des valeurs de référence.
create table public.facility_settings (
  facility_id uuid primary key references public.facilities (id) on delete restrict,
  lbw_threshold_g integer not null default 2500 check (lbw_threshold_g > 0),
  vlbw_threshold_g integer not null default 1500 check (vlbw_threshold_g > 0),
  elbw_threshold_g integer not null default 1000 check (elbw_threshold_g > 0),
  corrected_age_ga_threshold_days integer not null default 259 check (corrected_age_ga_threshold_days between 154 and 315),
  corrected_age_max_months integer not null default 24 check (corrected_age_max_months between 0 and 60),
  inactivity_timeout_minutes integer not null default 15 check (inactivity_timeout_minutes between 5 and 120),
  emergency_access_hours integer not null default 4 check (emergency_access_hours between 1 and 24),
  require_go_live_approvals boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id),
  check (elbw_threshold_g < vlbw_threshold_g and vlbw_threshold_g < lbw_threshold_g)
);

-- Compteur des numéros de dossier : table interne, jamais exposée.
create table private.facility_counters (
  facility_id uuid not null references public.facilities (id),
  year integer not null,
  last_value integer not null default 0,
  primary key (facility_id, year)
);

-- -----------------------------------------------------------------------------
-- Utilisateurs et rôles
-- -----------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete restrict,
  display_name text not null check (length(trim(display_name)) between 2 and 120),
  job_title text check (job_title is null or length(job_title) <= 120),
  is_active boolean not null default true,
  deactivated_at timestamptz,
  deactivated_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete restrict,
  facility_id uuid not null references public.facilities (id) on delete restrict,
  role public.app_role not null,
  can_schedule boolean not null default false,
  can_export boolean not null default false,
  expires_at timestamptz,
  granted_by uuid references auth.users (id),
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references auth.users (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);
create unique index user_roles_active_unique on public.user_roles (user_id, facility_id, role) where revoked_at is null;
create index user_roles_user_idx on public.user_roles (user_id, facility_id) where revoked_at is null;
create index user_roles_facility_idx on public.user_roles (facility_id);

-- -----------------------------------------------------------------------------
-- Fonctions d'autorisation
-- Elles renvoient des tableaux d'identifiants pour être appelées une seule fois
-- par requête : `facility_id = any ((select private.facilities_with_roles(...)))`.
-- security definer : elles lisent les tables de rôles sans dépendre de la RLS de
-- ces tables (et sans récursion). search_path vide : noms toujours qualifiés.
-- -----------------------------------------------------------------------------

-- La session du jeton existe-t-elle encore ? (révocation immédiate, REQ-SEC-009)
create function private.session_is_active() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select true
    from auth.sessions s
    where s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid
      and s.user_id = auth.uid()
      and (s.not_after is null or s.not_after > now())
  ), false)
$$;

create function private.is_aal2() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;

-- Rôles actifs de l'utilisateur courant. Le rôle admin n'est retenu qu'en aal2.
create function private.facilities_with_roles(wanted public.app_role[]) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct ur.facility_id), '{}')
  from public.user_roles ur
  join public.profiles p on p.id = ur.user_id and p.is_active
  join public.facilities f on f.id = ur.facility_id and f.archived_at is null
  where private.session_is_active()
    and ur.user_id = auth.uid()
    and ur.revoked_at is null
    and (ur.expires_at is null or ur.expires_at > now())
    and ur.role = any (wanted)
    and (ur.role <> 'admin' or private.is_aal2())
$$;

create function private.member_facilities() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select private.facilities_with_roles(enum_range(null::public.app_role))
$$;

-- Établissements où l'utilisateur peut gérer les rendez-vous : médecin, ou rôle
-- de saisie / soins avec l'autorisation explicite can_schedule.
create function private.scheduling_facilities() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct ur.facility_id), '{}')
  from public.user_roles ur
  join public.profiles p on p.id = ur.user_id and p.is_active
  join public.facilities f on f.id = ur.facility_id and f.archived_at is null
  where private.session_is_active()
    and ur.user_id = auth.uid()
    and ur.revoked_at is null
    and (ur.expires_at is null or ur.expires_at > now())
    and (ur.role = 'medecin' or (ur.role in ('sage_femme_infirmier', 'agent_saisie') and ur.can_schedule))
$$;

create function private.export_facilities() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct ur.facility_id), '{}')
  from public.user_roles ur
  join public.profiles p on p.id = ur.user_id and p.is_active
  where private.session_is_active()
    and ur.user_id = auth.uid()
    and ur.revoked_at is null
    and (ur.expires_at is null or ur.expires_at > now())
    and ur.can_export
    and ur.role in ('admin', 'medecin', 'sage_femme_infirmier')
    and (ur.role <> 'admin' or private.is_aal2())
$$;

-- Organisations dont l'utilisateur est membre (via un établissement).
create function private.member_organizations() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct f.organization_id), '{}')
  from public.facilities f
  where f.id = any (private.member_facilities())
$$;

-- Utilisateurs partageant au moins un établissement avec l'utilisateur courant.
create function private.colleague_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct ur.user_id), '{}')
  from public.user_roles ur
  where ur.revoked_at is null
    and ur.facility_id = any (private.member_facilities())
$$;

-- Raccourcis lisibles pour les politiques.
create function private.admin_facilities() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select private.facilities_with_roles('{admin}')
$$;

create function private.identity_writer_facilities() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select private.facilities_with_roles('{admin,medecin,sage_femme_infirmier,agent_saisie}')
$$;

create function private.clinical_reader_facilities() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select private.facilities_with_roles('{medecin,sage_femme_infirmier,lecture_seule}')
$$;

create function private.clinical_writer_facilities() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select private.facilities_with_roles('{medecin,sage_femme_infirmier}')
$$;

create function private.physician_facilities() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select private.facilities_with_roles('{medecin}')
$$;

create function private.has_active_session() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.session_is_active() and exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.is_active
  )
$$;

-- -----------------------------------------------------------------------------
-- Déclencheurs du socle
-- -----------------------------------------------------------------------------
create trigger organizations_metadata before insert or update on public.organizations
  for each row execute function private.set_row_metadata();
create trigger facilities_metadata before insert or update on public.facilities
  for each row execute function private.set_row_metadata();
create trigger facilities_immutable before update on public.facilities
  for each row execute function private.forbid_column_change('organization_id', 'code');
create trigger services_metadata before insert or update on public.services
  for each row execute function private.set_row_metadata();
create trigger services_immutable before update on public.services
  for each row execute function private.forbid_column_change('facility_id');
create trigger facility_settings_metadata before insert or update on public.facility_settings
  for each row execute function private.set_row_metadata();
create trigger profiles_metadata before insert or update on public.profiles
  for each row execute function private.set_row_metadata();
create trigger user_roles_metadata before insert or update on public.user_roles
  for each row execute function private.set_row_metadata();
create trigger user_roles_immutable before update on public.user_roles
  for each row execute function private.forbid_column_change('user_id', 'facility_id', 'role', 'granted_at', 'granted_by');

-- Un rôle accordé est daté et signé par l'administrateur qui l'accorde.
create function private.user_roles_stamp() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.granted_at := now();
    new.granted_by := coalesce(auth.uid(), new.granted_by);
    new.revoked_at := null;
    new.revoked_by := null;
  elsif new.revoked_at is not null and old.revoked_at is null then
    new.revoked_at := now();
    new.revoked_by := coalesce(auth.uid(), new.revoked_by);
  elsif old.revoked_at is not null and new.revoked_at is distinct from old.revoked_at then
    perform private.deny('Un rôle révoqué ne peut pas être réactivé : en accorder un nouveau.');
  end if;
  return new;
end;
$$;
create trigger user_roles_stamp before insert or update on public.user_roles
  for each row execute function private.user_roles_stamp();

-- Un administrateur ne peut pas modifier ses propres rôles (pas d'auto-élévation).
create function private.user_roles_no_self_grant() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null and new.user_id = auth.uid() then
    perform private.deny('Un utilisateur ne peut pas modifier ses propres rôles.');
  end if;
  return new;
end;
$$;
create trigger user_roles_no_self_grant before insert or update on public.user_roles
  for each row execute function private.user_roles_no_self_grant();

-- Désactivation d'un compte : datée et signée.
create function private.profiles_stamp() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.is_active is distinct from old.is_active then
    if auth.uid() is not null and new.id = auth.uid() then
      perform private.deny('Un utilisateur ne peut pas modifier l''état de son propre compte.');
    end if;
    new.deactivated_at := case when new.is_active then null else now() end;
    new.deactivated_by := case when new.is_active then null else auth.uid() end;
  end if;
  return new;
end;
$$;
create trigger profiles_stamp before update on public.profiles
  for each row execute function private.profiles_stamp();

-- -----------------------------------------------------------------------------
-- RLS du socle
-- -----------------------------------------------------------------------------
alter table public.organizations enable row level security;
alter table public.organizations force row level security;
create policy organizations_select on public.organizations for select to authenticated
  using (id = any ((select private.member_organizations())::uuid[]));

alter table public.facilities enable row level security;
alter table public.facilities force row level security;
create policy facilities_select on public.facilities for select to authenticated
  using (id = any ((select private.member_facilities())::uuid[]));
create policy facilities_update on public.facilities for update to authenticated
  using (id = any ((select private.admin_facilities())::uuid[]))
  with check (id = any ((select private.admin_facilities())::uuid[]));

alter table public.services enable row level security;
alter table public.services force row level security;
create policy services_select on public.services for select to authenticated
  using (facility_id = any ((select private.member_facilities())::uuid[]));
create policy services_insert on public.services for insert to authenticated
  with check (facility_id = any ((select private.admin_facilities())::uuid[]));
create policy services_update on public.services for update to authenticated
  using (facility_id = any ((select private.admin_facilities())::uuid[]))
  with check (facility_id = any ((select private.admin_facilities())::uuid[]));

alter table public.facility_settings enable row level security;
alter table public.facility_settings force row level security;
create policy facility_settings_select on public.facility_settings for select to authenticated
  using (facility_id = any ((select private.member_facilities())::uuid[]));
-- Création : avec l'établissement (clé service_role) ; l'administrateur modifie.
create policy facility_settings_update on public.facility_settings for update to authenticated
  using (facility_id = any ((select private.admin_facilities())::uuid[]))
  with check (facility_id = any ((select private.admin_facilities())::uuid[]));

alter table public.profiles enable row level security;
alter table public.profiles force row level security;
create policy profiles_select on public.profiles for select to authenticated
  using (
    (id = (select auth.uid()) and (select private.session_is_active()))
    or id = any ((select private.colleague_ids())::uuid[])
  );
-- Modification d'un profil : administrateur (aal2) d'un établissement où la
-- personne a un rôle. Création : uniquement par invitation (clé service_role).
create policy profiles_update on public.profiles for update to authenticated
  using (id = any (
    select ur.user_id from public.user_roles ur
    where ur.facility_id = any ((select private.admin_facilities())::uuid[])
  ))
  with check (id = any (
    select ur.user_id from public.user_roles ur
    where ur.facility_id = any ((select private.admin_facilities())::uuid[])
  ));

alter table public.user_roles enable row level security;
alter table public.user_roles force row level security;
create policy user_roles_select on public.user_roles for select to authenticated
  using (
    (user_id = (select auth.uid()) and (select private.session_is_active()))
    or facility_id = any ((select private.admin_facilities())::uuid[])
  );
create policy user_roles_insert on public.user_roles for insert to authenticated
  with check (facility_id = any ((select private.admin_facilities())::uuid[]));
create policy user_roles_update on public.user_roles for update to authenticated
  using (facility_id = any ((select private.admin_facilities())::uuid[]))
  with check (facility_id = any ((select private.admin_facilities())::uuid[]));

alter table private.facility_counters enable row level security;
alter table private.facility_counters force row level security;
