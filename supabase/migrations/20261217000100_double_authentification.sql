-- =============================================================================
-- Migration 20261217000100 — Double authentification exigée pour tout le personnel.
--
-- Décision (ADR-010) : tout compte qui accède à des données médicales doit être
-- en session « aal2 » (mot de passe + code TOTP). Jusqu'ici seul le rôle admin
-- l'exigeait. La règle est appliquée par la base, pas seulement par l'interface :
-- un jeton aal1 obtenu avec le seul mot de passe (par exemple en appelant l'API
-- Supabase directement avec la clé publique) ne donne accès à aucun dossier.
--
-- Restent accessibles en aal1, pour permettre l'activation ou la vérification
-- du second facteur : son propre profil et ses propres rôles (politiques
-- inchangées), et les référentiels de croissance (aucune donnée de patient).
-- =============================================================================

create or replace function private.facilities_with_roles(wanted public.app_role[]) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct ur.facility_id), '{}')
  from public.user_roles ur
  join public.profiles p on p.id = ur.user_id and p.is_active
  join public.facilities f on f.id = ur.facility_id and f.archived_at is null
  where private.session_is_active()
    and private.is_aal2()
    and ur.user_id = auth.uid()
    and ur.revoked_at is null
    and (ur.expires_at is null or ur.expires_at > now())
    and ur.role = any (wanted)
$$;

create or replace function private.scheduling_facilities() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct ur.facility_id), '{}')
  from public.user_roles ur
  join public.profiles p on p.id = ur.user_id and p.is_active
  join public.facilities f on f.id = ur.facility_id and f.archived_at is null
  where private.session_is_active()
    and private.is_aal2()
    and ur.user_id = auth.uid()
    and ur.revoked_at is null
    and (ur.expires_at is null or ur.expires_at > now())
    and (ur.role = 'medecin' or (ur.role in ('sage_femme_infirmier', 'agent_saisie') and ur.can_schedule))
$$;

create or replace function private.export_facilities() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct ur.facility_id), '{}')
  from public.user_roles ur
  join public.profiles p on p.id = ur.user_id and p.is_active
  where private.session_is_active()
    and private.is_aal2()
    and ur.user_id = auth.uid()
    and ur.revoked_at is null
    and (ur.expires_at is null or ur.expires_at > now())
    and ur.can_export
    and ur.role in ('admin', 'medecin', 'sage_femme_infirmier')
$$;

-- Accès accordé à un professionnel d'un autre établissement : même exigence.
create or replace function private.granted_patient_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct g.patient_id), '{}')
  from public.patient_access_grants g
  join public.profiles p on p.id = g.grantee_id and p.is_active
  where private.session_is_active()
    and private.is_aal2()
    and g.grantee_id = auth.uid()
    and g.revoked_at is null
    and g.expires_at > now()
$$;
