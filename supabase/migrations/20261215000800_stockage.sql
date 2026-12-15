-- =============================================================================
-- Migration 0800 — Stockage des documents cliniques.
-- Bucket privé ; chemin {facility_id}/{patient_id}/{document_id} ; la ligne
-- clinical_documents doit exister avant le dépôt du fichier. Le navigateur n'a
-- jamais d'accès direct (ADR-004) : le serveur vérifie les droits puis génère
-- une URL signée de 60 secondes. Aucune modification ni suppression.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('clinical-documents', 'clinical-documents', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create function private.document_path_allowed(object_name text, for_write boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.clinical_documents d
    where d.storage_path = object_name
      and d.archived_at is null
      and (
        case when for_write
          then d.facility_id = any (private.clinical_writer_facilities())
          else d.facility_id = any (private.clinical_reader_facilities())
               or d.patient_id = any (private.granted_patient_ids())
        end
      )
  )
$$;

create policy clinical_documents_objects_select on storage.objects for select to authenticated
  using (bucket_id = 'clinical-documents' and (select private.document_path_allowed(name, false)));
create policy clinical_documents_objects_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'clinical-documents' and (select private.document_path_allowed(name, true)));
