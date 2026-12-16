-- =============================================================================
-- Migration 20261223000100 — Module rendez-vous (§10).
-- Complète appointments (0400 : RLS, conflit d'agenda par professionnel,
-- historique, audit) :
--   - motif interne (jamais repris dans un rappel), motif d'annulation ;
--   - canal de rappel et responsable destinataire, autorisés seulement avec un
--     consentement actif du responsable pour ce canal (reminder_consents) ;
--   - règles de statut : transitions permises, annulation motivée, absence ou
--     réalisation seulement une fois l'heure passée, report par un nouveau
--     rendez-vous relié (rescheduled_from) ;
--   - historique : noms des champs modifiés (jamais leurs valeurs) ;
--   - save_appointment : création ou modification, conflit d'horaire du
--     professionnel (23P01), chevauchement pour le patient à confirmer (WBWRN) ;
--   - reschedule_appointment : report atomique.
-- Les envois de rappels (file, fournisseur, relances) relèvent de la phase 10 :
-- aucune donnée n'est envoyée par cette migration.
-- =============================================================================

create type public.reminder_channel as enum ('aucun', 'email', 'sms');

-- -----------------------------------------------------------------------------
-- Consentement au rappel : par responsable et par canal, daté, attribué,
-- retiré sans effacement. Jamais présumé : une ligne n'existe que si le
-- consentement a été recueilli et saisi explicitement.
-- -----------------------------------------------------------------------------
create table public.reminder_consents (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete restrict,
  facility_id uuid not null references public.facilities (id) on delete restrict,
  guardian_id uuid not null references public.guardians (id) on delete restrict,
  channel public.reminder_channel not null check (channel <> 'aucun'),
  purpose text not null default 'rappel_rendez_vous' check (purpose = 'rappel_rendez_vous'),
  collection_method text not null check (collection_method in ('oral', 'ecrit', 'formulaire')),
  granted_at timestamptz not null default now(),
  recorded_by uuid references auth.users (id),
  withdrawn_at timestamptz,
  withdrawn_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id),
  check (withdrawn_at is null or withdrawn_at >= granted_at)
);
create unique index reminder_consents_active on public.reminder_consents (guardian_id, channel, purpose)
  where withdrawn_at is null;
create index reminder_consents_patient_idx on public.reminder_consents (patient_id);

create function private.reminder_consents_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if not exists (
      select 1 from public.guardians g
      where g.id = new.guardian_id and g.patient_id = new.patient_id and g.archived_at is null
    ) then
      perform private.deny('Le responsable n''est pas rattaché à ce patient.');
    end if;
    if new.granted_at > now() + interval '5 minutes' then
      raise exception using errcode = '23514', message = 'Date de consentement dans le futur.';
    end if;
    new.recorded_by := auth.uid();
    if new.withdrawn_at is not null then
      perform private.deny('Un consentement est enregistré actif, puis retiré.');
    end if;
    return new;
  end if;
  -- Modification : seul le retrait est possible, une seule fois.
  if (to_jsonb(new) - '{withdrawn_at,withdrawn_by,updated_at,updated_by}'::text[])
     is distinct from (to_jsonb(old) - '{withdrawn_at,withdrawn_by,updated_at,updated_by}'::text[]) then
    perform private.deny('Un consentement ne se modifie pas : le retirer puis en recueillir un nouveau.');
  end if;
  if old.withdrawn_at is not null and new.withdrawn_at is distinct from old.withdrawn_at then
    perform private.deny('Consentement déjà retiré.');
  end if;
  if old.withdrawn_at is null and new.withdrawn_at is not null then
    new.withdrawn_at := now();
    new.withdrawn_by := auth.uid();
  elsif new.withdrawn_by is distinct from old.withdrawn_by then
    perform private.deny('Auteur du retrait fixé par la base.');
  end if;
  return new;
end;
$$;

create trigger reminder_consents_0_facility before insert or update on public.reminder_consents
  for each row execute function private.enforce_patient_facility();
create trigger reminder_consents_metadata before insert or update on public.reminder_consents
  for each row execute function private.set_row_metadata();
create trigger reminder_consents_guard before insert or update on public.reminder_consents
  for each row execute function private.reminder_consents_guard();
create trigger reminder_consents_audit after insert or update on public.reminder_consents
  for each row execute function private.audit_row_change();

alter table public.reminder_consents enable row level security;
alter table public.reminder_consents force row level security;
create policy reminder_consents_select on public.reminder_consents for select to authenticated
  using (facility_id = any ((select private.member_facilities())::uuid[]));
create policy reminder_consents_insert on public.reminder_consents for insert to authenticated
  with check (facility_id = any ((select private.identity_writer_facilities())::uuid[]));
create policy reminder_consents_update on public.reminder_consents for update to authenticated
  using (facility_id = any ((select private.identity_writer_facilities())::uuid[]))
  with check (facility_id = any ((select private.identity_writer_facilities())::uuid[]));
grant select, insert, update on public.reminder_consents to authenticated;

-- -----------------------------------------------------------------------------
-- Rendez-vous : nouveaux champs
-- -----------------------------------------------------------------------------
alter table public.appointments
  add column reason text check (reason is null or length(trim(reason)) between 2 and 500),
  add column cancel_reason text check (cancel_reason is null or length(trim(cancel_reason)) between 5 and 500),
  add column reminder_channel public.reminder_channel not null default 'aucun',
  add column reminder_guardian_id uuid references public.guardians (id) on delete restrict,
  add constraint appointments_reminder_consistency
    check ((reminder_channel = 'aucun') = (reminder_guardian_id is null)),
  add constraint appointments_cancel_consistency
    check (status <> 'annule' or cancel_reason is not null);

create index appointments_professional_start_idx on public.appointments (professional_id, start_at)
  where professional_id is not null;
create index appointments_rescheduled_from_idx on public.appointments (rescheduled_from)
  where rescheduled_from is not null;

comment on column public.appointments.reason is
  'Motif interne. Jamais repris dans une notification externe.';
comment on column public.appointments.category is
  'Type de rendez-vous, catégorie neutre (jamais un motif médical).';

-- Contrôles complémentaires. security definer : lit les rôles du professionnel,
-- le responsable et son consentement indépendamment de la RLS de l'utilisateur.
create function private.appointments_module_checks() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_guardian public.guardians;
  v_terminal constant public.appointment_status[] := '{realise,annule,absent,reporte}';
begin
  if tg_op = 'INSERT' then
    if exists (select 1 from public.patients p where p.id = new.patient_id and p.archived_at is not null) then
      perform private.deny('Dossier archivé : aucun nouveau rendez-vous.');
    end if;
    if new.status not in ('planifie', 'confirme') then
      raise exception using errcode = '23514', message = 'Un rendez-vous est créé planifié ou confirmé.';
    end if;
    if new.rescheduled_from is not null and not exists (
      select 1 from public.appointments a where a.id = new.rescheduled_from and a.patient_id = new.patient_id
    ) then
      perform private.deny('Le rendez-vous d''origine n''appartient pas à ce patient.');
    end if;
  else
    if new.rescheduled_from is distinct from old.rescheduled_from then
      perform private.deny('Le lien de report ne peut pas être modifié.');
    end if;
    -- Transitions de statut.
    if new.status is distinct from old.status then
      if not (
        (old.status = 'planifie' and new.status in ('confirme', 'realise', 'annule', 'absent', 'reporte'))
        or (old.status = 'confirme' and new.status in ('planifie', 'realise', 'annule', 'absent', 'reporte'))
        -- Correction de la présence, tracée dans l'historique.
        or (old.status = 'absent' and new.status = 'realise')
        or (old.status = 'realise' and new.status = 'absent')
      ) then
        raise exception using errcode = '23514',
          message = format('Changement de statut non permis (%s → %s).', old.status, new.status);
      end if;
      if new.status in ('realise', 'absent') and new.start_at > now() then
        raise exception using errcode = '23514',
          message = 'Présence ou absence enregistrable seulement à partir de l''heure du rendez-vous.';
      end if;
    end if;
    if new.status <> 'annule' and new.cancel_reason is distinct from old.cancel_reason then
      raise exception using errcode = '23514', message = 'Motif d''annulation réservé à l''annulation.';
    end if;
    -- Rendez-vous clos : plus de changement d'horaire ni de contenu.
    if old.status = any (v_terminal) and (
      new.start_at, new.end_at, new.professional_id, new.service_id, new.category, new.reason,
      new.reminder_channel, new.reminder_guardian_id
    ) is distinct from (
      old.start_at, old.end_at, old.professional_id, old.service_id, old.category, old.reason,
      old.reminder_channel, old.reminder_guardian_id
    ) then
      perform private.deny('Rendez-vous clos : modification impossible.');
    end if;
  end if;

  if new.service_id is not null and (tg_op = 'INSERT' or new.service_id is distinct from old.service_id)
     and not exists (
       select 1 from public.services s where s.id = new.service_id and s.facility_id = new.facility_id and s.is_active
     ) then
    perform private.deny('Service inconnu ou inactif dans cet établissement.');
  end if;

  if new.professional_id is not null and (tg_op = 'INSERT' or new.professional_id is distinct from old.professional_id)
     and auth.uid() is not null
     and not private.is_facility_clinician(new.professional_id, new.facility_id) then
    perform private.deny('Le professionnel doit être un soignant actif de l''établissement.');
  end if;

  -- Rappel : responsable du patient, non archivé, joignable sur ce canal, et
  -- consentement actif. Vérifié à chaque choix ; l'envoi (phase 10) le
  -- vérifiera de nouveau au moment d'envoyer.
  if new.reminder_channel <> 'aucun' and (
       tg_op = 'INSERT'
       or new.reminder_channel is distinct from old.reminder_channel
       or new.reminder_guardian_id is distinct from old.reminder_guardian_id
     ) then
    select * into v_guardian from public.guardians g
    where g.id = new.reminder_guardian_id and g.patient_id = new.patient_id and g.archived_at is null;
    if v_guardian.id is null then
      perform private.deny('Le responsable n''est pas rattaché à ce patient.');
    end if;
    if (new.reminder_channel = 'email' and v_guardian.email is null)
       or (new.reminder_channel = 'sms' and v_guardian.phone_e164 is null) then
      raise exception using errcode = '23514', message = 'Coordonnée manquante pour ce canal de rappel.';
    end if;
    if not exists (
      select 1 from public.reminder_consents c
      where c.guardian_id = new.reminder_guardian_id and c.channel = new.reminder_channel
        and c.purpose = 'rappel_rendez_vous' and c.withdrawn_at is null
    ) then
      raise exception using errcode = '23514', message = 'Aucun consentement actif au rappel pour ce responsable et ce canal.';
    end if;
  end if;
  return new;
end;
$$;
create trigger appointments_module_checks before insert or update on public.appointments
  for each row execute function private.appointments_module_checks();

-- Un rendez-vous « reporté » a toujours un successeur (vérifié en fin de transaction).
create function private.appointments_rescheduled_has_successor() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'reporte' and not exists (
    select 1 from public.appointments a where a.rescheduled_from = new.id
  ) then
    raise exception using errcode = '23514', message = 'Un report crée un nouveau rendez-vous (reschedule_appointment).';
  end if;
  return null;
end;
$$;
create constraint trigger appointments_rescheduled_successor after update of status on public.appointments
  deferrable initially deferred
  for each row when (new.status = 'reporte') execute function private.appointments_rescheduled_has_successor();

-- -----------------------------------------------------------------------------
-- Historique : noms des champs modifiés, jamais leurs valeurs.
-- -----------------------------------------------------------------------------
alter table public.appointment_events add column changed_fields text[];

create or replace function private.appointments_history() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_fields text[];
begin
  if tg_op = 'UPDATE' then
    select coalesce(array_agg(k order by k), '{}') into v_fields
    from jsonb_object_keys(to_jsonb(new)) k
    where k not in ('updated_at', 'updated_by')
      and (to_jsonb(new) -> k) is distinct from (to_jsonb(old) -> k);
    if cardinality(v_fields) = 0 then
      return new;
    end if;
  end if;
  insert into public.appointment_events (appointment_id, patient_id, facility_id, event, old_status, new_status,
                                         old_start_at, new_start_at, actor_id, changed_fields)
  values (
    new.id, new.patient_id, new.facility_id,
    case when tg_op = 'INSERT' then 'cree' when new.status is distinct from old.status then 'statut' else 'modifie' end,
    case when tg_op = 'UPDATE' then old.status end, new.status,
    case when tg_op = 'UPDATE' then old.start_at end, new.start_at,
    auth.uid(), v_fields
  );
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Professionnels proposés pour un rendez-vous : soignants actifs, pour un
-- lecteur de l'agenda de l'établissement ; nom affiché et rôle seulement.
-- -----------------------------------------------------------------------------
create function private.appointment_professionals(p_facility uuid)
returns table (id uuid, display_name text, role public.app_role)
language sql stable security definer set search_path = '' as $$
  select distinct on (p.id) p.id, p.display_name, ur.role
  from public.user_roles ur
  join public.profiles p on p.id = ur.user_id and p.is_active
  where p_facility = any (private.appointment_reader_facilities())
    and ur.facility_id = p_facility
    and ur.role in ('medecin', 'sage_femme_infirmier')
    and ur.revoked_at is null and (ur.expires_at is null or ur.expires_at > now())
  order by p.id, ur.role
$$;

create function public.list_appointment_professionals(p_facility_id uuid)
returns table (id uuid, display_name text, role public.app_role)
language sql stable security invoker set search_path = '' as $$
  select c.id, c.display_name, c.role from private.appointment_professionals(p_facility_id) c order by c.display_name
$$;

-- -----------------------------------------------------------------------------
-- Création ou modification d'un rendez-vous
-- -----------------------------------------------------------------------------
create function public.save_appointment(
  p_patient_id uuid,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_appointment_id uuid default null,
  p_professional_id uuid default null,
  p_service_id uuid default null,
  p_category text default 'suivi',
  p_reason text default null,
  p_internal_notes text default null,
  p_reminder_channel public.reminder_channel default 'aucun',
  p_reminder_guardian_id uuid default null,
  p_backdated_reason text default null,
  p_status public.appointment_status default null,
  p_confirm_patient_overlap boolean default false
) returns uuid
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_facility uuid;
  v_id uuid := p_appointment_id;
  v_overlaps integer;
begin
  select p.facility_id into v_facility from public.patients p where p.id = p_patient_id;
  if v_facility is null or not (v_facility = any (private.scheduling_facilities())) then
    perform private.deny('Planification non autorisée pour ce dossier.');
  end if;
  if v_id is not null and not exists (
    select 1 from public.appointments a
    where a.id = v_id and a.patient_id = p_patient_id and a.status in ('planifie', 'confirme')
  ) then
    perform private.deny('Rendez-vous introuvable ou clos.');
  end if;
  if p_status is not null and p_status not in ('planifie', 'confirme') then
    raise exception using errcode = '22023', message = 'Statut réservé aux actions dédiées (annulation, report, présence).';
  end if;

  -- Chevauchement pour le même patient : possible (deux professionnels), à confirmer.
  select count(*) into v_overlaps from public.appointments a
  where a.patient_id = p_patient_id and a.status in ('planifie', 'confirme')
    and a.id is distinct from v_id
    and tstzrange(a.start_at, a.end_at) && tstzrange(p_start_at, p_end_at);
  if v_overlaps > 0 and not coalesce(p_confirm_patient_overlap, false) then
    raise exception using errcode = 'WBWRN', message = 'Le patient a déjà un rendez-vous sur ce créneau : confirmation requise.',
      detail = v_overlaps::text;
  end if;

  begin
    if v_id is null then
      insert into public.appointments (
        patient_id, professional_id, service_id, start_at, end_at, status, category, reason, internal_notes,
        reminder_channel, reminder_guardian_id, backdated_reason)
      values (
        p_patient_id, p_professional_id, p_service_id, p_start_at, p_end_at, coalesce(p_status, 'planifie'),
        coalesce(nullif(trim(p_category), ''), 'suivi'), nullif(trim(p_reason), ''), nullif(trim(p_internal_notes), ''),
        coalesce(p_reminder_channel, 'aucun'),
        case when coalesce(p_reminder_channel, 'aucun') <> 'aucun' then p_reminder_guardian_id end,
        nullif(trim(p_backdated_reason), ''))
      returning id into v_id;
    else
      update public.appointments a set
        professional_id = p_professional_id, service_id = p_service_id, start_at = p_start_at, end_at = p_end_at,
        status = coalesce(p_status, a.status),
        category = coalesce(nullif(trim(p_category), ''), 'suivi'), reason = nullif(trim(p_reason), ''),
        internal_notes = nullif(trim(p_internal_notes), ''),
        reminder_channel = coalesce(p_reminder_channel, 'aucun'),
        reminder_guardian_id = case when coalesce(p_reminder_channel, 'aucun') <> 'aucun' then p_reminder_guardian_id end
      where a.id = v_id;
    end if;
  exception when exclusion_violation then
    -- Aucun détail sur l'autre rendez-vous : il peut relever d'un autre établissement.
    raise exception using errcode = '23P01', message = 'Conflit d''horaire : le professionnel a déjà un rendez-vous sur ce créneau.';
  end;
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Report : l'ancien rendez-vous passe à « reporte », un nouveau lui est relié.
-- Le rappel est conservé seulement si le consentement est toujours actif.
-- -----------------------------------------------------------------------------
create function public.reschedule_appointment(
  p_appointment_id uuid,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_professional_id uuid default null,
  p_keep_professional boolean default true,
  p_confirm_patient_overlap boolean default false
) returns uuid
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_old public.appointments;
  v_new uuid;
  v_channel public.reminder_channel;
  v_overlaps integer;
begin
  select * into v_old from public.appointments a where a.id = p_appointment_id;
  if v_old.id is null or not (v_old.facility_id = any (private.scheduling_facilities())) then
    perform private.deny('Planification non autorisée pour ce rendez-vous.');
  end if;
  if v_old.status not in ('planifie', 'confirme') then
    raise exception using errcode = '23514', message = 'Seul un rendez-vous planifié ou confirmé peut être reporté.';
  end if;
  if p_start_at < now() - interval '5 minutes' then
    raise exception using errcode = '23514', message = 'Un report se fait vers un créneau à venir.';
  end if;

  select count(*) into v_overlaps from public.appointments a
  where a.patient_id = v_old.patient_id and a.status in ('planifie', 'confirme') and a.id <> v_old.id
    and tstzrange(a.start_at, a.end_at) && tstzrange(p_start_at, p_end_at);
  if v_overlaps > 0 and not coalesce(p_confirm_patient_overlap, false) then
    raise exception using errcode = 'WBWRN', message = 'Le patient a déjà un rendez-vous sur ce créneau : confirmation requise.',
      detail = v_overlaps::text;
  end if;

  v_channel := v_old.reminder_channel;
  if v_channel <> 'aucun' and not exists (
    select 1 from public.reminder_consents c
    join public.guardians g on g.id = c.guardian_id and g.archived_at is null
    where c.guardian_id = v_old.reminder_guardian_id and c.channel = v_channel
      and c.purpose = 'rappel_rendez_vous' and c.withdrawn_at is null
  ) then
    v_channel := 'aucun';
  end if;

  update public.appointments set status = 'reporte' where id = v_old.id;
  begin
    insert into public.appointments (
      patient_id, professional_id, service_id, start_at, end_at, category, reason, internal_notes,
      reminder_channel, reminder_guardian_id, rescheduled_from)
    values (
      v_old.patient_id, case when p_keep_professional then v_old.professional_id else p_professional_id end,
      v_old.service_id, p_start_at, p_end_at, v_old.category, v_old.reason, v_old.internal_notes,
      v_channel, case when v_channel <> 'aucun' then v_old.reminder_guardian_id end, v_old.id)
    returning id into v_new;
  exception when exclusion_violation then
    raise exception using errcode = '23P01', message = 'Conflit d''horaire : le professionnel a déjà un rendez-vous sur ce créneau.';
  end;
  return v_new;
end;
$$;

revoke all on function public.save_appointment(uuid, timestamptz, timestamptz, uuid, uuid, uuid, text, text, text,
  public.reminder_channel, uuid, text, public.appointment_status, boolean) from public, anon;
grant execute on function public.save_appointment(uuid, timestamptz, timestamptz, uuid, uuid, uuid, text, text, text,
  public.reminder_channel, uuid, text, public.appointment_status, boolean) to authenticated;
revoke all on function public.reschedule_appointment(uuid, timestamptz, timestamptz, uuid, boolean, boolean) from public, anon;
grant execute on function public.reschedule_appointment(uuid, timestamptz, timestamptz, uuid, boolean, boolean) to authenticated;
revoke all on function public.list_appointment_professionals(uuid) from public, anon;
grant execute on function public.list_appointment_professionals(uuid) to authenticated;
revoke all on function private.appointments_module_checks() from public;
revoke all on function private.appointments_rescheduled_has_successor() from public;
revoke all on function private.reminder_consents_guard() from public;
revoke all on function private.appointment_professionals(uuid) from public;
grant execute on function private.appointments_module_checks() to authenticated;
grant execute on function private.appointments_rescheduled_has_successor() to authenticated;
grant execute on function private.reminder_consents_guard() to authenticated;
grant execute on function private.appointment_professionals(uuid) to authenticated;
