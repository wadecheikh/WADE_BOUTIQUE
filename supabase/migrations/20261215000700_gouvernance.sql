-- =============================================================================
-- Migration 0700 — Gouvernance (§14) : documents approuvés, validations de mise
-- en production, registre des traitements, sous-traitants, demandes d'exercice
-- des droits, acceptation de la charte, remise de la notice d'information.
--
-- Ces tables ENREGISTRENT des décisions humaines (juriste, établissement,
-- pédiatre, auditeur). Elles ne constituent pas un avis juridique et
-- l'application n'en déduit aucune conformité.
-- Accès : administrateur avec MFA (aal2), sauf acceptation de la charte
-- (chaque utilisateur) et remise de la notice (rôles du dossier).
-- =============================================================================

create type public.governance_doc_type as enum (
  'notice_information', 'formulaire_consentement', 'charte_personnel', 'politique_confidentialite',
  'politique_conservation', 'procedure_incident', 'procedure_violation', 'aipd', 'registre_traitements',
  'contrat_sous_traitance', 'autre'
);
create type public.governance_doc_status as enum ('projet', 'approuve', 'expire', 'remplace');
create type public.approval_decision as enum ('approuve', 'approuve_avec_reserves', 'refuse');
create type public.go_live_kind as enum (
  'clinique', 'fonctionnelle', 'securite', 'protection_donnees', 'juridique',
  'etablissement', 'test_restauration', 'plan_incidents', 'formation'
);
create type public.data_subject_request_type as enum ('acces', 'rectification', 'opposition', 'effacement', 'limitation', 'autre');
create type public.data_subject_request_status as enum ('recue', 'en_cours', 'repondue', 'refusee', 'cloturee');

-- -----------------------------------------------------------------------------
-- Documents approuvés
-- -----------------------------------------------------------------------------
create table public.governance_documents (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.facilities (id) on delete restrict,
  doc_type public.governance_doc_type not null,
  title text not null check (length(trim(title)) between 3 and 200),
  version text not null check (length(trim(version)) between 1 and 40),
  storage_path text check (storage_path is null or length(storage_path) <= 300),
  file_sha256 text check (file_sha256 is null or file_sha256 ~ '^[0-9a-f]{64}$'),
  approver_name text,
  approver_function text,
  decision public.approval_decision,
  reservations text check (reservations is null or length(reservations) <= 4000),
  approved_on date,
  valid_until date,
  next_review_on date,
  status public.governance_doc_status not null default 'projet',
  supersedes uuid references public.governance_documents (id) on delete restrict,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id),
  unique (facility_id, doc_type, version),
  check (status = 'projet' or (approver_name is not null and approver_function is not null
                               and decision is not null and approved_on is not null)),
  check (valid_until is null or approved_on is null or valid_until >= approved_on)
);

-- Un document approuvé est figé : seul son statut peut passer à expiré ou remplacé.
create function private.governance_documents_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.status <> 'projet' then
    if (to_jsonb(new) - 'status' - 'updated_at' - 'updated_by') is distinct from (to_jsonb(old) - 'status' - 'updated_at' - 'updated_by')
       or not (old.status = 'approuve' and new.status in ('expire', 'remplace')) then
      perform private.deny('Document approuvé figé : créer une nouvelle version.');
    end if;
  end if;
  return new;
end;
$$;
create trigger governance_documents_guard before update on public.governance_documents
  for each row execute function private.governance_documents_guard();

-- -----------------------------------------------------------------------------
-- Validations de mise en production (9 validations)
-- -----------------------------------------------------------------------------
create table public.go_live_approvals (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.facilities (id) on delete restrict,
  kind public.go_live_kind not null,
  approver_name text not null check (length(trim(approver_name)) >= 2),
  approver_function text not null check (length(trim(approver_function)) >= 2),
  reviewed_version text not null,
  decided_on date not null,
  decision public.approval_decision not null,
  reservations text check (reservations is null or length(reservations) <= 4000),
  valid_until date,
  next_review_on date,
  evidence_document_id uuid references public.governance_documents (id) on delete restrict,
  superseded_by uuid references public.go_live_approvals (id) on delete restrict,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  check (decision <> 'approuve_avec_reserves' or reservations is not null),
  check (valid_until is null or valid_until >= decided_on)
);
create unique index go_live_approvals_current on public.go_live_approvals (facility_id, kind) where superseded_by is null;

create function private.go_live_approvals_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (to_jsonb(new) - 'superseded_by') is distinct from (to_jsonb(old) - 'superseded_by')
     or old.superseded_by is not null or new.superseded_by is null then
    perform private.deny('Une validation est figée : seul son remplacement peut être enregistré.');
  end if;
  return new;
end;
$$;
create trigger go_live_approvals_guard before update on public.go_live_approvals
  for each row execute function private.go_live_approvals_guard();

-- Validations manquantes, refusées ou expirées pour un établissement.
create function private.go_live_missing(p_facility uuid) returns public.go_live_kind[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(k order by k), '{}')
  from unnest(enum_range(null::public.go_live_kind)) k
  where not exists (
    select 1 from public.go_live_approvals a
    where a.facility_id = p_facility and a.kind = k and a.superseded_by is null
      and a.decision in ('approuve', 'approuve_avec_reserves')
      and (a.valid_until is null or a.valid_until >= (now() at time zone 'UTC')::date)
  )
$$;

-- Passage en production refusé tant qu'une validation manque (sauf pilote
-- encadré, désactivation explicite et journalisée dans facility_settings).
create function private.facilities_go_live_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  missing public.go_live_kind[];
  required boolean;
begin
  if new.status = 'production' and old.status is distinct from 'production' then
    select coalesce(s.require_go_live_approvals, true) into required
    from public.facility_settings s where s.facility_id = new.id;
    required := coalesce(required, true);
    if required then
      missing := private.go_live_missing(new.id);
      if cardinality(missing) > 0 then
        perform private.deny('Mise en production refusée, validations manquantes : ' || array_to_string(missing, ', '));
      end if;
    end if;
  end if;
  return new;
end;
$$;
create trigger facilities_go_live_guard before update on public.facilities
  for each row execute function private.facilities_go_live_guard();

-- -----------------------------------------------------------------------------
-- Registre des traitements et sous-traitants
-- -----------------------------------------------------------------------------
create table public.processing_activities (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.facilities (id) on delete restrict,
  name text not null check (length(trim(name)) between 3 and 200),
  purpose text not null,
  legal_basis text,
  data_categories text[] not null default '{}',
  data_subjects text[] not null default '{}',
  recipients text[] not null default '{}',
  retention text,
  transfers text,
  security_measures text,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);

create table public.processors (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.facilities (id) on delete restrict,
  name text not null check (length(trim(name)) between 2 and 200),
  service text not null,
  data_categories text[] not null default '{}',
  hosting_location text,
  contract_reference text,
  dpa_signed_on date,
  transfer_safeguards text,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);

-- -----------------------------------------------------------------------------
-- Demandes d'exercice des droits
-- -----------------------------------------------------------------------------
create table public.data_subject_requests (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.facilities (id) on delete restrict,
  patient_id uuid references public.patients (id) on delete restrict,
  request_type public.data_subject_request_type not null,
  received_on date not null,
  due_on date not null,
  status public.data_subject_request_status not null default 'recue',
  decision text check (decision is null or length(decision) <= 4000),
  responded_on date,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id),
  check (due_on >= received_on),
  check (responded_on is null or responded_on >= received_on)
);

create function private.optional_patient_facility() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.patient_id is not null and not exists (
    select 1 from public.patients p where p.id = new.patient_id and p.facility_id = new.facility_id
  ) then
    perform private.deny('Le patient n''appartient pas à cet établissement.');
  end if;
  return new;
end;
$$;
create trigger data_subject_requests_0_facility before insert or update on public.data_subject_requests
  for each row execute function private.optional_patient_facility();

-- -----------------------------------------------------------------------------
-- Acceptation de la charte du personnel (ajout seul)
-- -----------------------------------------------------------------------------
create table public.policy_acceptances (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.facilities (id) on delete restrict,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete restrict,
  document_id uuid not null references public.governance_documents (id) on delete restrict,
  accepted_at timestamptz not null default now(),
  unique (user_id, document_id)
);

create function private.policy_acceptances_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null then
    new.user_id := auth.uid();
  end if;
  new.accepted_at := now();
  if not exists (
    select 1 from public.governance_documents d
    where d.id = new.document_id and d.facility_id = new.facility_id
      and d.doc_type = 'charte_personnel' and d.status = 'approuve'
  ) then
    perform private.deny('Seule une charte approuvée de l''établissement peut être acceptée.');
  end if;
  return new;
end;
$$;
create trigger policy_acceptances_stamp before insert on public.policy_acceptances
  for each row execute function private.policy_acceptances_stamp();
create trigger policy_acceptances_append_only before update or delete on public.policy_acceptances
  for each row execute function private.forbid_update_delete();

-- -----------------------------------------------------------------------------
-- Remise de la notice d'information au responsable (ajout seul)
-- -----------------------------------------------------------------------------
create table public.patient_information_records (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete restrict,
  facility_id uuid not null references public.facilities (id) on delete restrict,
  guardian_id uuid references public.guardians (id) on delete restrict,
  document_id uuid not null references public.governance_documents (id) on delete restrict,
  delivered_on date not null,
  delivered_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);
create index patient_information_records_patient_idx on public.patient_information_records (patient_id);

create function private.information_records_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.delivered_by := coalesce(auth.uid(), new.delivered_by);
  if not exists (
    select 1 from public.governance_documents d
    where d.id = new.document_id and d.facility_id = new.facility_id
      and d.doc_type = 'notice_information' and d.status = 'approuve'
  ) then
    perform private.deny('Seule une notice approuvée de l''établissement peut être remise.');
  end if;
  return new;
end;
$$;
create trigger patient_information_records_0_facility before insert on public.patient_information_records
  for each row execute function private.enforce_patient_facility();
create trigger patient_information_records_stamp before insert on public.patient_information_records
  for each row execute function private.information_records_stamp();
create trigger patient_information_records_append_only before update or delete on public.patient_information_records
  for each row execute function private.forbid_update_delete();

-- -----------------------------------------------------------------------------
-- Métadonnées, audit, RLS
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['governance_documents', 'go_live_approvals', 'processing_activities', 'processors', 'data_subject_requests'] loop
    execute format('create trigger %1$s_metadata before insert or update on public.%1$I
                      for each row execute function private.set_row_metadata()', t);
    execute format('create trigger %1$s_immutable before update on public.%1$I
                      for each row execute function private.forbid_column_change(''facility_id'')', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format($p$create policy %1$s_select on public.%1$I for select to authenticated
      using (facility_id = any ((select private.admin_facilities())::uuid[]))$p$, t);
    execute format($p$create policy %1$s_insert on public.%1$I for insert to authenticated
      with check (facility_id = any ((select private.admin_facilities())::uuid[]))$p$, t);
    execute format($p$create policy %1$s_update on public.%1$I for update to authenticated
      using (facility_id = any ((select private.admin_facilities())::uuid[]))
      with check (facility_id = any ((select private.admin_facilities())::uuid[]))$p$, t);
  end loop;
  foreach t in array array['governance_documents', 'go_live_approvals', 'processing_activities', 'processors',
                           'data_subject_requests', 'policy_acceptances', 'patient_information_records'] loop
    execute format('create trigger %1$s_audit after insert or update on public.%1$I
                      for each row execute function private.audit_row_change()', t);
  end loop;
end $$;

-- Les membres lisent la charte et la notice approuvées de leur établissement.
create policy governance_documents_select_published on public.governance_documents for select to authenticated
  using (
    status = 'approuve' and doc_type in ('charte_personnel', 'notice_information')
    and facility_id = any ((select private.member_facilities())::uuid[])
  );

alter table public.policy_acceptances enable row level security;
alter table public.policy_acceptances force row level security;
create policy policy_acceptances_select on public.policy_acceptances for select to authenticated
  using (
    (user_id = (select auth.uid()) and (select private.session_is_active()))
    or facility_id = any ((select private.admin_facilities())::uuid[])
  );
create policy policy_acceptances_insert on public.policy_acceptances for insert to authenticated
  with check (user_id = (select auth.uid()) and facility_id = any ((select private.member_facilities())::uuid[]));

alter table public.patient_information_records enable row level security;
alter table public.patient_information_records force row level security;
create policy patient_information_records_select on public.patient_information_records for select to authenticated
  using (
    facility_id = any ((select private.member_facilities())::uuid[])
    or patient_id = any ((select private.granted_patient_ids())::uuid[])
  );
create policy patient_information_records_insert on public.patient_information_records for insert to authenticated
  with check (facility_id = any ((select private.identity_writer_facilities())::uuid[]));
