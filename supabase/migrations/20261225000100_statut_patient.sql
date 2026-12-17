-- =============================================================================
-- Migration 20261225000100 — Changement du statut de suivi d'un patient.
--
-- Statuts : actif, transféré, perdu de vue, sorti, décédé (type existant).
-- Le statut ne change plus que par public.change_patient_status, qui :
--   * réserve le changement aux soignants (médecin, sage-femme / infirmier) de
--     l'établissement, et le décès (ou sa correction) au médecin ;
--   * exige une date (pas avant la naissance, pas dans le futur) et un motif ;
--   * exige une confirmation explicite pour « décédé » (WBWRN, jamais cochée
--     d'avance dans l'interface) ;
--   * refuse un dossier archivé et un statut identique ;
--   * conserve l'historique dans patient_outcomes (ancien et nouveau statut,
--     date, motif, auteur fixé par la base) ;
--   * au décès, annule les rendez-vous à venir pour qu'aucun rappel ne parte.
-- La modification du patient et l'insertion de l'historique sont tracées dans
-- audit_logs (noms de champs uniquement) et record_versions.
-- =============================================================================

alter table public.patient_outcomes
  add column previous_status public.patient_status,
  add column new_status public.patient_status,
  add constraint patient_outcomes_status_pair check ((previous_status is null) = (new_status is null));

-- Le statut ne change que par la fonction ci-dessous ; un dossier naît « actif ».
create function private.patients_status_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('app.patient_status_change', true), '') = 'on' then
    return new;
  end if;
  if tg_op = 'INSERT' and new.status <> 'actif' then
    perform private.deny('Un dossier est créé au statut « actif ».');
  end if;
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    perform private.deny('Le statut se modifie depuis la fiche du patient (date et motif obligatoires).');
  end if;
  return new;
end;
$$;

create trigger patients_status_guard before insert or update on public.patients
  for each row execute function private.patients_status_guard();

create function public.change_patient_status(
  p_patient_id uuid,
  p_status public.patient_status,
  p_occurred_on date,
  p_reason text,
  p_confirm boolean default false
) returns uuid
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_facility uuid;
  v_birth date;
  v_current public.patient_status;
  v_archived timestamptz;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_outcome_id uuid;
begin
  select p.facility_id, p.birth_date, p.status, p.archived_at
    into v_facility, v_birth, v_current, v_archived
  from public.patients p where p.id = p_patient_id;

  if v_facility is null or not (v_facility = any (private.clinical_writer_facilities())) then
    perform private.deny('Modification du statut non autorisée pour ce dossier.');
  end if;
  if (p_status = 'decede' or v_current = 'decede') and not (v_facility = any (private.physician_facilities())) then
    perform private.deny('Seul un médecin peut enregistrer ou corriger un décès.');
  end if;
  if v_archived is not null then
    perform private.deny('Dossier archivé : statut non modifiable.');
  end if;
  if p_status is null or p_status = v_current then
    raise exception using errcode = '22023', message = 'Choisissez un statut différent du statut actuel.';
  end if;
  if v_reason is null or length(v_reason) < 5 or length(v_reason) > 500 then
    raise exception using errcode = '23514', message = 'Motif obligatoire (5 à 500 caractères).';
  end if;
  if p_occurred_on is null or p_occurred_on < v_birth or p_occurred_on > (now() at time zone 'UTC')::date + 1 then
    raise exception using errcode = '23514',
      message = 'Date invalide : ni avant la naissance, ni dans le futur.';
  end if;
  if p_status = 'decede' and not coalesce(p_confirm, false) then
    raise exception using errcode = 'WBWRN', message = 'Confirmation explicite requise pour enregistrer un décès.',
      detail = 'decede';
  end if;

  insert into public.patient_outcomes (patient_id, outcome, occurred_on, notes, previous_status, new_status)
  values (
    p_patient_id,
    case p_status
      when 'actif' then 'suivi_en_cours'
      when 'transfere' then 'transfere'
      when 'perdu_de_vue' then 'perdu_de_vue'
      when 'sorti' then 'sortie_du_programme'
      when 'decede' then 'decede'
    end::public.patient_outcome_kind,
    p_occurred_on, v_reason, v_current, p_status
  )
  returning id into v_outcome_id;

  perform set_config('app.patient_status_change', 'on', true);
  update public.patients set status = p_status where id = p_patient_id;
  perform set_config('app.patient_status_change', 'off', true);

  -- Aucun rappel ne doit partir après un décès : rendez-vous à venir annulés.
  if p_status = 'decede' then
    update public.appointments
       set status = 'annule', cancel_reason = 'Annulé automatiquement : fin du suivi du dossier.'
     where patient_id = p_patient_id and status in ('planifie', 'confirme') and start_at > now();
  end if;

  return v_outcome_id;
end;
$$;

revoke all on function public.change_patient_status(uuid, public.patient_status, date, text, boolean) from public, anon;
revoke all on function private.patients_status_guard() from public;
grant execute on function public.change_patient_status(uuid, public.patient_status, date, text, boolean) to authenticated;
