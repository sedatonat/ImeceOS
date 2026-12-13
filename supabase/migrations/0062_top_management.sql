-- Top Management role: the all-projects board (Projects) opens at sign-in.
insert into public.access_roles (code, name, description, is_system) values
  ('top_management', 'Top Management', 'Üst yönetim: tüm projeleri görür; girişte Projeler panosu açılır.', true)
on conflict (code) do nothing;

insert into ops.schema_versions(version) values ('0062_top_management') on conflict do nothing;
