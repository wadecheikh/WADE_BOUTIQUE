-- Phase 5 : registre des patients.
--
-- Trois fonctions du schéma exposé, toutes SECURITY INVOKER : elles s'exécutent
-- avec les droits de l'utilisateur, donc sous la RLS. Elles ne voient et
-- n'écrivent que ce que l'utilisateur pourrait voir et écrire lui-même ; elles
-- ajoutent seulement des garde-fous (longueurs, échappement, transaction unique).
--
--   search_patients          recherche par nom ou numéro de dossier (appelée en
--                            POST par une action serveur : aucun nom dans l'URL)
--   find_possible_duplicates même date de naissance et nom proche, dans un
--                            établissement : aide à la saisie, jamais une fusion
--   create_patient_record    patient + responsable principal + remise de la
--                            notice d'information, en une seule transaction
--
-- La liste des fonctions SECURITY DEFINER du schéma public reste inchangée
-- (log_access, record_clinical_validation).

-- -----------------------------------------------------------------------------
-- Recherche
-- -----------------------------------------------------------------------------
create function public.search_patients(
  p_query text,
  p_status public.patient_status default null,
  p_include_archived boolean default false,
  p_limit integer default 50
) returns table (
  id uuid,
  facility_id uuid,
  patient_number text,
  last_name text,
  first_name text,
  sex public.patient_sex,
  birth_date date,
  status public.patient_status,
  archived_at timestamptz
)
language plpgsql stable security invoker set search_path = '' as $$
declare
  v_query text := lower(btrim(coalesce(p_query, '')));
  v_pattern text;
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
begin
  if length(v_query) < 2 or length(v_query) > 100 then
    raise exception using errcode = '22023', message = 'La recherche doit contenir entre 2 et 100 caractères.';
  end if;
  -- Les caractères spéciaux de LIKE sont recherchés tels quels.
  v_pattern := '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return query
    select p.id, p.facility_id, p.patient_number, p.last_name, p.first_name, p.sex,
           p.birth_date, p.status, p.archived_at
    from public.patients p
    where (p.search_text like v_pattern escape '\' or lower(p.patient_number) = v_query)
      and (p_status is null or p.status = p_status)
      and (p_include_archived or p.archived_at is null)
    order by (lower(p.patient_number) = v_query) desc, p.last_name, p.first_name nulls last, p.birth_date desc
    limit v_limit;
end;
$$;

-- -----------------------------------------------------------------------------
-- Doublons possibles : même établissement, même date de naissance, nom proche.
-- Un avertissement seulement ; la décision reste humaine.
-- -----------------------------------------------------------------------------
create function public.find_possible_duplicates(
  p_facility_id uuid,
  p_last_name text,
  p_first_name text,
  p_birth_date date
) returns table (
  id uuid,
  patient_number text,
  last_name text,
  first_name text,
  sex public.patient_sex,
  birth_date date,
  archived_at timestamptz
)
language sql stable security invoker set search_path = '' as $$
  select p.id, p.patient_number, p.last_name, p.first_name, p.sex, p.birth_date, p.archived_at
  from public.patients p
  where p.facility_id = p_facility_id
    and p.birth_date = p_birth_date
    and length(btrim(coalesce(p_last_name, ''))) > 0
    and (
      lower(btrim(p.last_name)) = lower(btrim(p_last_name))
      or extensions.similarity(lower(p.last_name), lower(btrim(p_last_name))) >= 0.6
      or extensions.similarity(p.search_text, lower(btrim(p_last_name) || ' ' || coalesce(btrim(p_first_name), ''))) >= 0.4
    )
  order by p.archived_at nulls first, p.last_name, p.first_name nulls last
  limit 10
$$;

-- -----------------------------------------------------------------------------
-- Création d'un dossier (étapes A et B du parcours, notice d'information).
-- -----------------------------------------------------------------------------
create function public.create_patient_record(
  p_facility_id uuid,
  p_last_name text,
  p_sex public.patient_sex,
  p_birth_date date,
  p_guardian_relationship public.guardian_relationship,
  p_guardian_last_name text,
  p_first_name text default null,
  p_birth_time time default null,
  p_birth_place text default null,
  p_guardian_relationship_detail text default null,
  p_guardian_first_name text default null,
  p_guardian_phone text default null,
  p_guardian_phone_secondary text default null,
  p_guardian_email text default null,
  p_guardian_address text default null,
  p_notice_document_id uuid default null,
  p_notice_delivered_on date default null,
  p_duplicates_acknowledged boolean default false,
  p_draft_id uuid default null
) returns table (patient_id uuid, patient_number text)
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_patient_id uuid;
  v_patient_number text;
  v_guardian_id uuid;
begin
  if p_facility_id is null or not (p_facility_id = any (private.identity_writer_facilities())) then
    perform private.deny('Création de dossier non autorisée dans cet établissement.');
  end if;
  if p_guardian_relationship = 'autre' and length(btrim(coalesce(p_guardian_relationship_detail, ''))) = 0 then
    raise exception using errcode = '23514', message = 'Préciser le lien du responsable.';
  end if;
  if (p_notice_document_id is null) <> (p_notice_delivered_on is null) then
    raise exception using errcode = '23514', message = 'La notice et sa date de remise vont ensemble.';
  end if;
  if p_notice_delivered_on > (now() at time zone 'UTC')::date + 1 then
    raise exception using errcode = '23514', message = 'La date de remise de la notice ne peut pas être dans le futur.';
  end if;
  if not coalesce(p_duplicates_acknowledged, false) and exists (
    select 1 from public.find_possible_duplicates(p_facility_id, p_last_name, p_first_name, p_birth_date)
  ) then
    -- Code propre à l'application : l'interface affiche les dossiers proches et
    -- demande une confirmation explicite.
    raise exception using errcode = 'WBDUP', message = 'Un dossier proche existe déjà.';
  end if;

  insert into public.patients (facility_id, patient_number, last_name, first_name, sex, birth_date, birth_time, birth_place)
  values (p_facility_id, 'attribue-par-la-base', btrim(p_last_name), nullif(btrim(p_first_name), ''), p_sex,
          p_birth_date, p_birth_time, nullif(btrim(p_birth_place), ''))
  returning id, public.patients.patient_number into v_patient_id, v_patient_number;

  insert into public.guardians (patient_id, relationship, relationship_detail, last_name, first_name,
                                phone_e164, phone_secondary_e164, email, address, is_primary)
  values (v_patient_id, p_guardian_relationship, nullif(btrim(p_guardian_relationship_detail), ''),
          btrim(p_guardian_last_name), nullif(btrim(p_guardian_first_name), ''),
          nullif(btrim(p_guardian_phone), ''), nullif(btrim(p_guardian_phone_secondary), ''),
          nullif(lower(btrim(p_guardian_email)), ''), nullif(btrim(p_guardian_address), ''), true)
  returning id into v_guardian_id;

  if p_notice_document_id is not null then
    insert into public.patient_information_records (patient_id, guardian_id, document_id, delivered_on)
    values (v_patient_id, v_guardian_id, p_notice_document_id, p_notice_delivered_on);
  end if;

  if p_draft_id is not null then
    -- La RLS limite la suppression aux brouillons de l'utilisateur.
    delete from public.patient_drafts d where d.id = p_draft_id;
  end if;

  return query select v_patient_id, v_patient_number;
end;
$$;

revoke all on function public.search_patients(text, public.patient_status, boolean, integer) from public, anon;
revoke all on function public.find_possible_duplicates(uuid, text, text, date) from public, anon;
revoke all on function public.create_patient_record(uuid, text, public.patient_sex, date, public.guardian_relationship, text,
  text, time, text, text, text, text, text, text, text, uuid, date, boolean, uuid) from public, anon;

grant execute on function public.search_patients(text, public.patient_status, boolean, integer) to authenticated;
grant execute on function public.find_possible_duplicates(uuid, text, text, date) to authenticated;
grant execute on function public.create_patient_record(uuid, text, public.patient_sex, date, public.guardian_relationship, text,
  text, time, text, text, text, text, text, text, text, uuid, date, boolean, uuid) to authenticated;
