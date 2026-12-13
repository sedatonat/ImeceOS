-- M6 · Independent modules: company setup settings (enabled modules). With no record, all modules count as enabled.
create table if not exists public.org_settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.org_settings enable row level security;
drop policy if exists "org_settings_read" on public.org_settings;
create policy "org_settings_read" on public.org_settings for select to authenticated using (true);
drop policy if exists "org_settings_admin" on public.org_settings;
create policy "org_settings_admin" on public.org_settings for all to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin' and p.status = 'active'))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin' and p.status = 'active'));

insert into public.org_settings (key, value) values
  ('enabled_apps', '["tedarik","gorev","hse","qaqc","saha","maliyet","dokuman","rapor","anaveri"]'::jsonb)
on conflict (key) do nothing;

-- Feedback record
insert into public.feedback (module, title, body, kind, status, release_version, release_note)
select 'Genel / arayüz', 'Bağımsız modüller ve modül seçim ekranı', 'HSE, QA/QC, Task Management, Tedarik Zinciri ayrı modüller; girişte modül seçilir, her modülün kendi menüsü olur.', 'idea', 'released', 'v0.6',
  'v0.6: modül seçim ekranı · 9 modül, her birinin kendi menüsü · sol üstte modül değiştirici · HSE ve QA/QC özet ekranları · firma kurulumunda açık modül seçimi'
where not exists (select 1 from public.feedback where title = 'Bağımsız modüller ve modül seçim ekranı');
