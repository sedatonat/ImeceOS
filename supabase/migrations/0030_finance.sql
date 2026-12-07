-- SOPS008XA · Kurul 46 · Maliyet & Finans (cost control)
-- Procore bütçe kolon zinciri + Unifier maliyet tablosu + InEight tahmin yöntemleri + Vista WIP + İngiltere CVR, WPS'e uygulanmış hali.
-- Ayrıntı: proje dokümanı SOPS008XA/KURUL-46-MALIYET-FINANS.md

-- ───────── Maliyet türü (cost type) ─────────
create table if not exists public.fin_cost_types (
  code text primary key, name text not null, name_en text not null, sort int not null default 0
);
insert into public.fin_cost_types(code, name, name_en, sort) values
  ('LAB','İşçilik','Labour',1),('MAT','Malzeme','Material',2),('EQP','Ekipman','Equipment',3),('SUB','Taşeron','Subcontract',4),
  ('SRV','Hizmet','Service',5),('OVH','Genel gider','Overhead',6),('OTH','Diğer','Other',7)
on conflict (code) do update set name = excluded.name, name_en = excluded.name_en, sort = excluded.sort;

alter table public.budget_lines add column if not exists cost_type text references public.fin_cost_types(code);
alter table public.po_lines add column if not exists cost_type text references public.fin_cost_types(code);

-- ───────── Proje finans ayarı ─────────
create table if not exists public.fin_settings (
  project_id uuid primary key references public.projects(id) on delete cascade,
  currency text not null default 'TRY',
  budget_locked boolean not null default false, locked_at timestamptz, locked_by uuid,
  contingency_wps text,
  client_name text,
  retention_pct numeric(5,2) not null default 5, advance_pct numeric(5,2) not null default 0, vat_pct numeric(5,2) not null default 20,
  updated_at timestamptz not null default now()
);

-- Proje başına sıra numarası (BCH-0001, CE-0001, PCO-0001, CCO-0001, DC-000001)
create table if not exists public.fin_counters (project_id uuid not null, prefix text not null, n int not null default 0, primary key (project_id, prefix));
create or replace function public.fin_next(p_project uuid, p_prefix text, p_width int default 4) returns text
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  if not public.is_active() then raise exception 'yetkisiz'; end if;
  insert into fin_counters(project_id, prefix, n) values (p_project, p_prefix, 1)
  on conflict (project_id, prefix) do update set n = fin_counters.n + 1 returning n into v;
  return p_prefix || '-' || lpad(v::text, p_width, '0');
end $$;

-- ───────── Bütçe değişikliği (BCH) ─────────
create table if not exists public.fin_budget_changes (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.projects(id) on delete cascade,
  number text not null, title text not null,
  kind text not null default 'transfer' check (kind in ('transfer','contingency','scope','other')),
  reason text, event_id uuid,
  status text not null default 'draft' check (status in ('draft','pending','approved','rejected','void')),
  created_by uuid default auth.uid(), created_at timestamptz not null default now(),
  approved_by uuid, approved_at timestamptz, unique (project_id, number)
);
create table if not exists public.fin_budget_change_lines (
  id uuid primary key default gen_random_uuid(), change_id uuid not null references public.fin_budget_changes(id) on delete cascade,
  wps_code text not null, cost_type text references public.fin_cost_types(code), amount numeric(18,2) not null default 0, note text
);

-- ───────── Değişiklik olayı (CE) ─────────
create table if not exists public.fin_change_events (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.projects(id) on delete cascade,
  number text not null, title text not null,
  origin text not null default 'SITE' check (origin in ('RFI','SI','NCR','VOR','DESIGN','SITE','CLIENT','OTHER')), origin_ref text,
  scope text not null default 'tbd' check (scope in ('in','out','tbd')),
  ce_type text not null default 'owner_change' check (ce_type in ('owner_change','allowance','contingency','transfer','cost_only')),
  status text not null default 'open' check (status in ('open','closed','void')),
  description text, created_by uuid default auth.uid(), created_at timestamptz not null default now(), unique (project_id, number)
);
alter table public.fin_budget_changes drop constraint if exists fin_budget_changes_event_fk;
alter table public.fin_budget_changes add constraint fin_budget_changes_event_fk foreign key (event_id) references public.fin_change_events(id) on delete set null;
create table if not exists public.fin_change_event_lines (
  id uuid primary key default gen_random_uuid(), event_id uuid not null references public.fin_change_events(id) on delete cascade,
  wps_code text not null, cost_type text references public.fin_cost_types(code), description text,
  po_id uuid references public.po(id) on delete set null,
  rom_cost numeric(18,2) not null default 0, rom_revenue numeric(18,2) not null default 0
);

-- ───────── İşveren sözleşmesi, hakediş planı (SOV), işveren değişikliği (PCO) ─────────
create table if not exists public.fin_prime_contracts (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.projects(id) on delete cascade,
  number text not null, title text not null, client_name text, currency text not null default 'TRY',
  retention_pct numeric(5,2) not null default 5, advance_amount numeric(18,2) not null default 0, vat_pct numeric(5,2) not null default 20,
  payment_days int not null default 30, start_date date, end_date date,
  status text not null default 'active' check (status in ('draft','active','complete','void')),
  created_at timestamptz not null default now(), unique (project_id, number)
);
create table if not exists public.fin_prime_sov (
  id uuid primary key default gen_random_uuid(), contract_id uuid not null references public.fin_prime_contracts(id) on delete cascade,
  code text not null, description text not null, wps_code text, qty numeric(18,3), unit text, unit_price numeric(18,4),
  amount numeric(18,2) not null default 0, co_id uuid, sort int not null default 0
);
create table if not exists public.fin_prime_cos (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.projects(id) on delete cascade,
  contract_id uuid not null references public.fin_prime_contracts(id) on delete cascade, event_id uuid references public.fin_change_events(id) on delete set null,
  number text not null, title text not null,
  status text not null default 'draft' check (status in ('draft','submitted','pending','approved','rejected','void')),
  submitted_at timestamptz, approved_at timestamptz, approved_by uuid, schedule_days int not null default 0, notes text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), unique (project_id, number)
);
alter table public.fin_prime_sov drop constraint if exists fin_prime_sov_co_fk;
alter table public.fin_prime_sov add constraint fin_prime_sov_co_fk foreign key (co_id) references public.fin_prime_cos(id) on delete cascade;
create table if not exists public.fin_prime_co_lines (
  id uuid primary key default gen_random_uuid(), co_id uuid not null references public.fin_prime_cos(id) on delete cascade,
  wps_code text not null, cost_type text references public.fin_cost_types(code), description text,
  revenue_amount numeric(18,2) not null default 0, cost_amount numeric(18,2) not null default 0
);

-- ───────── Taahhüt değişikliği (CCO) ─────────
create table if not exists public.fin_commitment_cos (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.projects(id) on delete cascade,
  po_id uuid not null references public.po(id) on delete cascade, event_id uuid references public.fin_change_events(id) on delete set null,
  number text not null, title text not null,
  status text not null default 'draft' check (status in ('draft','pending','approved','rejected','void')),
  approved_at timestamptz, approved_by uuid, notes text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), unique (project_id, number)
);
create table if not exists public.fin_commitment_co_lines (
  id uuid primary key default gen_random_uuid(), co_id uuid not null references public.fin_commitment_cos(id) on delete cascade,
  wps_code text not null, cost_type text references public.fin_cost_types(code), description text, amount numeric(18,2) not null default 0
);

-- ───────── İşveren hakedişi (IPA) ─────────
create table if not exists public.fin_client_billings (
  id uuid primary key default gen_random_uuid(), contract_id uuid not null references public.fin_prime_contracts(id) on delete cascade,
  period_no int not null, period_end date not null,
  status text not null default 'draft' check (status in ('draft','submitted','certified','paid','rejected')),
  retention_pct numeric(5,2) not null default 5, advance_recovery numeric(18,2) not null default 0, other_deductions numeric(18,2) not null default 0,
  vat_pct numeric(5,2) not null default 20, certified_amount numeric(18,2), due_date date, paid_date date, paid_amount numeric(18,2), notes text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), certified_by uuid, certified_at timestamptz,
  unique (contract_id, period_no)
);
create table if not exists public.fin_client_billing_lines (
  id uuid primary key default gen_random_uuid(), billing_id uuid not null references public.fin_client_billings(id) on delete cascade,
  sov_id uuid not null references public.fin_prime_sov(id) on delete cascade, cum_pct numeric(7,3) not null default 0,
  unique (billing_id, sov_id)
);

-- ───────── Doğrudan maliyet (DC) ─────────
create table if not exists public.fin_direct_costs (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.projects(id) on delete cascade,
  number text not null, cost_date date not null default current_date,
  dc_type text not null default 'EXPENSE' check (dc_type in ('PAYROLL','EXPENSE','PETTY','EQUIP','JOURNAL','OTHER')),
  wps_code text not null, cost_type text references public.fin_cost_types(code), vendor_id uuid references public.vendors(id),
  description text not null, amount numeric(18,2) not null default 0, currency text not null default 'TRY',
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  source text, source_ref text unique,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), approved_by uuid, approved_at timestamptz,
  unique (project_id, number)
);

-- ───────── Tahmin (WPS başına güncel) ve aylık anlık görüntü ─────────
create table if not exists public.fin_forecast (
  project_id uuid not null references public.projects(id) on delete cascade, wps_code text not null,
  method text not null default 'auto' check (method in ('auto','committed','performance','manual_etc','manual_eac')),
  pct_complete numeric(6,2), manual_value numeric(18,2),
  curve text not null default 'linear' check (curve in ('linear','front','back','bell','manual')),
  start_month text check (start_month ~ '^\d{4}-\d{2}$'), end_month text check (end_month ~ '^\d{4}-\d{2}$'),
  spread jsonb not null default '{}'::jsonb, note text,
  updated_by uuid default auth.uid(), updated_at timestamptz not null default now(),
  primary key (project_id, wps_code)
);
create table if not exists public.fin_forecast_snapshots (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.projects(id) on delete cascade,
  period text not null check (period ~ '^\d{4}-\d{2}$'),
  revised_budget numeric(18,2), projected_budget numeric(18,2), committed numeric(18,2), actual numeric(18,2), eac numeric(18,2), revenue numeric(18,2),
  data jsonb not null default '[]'::jsonb, note text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), unique (project_id, period)
);

-- ───────── Dönem, CVR düzeltmeleri ─────────
create table if not exists public.fin_periods (
  project_id uuid not null references public.projects(id) on delete cascade, period text not null check (period ~ '^\d{4}-\d{2}$'),
  status text not null default 'open' check (status in ('open','closed')),
  cvr jsonb, note text, prepared_by uuid, closed_by uuid, closed_at timestamptz,
  primary key (project_id, period)
);
create table if not exists public.fin_cvr_adjustments (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.projects(id) on delete cascade,
  period text not null check (period ~ '^\d{4}-\d{2}$'),
  kind text not null check (kind in ('ACCRUAL','PROVISION','PREPAY','UNCERT_VALUE','OVERMEASURE','VAR_VALUE')),
  wps_code text, amount numeric(18,2) not null, reason text not null,
  created_by uuid default auth.uid(), created_at timestamptz not null default now()
);

-- Kapalı döneme yazma engeli (C-12)
create or replace function public.fin_period_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare p text; pj uuid;
begin
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then return old; end if;  -- proje silinirken zincirleme silme
  if tg_op = 'DELETE' then pj := old.project_id; else pj := new.project_id; end if;
  if tg_table_name = 'fin_direct_costs' then p := to_char(case when tg_op = 'DELETE' then old.cost_date else new.cost_date end, 'YYYY-MM');
  else p := case when tg_op = 'DELETE' then old.period else new.period end; end if;
  if exists (select 1 from fin_periods where project_id = pj and period = p and status = 'closed') then
    raise exception 'Dönem % kapalı; bu döneme kayıt girilemez veya değiştirilemez.', p;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists fin_dc_period_guard on public.fin_direct_costs;
create trigger fin_dc_period_guard before insert or update or delete on public.fin_direct_costs for each row execute function public.fin_period_guard();
drop trigger if exists fin_adj_period_guard on public.fin_cvr_adjustments;
create trigger fin_adj_period_guard before insert or update or delete on public.fin_cvr_adjustments for each row execute function public.fin_period_guard();

-- Bütçe kilidi: kilitli projede orijinal tutar değişmez, satır eklenemez/silinemez (C-03)
create or replace function public.fin_budget_lock_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare pj uuid := case when tg_op = 'DELETE' then old.project_id else new.project_id end;
begin
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then return old; end if;
  if exists (select 1 from fin_settings where project_id = pj and budget_locked) then
    if tg_op = 'UPDATE' and new.original_amount = old.original_amount and new.wps_code = old.wps_code then return new; end if;
    raise exception 'Bütçe kilitli: değişiklikler Bütçe değişikliği (BCH) ile yapılır.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists fin_budget_lock_guard on public.budget_lines;
create trigger fin_budget_lock_guard before insert or update or delete on public.budget_lines for each row execute function public.fin_budget_lock_guard();

-- İndeksler
create index if not exists fin_bcl_change on public.fin_budget_change_lines(change_id);
create index if not exists fin_cel_event on public.fin_change_event_lines(event_id);
create index if not exists fin_pcol_co on public.fin_prime_co_lines(co_id);
create index if not exists fin_ccol_co on public.fin_commitment_co_lines(co_id);
create index if not exists fin_cco_po on public.fin_commitment_cos(po_id);
create index if not exists fin_dc_project on public.fin_direct_costs(project_id, cost_date);
create index if not exists fin_cbl_billing on public.fin_client_billing_lines(billing_id);
create index if not exists fin_adj_period on public.fin_cvr_adjustments(project_id, period);

-- RLS: aktif kullanıcı (maliyet tablolarıyla aynı kural)
do $$ declare t text; begin
  foreach t in array array['fin_cost_types','fin_settings','fin_counters','fin_budget_changes','fin_budget_change_lines','fin_change_events','fin_change_event_lines',
    'fin_prime_contracts','fin_prime_sov','fin_prime_cos','fin_prime_co_lines','fin_commitment_cos','fin_commitment_co_lines','fin_client_billings','fin_client_billing_lines',
    'fin_direct_costs','fin_forecast','fin_forecast_snapshots','fin_periods','fin_cvr_adjustments'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "aktif okur" on public.%I', t);
    execute format('drop policy if exists "aktif yazar" on public.%I', t);
    execute format('drop policy if exists "aktif günceller" on public.%I', t);
    execute format('drop policy if exists "aktif siler" on public.%I', t);
    execute format('create policy "aktif okur" on public.%I for select using (public.is_active())', t);
    execute format('create policy "aktif yazar" on public.%I for insert with check (public.is_active())', t);
    execute format('create policy "aktif günceller" on public.%I for update using (public.is_active()) with check (public.is_active())', t);
    execute format('create policy "aktif siler" on public.%I for delete using (public.is_active())', t);
  end loop; end $$;
-- sayaç tablosu yalnız fonksiyonla yazılır
drop policy if exists "aktif yazar" on public.fin_counters; drop policy if exists "aktif günceller" on public.fin_counters; drop policy if exists "aktif siler" on public.fin_counters;
revoke execute on function public.fin_next(uuid, text, int) from anon;
