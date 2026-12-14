-- Correspondence and review numbers are counted per project (dc_next), but were unique across the whole
-- database: the second project to issue e.g. its first RFI got a duplicate-key error. Unique per project now.
-- No existing row is renumbered.
alter table public.dc_mail    drop constraint if exists dc_mail_number_key;
alter table public.dc_reviews drop constraint if exists dc_reviews_number_key;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'dc_mail_project_number_key') then
    alter table public.dc_mail add constraint dc_mail_project_number_key unique (project_id, number);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'dc_reviews_project_number_key') then
    alter table public.dc_reviews add constraint dc_reviews_project_number_key unique (project_id, number);
  end if;
end $$;
insert into ops.schema_versions(version) values ('0089_dcc_number_per_project') on conflict do nothing;
