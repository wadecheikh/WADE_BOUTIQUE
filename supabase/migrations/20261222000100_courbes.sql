-- =============================================================================
-- Migration phase 8 — Courbes de croissance (§9).
--
-- * growth_results.indicator : un résultat est rattaché à une mesure ET à un
--   indicateur (poids/âge, IMC/âge, poids/longueur…). L'indicateur est connu même
--   sans référentiel applicable (statut no_reference).
-- * Un seul résultat courant par (mesure, indicateur). La contrainte est différée
--   en fin de transaction : le nouveau résultat est inséré, puis l'ancien est
--   marqué remplacé (superseded_by), sans jamais être modifié ni supprimé.
-- * public.record_growth_result : enregistrement atomique avec remplacement ; un
--   calcul identique au résultat courant n'en crée pas de nouveau.
--
-- Le z-score est calculé côté serveur (src/lib/growth) à partir des référentiels
-- officiels importés et VALIDÉS ; aucune valeur de référence n'est saisie ici.
-- REQ-CALC-005 · REQ-CALC-006 · REQ-CLI-008
-- =============================================================================

alter table public.growth_results add column indicator text;

update public.growth_results r set indicator = s.indicator
from public.growth_reference_series s where s.id = r.series_id and r.indicator is null;

do $$
begin
  if exists (select 1 from public.growth_results where indicator is null) then
    raise exception using errcode = '23502',
      message = 'Des résultats de croissance sans série ne peuvent pas recevoir d''indicateur automatiquement : reprise manuelle requise.';
  end if;
end;
$$;

alter table public.growth_results alter column indicator set not null;
alter table public.growth_results add constraint growth_results_indicator_format
  check (indicator ~ '^[a-z][a-z0-9_]{2,79}$');

-- Unicité du résultat courant par (mesure, indicateur), vérifiée en fin de transaction.
drop index public.growth_results_current;
alter table public.growth_results add constraint growth_results_current
  exclude using btree (measurement_id with =, indicator with =) where (superseded_by is null)
  deferrable initially deferred;

-- Nature de mesure attendue pour les indicateurs connus (null : indicateur non répertorié).
create function private.growth_indicator_kinds(p_indicator text) returns public.measurement_kind[]
language sql immutable set search_path = '' as $$
  select case p_indicator
    when 'weight_for_age' then array['weight']::public.measurement_kind[]
    when 'weight_for_length' then array['weight']::public.measurement_kind[]
    when 'weight_for_height' then array['weight']::public.measurement_kind[]
    when 'bmi_for_age' then array['weight']::public.measurement_kind[]
    when 'weight_for_gestational_age' then array['weight']::public.measurement_kind[]
    when 'weight_for_postmenstrual_age' then array['weight']::public.measurement_kind[]
    when 'length_height_for_age' then array['length', 'height']::public.measurement_kind[]
    when 'height_for_age' then array['length', 'height']::public.measurement_kind[]
    when 'length_for_gestational_age' then array['length']::public.measurement_kind[]
    when 'length_for_postmenstrual_age' then array['length', 'height']::public.measurement_kind[]
    when 'head_circumference_for_age' then array['head_circumference']::public.measurement_kind[]
    when 'head_circumference_for_gestational_age' then array['head_circumference']::public.measurement_kind[]
    when 'head_circumference_for_postmenstrual_age' then array['head_circumference']::public.measurement_kind[]
    when 'arm_circumference_for_age' then array['mid_upper_arm_circumference']::public.measurement_kind[]
  end
$$;
revoke all on function private.growth_indicator_kinds(text) from public;
grant execute on function private.growth_indicator_kinds(text) to authenticated;

create or replace function private.growth_results_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  ref record;
  v_kind public.measurement_kind;
  v_kinds public.measurement_kind[];
  v_series_indicator text;
begin
  if tg_op = 'INSERT' then
    select m.kind into v_kind from public.measurements m where m.id = new.measurement_id and m.patient_id = new.patient_id;
    if not found then
      perform private.deny('La mesure n''appartient pas à ce patient.');
    end if;
    v_kinds := private.growth_indicator_kinds(new.indicator);
    if v_kinds is not null and not (v_kind = any (v_kinds)) then
      perform private.deny(format('Indicateur %s incompatible avec une mesure de type %s.', new.indicator, v_kind));
    end if;
    if new.reference_set_id is not null then
      select s.code, s.version, s.validation_status into ref
      from public.growth_reference_sets s where s.id = new.reference_set_id;
      -- Copie figée, jamais fournie par le client.
      new.reference_code := ref.code;
      new.reference_version := ref.version;
      if new.status = 'computed' and ref.validation_status <> 'clinically_validated' then
        perform private.deny('Calcul impossible : référentiel non validé cliniquement.');
      end if;
      if new.series_id is not null and not exists (
        select 1 from public.growth_reference_series r where r.id = new.series_id and r.reference_set_id = new.reference_set_id
      ) then
        perform private.deny('La série n''appartient pas au référentiel indiqué.');
      end if;
    elsif new.series_id is not null then
      perform private.deny('Une série est toujours rattachée à son référentiel.');
    end if;
    if new.series_id is not null then
      select r.indicator into v_series_indicator from public.growth_reference_series r where r.id = new.series_id;
      if v_series_indicator is distinct from new.indicator then
        perform private.deny('L''indicateur du résultat diffère de celui de la série.');
      end if;
    end if;
    new.computed_at := now();
    new.computed_by := coalesce(auth.uid(), new.computed_by);
    new.superseded_by := null;
    return new;
  end if;
  -- Après création, seul le remplacement (superseded_by) est permis, une fois.
  if (to_jsonb(new) - 'superseded_by') is distinct from (to_jsonb(old) - 'superseded_by')
     or old.superseded_by is not null or new.superseded_by is null then
    perform private.deny('Un résultat est figé : seul son remplacement peut être enregistré.');
  end if;
  if not exists (
    select 1 from public.growth_results r
    where r.id = new.superseded_by and r.measurement_id = old.measurement_id
      and r.indicator = old.indicator and r.id <> old.id
  ) then
    perform private.deny('Le résultat de remplacement doit porter sur la même mesure et le même indicateur.');
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Enregistrement d'un résultat avec remplacement du résultat courant.
-- -----------------------------------------------------------------------------
create function public.record_growth_result(
  p_measurement_id uuid,
  p_indicator text,
  p_age_type text,
  p_status text,
  p_engine_version text,
  p_rule_id uuid default null,
  p_reference_set_id uuid default null,
  p_series_id uuid default null,
  p_x_value numeric default null,
  p_x_unit text default null,
  p_z_score numeric default null,
  p_percentile numeric default null,
  p_method text default null
) returns uuid
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_patient uuid;
  v_facility uuid;
  v_current public.growth_results;
  v_id uuid;
begin
  select m.patient_id, m.facility_id into v_patient, v_facility
  from public.measurements m where m.id = p_measurement_id;
  if v_patient is null then
    perform private.deny('Mesure introuvable.');
  end if;
  if not (v_facility = any ((select private.clinical_writer_facilities())::uuid[])) then
    perform private.deny('Enregistrement réservé aux soignants de l''établissement.');
  end if;

  -- Sérialise les enregistrements concurrents pour une même mesure et un même indicateur.
  perform pg_advisory_xact_lock(hashtextextended(p_measurement_id::text || '/' || p_indicator, 0));

  select r.* into v_current from public.growth_results r
  where r.measurement_id = p_measurement_id and r.indicator = p_indicator and r.superseded_by is null;

  if v_current.id is not null
     and v_current.status = p_status
     and v_current.engine_version = p_engine_version
     and v_current.age_type = p_age_type
     and v_current.rule_id is not distinct from p_rule_id
     and v_current.reference_set_id is not distinct from p_reference_set_id
     and v_current.series_id is not distinct from p_series_id
     and v_current.x_value is not distinct from p_x_value
     and v_current.x_unit is not distinct from p_x_unit
     and v_current.z_score is not distinct from p_z_score
     and v_current.percentile is not distinct from p_percentile
     and v_current.method is not distinct from p_method then
    return v_current.id; -- calcul identique : rien à remplacer
  end if;

  insert into public.growth_results (
    measurement_id, patient_id, facility_id, indicator, rule_id, reference_set_id, series_id,
    age_type, x_value, x_unit, z_score, percentile, method, status, engine_version
  ) values (
    p_measurement_id, v_patient, v_facility, p_indicator, p_rule_id, p_reference_set_id, p_series_id,
    p_age_type, p_x_value, p_x_unit, p_z_score, p_percentile, p_method, p_status, p_engine_version
  ) returning id into v_id;

  if v_current.id is not null then
    update public.growth_results set superseded_by = v_id where id = v_current.id;
  end if;
  return v_id;
end;
$$;
revoke all on function public.record_growth_result(uuid, text, text, text, text, uuid, uuid, uuid, numeric, text, numeric, numeric, text)
  from public, anon;
grant execute on function public.record_growth_result(uuid, text, text, text, text, uuid, uuid, uuid, numeric, text, numeric, numeric, text)
  to authenticated;

create index growth_results_measurement_idx on public.growth_results (measurement_id);
