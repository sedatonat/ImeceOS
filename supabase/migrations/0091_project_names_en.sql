-- Project and group names in the second interface language. The stored name stays; the English one is shown
-- when the interface is English (src/lib/localize-names.ts).
alter table public.projects add column if not exists name_en text;
alter table public.projects add column if not exists group_name_en text;
alter table public.lg_project add column if not exists name_en text;
insert into ops.schema_versions(version) values ('0091_project_names_en') on conflict do nothing;
