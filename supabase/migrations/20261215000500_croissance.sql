-- =============================================================================
-- Migration 0500 — Référentiels de croissance, règles de sélection, résultats.
--
-- Les trois tables growth_reference_* reprennent À L'IDENTIQUE le schéma fourni
-- par le porteur du projet (« Garder mon schéma »). Les protections sont
-- ajoutées à côté, sans modifier ces définitions : RLS en lecture seule,
-- immuabilité après validation, activation réservée aux jeux validés.
-- Aucune valeur de référence n'est saisie ici : elles sont importées depuis les
-- fichiers officiels (OMS, INTERGROWTH-21st) avec leur empreinte sha256.
-- Risques acceptés (voir docs/validation/risques-acceptes.md) : unicité
-- (jeu, indicateur, sexe), rôle informatif de gestational_days, méthode non LMS
-- par interpolation.
-- =============================================================================

-- ---- Schéma fourni (inchangé) ----------------------------------------------
create table growth_reference_sets (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  publisher text not null,
  version text not null,
  population text not null,
  reference_type text not null,
  source_url text not null,
  license_name text,
  license_url text,
  valid_from date,
  imported_at timestamptz not null default now(),
  imported_by uuid references auth.users(id),
  file_sha256 text not null,
  validation_status text not null default 'pending'
    check (validation_status in ('pending','clinically_validated','rejected','retired')),
  is_active boolean not null default false
);

create table growth_reference_series (
  id uuid primary key default gen_random_uuid(),
  reference_set_id uuid not null references growth_reference_sets(id),
  indicator text not null,
  sex text not null check (sex in ('female','male','combined')),
  age_basis text not null,
  age_unit text not null,
  measurement_unit text not null,
  min_age numeric,
  max_age numeric,
  unique (reference_set_id, indicator, sex)
);

create table growth_reference_values (
  id bigint generated always as identity primary key,
  series_id uuid not null references growth_reference_series(id),
  x_value numeric not null,
  gestational_days integer,
  l_value numeric,
  m_value numeric,
  s_value numeric,
  z_minus_3 numeric,
  z_minus_2 numeric,
  z_minus_1 numeric,
  z_0 numeric,
  z_plus_1 numeric,
  z_plus_2 numeric,
  z_plus_3 numeric,
  p3 numeric,
  p10 numeric,
  p50 numeric,
  p90 numeric,
  p97 numeric,
  source_row text,
  unique (series_id, x_value)
);
-- ---- Fin du schéma fourni ---------------------------------------------------

-- Un jeu de référence n'est plus modifiable dès qu'il quitte l'état « pending » :
-- seules les transitions de statut prévues et l'activation restent possibles.
create function private.growth_sets_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.validation_status <> 'pending' then
      perform private.deny('Un référentiel validé, rejeté ou retiré ne peut pas être supprimé.');
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' and old.validation_status <> 'pending' then
    if (to_jsonb(new) - 'validation_status' - 'is_active') is distinct from (to_jsonb(old) - 'validation_status' - 'is_active') then
      perform private.deny('Référentiel figé : importer une nouvelle version.');
    end if;
  end if;

  if tg_op = 'UPDATE' and new.validation_status is distinct from old.validation_status then
    if not (
      (old.validation_status = 'pending' and new.validation_status in ('clinically_validated', 'rejected'))
      or (old.validation_status = 'clinically_validated' and new.validation_status = 'retired')
    ) then
      perform private.deny(format('Transition de statut interdite : %s → %s.', old.validation_status, new.validation_status));
    end if;
  end if;

  if tg_op = 'INSERT' and new.validation_status <> 'pending' then
    perform private.deny('Un référentiel est toujours importé à l''état « pending ».');
  end if;

  if new.is_active and new.validation_status <> 'clinically_validated' then
    perform private.deny('Seul un référentiel cliniquement validé peut être actif.');
  end if;

  if new.file_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '23514', message = 'file_sha256 doit être une empreinte sha256 hexadécimale.';
  end if;
  return new;
end;
$$;
create trigger growth_reference_sets_guard before insert or update or delete on growth_reference_sets
  for each row execute function private.growth_sets_guard();

-- Séries et valeurs : modifiables uniquement tant que le jeu est « pending ».
create function private.growth_children_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  set_status text;
  row_data jsonb := to_jsonb(coalesce(new, old));
begin
  if tg_table_name = 'growth_reference_series' then
    select s.validation_status into set_status
    from public.growth_reference_sets s where s.id = (row_data ->> 'reference_set_id')::uuid;
  else
    select s.validation_status into set_status
    from public.growth_reference_series r join public.growth_reference_sets s on s.id = r.reference_set_id
    where r.id = (row_data ->> 'series_id')::uuid;
  end if;
  if set_status is distinct from 'pending' then
    perform private.deny('Les séries et valeurs d''un référentiel figé ne peuvent pas être modifiées.');
  end if;
  -- Rattachement figé (comparaison en jsonb : les deux tables n'ont pas les mêmes colonnes).
  if tg_op = 'UPDATE' and (
    (to_jsonb(new) -> 'reference_set_id') is distinct from (to_jsonb(old) -> 'reference_set_id')
    or (to_jsonb(new) -> 'series_id') is distinct from (to_jsonb(old) -> 'series_id')
  ) then
    perform private.deny('Une série ou une valeur ne peut pas changer de rattachement.');
  end if;
  return coalesce(new, old);
end;
$$;
create trigger growth_reference_series_guard before insert or update or delete on growth_reference_series
  for each row execute function private.growth_children_guard();
create trigger growth_reference_values_guard before insert or update or delete on growth_reference_values
  for each row execute function private.growth_children_guard();

-- -----------------------------------------------------------------------------
-- Règles de choix du référentiel (versionnées, validées cliniquement)
-- -----------------------------------------------------------------------------
create table public.growth_reference_rules (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid references public.facilities (id), -- null = règle par défaut
  context text not null check (context in ('birth', 'postnatal')),
  ga_birth_min_days integer,
  ga_birth_max_days integer,
  preterm_only boolean not null default false,
  age_basis text not null check (age_basis in ('gestational_age_at_birth', 'postmenstrual_age', 'chronological_age', 'corrected_age')),
  age_min numeric,
  age_max numeric,
  age_unit text check (age_unit in ('day', 'week', 'month')),
  reference_set_code text not null,
  reference_version text not null,
  rule_version integer not null default 1,
  validation_status text not null default 'pending'
    check (validation_status in ('pending', 'clinically_validated', 'retired')),
  validated_by uuid references public.profiles (id),
  validated_at timestamptz,
  created_at timestamptz not null default now(),
  check (ga_birth_min_days is null or ga_birth_max_days is null or ga_birth_min_days <= ga_birth_max_days),
  check (age_min is null or age_max is null or age_min <= age_max),
  check (validation_status = 'pending' or (validated_by is not null and validated_at is not null))
);

-- Une règle validée est figée ; deux règles validées ne peuvent pas couvrir la
-- même situation pour un même établissement (aucun choix implicite).
create function private.growth_rules_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.validation_status <> 'pending' then
      perform private.deny('Une règle validée ou retirée ne peut pas être supprimée.');
    end if;
    return old;
  end if;
  if tg_op = 'INSERT' and new.validation_status <> 'pending' then
    perform private.deny('Une règle est toujours créée à l''état « pending ».');
  end if;
  if tg_op = 'UPDATE' and old.validation_status <> 'pending' then
    if (to_jsonb(new) - 'validation_status') is distinct from (to_jsonb(old) - 'validation_status')
       or not (old.validation_status = 'clinically_validated' and new.validation_status = 'retired') then
      perform private.deny('Règle figée : créer une nouvelle version.');
    end if;
  end if;
  if new.validation_status = 'clinically_validated' and exists (
    select 1 from public.growth_reference_rules r
    where r.id <> new.id
      and r.validation_status = 'clinically_validated'
      and r.facility_id is not distinct from new.facility_id
      and r.context = new.context
      and r.age_basis = new.age_basis
      and r.preterm_only = new.preterm_only
      and numrange(r.ga_birth_min_days, r.ga_birth_max_days, '[]') && numrange(new.ga_birth_min_days, new.ga_birth_max_days, '[]')
      and numrange(r.age_min, r.age_max, '[]') && numrange(new.age_min, new.age_max, '[]')
  ) then
    perform private.deny('Chevauchement avec une autre règle validée.');
  end if;
  return new;
end;
$$;
create trigger growth_reference_rules_guard before insert or update or delete on public.growth_reference_rules
  for each row execute function private.growth_rules_guard();

-- -----------------------------------------------------------------------------
-- Résultats figés : référence et version copiées au moment du calcul.
-- -----------------------------------------------------------------------------
create table public.growth_results (
  id uuid primary key default gen_random_uuid(),
  measurement_id uuid not null references public.measurements (id),
  patient_id uuid not null references public.patients (id),
  facility_id uuid not null references public.facilities (id),
  rule_id uuid references public.growth_reference_rules (id),
  reference_set_id uuid references public.growth_reference_sets (id),
  series_id uuid references public.growth_reference_series (id),
  reference_code text,
  reference_version text,
  age_type text not null check (age_type in ('gestational_age_at_birth', 'postmenstrual_age', 'chronological_age', 'corrected_age')),
  x_value numeric,
  x_unit text,
  z_score numeric,
  percentile numeric check (percentile is null or percentile between 0 and 100),
  method text check (method in ('lms', 'interpolation')),
  status text not null check (status in ('computed', 'out_of_range', 'no_reference', 'reference_not_validated', 'implausible')),
  engine_version text not null,
  computed_at timestamptz not null default now(),
  computed_by uuid references public.profiles (id),
  superseded_by uuid references public.growth_results (id),
  check (status <> 'computed' or (reference_set_id is not null and series_id is not null
                                   and reference_code is not null and reference_version is not null)),
  check (status = 'computed' or (z_score is null and percentile is null))
);
create unique index growth_results_current on public.growth_results (measurement_id, series_id) where superseded_by is null;
create index growth_results_patient_idx on public.growth_results (patient_id);

create function private.growth_results_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  ref record;
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.measurements m where m.id = new.measurement_id and m.patient_id = new.patient_id) then
      perform private.deny('La mesure n''appartient pas à ce patient.');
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
    where r.id = new.superseded_by and r.measurement_id = old.measurement_id and r.id <> old.id
  ) then
    perform private.deny('Le résultat de remplacement doit porter sur la même mesure.');
  end if;
  return new;
end;
$$;
create trigger growth_results_0_facility before insert or update on public.growth_results
  for each row execute function private.enforce_patient_facility();
create trigger growth_results_guard before insert or update on public.growth_results
  for each row execute function private.growth_results_guard();
create trigger growth_results_no_delete before delete on public.growth_results
  for each row execute function private.forbid_delete();

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.growth_reference_sets enable row level security;
alter table public.growth_reference_sets force row level security;
create policy growth_reference_sets_select on public.growth_reference_sets for select to authenticated
  using ((select private.has_active_session()));

alter table public.growth_reference_series enable row level security;
alter table public.growth_reference_series force row level security;
create policy growth_reference_series_select on public.growth_reference_series for select to authenticated
  using ((select private.has_active_session()));

alter table public.growth_reference_values enable row level security;
alter table public.growth_reference_values force row level security;
create policy growth_reference_values_select on public.growth_reference_values for select to authenticated
  using ((select private.has_active_session()));

alter table public.growth_reference_rules enable row level security;
alter table public.growth_reference_rules force row level security;
create policy growth_reference_rules_select on public.growth_reference_rules for select to authenticated
  using (
    (facility_id is null and (select private.has_active_session()))
    or facility_id = any ((select private.member_facilities())::uuid[])
  );

alter table public.growth_results enable row level security;
alter table public.growth_results force row level security;
create policy growth_results_select on public.growth_results for select to authenticated
  using (
    facility_id = any ((select private.clinical_reader_facilities())::uuid[])
    or patient_id = any ((select private.granted_patient_ids())::uuid[])
  );
create policy growth_results_insert on public.growth_results for insert to authenticated
  with check (facility_id = any ((select private.clinical_writer_facilities())::uuid[]));
create policy growth_results_update on public.growth_results for update to authenticated
  using (facility_id = any ((select private.clinical_writer_facilities())::uuid[]))
  with check (facility_id = any ((select private.clinical_writer_facilities())::uuid[]));
