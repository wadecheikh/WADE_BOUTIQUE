-- =============================================================================
-- Migration 20261221000100 — Consultations et visites de suivi (§7).
-- Complète la table consultations (0300 : RLS, versions, audit, diagnostic et
-- prescription réservés au médecin) :
--   - professionnel (médecin ou sage-femme / infirmier de l'établissement) ;
--   - constantes : température, fréquences respiratoire et cardiaque, SpO2 ;
--   - alimentation, problèmes observés, conduite à tenir, prochain rendez-vous ;
--   - annulation d'une saisie erronée par archivage motivé (jamais supprimée) ;
--   - mensurations dans measurements (contexte « consultation »), soumises aux
--     règles de plausibilité validées de l'établissement ;
--   - documents joints rattachés à une consultation.
-- Les bornes ci-dessous sont des contrôles de saisie (valeur positive,
-- pourcentage entre 0 et 100, longueur des textes), jamais des seuils cliniques.
-- =============================================================================

alter table public.consultations
  add column practitioner_id uuid references public.profiles (id) on delete restrict,
  add column temperature_celsius numeric(3, 1) check (temperature_celsius is null or temperature_celsius > 0),
  add column respiratory_rate integer check (respiratory_rate is null or respiratory_rate > 0),
  add column heart_rate integer check (heart_rate is null or heart_rate > 0),
  add column oxygen_saturation integer check (oxygen_saturation is null or oxygen_saturation between 0 and 100),
  add column feeding_mode public.feeding_mode,
  add column feeding_notes text check (feeding_notes is null or length(feeding_notes) <= 1000),
  add column problems_observed text check (problems_observed is null or length(problems_observed) <= 4000),
  add column management_plan text check (management_plan is null or length(management_plan) <= 4000),
  add column next_appointment_on date,
  add column archived_at timestamptz,
  add column archive_reason text check (archive_reason is null or length(trim(archive_reason)) between 5 and 500),
  add constraint consultations_archive_consistency check ((archived_at is null) = (archive_reason is null)),
  add constraint consultations_next_appointment_consistency
    check (next_appointment_on is null or next_appointment_on >= (consulted_at at time zone 'UTC')::date);

create index consultations_practitioner_idx on public.consultations (practitioner_id) where practitioner_id is not null;

-- Une mesure par grandeur et par consultation.
create unique index measurements_consultation_unique on public.measurements (consultation_id, kind)
  where consultation_id is not null;

-- Professionnel de santé de l'établissement (médecin, sage-femme / infirmier),
-- rôle actif. SECURITY DEFINER : user_roles n'est lisible que par l'administrateur.
create function private.is_facility_clinician(p_user uuid, p_facility uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_roles ur
    join public.profiles p on p.id = ur.user_id and p.is_active
    where ur.user_id = p_user and ur.facility_id = p_facility
      and ur.role in ('medecin', 'sage_femme_infirmier')
      and ur.revoked_at is null and (ur.expires_at is null or ur.expires_at > now())
  )
$$;

-- Professionnels proposés dans le formulaire : seulement pour un lecteur clinique
-- de l'établissement ; nom affiché et rôle, rien d'autre.
create function private.facility_clinicians(p_facility uuid)
returns table (id uuid, display_name text, role public.app_role)
language sql stable security definer set search_path = '' as $$
  select distinct on (p.id) p.id, p.display_name, ur.role
  from public.user_roles ur
  join public.profiles p on p.id = ur.user_id and p.is_active
  where p_facility = any (private.clinical_reader_facilities())
    and ur.facility_id = p_facility
    and ur.role in ('medecin', 'sage_femme_infirmier')
    and ur.revoked_at is null and (ur.expires_at is null or ur.expires_at > now())
  order by p.id, ur.role
$$;

create function public.list_facility_clinicians(p_facility_id uuid)
returns table (id uuid, display_name text, role public.app_role)
language sql stable security invoker set search_path = '' as $$
  select c.id, c.display_name, c.role from private.facility_clinicians(p_facility_id) c order by c.display_name
$$;

create function private.consultations_consistency() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_birth date;
begin
  if tg_op = 'INSERT' and new.practitioner_id is null then
    new.practitioner_id := auth.uid();
  end if;
  if new.practitioner_id is not null
     and (tg_op = 'INSERT' or new.practitioner_id is distinct from old.practitioner_id)
     and auth.uid() is not null
     and not private.is_facility_clinician(new.practitioner_id, new.facility_id) then
    perform private.deny('Le professionnel doit être un soignant de l''établissement.');
  end if;
  if tg_op = 'INSERT' or new.consulted_at is distinct from old.consulted_at then
    select p.birth_date into v_birth from public.patients p where p.id = new.patient_id;
    if (new.consulted_at at time zone 'UTC')::date < v_birth or new.consulted_at > now() + interval '5 minutes' then
      raise exception using errcode = '23514', message = 'Date de consultation invalide.';
    end if;
  end if;
  return new;
end;
$$;
create trigger consultations_consistency before insert or update on public.consultations
  for each row execute function private.consultations_consistency();

-- -----------------------------------------------------------------------------
-- Documents joints à une consultation
-- -----------------------------------------------------------------------------
alter table public.clinical_documents
  add column consultation_id uuid references public.consultations (id) on delete restrict;
create index clinical_documents_consultation_idx on public.clinical_documents (consultation_id)
  where consultation_id is not null;

create function private.clinical_documents_consultation() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.consultation_id is not null and not exists (
    select 1 from public.consultations c where c.id = new.consultation_id and c.patient_id = new.patient_id
  ) then
    perform private.deny('La consultation n''appartient pas à ce patient.');
  end if;
  return new;
end;
$$;
create trigger clinical_documents_consultation before insert or update on public.clinical_documents
  for each row execute function private.clinical_documents_consultation();

-- -----------------------------------------------------------------------------
-- Enregistrement d'une consultation et de ses mensurations (création ou correction)
-- -----------------------------------------------------------------------------
create function public.save_consultation(
  p_patient_id uuid,
  p_consulted_at timestamptz,
  p_consultation_type text,
  p_consultation_id uuid default null,
  p_practitioner_id uuid default null,
  p_reason text default null,
  p_temperature_celsius numeric default null,
  p_respiratory_rate integer default null,
  p_heart_rate integer default null,
  p_oxygen_saturation integer default null,
  p_weight_g numeric default null,
  p_length_cm numeric default null,
  p_length_position public.measurement_position default 'recumbent',
  p_head_circumference_cm numeric default null,
  p_muac_cm numeric default null,
  p_feeding_mode public.feeding_mode default null,
  p_feeding_notes text default null,
  p_clinical_notes text default null,
  p_problems_observed text default null,
  p_management_plan text default null,
  p_next_appointment_on date default null,
  p_set_physician_fields boolean default false,
  p_diagnosis text default null,
  p_prescription text default null,
  p_confirm_unusual boolean default false
) returns uuid
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_facility uuid;
  v_id uuid := p_consultation_id;
  v_kinds public.measurement_kind[] := '{}';
  v_values numeric[] := '{}';
  v_kind public.measurement_kind;
  v_value numeric;
  v_unit text;
  v_blocked text[] := '{}';
  v_unusual text[] := '{}';
  v_measurement_id uuid;
  v_existing_value numeric;
  v_existing_kind public.measurement_kind;
  i integer;
begin
  select p.facility_id into v_facility from public.patients p where p.id = p_patient_id;
  if v_facility is null or not (v_facility = any (private.clinical_writer_facilities())) then
    perform private.deny('Saisie clinique non autorisée pour ce dossier.');
  end if;
  if v_id is not null and not exists (
    select 1 from public.consultations c where c.id = v_id and c.patient_id = p_patient_id and c.archived_at is null
  ) then
    perform private.deny('Consultation introuvable ou annulée.');
  end if;
  if p_length_position is null then
    raise exception using errcode = '22023', message = 'Position de mesure de la taille manquante.';
  end if;

  select coalesce(array_agg(t.kind::public.measurement_kind order by t.ord), '{}'),
         coalesce(array_agg(t.value order by t.ord), '{}')
    into v_kinds, v_values
  from (values (1, 'weight', p_weight_g),
               (2, case p_length_position when 'standing' then 'height' else 'length' end, p_length_cm),
               (3, 'head_circumference', p_head_circumference_cm),
               (4, 'mid_upper_arm_circumference', p_muac_cm)) as t(ord, kind, value)
  where t.value is not null;

  -- Règles actives (validées) de l'établissement, pour la consultation ou sans contexte.
  for i in 1 .. coalesce(array_length(v_kinds, 1), 0) loop
    v_kind := v_kinds[i]; v_value := v_values[i];
    v_unit := case when v_kind = 'weight' then 'g' else 'cm' end;
    if exists (
      select 1 from public.validation_rules r
      where r.facility_id = v_facility and r.is_active and r.kind = v_kind and r.unit = v_unit
        and (r.context is null or r.context = 'consultation')
        and (v_value < r.block_min or v_value > r.block_max)
    ) then
      v_blocked := v_blocked || v_kind::text;
    elsif exists (
      select 1 from public.validation_rules r
      where r.facility_id = v_facility and r.is_active and r.kind = v_kind and r.unit = v_unit
        and (r.context is null or r.context = 'consultation')
        and (v_value < r.warn_min or v_value > r.warn_max)
    ) then
      v_unusual := v_unusual || v_kind::text;
    end if;
  end loop;
  if cardinality(v_blocked) > 0 then
    raise exception using errcode = 'WBBLK', message = 'Valeur hors des limites fixées par l''établissement.',
      detail = array_to_string(v_blocked, ',');
  end if;
  if cardinality(v_unusual) > 0 and not coalesce(p_confirm_unusual, false) then
    raise exception using errcode = 'WBWRN', message = 'Valeur inhabituelle : confirmation requise.',
      detail = array_to_string(v_unusual, ',');
  end if;

  if v_id is null then
    insert into public.consultations (
      patient_id, consulted_at, consultation_type, practitioner_id, reason, temperature_celsius,
      respiratory_rate, heart_rate, oxygen_saturation, feeding_mode, feeding_notes, clinical_notes,
      problems_observed, management_plan, next_appointment_on, diagnosis, prescription)
    values (
      p_patient_id, p_consulted_at, trim(p_consultation_type), p_practitioner_id, p_reason, p_temperature_celsius,
      p_respiratory_rate, p_heart_rate, p_oxygen_saturation, p_feeding_mode, p_feeding_notes, p_clinical_notes,
      p_problems_observed, p_management_plan, p_next_appointment_on,
      case when p_set_physician_fields then p_diagnosis end,
      case when p_set_physician_fields then p_prescription end)
    returning id into v_id;
  else
    -- Correction : l'ancienne version est conservée dans record_versions.
    update public.consultations c set
      consulted_at = p_consulted_at, consultation_type = trim(p_consultation_type),
      practitioner_id = coalesce(p_practitioner_id, c.practitioner_id), reason = p_reason,
      temperature_celsius = p_temperature_celsius, respiratory_rate = p_respiratory_rate,
      heart_rate = p_heart_rate, oxygen_saturation = p_oxygen_saturation, feeding_mode = p_feeding_mode,
      feeding_notes = p_feeding_notes, clinical_notes = p_clinical_notes, problems_observed = p_problems_observed,
      management_plan = p_management_plan, next_appointment_on = p_next_appointment_on,
      diagnosis = case when p_set_physician_fields then p_diagnosis else c.diagnosis end,
      prescription = case when p_set_physician_fields then p_prescription else c.prescription end
    where c.id = v_id;
    update public.measurements m set measured_at = p_consulted_at
    where m.consultation_id = v_id and m.measured_at is distinct from p_consulted_at;
  end if;

  for i in 1 .. coalesce(array_length(v_kinds, 1), 0) loop
    v_kind := v_kinds[i]; v_value := v_values[i];
    v_unit := case when v_kind = 'weight' then 'g' else 'cm' end;
    v_measurement_id := null;
    select m.id, m.raw_value, m.kind into v_measurement_id, v_existing_value, v_existing_kind
    from public.measurements m
    where m.consultation_id = v_id
      and (m.kind = v_kind or (v_kind in ('length', 'height') and m.kind in ('length', 'height')));
    if v_measurement_id is null then
      insert into public.measurements (patient_id, consultation_id, context, kind, measured_at, raw_value, raw_unit,
                                       value_normalized, normalized_unit, position)
      values (p_patient_id, v_id, 'consultation', v_kind, p_consulted_at, v_value, v_unit, v_value, v_unit,
              case when v_kind in ('length', 'height') then p_length_position end)
      returning id into v_measurement_id;
    elsif v_existing_value is distinct from v_value or v_existing_kind is distinct from v_kind then
      update public.measurements set kind = v_kind, raw_value = v_value, raw_unit = v_unit,
        position = case when v_kind in ('length', 'height') then p_length_position end
      where id = v_measurement_id;
    end if;
    if v_kind::text = any (v_unusual) and not exists (
      select 1 from public.data_quality_flags f where f.measurement_id = v_measurement_id and f.status = 'ouvert'
    ) then
      insert into public.data_quality_flags (patient_id, measurement_id, rule_code)
      values (p_patient_id, v_measurement_id, 'plage_alerte_etablissement');
    end if;
  end loop;

  return v_id;
end;
$$;

revoke all on function public.save_consultation(uuid, timestamptz, text, uuid, uuid, text, numeric, integer, integer,
  integer, numeric, numeric, public.measurement_position, numeric, numeric, public.feeding_mode, text, text, text, text,
  date, boolean, text, text, boolean) from public, anon;
grant execute on function public.save_consultation(uuid, timestamptz, text, uuid, uuid, text, numeric, integer, integer,
  integer, numeric, numeric, public.measurement_position, numeric, numeric, public.feeding_mode, text, text, text, text,
  date, boolean, text, text, boolean) to authenticated;
revoke all on function public.list_facility_clinicians(uuid) from public, anon;
grant execute on function public.list_facility_clinicians(uuid) to authenticated;
revoke all on function private.is_facility_clinician(uuid, uuid) from public;
revoke all on function private.facility_clinicians(uuid) from public;
grant execute on function private.is_facility_clinician(uuid, uuid) to authenticated;
grant execute on function private.facility_clinicians(uuid) to authenticated;
