-- SOPS008XA · Feedback klasörü: minimum stok (yeniden sipariş noktası, politika, maliyet onayı, otomatik MR), RFQ kuralları (teknik değerlendirme şartı, miktar toleransı), RFQ ekip üyeleri
alter table public.min_stock add column if not exists lead_days int not null default 14, add column if not exists daily_usage numeric not null default 0,
  add column if not exists policy text not null default 'fixed', add column if not exists cover_days int not null default 30, add column if not exists material_group text,
  add column if not exists status text not null default 'draft', add column if not exists requested_by uuid default auth.uid(), add column if not exists approved_by uuid,
  add column if not exists approved_at timestamptz, add column if not exists auto_mr boolean not null default false, add column if not exists last_mr_id uuid references public.mr(id);
alter table public.rfq add column if not exists tbe_required boolean not null default true, add column if not exists qty_tolerance_pct numeric(5,2) not null default 0;
create table if not exists public.rfq_members (rfq_id uuid not null references public.rfq(id) on delete cascade, user_id uuid not null, role text not null default 'viewer', added_at timestamptz not null default now(), primary key (rfq_id, user_id, role));
alter table public.rfq_members enable row level security;
drop policy if exists "aktif okur" on public.rfq_members; drop policy if exists "aktif yazar" on public.rfq_members; drop policy if exists "aktif siler" on public.rfq_members;
create policy "aktif okur" on public.rfq_members for select using (public.is_active());
create policy "aktif yazar" on public.rfq_members for insert with check (public.is_active());
create policy "aktif siler" on public.rfq_members for delete using (public.is_active());
