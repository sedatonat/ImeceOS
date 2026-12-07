-- M6 · NCR saha akışı (Aconex benzeri): QR ile lokasyon → sohbet ile kayıt → detay özeti → yaşam döngüsü.
-- Lokasyon ağacı + QR, kat planı ve pin, sohbet girişleri (not / foto / video / ses / sistem),
-- çoklu bağlantı (PO, toplantı maddesi, görev, WPS), çoklu sorumlu (ekip / kişi / firma), maliyet kodu başına tahmini + gerçekleşen.

-- ── Saha lokasyonları: Proje > Blok > Kat > Mahal (her düğümün kendi QR'ı var) ──
create table if not exists public.site_locations (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  parent_id uuid references public.site_locations(id) on delete cascade,
  code text not null,                                  -- örn. A-03-312
  name text not null,                                  -- örn. Mahal 3.12 Islak hacim
  kind text not null default 'room',                   -- block | floor | room | zone | equipment
  qr_token text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 16),
  notes text,
  created_at timestamptz not null default now(),
  unique (project_id, code)
);
create index if not exists site_locations_parent on public.site_locations(parent_id);

-- ── Kat planları: görsel ek (attachments) + revizyon; pin koordinatı 0–1 arası oransal saklanır ──
create table if not exists public.site_plans (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  location_id uuid references public.site_locations(id) on delete set null,   -- genelde kat düğümü
  title text not null,
  rev text not null default 'A',
  storage_path text not null,
  file_name text not null,
  is_current boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

-- ── Ekipler (gruplar): her departmanın merkez ve proje ekibi ──
create table if not exists public.teams (
  code text primary key,                               -- örn. QC-MERKEZ, QC-10001
  name text not null,
  scope text not null default 'project',               -- central | project
  project_id uuid references public.projects(id) on delete cascade,
  department text,
  created_at timestamptz not null default now()
);
create table if not exists public.team_members (
  team_code text not null references public.teams(code) on delete cascade on update cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (team_code, user_id)
);

-- ── NCR ek alanları ──
alter table public.ncr
  add column if not exists location_id uuid references public.site_locations(id) on delete set null,
  add column if not exists plan_id uuid references public.site_plans(id) on delete set null,
  add column if not exists pin_x numeric(6,5), add column if not exists pin_y numeric(6,5),
  add column if not exists category text,
  add column if not exists verification text,
  add column if not exists verified_by uuid references public.profiles(id) on delete set null,
  add column if not exists verified_at timestamptz,
  add column if not exists approval_note text,
  add column if not exists approved_by text,
  add column if not exists approved_at timestamptz,
  add column if not exists backcharge boolean not null default false,
  add column if not exists backcharge_vendor_id uuid references public.vendors(id),
  add column if not exists currency text not null default 'TRY',
  add column if not exists created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  add column if not exists updated_at timestamptz not null default now();
create index if not exists ncr_location on public.ncr(location_id);
create index if not exists ncr_status on public.ncr(status);

-- ── Sohbet girişleri: sahada girilen her şey zaman sırasıyla ──
create table if not exists public.ncr_entries (
  id uuid primary key default gen_random_uuid(),
  ncr_id uuid not null references public.ncr(id) on delete cascade,
  kind text not null default 'text',                   -- text | photo | video | audio | file | system
  body text,
  attachment_id uuid references public.attachments(id) on delete set null,
  meta jsonb,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists ncr_entries_ncr on public.ncr_entries(ncr_id, created_at);

-- ── Bağlantılar: PO, toplantı maddesi, görev (koordinasyon), WPS — her türden çok sayıda ──
create table if not exists public.ncr_links (
  ncr_id uuid not null references public.ncr(id) on delete cascade,
  link_type text not null check (link_type in ('po', 'meeting', 'task', 'wps')),
  ref text not null,                                   -- po.id / meeting_actions.id / coord_items.id / wps kodu
  label text,
  suggested boolean not null default false,            -- sistem önerisi; kullanıcı onaylayınca false
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (ncr_id, link_type, ref)
);

-- ── Sorumlular: ekip, kişi veya firma; birden fazla ──
create table if not exists public.ncr_assignees (
  ncr_id uuid not null references public.ncr(id) on delete cascade,
  kind text not null check (kind in ('team', 'user', 'vendor')),
  ref text not null,                                   -- teams.code / profiles.id / vendors.id
  role text not null default 'responsible',            -- responsible | watcher | approver
  created_at timestamptz not null default now(),
  primary key (ncr_id, kind, ref)
);

-- ── Maliyet: maliyet kodu başına tahmini ve gerçekleşen ──
create table if not exists public.ncr_costs (
  ncr_id uuid not null references public.ncr(id) on delete cascade,
  cost_code text not null references public.cost_codes(code) on update cascade,
  est_amount numeric(18,2),
  actual_amount numeric(18,2),
  suggested boolean not null default false,
  note text,
  primary key (ncr_id, cost_code)
);

do $$ declare t text; begin
  foreach t in array array['site_locations','site_plans','teams','team_members','ncr_entries','ncr_links','ncr_assignees','ncr_costs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "aktif okur" on public.%I', t);
    execute format('drop policy if exists "aktif yazar" on public.%I', t);
    execute format('drop policy if exists "aktif günceller" on public.%I', t);
    execute format('drop policy if exists "aktif siler" on public.%I', t);
    execute format('create policy "aktif okur" on public.%I for select using (public.is_active())', t);
    execute format('create policy "aktif yazar" on public.%I for insert with check (public.is_active())', t);
    execute format('create policy "aktif günceller" on public.%I for update using (public.is_active()) with check (public.is_active())', t);
    execute format('create policy "aktif siler" on public.%I for delete using (public.is_active())', t);
  end loop;
end $$;

-- Örnek ekipler (her departmanın merkez + proje ekibi modeli)
insert into public.teams (code, name, scope, department) values
  ('QC-MERKEZ', 'Kalite (merkez)', 'central', 'Kalite'),
  ('SAHA-MERKEZ', 'Saha yönetimi (merkez)', 'central', 'Saha'),
  ('SATINALMA-MERKEZ', 'Satın alma (merkez)', 'central', 'Satın alma'),
  ('TASARIM-MERKEZ', 'Tasarım (merkez)', 'central', 'Tasarım')
on conflict (code) do nothing;
