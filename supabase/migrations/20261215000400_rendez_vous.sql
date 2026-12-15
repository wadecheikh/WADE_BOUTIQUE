-- =============================================================================
-- Migration 0400 — Rendez-vous.
-- Lecture : médecin, sage-femme / infirmier, lecture seule, et toute personne
-- autorisée à planifier (can_schedule). L'administrateur n'y a pas accès par
-- défaut (moindre privilège). Écriture : médecin, ou can_schedule.
-- Pas de suppression : statut « annule ». Les rappels (notification_jobs) sont
-- créés en phase 10a.
-- =============================================================================

create type public.appointment_status as enum ('planifie', 'confirme', 'realise', 'annule', 'absent', 'reporte');

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete restrict,
  facility_id uuid not null references public.facilities (id) on delete restrict,
  service_id uuid references public.services (id) on delete restrict,
  professional_id uuid references public.profiles (id) on delete restrict,
  start_at timestamptz not null,
  end_at timestamptz not null,
  status public.appointment_status not null default 'planifie',
  -- Catégorie neutre (jamais un motif médical : elle peut apparaître dans un rappel).
  category text not null default 'suivi' check (category ~ '^[a-z_]{2,40}$'),
  internal_notes text check (internal_notes is null or length(internal_notes) <= 2000),
  rescheduled_from uuid references public.appointments (id) on delete restrict,
  backdated_reason text check (backdated_reason is null or length(trim(backdated_reason)) >= 5),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id),
  check (end_at > start_at),
  check (end_at - start_at <= interval '12 hours'),
  -- Conflit d'agenda garanti par la base.
  constraint appointments_no_overlap exclude using gist (
    professional_id with =,
    tstzrange(start_at, end_at) with &&
  ) where (status in ('planifie', 'confirme') and professional_id is not null)
);
create index appointments_facility_start_idx on public.appointments (facility_id, start_at);
create index appointments_patient_idx on public.appointments (patient_id, start_at);

-- Rendez-vous dans le passé : refusé, sauf saisie a posteriori motivée.
-- security definer : vérifie le rôle du professionnel, que l'utilisateur ne
-- peut pas lire lui-même (il ne voit que ses propres rôles).
create function private.appointments_checks() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.start_at < now() - interval '5 minutes' and new.backdated_reason is null then
    raise exception using errcode = '23514', message = 'Rendez-vous dans le passé : motif de saisie a posteriori obligatoire.';
  end if;
  if new.professional_id is not null and not exists (
    select 1 from public.user_roles ur
    where ur.user_id = new.professional_id and ur.facility_id = new.facility_id and ur.revoked_at is null
  ) then
    perform private.deny('Le professionnel n''exerce pas dans cet établissement.');
  end if;
  return new;
end;
$$;

-- Historique des rendez-vous (ajout seul, écrit par déclencheur).
create table public.appointment_events (
  id bigint generated always as identity primary key,
  appointment_id uuid not null references public.appointments (id) on delete restrict,
  patient_id uuid not null references public.patients (id) on delete restrict,
  facility_id uuid not null references public.facilities (id) on delete restrict,
  event text not null check (event in ('cree', 'modifie', 'statut')),
  old_status public.appointment_status,
  new_status public.appointment_status,
  old_start_at timestamptz,
  new_start_at timestamptz,
  occurred_at timestamptz not null default now(),
  actor_id uuid
);
create index appointment_events_appointment_idx on public.appointment_events (appointment_id, occurred_at);

create function private.appointments_history() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.appointment_events (appointment_id, patient_id, facility_id, event, old_status, new_status, old_start_at, new_start_at, actor_id)
  values (
    new.id, new.patient_id, new.facility_id,
    case when tg_op = 'INSERT' then 'cree' when new.status is distinct from old.status then 'statut' else 'modifie' end,
    case when tg_op = 'UPDATE' then old.status end, new.status,
    case when tg_op = 'UPDATE' then old.start_at end, new.start_at,
    auth.uid()
  );
  return new;
end;
$$;

create trigger appointments_0_facility before insert or update on public.appointments
  for each row execute function private.enforce_patient_facility();
create trigger appointments_metadata before insert or update on public.appointments
  for each row execute function private.set_row_metadata();
create trigger appointments_immutable before update on public.appointments
  for each row execute function private.forbid_column_change('patient_id', 'facility_id');
create trigger appointments_checks before insert or update on public.appointments
  for each row execute function private.appointments_checks();
create trigger appointments_history after insert or update on public.appointments
  for each row execute function private.appointments_history();
create trigger appointment_events_append_only before update or delete on public.appointment_events
  for each row execute function private.forbid_update_delete();

create function private.appointment_reader_facilities() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select array(
    select unnest(private.facilities_with_roles('{medecin,sage_femme_infirmier,lecture_seule}'))
    union
    select unnest(private.scheduling_facilities())
  )
$$;

alter table public.appointments enable row level security;
alter table public.appointments force row level security;
create policy appointments_select on public.appointments for select to authenticated
  using (facility_id = any ((select private.appointment_reader_facilities())::uuid[]));
create policy appointments_insert on public.appointments for insert to authenticated
  with check (facility_id = any ((select private.scheduling_facilities())::uuid[]));
create policy appointments_update on public.appointments for update to authenticated
  using (facility_id = any ((select private.scheduling_facilities())::uuid[]))
  with check (facility_id = any ((select private.scheduling_facilities())::uuid[]));

alter table public.appointment_events enable row level security;
alter table public.appointment_events force row level security;
create policy appointment_events_select on public.appointment_events for select to authenticated
  using (facility_id = any ((select private.appointment_reader_facilities())::uuid[]));
