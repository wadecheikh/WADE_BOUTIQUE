-- =============================================================================
-- Migration 0600 — Journal d'audit en ajout seul, chaîné par hachage.
-- Il contient des identifiants et des NOMS de champs, jamais de valeurs : aucun
-- diagnostic, note, mesure, coordonnée, jeton ou secret (REQ-SEC-008).
-- Les valeurs antérieures sont dans record_versions (même RLS que la donnée).
-- =============================================================================

create type public.audit_action as enum (
  'insert', 'update', 'archive', 'unarchive', 'role_change',
  'read_record', 'export', 'print', 'document_download',
  'login', 'login_failed', 'logout', 'admin_access', 'emergency_access',
  'facility_status_change', 'purge'
);
create type public.audit_outcome as enum ('success', 'denied', 'error');

create table public.audit_logs (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid,
  actor_roles public.app_role[] not null default '{}',
  facility_id uuid references public.facilities (id) on delete restrict,
  patient_id uuid references public.patients (id) on delete restrict,
  action public.audit_action not null,
  resource_type text not null check (resource_type ~ '^[a-z_]{2,63}$'),
  resource_id text check (resource_id is null or length(resource_id) <= 64),
  outcome public.audit_outcome not null default 'success',
  reason text check (reason is null or length(reason) <= 500),
  -- Contexte technique limité à une liste blanche de clés.
  context jsonb check (context is null or (jsonb_typeof(context) = 'object'
    and (context - array['request_id', 'route', 'user_agent', 'ip_prefix', 'row_count', 'format']) = '{}'::jsonb)),
  changed_fields text[],
  prev_hash text not null,
  row_hash text not null unique
);
create index audit_logs_facility_idx on public.audit_logs (facility_id, occurred_at);
create index audit_logs_patient_idx on public.audit_logs (patient_id, occurred_at);
create index audit_logs_actor_idx on public.audit_logs (actor_id, occurred_at);

-- Inviolabilité : aucune modification ni suppression, même pour le propriétaire.
create trigger audit_logs_append_only before update or delete on public.audit_logs
  for each row execute function private.forbid_update_delete();
create function private.forbid_truncate() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform private.deny(format('TRUNCATE interdit sur %s.', tg_table_name));
  return null;
end;
$$;
create trigger audit_logs_no_truncate before truncate on public.audit_logs
  for each statement execute function private.forbid_truncate();
create trigger record_versions_no_truncate before truncate on public.record_versions
  for each statement execute function private.forbid_truncate();
create trigger appointment_events_no_truncate before truncate on public.appointment_events
  for each statement execute function private.forbid_truncate();

-- Représentation canonique d'une entrée, utilisée pour le chaînage.
create function private.audit_canonical(
  p_prev text, p_occurred timestamptz, p_actor uuid, p_roles public.app_role[], p_facility uuid, p_patient uuid,
  p_action public.audit_action, p_type text, p_id text, p_outcome public.audit_outcome, p_reason text,
  p_context jsonb, p_fields text[]
) returns text
language sql immutable set search_path = '' as $$
  select concat_ws('|',
    p_prev,
    to_char(p_occurred at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    coalesce(p_actor::text, '-'), coalesce(p_roles::text, '{}'), coalesce(p_facility::text, '-'),
    coalesce(p_patient::text, '-'), p_action::text, p_type, coalesce(p_id, '-'), p_outcome::text,
    coalesce(p_reason, '-'), coalesce(p_context::text, '-'), coalesce(p_fields::text, '-'))
$$;

-- Seul point d'écriture du journal. Le verrou sérialise le chaînage.
create function private.append_audit(
  p_action public.audit_action, p_resource_type text, p_resource_id text,
  p_facility uuid, p_patient uuid, p_outcome public.audit_outcome default 'success',
  p_reason text default null, p_context jsonb default null, p_fields text[] default null
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_prev text;
  v_now timestamptz := clock_timestamp();
  v_actor uuid := auth.uid();
  v_roles public.app_role[];
  v_hash text;
  v_id bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended('public.audit_logs.chain', 0));
  select row_hash into v_prev from public.audit_logs order by id desc limit 1;
  v_prev := coalesce(v_prev, repeat('0', 64));
  select coalesce(array_agg(ur.role order by ur.role), '{}') into v_roles
  from public.user_roles ur
  where ur.user_id = v_actor and ur.facility_id = p_facility and ur.revoked_at is null;
  v_hash := encode(sha256(convert_to(private.audit_canonical(
    v_prev, v_now, v_actor, v_roles, p_facility, p_patient, p_action, p_resource_type, p_resource_id,
    p_outcome, p_reason, p_context, p_fields), 'UTF8')), 'hex');
  insert into public.audit_logs (occurred_at, actor_id, actor_roles, facility_id, patient_id, action, resource_type,
                                 resource_id, outcome, reason, context, changed_fields, prev_hash, row_hash)
  values (v_now, v_actor, v_roles, p_facility, p_patient, p_action, p_resource_type, p_resource_id,
          p_outcome, p_reason, p_context, p_fields, v_prev, v_hash)
  returning id into v_id;
  return v_id;
end;
$$;

-- Vérification de la chaîne : renvoie le premier identifiant rompu (ou null).
create function private.verify_audit_chain() returns table (checked bigint, first_broken_id bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  r record;
  expected_prev text := repeat('0', 64);
  n bigint := 0;
begin
  for r in select * from public.audit_logs order by id loop
    n := n + 1;
    if r.prev_hash <> expected_prev or r.row_hash <> encode(sha256(convert_to(private.audit_canonical(
         r.prev_hash, r.occurred_at, r.actor_id, r.actor_roles, r.facility_id, r.patient_id, r.action,
         r.resource_type, r.resource_id, r.outcome, r.reason, r.context, r.changed_fields), 'UTF8')), 'hex') then
      checked := n; first_broken_id := r.id; return next; return;
    end if;
    expected_prev := r.row_hash;
  end loop;
  checked := n; first_broken_id := null; return next;
end;
$$;

-- Déclencheur générique : création, modification, archivage. Noms de champs
-- seulement ; colonnes techniques ignorées.
create function private.audit_row_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  new_json jsonb := to_jsonb(new);
  old_json jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) end;
  fields text[];
  v_action public.audit_action;
  v_facility uuid;
  v_patient uuid;
begin
  if tg_op = 'UPDATE' then
    select coalesce(array_agg(k order by k), '{}') into fields
    from jsonb_object_keys(new_json) k
    where k not in ('updated_at', 'updated_by', 'search_text')
      and (new_json -> k) is distinct from (old_json -> k);
    if cardinality(fields) = 0 then
      return null;
    end if;
  else
    fields := null;
  end if;

  v_action := case
    when tg_table_name = 'user_roles' then 'role_change'
    when tg_table_name = 'facilities' and tg_op = 'UPDATE' and 'status' = any (fields) then 'facility_status_change'
    when tg_op = 'UPDATE' and (old_json ->> 'archived_at') is null and (new_json ->> 'archived_at') is not null then 'archive'
    when tg_op = 'UPDATE' and (old_json ->> 'archived_at') is not null and (new_json ->> 'archived_at') is null then 'unarchive'
    when tg_op = 'INSERT' then 'insert'
    else 'update'
  end::public.audit_action;

  v_facility := case when tg_table_name = 'facilities' then (new_json ->> 'id')::uuid else (new_json ->> 'facility_id')::uuid end;
  v_patient := case when tg_table_name = 'patients' then (new_json ->> 'id')::uuid else (new_json ->> 'patient_id')::uuid end;

  perform private.append_audit(v_action, tg_table_name, new_json ->> 'id', v_facility, v_patient, 'success', null, null, fields);
  return null;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'organizations', 'facilities', 'services', 'facility_settings', 'profiles', 'user_roles',
    'patients', 'guardians', 'patient_access_grants',
    'prenatal_treatments', 'deliveries', 'birth_measurements', 'danger_signs', 'patient_danger_signs',
    'hospitalizations', 'lbw_followups', 'lbw_followup_events', 'consultations', 'measurements',
    'feeding_history', 'patient_outcomes', 'data_quality_flags', 'validation_rules', 'clinical_documents',
    'appointments', 'growth_reference_sets', 'growth_reference_series', 'growth_reference_rules', 'growth_results'
  ] loop
    execute format('create trigger %1$s_audit after insert or update on public.%1$I
                      for each row execute function private.audit_row_change()', t);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- RPC de journalisation des lectures, exports et impressions.
-- security definer : l'utilisateur ne peut écrire dans le journal que par ici,
-- pour lui-même, sur un dossier qu'il a le droit de lire. Lecture d'un dossier
-- dédoublonnée sur 15 minutes.
-- -----------------------------------------------------------------------------
create function public.log_access(
  p_patient_id uuid, p_action public.audit_action, p_reason text default null, p_context jsonb default null
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_facility uuid;
begin
  if p_action not in ('read_record', 'export', 'print', 'document_download') then
    perform private.deny('Action non journalisable par cette fonction.');
  end if;
  select p.facility_id into v_facility from public.patients p where p.id = p_patient_id;
  if v_facility is null or not (
    v_facility = any (private.member_facilities()) or p_patient_id = any (private.granted_patient_ids())
  ) then
    -- Même réponse pour un dossier absent ou interdit (pas d'énumération).
    perform private.deny('Accès refusé.');
  end if;
  if p_action in ('export', 'print') and (p_reason is null or length(trim(p_reason)) < 5) then
    raise exception using errcode = '23514', message = 'Motif obligatoire.';
  end if;
  if p_action = 'read_record' and exists (
    select 1 from public.audit_logs a
    where a.actor_id = auth.uid() and a.patient_id = p_patient_id and a.action = 'read_record'
      and a.occurred_at > now() - interval '15 minutes'
  ) then
    return;
  end if;
  perform private.append_audit(p_action, 'patients', p_patient_id::text, v_facility, p_patient_id, 'success', p_reason, p_context, null);
end;
$$;

alter table public.audit_logs enable row level security;
alter table public.audit_logs force row level security;
-- Administrateur (aal2) : tout le journal de son établissement.
-- Cliniciens et accès accordés : l'historique des dossiers qu'ils peuvent lire.
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (
    facility_id = any ((select private.admin_facilities())::uuid[])
    or (patient_id is not null and (
      facility_id = any ((select private.clinical_reader_facilities())::uuid[])
      or patient_id = any ((select private.granted_patient_ids())::uuid[])
    ))
  );
