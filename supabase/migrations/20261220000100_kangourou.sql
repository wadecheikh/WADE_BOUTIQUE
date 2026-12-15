-- =============================================================================
-- Migration 20261220000100 — Suivi du faible poids de naissance et méthode
-- kangourou (§6). Complète les tables lbw_followups et lbw_followup_events créées
-- en 0300 (RLS, versions, audit et métadonnées déjà en place) :
--   - poids initial enregistré comme une vraie mesure (contexte « followup »),
--     soumis aux règles de plausibilité validées de l'établissement ;
--   - date et motif d'arrêt ;
--   - événements typés : observation kangourou (statut, durée quotidienne
--     estimée, personne qui la pratique), problème survenu, conseil, autre ;
--   - cohérence des dates (naissance, début, arrêt, pas de date future).
-- Aucune valeur clinique n'est codée : les bornes ci-dessous sont des contrôles
-- de saisie (une journée compte 1440 minutes, longueur des textes).
-- =============================================================================

create type public.kmc_status as enum ('non_commencee', 'intermittente', 'continue');
create type public.kmc_practitioner as enum ('mere', 'pere', 'autre_membre_famille', 'autre');
create type public.lbw_event_category as enum ('observation_kangourou', 'probleme', 'conseil', 'autre');
create type public.lbw_followup_end_reason as enum (
  'fin_decidee_par_equipe', 'transfert', 'perdu_de_vue', 'refus_ou_abandon', 'deces', 'autre'
);

-- -----------------------------------------------------------------------------
-- Suivis
-- -----------------------------------------------------------------------------
alter table public.lbw_followups
  add column initial_measurement_id uuid references public.measurements (id) on delete restrict,
  add column end_reason public.lbw_followup_end_reason,
  add column end_reason_details text check (end_reason_details is null or length(end_reason_details) <= 1000),
  add constraint lbw_followups_end_consistency check ((ended_on is null) = (end_reason is null)),
  add constraint lbw_followups_end_details_consistency check (end_reason_details is null or end_reason is not null);

-- Un seul suivi en cours par patient et par type.
create unique index lbw_followups_open_unique on public.lbw_followups (patient_id, kind) where ended_on is null;
create index lbw_followups_initial_measurement_idx on public.lbw_followups (initial_measurement_id)
  where initial_measurement_id is not null;

create function private.lbw_followup_consistency() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_birth date;
  v_today date := (now() at time zone 'UTC')::date;
begin
  select p.birth_date into v_birth from public.patients p where p.id = new.patient_id;
  if new.started_on < v_birth or new.started_on > v_today then
    raise exception using errcode = '23514', message = 'Date de début du suivi invalide.';
  end if;
  if new.ended_on is not null and new.ended_on > v_today then
    raise exception using errcode = '23514', message = 'Date d''arrêt du suivi dans le futur.';
  end if;
  if new.ended_on is not null and exists (
    select 1 from public.lbw_followup_events e
    where e.followup_id = new.id and (e.occurred_at at time zone 'UTC')::date > new.ended_on
  ) then
    raise exception using errcode = '23514', message = 'Des événements sont postérieurs à la date d''arrêt.';
  end if;
  if new.initial_measurement_id is not null
     and (tg_op = 'INSERT' or new.initial_measurement_id is distinct from old.initial_measurement_id)
     and not exists (
       select 1 from public.measurements m
       where m.id = new.initial_measurement_id and m.patient_id = new.patient_id
         and m.kind = 'weight' and m.context = 'followup'
     ) then
    perform private.deny('Pesée initiale invalide pour ce suivi.');
  end if;
  return new;
end;
$$;
create trigger lbw_followups_consistency before insert or update on public.lbw_followups
  for each row execute function private.lbw_followup_consistency();

-- -----------------------------------------------------------------------------
-- Événements du suivi
-- -----------------------------------------------------------------------------
alter table public.lbw_followup_events
  add column category public.lbw_event_category not null default 'autre',
  add column kmc_status public.kmc_status,
  add column kmc_daily_minutes integer check (kmc_daily_minutes is null or kmc_daily_minutes between 0 and 1440),
  add column kmc_practitioner public.kmc_practitioner,
  add column kmc_practitioner_details text
    check (kmc_practitioner_details is null or length(kmc_practitioner_details) <= 200),
  add column difficulties text check (difficulties is null or length(difficulties) <= 2000),
  add column advice_given text check (advice_given is null or length(advice_given) <= 2000),
  -- Statut kangourou exigé pour une observation kangourou, et réservé à elle.
  add constraint lbw_followup_events_kmc_consistency check (
    (category = 'observation_kangourou') = (kmc_status is not null)
    and (kmc_status is not null or (kmc_daily_minutes is null and kmc_practitioner is null))
    and (kmc_status is distinct from 'non_commencee' or (kmc_daily_minutes is null and kmc_practitioner is null))
  ),
  add constraint lbw_followup_events_practitioner_consistency
    check (kmc_practitioner_details is null or kmc_practitioner is not null);

-- Remplace le contrôle de 0300 : même patient, et dates dans la période du suivi.
create or replace function private.lbw_event_consistency() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_started date;
  v_ended date;
begin
  select f.started_on, f.ended_on into v_started, v_ended
  from public.lbw_followups f where f.id = new.followup_id and f.patient_id = new.patient_id;
  if not found then
    perform private.deny('Le suivi n''appartient pas à ce patient.');
  end if;
  if (new.occurred_at at time zone 'UTC')::date < v_started
     or new.occurred_at > now() + interval '5 minutes'
     or (v_ended is not null and (new.occurred_at at time zone 'UTC')::date > v_ended) then
    raise exception using errcode = '23514', message = 'Date de l''événement hors de la période du suivi.';
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Ouverture d'un suivi, avec pesée initiale facultative.
-- -----------------------------------------------------------------------------
create function public.start_lbw_followup(
  p_patient_id uuid,
  p_kind public.lbw_followup_kind,
  p_started_on date,
  p_initial_weight_g numeric default null,
  p_weighed_at timestamptz default null,
  p_notes text default null,
  p_confirm_unusual boolean default false
) returns uuid
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_facility uuid;
  v_birth date;
  v_measurement_id uuid;
  v_unusual boolean := false;
  v_followup_id uuid;
begin
  select p.facility_id, p.birth_date into v_facility, v_birth from public.patients p where p.id = p_patient_id;
  if v_facility is null or not (v_facility = any (private.clinical_writer_facilities())) then
    perform private.deny('Saisie clinique non autorisée pour ce dossier.');
  end if;

  if p_initial_weight_g is not null then
    if p_weighed_at is null or (p_weighed_at at time zone 'UTC')::date < v_birth
       or p_weighed_at > now() + interval '5 minutes' then
      raise exception using errcode = '23514', message = 'Date de la pesée initiale invalide.';
    end if;
    if exists (
      select 1 from public.validation_rules r
      where r.facility_id = v_facility and r.is_active and r.kind = 'weight' and r.unit = 'g'
        and (r.context is null or r.context = 'followup')
        and (p_initial_weight_g < r.block_min or p_initial_weight_g > r.block_max)
    ) then
      raise exception using errcode = 'WBBLK', message = 'Valeur hors des limites fixées par l''établissement.',
        detail = 'weight';
    end if;
    v_unusual := exists (
      select 1 from public.validation_rules r
      where r.facility_id = v_facility and r.is_active and r.kind = 'weight' and r.unit = 'g'
        and (r.context is null or r.context = 'followup')
        and (p_initial_weight_g < r.warn_min or p_initial_weight_g > r.warn_max)
    );
    if v_unusual and not coalesce(p_confirm_unusual, false) then
      raise exception using errcode = 'WBWRN', message = 'Valeur inhabituelle : confirmation requise.',
        detail = 'weight';
    end if;
    insert into public.measurements (patient_id, context, kind, measured_at, raw_value, raw_unit,
                                     value_normalized, normalized_unit)
    values (p_patient_id, 'followup', 'weight', p_weighed_at, p_initial_weight_g, 'g', p_initial_weight_g, 'g')
    returning id into v_measurement_id;
    if v_unusual then
      insert into public.data_quality_flags (patient_id, measurement_id, rule_code)
      values (p_patient_id, v_measurement_id, 'plage_alerte_etablissement');
    end if;
  elsif p_weighed_at is not null then
    raise exception using errcode = '22023', message = 'Date de pesée sans poids.';
  end if;

  insert into public.lbw_followups (patient_id, kind, started_on, notes, initial_measurement_id)
  values (p_patient_id, p_kind, p_started_on, nullif(trim(p_notes), ''), v_measurement_id)
  returning id into v_followup_id;
  return v_followup_id;
end;
$$;

revoke all on function public.start_lbw_followup(uuid, public.lbw_followup_kind, date, numeric, timestamptz, text, boolean)
  from public, anon;
grant execute on function public.start_lbw_followup(uuid, public.lbw_followup_kind, date, numeric, timestamptz, text, boolean)
  to authenticated;
