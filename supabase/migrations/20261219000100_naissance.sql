-- Phase 6 : naissance (étapes C à G du dossier).
--
-- Complète le schéma clinique de la migration 0300 avec les champs du cahier des
-- charges (§5, étapes C à G), sans valeur médicale codée :
--   C  traitement anténatal : sulfate de magnésium, antibiotiques, autres traitements
--   D  accouchement : modalité (spontanée / provoquée), détails de la réanimation,
--      hospitalisation après la naissance (oui / non). La date et l'heure sont celles
--      de la naissance, déjà dans patients (pas de double saisie).
--   E  mensurations : périmètre thoracique ; les mensurations de naissance vont dans
--      measurements (contexte « birth », une ligne par grandeur), source des courbes.
--   F  signes de danger : présent / absent, gravité, action effectuée ; catalogue
--      global repris de la liste du cahier des charges (libellés seulement).
--   G  hospitalisation : établissement d'accueil, diagnostic clinique (médecin
--      uniquement), mode de sortie.
--
-- Plausibilité : seules les règles de l'établissement (validation_rules), validées
-- par le pédiatre référent, s'appliquent. Hors limites bloquantes : refus. Hors
-- limites d'alerte : confirmation explicite, puis signalement (data_quality_flags).
-- Une valeur inhabituelle n'est jamais supprimée ni corrigée automatiquement.

create type public.delivery_onset as enum ('spontane', 'provoque');
create type public.danger_sign_severity as enum ('legere', 'moderee', 'severe');
create type public.discharge_mode as enum ('domicile', 'transfert', 'sortie_contre_avis', 'deces', 'autre');
alter type public.measurement_kind add value if not exists 'chest_circumference';

-- -----------------------------------------------------------------------------
-- C. Traitement anténatal
-- -----------------------------------------------------------------------------
alter table public.prenatal_treatments
  add column magnesium_sulfate boolean,
  add column antibiotics boolean,
  add column other_treatments text check (other_treatments is null or length(other_treatments) <= 1000);

-- -----------------------------------------------------------------------------
-- D. Accouchement
-- -----------------------------------------------------------------------------
alter table public.deliveries
  add column onset public.delivery_onset,
  add column resuscitation_details text check (resuscitation_details is null or length(resuscitation_details) <= 2000),
  add column hospitalized_after_birth boolean,
  add constraint deliveries_resuscitation_consistency
    check (resuscitation_details is null or resuscitation_performed is true);

-- -----------------------------------------------------------------------------
-- E. Mensurations : une seule mesure de naissance par grandeur et par patient.
-- -----------------------------------------------------------------------------
create unique index measurements_birth_unique on public.measurements (patient_id, kind) where context = 'birth';

-- Une règle de plausibilité peut viser un contexte (naissance, consultation…) ;
-- sans contexte, elle s'applique partout.
alter table public.validation_rules add column context public.measurement_context;

-- -----------------------------------------------------------------------------
-- F. Signes de danger
-- -----------------------------------------------------------------------------
alter table public.patient_danger_signs
  add column is_present boolean not null default true,
  add column severity public.danger_sign_severity,
  add column action_taken text check (action_taken is null or length(action_taken) <= 2000),
  add constraint patient_danger_signs_severity_consistency check (is_present or severity is null);

-- Catalogue global : libellés repris de la liste du cahier des charges (§5-F).
-- Chaque établissement peut ajouter ses propres signes.
insert into public.danger_signs (facility_id, code, label) values
  (null, 'difficulte_respiratoire', 'Difficulté respiratoire'),
  (null, 'cyanose', 'Cyanose'),
  (null, 'convulsions', 'Convulsions'),
  (null, 'hypothermie_hyperthermie', 'Hypothermie ou hyperthermie'),
  (null, 'refus_de_teter', 'Refus de téter'),
  (null, 'vomissements_persistants', 'Vomissements persistants'),
  (null, 'lethargie', 'Léthargie'),
  (null, 'ictere_important', 'Ictère important'),
  (null, 'infection_suspectee', 'Infection suspectée'),
  (null, 'autre', 'Autre');

-- -----------------------------------------------------------------------------
-- G. Hospitalisation
-- -----------------------------------------------------------------------------
alter table public.hospitalizations
  add column hospital_name text check (hospital_name is null or length(trim(hospital_name)) between 2 and 200),
  add column clinical_diagnosis text check (clinical_diagnosis is null or length(clinical_diagnosis) <= 4000),
  add column discharge_mode public.discharge_mode,
  add constraint hospitalizations_discharge_consistency check (discharge_mode is null or discharged_at is not null);

-- Diagnostic clinique : médecin uniquement, comme pour les consultations.
create function private.hospitalizations_physician_fields() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if (tg_op = 'INSERT' and new.clinical_diagnosis is not null)
     or (tg_op = 'UPDATE' and new.clinical_diagnosis is distinct from old.clinical_diagnosis) then
    if not (new.facility_id = any (private.physician_facilities())) then
      perform private.deny('Le diagnostic clinique est réservé au médecin.');
    end if;
  end if;
  return new;
end;
$$;
create trigger hospitalizations_physician_fields before insert or update on public.hospitalizations
  for each row execute function private.hospitalizations_physician_fields();

-- -----------------------------------------------------------------------------
-- Enregistrement des mensurations de naissance (sous RLS, une transaction).
-- Valeur absente : rien n'est écrit pour cette grandeur (aucune suppression).
-- -----------------------------------------------------------------------------
create function public.save_birth_measurements(
  p_patient_id uuid,
  p_weight_g numeric default null,
  p_length_cm numeric default null,
  p_head_circumference_cm numeric default null,
  p_muac_cm numeric default null,
  p_chest_circumference_cm numeric default null,
  p_temperature_celsius numeric default null,
  p_apgar_1 integer default null,
  p_apgar_5 integer default null,
  p_apgar_10 integer default null,
  p_confirm_unusual boolean default false
) returns table (kind public.measurement_kind, flagged boolean)
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_facility uuid;
  v_measured_at timestamptz;
  v_kinds public.measurement_kind[] := '{}';
  v_values numeric[] := '{}';
  v_units text[] := '{}';
  v_kind public.measurement_kind;
  v_value numeric;
  v_unit text;
  v_blocked text[] := '{}';
  v_unusual text[] := '{}';
  v_measurement_id uuid;
  v_existing_value numeric;
  i integer;
begin
  select p.facility_id, (p.birth_date + coalesce(p.birth_time, time '00:00')) at time zone 'UTC'
    into v_facility, v_measured_at
  from public.patients p where p.id = p_patient_id;
  if v_facility is null or not (v_facility = any (private.clinical_writer_facilities())) then
    perform private.deny('Saisie clinique non autorisée pour ce dossier.');
  end if;

  select coalesce(array_agg(t.kind::public.measurement_kind order by t.ord), '{}'),
         coalesce(array_agg(t.value order by t.ord), '{}'),
         coalesce(array_agg(t.unit order by t.ord), '{}')
    into v_kinds, v_values, v_units
  from (values (1, 'weight', p_weight_g, 'g'), (2, 'length', p_length_cm, 'cm'),
               (3, 'head_circumference', p_head_circumference_cm, 'cm'),
               (4, 'mid_upper_arm_circumference', p_muac_cm, 'cm'),
               (5, 'chest_circumference', p_chest_circumference_cm, 'cm')) as t(ord, kind, value, unit)
  where t.value is not null;

  -- Règles de l'établissement actives (validées), pour la naissance ou sans contexte.
  for i in 1 .. coalesce(array_length(v_kinds, 1), 0) loop
    v_kind := v_kinds[i]; v_value := v_values[i]; v_unit := v_units[i];
    if exists (
      select 1 from public.validation_rules r
      where r.facility_id = v_facility and r.is_active and r.kind = v_kind and r.unit = v_unit
        and (r.context is null or r.context = 'birth')
        and (v_value < r.block_min or v_value > r.block_max)
    ) then
      v_blocked := v_blocked || v_kind::text;
    elsif exists (
      select 1 from public.validation_rules r
      where r.facility_id = v_facility and r.is_active and r.kind = v_kind and r.unit = v_unit
        and (r.context is null or r.context = 'birth')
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

  for i in 1 .. coalesce(array_length(v_kinds, 1), 0) loop
    v_kind := v_kinds[i]; v_value := v_values[i]; v_unit := v_units[i];
    v_measurement_id := null;
    select m.id, m.raw_value into v_measurement_id, v_existing_value
    from public.measurements m where m.patient_id = p_patient_id and m.context = 'birth' and m.kind = v_kind;
    if v_measurement_id is null then
      insert into public.measurements (patient_id, context, kind, measured_at, raw_value, raw_unit,
                                       value_normalized, normalized_unit, position)
      values (p_patient_id, 'birth', v_kind, v_measured_at, v_value, v_unit, v_value, v_unit,
              case when v_kind = 'length' then 'recumbent'::public.measurement_position end)
      returning id into v_measurement_id;
    elsif v_existing_value is distinct from v_value then
      -- Correction : l'ancienne valeur est conservée dans l'historique des versions.
      update public.measurements set raw_value = v_value, raw_unit = v_unit, measured_at = v_measured_at
      where id = v_measurement_id;
    end if;
    if v_kind::text = any (v_unusual) and not exists (
      select 1 from public.data_quality_flags f where f.measurement_id = v_measurement_id and f.status = 'ouvert'
    ) then
      insert into public.data_quality_flags (patient_id, measurement_id, rule_code)
      values (p_patient_id, v_measurement_id, 'plage_alerte_etablissement');
    end if;
  end loop;

  if p_temperature_celsius is not null or p_apgar_1 is not null or p_apgar_5 is not null or p_apgar_10 is not null
     or exists (select 1 from public.birth_measurements b where b.patient_id = p_patient_id) then
    insert into public.birth_measurements (patient_id, temperature_celsius, apgar_1, apgar_5, apgar_10)
    values (p_patient_id, p_temperature_celsius, p_apgar_1, p_apgar_5, p_apgar_10)
    on conflict (patient_id) do update
      set temperature_celsius = excluded.temperature_celsius, apgar_1 = excluded.apgar_1,
          apgar_5 = excluded.apgar_5, apgar_10 = excluded.apgar_10;
  end if;

  return query select k, k::text = any (v_unusual) from unnest(v_kinds) as k;
end;
$$;

-- -----------------------------------------------------------------------------
-- Évaluation des signes de danger à un instant donné (une ligne par signe évalué).
-- -----------------------------------------------------------------------------
create function public.record_danger_signs(
  p_patient_id uuid,
  p_observed_at timestamptz,
  p_items jsonb
) returns integer
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_facility uuid;
  v_birth date;
  v_count integer;
begin
  select p.facility_id, p.birth_date into v_facility, v_birth from public.patients p where p.id = p_patient_id;
  if v_facility is null or not (v_facility = any (private.clinical_writer_facilities())) then
    perform private.deny('Saisie clinique non autorisée pour ce dossier.');
  end if;
  if p_observed_at is null or p_observed_at > now() + interval '5 minutes'
     or (p_observed_at at time zone 'UTC')::date < v_birth then
    raise exception using errcode = '23514', message = 'Date d''observation invalide.';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 50 then
    raise exception using errcode = '22023', message = 'Aucun signe évalué.';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_items) as x(sign_id uuid, present boolean)
    where x.present is null or not exists (
      select 1 from public.danger_signs s
      where s.id = x.sign_id and s.is_active and (s.facility_id is null or s.facility_id = v_facility)
    )
  ) then
    raise exception using errcode = '22023', message = 'Signe inconnu ou réponse manquante.';
  end if;

  insert into public.patient_danger_signs (patient_id, danger_sign_id, observed_at, is_present, severity, notes, action_taken)
  select p_patient_id, x.sign_id, p_observed_at, x.present,
         case when x.present then x.severity end,
         nullif(btrim(x.notes), ''), case when x.present then nullif(btrim(x.action_taken), '') end
  from jsonb_to_recordset(p_items) as x(sign_id uuid, present boolean, severity public.danger_sign_severity,
                                         notes text, action_taken text);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.save_birth_measurements(uuid, numeric, numeric, numeric, numeric, numeric, numeric,
  integer, integer, integer, boolean) from public, anon;
revoke all on function public.record_danger_signs(uuid, timestamptz, jsonb) from public, anon;
grant execute on function public.save_birth_measurements(uuid, numeric, numeric, numeric, numeric, numeric, numeric,
  integer, integer, integer, boolean) to authenticated;
grant execute on function public.record_danger_signs(uuid, timestamptz, jsonb) to authenticated;
