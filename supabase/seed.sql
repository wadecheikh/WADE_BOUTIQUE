-- Seed de DÉVELOPPEMENT — données entièrement fictives.
-- Ne jamais exécuter sur la production : refus si un établissement est en production.
-- Aucun compte n'est créé ici : les utilisateurs sont invités (phase 4).
-- Aucun référentiel de croissance, signe de danger ou seuil clinique n'est saisi :
-- ils proviennent de sources officielles ou de la validation du pédiatre référent.

do $$
begin
  if exists (select 1 from public.facilities where status = 'production') then
    raise exception 'Seed refusé : un établissement est en production.';
  end if;
end $$;

insert into public.organizations (id, name, country_code)
values ('00000000-0000-4000-8000-000000000001', 'Organisation fictive de développement', 'SN')
on conflict (id) do nothing;

insert into public.facilities (id, organization_id, code, name, sms_display_name, timezone, status)
values
  ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000001', 'DEVA', 'Établissement fictif A', 'Centre A', 'Africa/Dakar', 'configuration'),
  -- Fuseaux non UTC pour révéler les erreurs de fuseau (rappels, phase 10).
  ('00000000-0000-4000-8000-000000000102', '00000000-0000-4000-8000-000000000001', 'DEVB', 'Établissement fictif B', 'Centre B', 'Europe/Paris', 'configuration'),
  ('00000000-0000-4000-8000-000000000103', '00000000-0000-4000-8000-000000000001', 'DEVC', 'Établissement fictif C', 'Centre C', 'Asia/Kolkata', 'configuration')
on conflict (id) do nothing;

insert into public.facility_settings (facility_id)
select id from public.facilities where code in ('DEVA', 'DEVB', 'DEVC')
on conflict (facility_id) do nothing;

insert into public.services (facility_id, name)
select f.id, s.name
from public.facilities f
cross join (values ('Consultation'), ('Hospitalisation')) as s (name)
where f.code in ('DEVA', 'DEVB', 'DEVC')
on conflict (facility_id, name) do nothing;
