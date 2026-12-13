-- Organisation chart: projects are grouped by group name (Company → Group → Project → Department).
alter table public.projects add column if not exists group_name text;
insert into ops.schema_versions(version) values ('0064_project_group') on conflict do nothing;
