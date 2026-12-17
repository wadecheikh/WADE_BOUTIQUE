-- =============================================================================
-- Migration 20261224000100 — Double authentification rendue configurable.
--
-- Décision du responsable du projet (ADR-017, risque accepté RA-48) : la double
-- authentification (TOTP) n'est plus exigée ; le mot de passe (12 caractères
-- minimum) suffit. L'exigence de la migration 20261217000100 est conservée
-- derrière un réglage unique, lu à la fois par la base (RLS) et par
-- l'application, pour pouvoir la rétablir sans modifier le code :
--
--   update private.security_settings set mfa_required = true;
--
-- Le réglage n'est modifiable que par le propriétaire de la base (migration ou
-- console SQL), jamais par un utilisateur de l'application ; chaque changement
-- est journalisé dans le journal d'audit.
--
-- Un compte qui a activé volontairement un second facteur reste invité à saisir
-- son code par l'application ; la base, elle, accepte alors aussi l'aal1.
-- =============================================================================

create table private.security_settings (
  singleton boolean primary key default true check (singleton),
  mfa_required boolean not null,
  updated_at timestamptz not null default now()
);

comment on table private.security_settings is
  'Réglages de sécurité globaux (une seule ligne). mfa_required : double authentification exigée (ADR-017, RA-48).';

insert into private.security_settings (mfa_required) values (false);

revoke all on table private.security_settings from public, anon, authenticated;

-- Horodatage et trace d'audit de chaque modification du réglage.
create function private.security_settings_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  perform private.append_audit('update', 'security_settings', null, null, null, 'success',
    format('Double authentification %s', case when new.mfa_required then 'exigée' else 'non exigée' end),
    null, array['mfa_required']);
  return new;
end;
$$;

create trigger security_settings_touch
before update on private.security_settings
for each row when (old.mfa_required is distinct from new.mfa_required)
execute function private.security_settings_touch();

create trigger security_settings_no_delete
before delete on private.security_settings
for each row execute function private.forbid_delete();
create trigger security_settings_no_truncate
before truncate on private.security_settings
for each statement execute function private.forbid_truncate();

-- Lecture du réglage (sans exposer la table). Valeur sûre par défaut : exigée.
create function private.mfa_required() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select s.mfa_required from private.security_settings s where s.singleton), true)
$$;

-- Toutes les règles d'accès passent par cette fonction : elle signifie désormais
-- « niveau d'authentification suffisant ». Le nom est conservé car il est
-- référencé par de nombreuses politiques et fonctions.
create or replace function private.is_aal2() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2' or not private.mfa_required()
$$;

-- Pour l'application : savoir s'il faut imposer l'activation du second facteur.
-- Sans « security definer » : la lecture passe par private.mfa_required().
create function public.is_mfa_required() returns boolean
language sql stable set search_path = '' as $$
  select private.mfa_required()
$$;

revoke all on function private.mfa_required() from public;
revoke all on function private.security_settings_touch() from public;
revoke all on function public.is_mfa_required() from public;
grant execute on function private.mfa_required() to authenticated;
grant execute on function public.is_mfa_required() to authenticated;
