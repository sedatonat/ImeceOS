-- SOPS008XA · Kurul 46 ek kararları (C-15…C-18): muhasebeden işçilik, fiyat farkı + stopaj (opsiyonel), proje ve firma raporlama para birimi.
-- 0030_finance.sql'den sonra çalışır. Tekrar çalıştırılabilir.

-- C-17 · Firma geneli raporlama para birimi (tek satır)
create table if not exists public.fin_company_settings (
  id boolean primary key default true check (id),
  reporting_currency text not null default 'EUR',
  updated_at timestamptz not null default now()
);
insert into public.fin_company_settings(id) values (true) on conflict do nothing;

-- C-16 · İşveren sözleşmesinde opsiyonel fiyat farkı (endeksli) ve stopaj
alter table public.fin_prime_contracts
  add column if not exists escalation_enabled boolean not null default false,
  add column if not exists escalation_b numeric(5,3) not null default 0.90,          -- sabit katsayı (b): fiyat farkına giren pay
  add column if not exists escalation_weights jsonb not null default '[]'::jsonb,   -- [{code, name, weight, base}] ağırlıklar toplamı 1
  add column if not exists withholding_enabled boolean not null default false,
  add column if not exists withholding_pct numeric(5,2) not null default 3;
alter table public.fin_client_billings
  add column if not exists escalation_indices jsonb not null default '{}'::jsonb,   -- {code: dönem endeksi}
  add column if not exists escalation_amount numeric(18,2) not null default 0,       -- hesaplanan ya da elle düzeltilmiş fiyat farkı
  add column if not exists escalation_manual boolean not null default false,
  add column if not exists withholding_amount numeric(18,2) not null default 0;

-- C-15 · Muhasebeden aktarılan doğrudan maliyet (bordro / işçilik): kaynak işareti ve aktarım partisi
alter table public.fin_direct_costs add column if not exists import_batch text;
create index if not exists fin_dc_batch on public.fin_direct_costs(import_batch);

alter table public.fin_company_settings enable row level security;
drop policy if exists "aktif okur" on public.fin_company_settings;
drop policy if exists "admin yazar" on public.fin_company_settings;
create policy "aktif okur" on public.fin_company_settings for select using (public.is_active());
create policy "admin yazar" on public.fin_company_settings for all using (public.is_admin()) with check (public.is_admin());
