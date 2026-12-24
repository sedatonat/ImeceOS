-- Property: the flats, offices, shops and warehouses that are ours. One board per building shows what is free, held, sold and rented; a sale and a lease
-- carry their own list of payments, and every payment that comes in closes the oldest open one. Invoices and receipts stay in accounting: from the day the
-- company chooses, a payment entered here is written there too, and a rent paid there is seen here.

-- ───────────── Module, permissions, department profile ─────────────
insert into public.modules(code, name_en, name_tr, is_core) values ('property', 'Property', 'Gayrimenkul', false) on conflict do nothing;
insert into public.org_modules(org_id, module) select id, 'property' from public.organizations on conflict do nothing;
insert into public.permissions(key, module, name_en, name_tr) values
  ('property.deals.view', 'property', 'Property: see buyers, tenants and amounts', 'Gayrimenkul: alıcıları, kiracıları ve tutarları gör'),
  ('property.units.change', 'property', 'Property: buildings, units and prices', 'Gayrimenkul: binalar, bölümler ve fiyatlar'),
  ('property.holds.change', 'property', 'Property: hold a unit for somebody', 'Gayrimenkul: bölümü birine ayır'),
  ('property.sales.change', 'property', 'Property: sell, cancel, hand over', 'Gayrimenkul: sat, iptal et, teslim et'),
  ('property.sales.decide', 'property', 'Property: allow a price below the limit', 'Gayrimenkul: sınırın altındaki fiyata izin ver'),
  ('property.leases.change', 'property', 'Property: rent out, raise, end', 'Gayrimenkul: kiraya ver, artır, bitir'),
  ('property.money.change', 'property', 'Property: enter payments, prepare rent invoices', 'Gayrimenkul: tahsilat gir, kira faturası hazırla'),
  ('property.setup.change', 'property', 'Property: limits and legal rates', 'Gayrimenkul: sınırlar ve yasal oranlar')
on conflict do nothing;

-- ───────────── Tables ─────────────
create table public.re_buildings (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org() references public.organizations(id),
  name         text not null check (btrim(name) <> '' and length(name) <= 80),
  kind         text not null default 'housing' check (kind in ('housing', 'office', 'retail', 'warehouse', 'mixed')),
  place        text check (length(place) <= 160),
  country      text not null default 'TR' check (country ~ '^[A-Z]{2}$'),
  currency     text not null default 'TRY' check (currency ~ '^[A-Z]{3}$'),
  project_id   uuid references public.projects(id) on delete set null,                              -- the site that builds it, while it is being built
  occupancy_on date,                                                                                -- the day of the occupancy permit; empty = not finished
  manager_id   uuid references auth.users(id) on delete set null,
  note         text check (length(note) <= 500),
  is_active    boolean not null default true,
  created_by   uuid default auth.uid() references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_by   uuid references auth.users(id) on delete set null,
  updated_at   timestamptz,
  unique (org_id, name)
);
create table public.re_units (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  building_id uuid not null references public.re_buildings(id) on delete cascade,
  block       text not null default '' check (length(block) <= 20),
  floor       int not null default 0 check (floor between -5 and 120),
  code        text not null check (btrim(code) <> '' and length(code) <= 20),
  kind        text not null default 'flat' check (kind in ('flat', 'office', 'shop', 'warehouse', 'parking', 'other')),
  layout      text check (length(layout) <= 40),
  gross_m2    numeric(10,2) check (gross_m2 > 0),
  net_m2      numeric(10,2) check (net_m2 > 0),
  side        text not null default 'ours' check (side in ('ours', 'landowner')),
  offer       text not null default 'sale' check (offer in ('sale', 'rent', 'none')),               -- none = we use it ourselves
  list_price  numeric(16,2) check (list_price > 0),
  list_rent   numeric(14,2) check (list_rent > 0),
  free_since  date,
  note        text check (length(note) <= 500),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz,
  unique (building_id, block, code)
);
create table public.re_holds (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  unit_id    uuid not null references public.re_units(id) on delete cascade,
  person     text not null check (btrim(person) <> '' and length(person) <= 160),
  phone      text check (length(phone) <= 40),
  until_on   date not null,
  note       text check (length(note) <= 500),
  closed_on  date,
  result     text check (result in ('sold', 'rented', 'dropped')),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index re_holds_open on public.re_holds(unit_id) where closed_on is null;
-- A sale or a lease. `amount`: the price of the unit (tax included), or the monthly rent (without tax).
create table public.re_deals (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org() references public.organizations(id),
  unit_id      uuid not null references public.re_units(id) on delete restrict,
  kind         text not null check (kind in ('sale', 'lease')),
  number       text not null,
  person       text not null check (btrim(person) <> '' and length(person) <= 160),
  phone        text check (length(phone) <= 40),
  email        text check (length(email) <= 160),
  party_id     uuid references public.acc_parties(id) on delete set null,
  vendor_id    uuid references public.vendors(id) on delete set null,                               -- a firm that works for us and pays from its progress payments
  signed_on    date not null default (now() at time zone 'Europe/Istanbul')::date,
  amount       numeric(16,2) not null check (amount > 0),
  currency     text not null default 'TRY' check (currency ~ '^[A-Z]{3}$'),
  vat_pct      numeric(5,2) not null default 0 check (vat_pct between 0 and 50),
  seller_id    uuid references auth.users(id) on delete set null,
  note         text check (length(note) <= 1000),
  -- sale
  list_amount  numeric(16,2),
  allowed_by   uuid references auth.users(id) on delete set null,                                   -- who allowed a price below the limit
  prepaid      boolean not null default false,                                                      -- sold before the building was finished
  promised_on  date,
  handed_on    date,
  deed_on      date,
  -- lease
  start_on     date,
  end_on       date,
  pay_day      int check (pay_day between 1 and 28),
  deposit      numeric(14,2) check (deposit >= 0),
  deposit_by   text check (deposit_by in ('cash', 'letter')),
  raise_by     text check (raise_by in ('cpi', 'fixed', 'none')),
  raise_pct    numeric(5,2) check (raise_pct between 0 and 200),
  raised_on    date,
  notice_on    date,                                                                                -- the tenant told us that he leaves
  leave_on     date,
  -- the end
  status       text not null default 'active' check (status in ('active', 'ended', 'cancelled')),
  closed_on    date,
  close_reason text check (length(close_reason) <= 500),
  refund       numeric(16,2) check (refund >= 0),
  refund_by    date,
  refunded_on  date,
  created_by   uuid default auth.uid() references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_by   uuid references auth.users(id) on delete set null,
  updated_at   timestamptz,
  unique (org_id, number),
  check (kind = 'sale' or start_on is not null and end_on > start_on),
  check ((status = 'active') = (closed_on is null))
);
create unique index re_deals_active on public.re_deals(unit_id, kind) where status = 'active';
create table public.re_dues (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  deal_id    uuid not null references public.re_deals(id) on delete cascade,
  kind       text not null check (kind in ('down', 'instalment', 'interim', 'delivery', 'loan', 'rent', 'deposit', 'other')),
  due_on     date not null,
  amount     numeric(16,2) not null check (amount > 0),
  period     date check (period = date_trunc('month', period)::date),                               -- rent of this month
  invoice_id uuid references public.acc_sales_invoices(id) on delete set null,
  claim_id   uuid references public.vendor_claims(id) on delete set null
);
create index re_dues_deal on public.re_dues(deal_id, due_on);
create index re_dues_day on public.re_dues(org_id, due_on);
create unique index re_dues_period on public.re_dues(deal_id, period) where kind = 'rent';
create table public.re_receipts (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null default public.current_org() references public.organizations(id),
  deal_id       uuid not null references public.re_deals(id) on delete cascade,
  received_on   date not null,
  amount        numeric(16,2) not null check (amount > 0),
  method        text not null default 'transfer' check (method in ('transfer', 'cash', 'card', 'cheque', 'loan', 'offset')),
  note          text check (length(note) <= 300),
  receipt_id    uuid unique references public.acc_receipts(id) on delete set null,
  claim_id      uuid unique references public.vendor_claims(id) on delete set null,
  cancelled_on  date,
  cancel_reason text check (length(cancel_reason) <= 300),
  created_by    uuid default auth.uid() references auth.users(id) on delete set null,
  created_at    timestamptz not null default now()
);
create index re_receipts_deal on public.re_receipts(deal_id, received_on);
-- What the person said on the phone, and the day he promised to pay.
create table public.re_calls (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  deal_id    uuid not null references public.re_deals(id) on delete cascade,
  called_on  date not null default (now() at time zone 'Europe/Istanbul')::date,
  promise_on date,
  note       text check (length(note) <= 500),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (promise_on is not null or btrim(coalesce(note, '')) <> '')
);
create table public.re_rent_steps (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  deal_id    uuid not null references public.re_deals(id) on delete cascade,
  from_on    date not null,
  old_amount numeric(16,2),
  amount     numeric(16,2) not null check (amount > 0),
  cap        numeric(6,2),
  note       text check (length(note) <= 500),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (deal_id, from_on)
);
-- The highest raise the law allows for a lease that is renewed in this month.
create table public.re_rates (
  org_id     uuid not null default public.current_org() references public.organizations(id),
  country    text not null check (country ~ '^[A-Z]{2}$'),
  month      date not null check (month = date_trunc('month', month)::date),
  pct        numeric(6,2) not null check (pct between -20 and 300),
  source     text check (length(source) <= 200),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  primary key (org_id, country, month)
);
create table public.re_settings (
  org_id          uuid primary key default public.current_org() references public.organizations(id),
  max_discount    numeric(5,2) not null default 5 check (max_discount between 0 and 100),
  hold_days       int not null default 7 check (hold_days between 1 and 90),
  withdraw_days   int not null default 14 check (withdraw_days between 0 and 90),                   -- the buyer of an unfinished flat may give up without a reason
  delivery_months int not null default 48 check (delivery_months between 1 and 120),                -- latest delivery of a flat sold before it is built
  refund_days     int not null default 180 check (refund_days between 1 and 365),
  keep_steps      jsonb not null default '[[3, 2], [6, 4], [12, 6], [24, 8]]',                      -- what we keep when a buyer steps back: until this month, this percentage of the price
  deposit_months  numeric(4,1) not null default 3 check (deposit_months between 0 and 24),
  books_from      date,                                                                             -- payments from this day on are written in accounting too
  cash_account_id uuid references public.acc_cash_accounts(id) on delete set null,
  updated_by      uuid references auth.users(id) on delete set null,
  updated_at      timestamptz
);

select public.core_setup_table('re_buildings', null, 'property.units.change');
select public.core_setup_table('re_units', null, 'property.units.change');
select public.core_setup_table('re_holds', 'property.deals.view', 'property.holds.change');
select public.core_setup_table('re_deals', 'property.deals.view', null);
select public.core_setup_table('re_dues', 'property.deals.view', null);
select public.core_setup_table('re_receipts', 'property.deals.view', null);
select public.core_setup_table('re_calls', 'property.deals.view', 'property.money.change');
select public.core_setup_table('re_rent_steps', 'property.deals.view', null);
select public.core_setup_table('re_rates', null, 'property.setup.change');
select public.core_setup_table('re_settings', null, 'property.setup.change');

alter table public.vendor_claims drop constraint vendor_claims_kind_check;
alter table public.vendor_claims add constraint vendor_claims_kind_check check (kind in ('overbilling', 'fx_difference', 'return', 'damage', 'penalty', 'advance_refund', 'camp', 'property'));

-- ───────────── Profiles ─────────────
create or replace function public.re_defaults(p_org uuid) returns void
language sql security definer set search_path = public as $$
  -- A sales adviser sells and rents out, but a price below the limit needs the department.
  with p as (insert into access_profiles(org_id, code, name) values (p_org, 'property_sales', 'Gayrimenkul satış danışmanı') on conflict (org_id, code) do nothing returning id)
  insert into profile_permissions(org_id, profile_id, permission)
    select p_org, p.id, k from p cross join unnest(array['property.deals.view', 'property.holds.change', 'property.sales.change', 'property.leases.change']) k on conflict do nothing;
  insert into re_settings(org_id) values (p_org) on conflict do nothing;
  insert into re_rates(org_id, country, month, pct, source)
    select p_org, 'TR', m::date, p, 'TÜİK, 12 aylık ortalama TÜFE' from (values
      ('2025-01-01', 58.51), ('2025-02-01', 56.35), ('2025-03-01', 53.83), ('2025-04-01', 51.26), ('2025-05-01', 48.73), ('2025-06-01', 45.80), ('2025-07-01', 43.23), ('2025-08-01', 41.13), ('2025-09-01', 39.62), ('2025-10-01', 38.36),
      ('2025-11-01', 37.15), ('2025-12-01', 35.91), ('2026-01-01', 34.88), ('2026-02-01', 33.98), ('2026-03-01', 33.39), ('2026-04-01', 32.82), ('2026-05-01', 32.43), ('2026-06-01', 32.24), ('2026-07-01', 32.03), ('2026-08-01', 31.90),
      ('2026-09-01', 31.79), ('2026-10-01', 31.49), ('2026-11-01', 31.23), ('2026-12-01', 31.13)) v(m, p) on conflict do nothing $$;
create or replace function public.core_module_profiles(p_org uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform core_module_profile(p_org, 'contracts', 'contracts_staff', 'Sözleşme ve hukuk', array['contracts.claims.change', 'contracts.instructions.create', 'contracts.instructions.change']);
  perform core_module_profile(p_org, 'tender', 'tender_staff', 'İhale ve teklif', '{}');
  perform core_module_profile(p_org, 'design', 'design_staff', 'Tasarım ve teknik ofis', array['design.questions.change', 'design.interfaces.change']);
  perform core_module_profile(p_org, 'completions', 'completions_staff', 'Devreye alma ve teslim', array['completions.steps.result', 'completions.papers.change', 'completions.defects.change']);
  perform core_module_profile(p_org, 'camp', 'camp_staff', 'Kamp ve idari işler', '{}');
  perform core_module_profile(p_org, 'property', 'property_staff', 'Gayrimenkul', '{}');
  insert into profile_permissions(org_id, profile_id, permission)
    select p_org, a.id, k.key from access_profiles a join permissions k on k.key in ('hr.moves.view', 'hr.moves.change') and a.code in ('it_staff', 'camp_staff', 'payroll_staff') or k.key = 'hr.openings.create' and a.code = 'standard'
        or k.key in ('property.deals.view', 'property.money.change') and a.code = 'accountant'
     where a.org_id = p_org on conflict do nothing;
  perform hr_default_rules(p_org);
  perform re_defaults(p_org);
end $$;
create or replace function public.core_department_modules() returns text[] language sql immutable set search_path = public as $$ select array['contracts', 'tender', 'design', 'completions', 'camp', 'property'] $$;
revoke all on function public.re_defaults(uuid) from public, anon, authenticated;
select public.core_module_profiles(id) from public.organizations;
create or replace function public.core_file_perm(p_type text) returns text language sql immutable set search_path = public as $$
  select case p_type when 'ct_claim' then 'contracts.claims.change' when 'ct_instruction' then 'contracts.instructions.create' when 'ct_paper' then 'contracts.papers.manage' when 'ct_case' then 'contracts.cases.manage'
    when 'td_tender' then 'tender.tenders.change' when 'cm_step' then 'completions.steps.result' when 'cm_paper' then 'completions.papers.change' when 'cm_defect' then 'completions.defects.change'
    when 'qc_weld' then 'qaqc.welds.change' when 'qc_welder' then 'qaqc.welds.change' when 're_sale' then 'property.sales.change' when 're_lease' then 'property.leases.change' end
$$;

-- Contracts of buyers and tenants: only for those who may see the deal.
create policy re_file_wall on public.attachments as restrictive for all to public using (doc_type not in ('re_sale', 're_lease') or exists (select 1 from public.re_deals d where d.id = attachments.doc_id));

-- ───────────── Units ─────────────
create or replace function public.re_hold_check() returns trigger language plpgsql security definer set search_path = public as $$
declare u re_units;
begin
  select * into u from re_units where id = new.unit_id;
  if tg_op = 'INSERT' then
    if u.side <> 'ours' then raise exception 'This unit belongs to the landowner'; end if;
    if exists (select 1 from re_deals d where d.unit_id = new.unit_id and d.status = 'active' and (d.kind = 'sale' or d.leave_on is null and u.offer = 'rent')) then raise exception 'This unit is taken already'; end if;
    if exists (select 1 from re_holds h where h.unit_id = new.unit_id and h.closed_on is null) then raise exception 'This unit is held for somebody already'; end if;
  end if;
  return new;
end $$;
create trigger ab_check before insert on public.re_holds for each row execute function public.re_hold_check();

-- Every unit with the state people ask for. The name behind it only for those who may see buyers and tenants.
create or replace function public.re_board(p_building uuid default null)
returns table(unit_id uuid, building_id uuid, state text, sale_id uuid, lease_id uuid, hold_id uuid, who text, until_on date, since date, done text)
language sql stable security definer set search_path = public as $$
  with t as materialized (select current_org() as org, is_active() and not core_is_external() as ok, has_perm(current_org(), 'property.deals.view') as sees)
  select u.id, u.building_id,
    case when u.side = 'landowner' then 'landowner' when s.id is not null then 'sold' when l.id is not null then case when l.leave_on is not null then 'leaving' else 'rented' end when h.id is not null then 'held'
         when u.offer = 'none' then 'own' when u.offer = 'rent' then 'for_rent' else 'for_sale' end,
    case when t.sees then s.id end, case when t.sees then l.id end, case when t.sees then h.id end, case when t.sees then coalesce(s.person, l.person, h.person) end,
    case when s.id is not null then s.promised_on when l.id is not null then coalesce(l.leave_on, l.end_on) else h.until_on end,
    coalesce(s.signed_on, l.start_on, case when h.id is null then greatest(u.free_since, (select max(x.closed_on) from re_deals x where x.unit_id = u.id)) else (h.created_at at time zone 'Europe/Istanbul')::date end),
    case when s.deed_on is not null then 'deed' when s.handed_on is not null then 'keys' end
  from t cross join re_units u join re_buildings b on b.id = u.building_id
    left join re_deals s on s.unit_id = u.id and s.kind = 'sale' and s.status = 'active' left join re_deals l on l.unit_id = u.id and l.kind = 'lease' and l.status = 'active'
    left join re_holds h on h.unit_id = u.id and h.closed_on is null
  where t.ok and u.org_id = t.org and (p_building is null or u.building_id = p_building)
$$;

-- A block floor by floor: the door numbers run on from floor to floor, and each place on the floor has its own layout.
create or replace function public.re_add_units(p_building uuid, p_block text, p_from int, p_to int, p_layouts jsonb, p_first int default 1, p_kind text default 'flat', p_offer text default 'sale') returns int
language plpgsql security invoker set search_path = public as $$
declare n int; per int := jsonb_array_length(coalesce(p_layouts, '[]'));
begin
  if per = 0 then raise exception 'Write at least one layout'; end if;
  if p_to < p_from or (p_to - p_from + 1) * per > 600 then raise exception 'Check the floors: from the lowest to the highest'; end if;
  insert into re_units(building_id, block, floor, code, kind, layout, gross_m2, net_m2, list_price, list_rent, offer, free_since)
    select p_building, btrim(coalesce(p_block, '')), f, (p_first + (f - p_from) * per + x.i - 1)::text, p_kind, nullif(x.l->>'layout', ''), (x.l->>'gross')::numeric, (x.l->>'net')::numeric, (x.l->>'price')::numeric, (x.l->>'rent')::numeric, p_offer,
           (now() at time zone 'Europe/Istanbul')::date
      from generate_series(p_from, p_to) f cross join jsonb_array_elements(p_layouts) with ordinality x(l, i)
    on conflict (building_id, block, code) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
-- New list prices for what is still free: a percentage, or an amount per square metre. Sold, rented and held units keep theirs.
create or replace function public.re_reprice(p_building uuid, p_what text, p_how text, p_value numeric, p_block text default null, p_layout text default null) returns int
language plpgsql security definer set search_path = public as $$
declare n int; o uuid := current_org();
begin
  if not has_perm(o, 'property.units.change') then raise exception 'You are not authorised' using errcode = '42501'; end if;
  if p_what not in ('price', 'rent') or p_how not in ('pct', 'm2') or p_value is null or p_how = 'pct' and p_value <= -100 or p_how = 'm2' and p_value <= 0 then raise exception 'Enter a valid number'; end if;
  update re_units u set
      list_price = case when p_what = 'price' then round(case p_how when 'pct' then u.list_price * (1 + p_value / 100) else u.gross_m2 * p_value end, -3) else u.list_price end,
      list_rent = case when p_what = 'rent' then round(case p_how when 'pct' then u.list_rent * (1 + p_value / 100) else u.gross_m2 * p_value end, -1) else u.list_rent end
    from re_board(p_building) b where b.unit_id = u.id and u.org_id = o and b.state in ('for_sale', 'for_rent', 'leaving') and (p_block is null or u.block = p_block) and (p_layout is null or u.layout = p_layout)
      and case when p_how = 'm2' then u.gross_m2 is not null when p_what = 'price' then u.list_price is not null else u.list_rent is not null end;
  get diagnostics n = row_count;
  return n;
end $$;

-- ───────────── Money ─────────────
-- Payments close the oldest open due first, so nobody has to say which instalment was meant.
create or replace function public.re_state(p_deal uuid default null)
returns table(deal_id uuid, total numeric, due_now numeric, received numeric, late numeric, late_since date, late_n int, next_on date, next_amount numeric, last_on date, in_week numeric, in_month numeric, month_n int)
language sql stable security invoker set search_path = public as $$
  with t as (select (now() at time zone 'Europe/Istanbul')::date as d), r as (
    select x.deal_id, sum(x.amount) filter (where x.cancelled_on is null) as got, max(x.received_on) filter (where x.cancelled_on is null) as last from re_receipts x where p_deal is null or x.deal_id = p_deal group by 1
  ), q as (
    select q.deal_id, q.due_on, q.amount, coalesce(r.got, 0) as got, r.last, sum(q.amount) over (partition by q.deal_id order by q.due_on, q.id) as upto from re_dues q left join r on r.deal_id = q.deal_id where p_deal is null or q.deal_id = p_deal)
  select q.deal_id, sum(q.amount), coalesce(sum(q.amount) filter (where q.due_on < t.d), 0), min(q.got), greatest(coalesce(sum(q.amount) filter (where q.due_on < t.d), 0) - min(q.got), 0),
      min(q.due_on) filter (where q.due_on < t.d and q.upto > q.got + 0.005), (count(*) filter (where q.due_on < t.d and q.upto > q.got + 0.005))::int,
      min(q.due_on) filter (where q.due_on >= t.d and q.upto > q.got + 0.005),
      (array_agg(least(q.amount, q.upto - q.got) order by q.due_on, q.upto) filter (where q.due_on >= t.d and q.upto > q.got + 0.005))[1], min(q.last),
      coalesce(sum(least(q.amount, q.upto - q.got)) filter (where q.due_on between t.d and t.d + 7 and q.upto > q.got + 0.005), 0),
      coalesce(sum(least(q.amount, q.upto - q.got)) filter (where q.due_on between t.d and t.d + 30 and q.upto > q.got + 0.005), 0), (count(*) filter (where q.due_on between t.d and t.d + 30 and q.upto > q.got + 0.005))::int
    from q cross join t group by q.deal_id
$$;
-- What should come in month by month, after everything that was paid already. `month` is empty for what is late.
create or replace function public.re_expected() returns table(month date, kind text, currency text, amount numeric, n int)
language sql stable security invoker set search_path = public as $$
  with t as (select (now() at time zone 'Europe/Istanbul')::date as d), r as (select x.deal_id, sum(x.amount) as got from re_receipts x where x.cancelled_on is null group by 1), q as (
    select d.kind, d.currency, q.deal_id, q.due_on, q.amount, coalesce(r.got, 0) as got, sum(q.amount) over (partition by q.deal_id order by q.due_on, q.id) as upto from re_dues q join re_deals d on d.id = q.deal_id left join r on r.deal_id = q.deal_id where d.status <> 'cancelled'
  ), l as (select q.deal_id, max(q.period) as last from re_dues q where q.kind = 'rent' group by 1), x as (
    select case when q.due_on >= t.d then date_trunc('month', q.due_on)::date end as month, q.kind, q.currency, least(q.amount, q.upto - q.got) as amount, q.deal_id from q cross join t where q.upto > q.got + 0.005
    union all select m.m::date, d.kind, d.currency, round(d.amount * (1 + d.vat_pct / 100), 2), d.id            -- a lease goes on at today's rent until the tenant leaves
      from re_deals d join l on l.deal_id = d.id cross join t cross join lateral generate_series(l.last + interval '1 month', date_trunc('month', t.d) + interval '11 months', interval '1 month') m(m)
     where d.kind = 'lease' and d.status = 'active' and (d.leave_on is null or m.m <= d.leave_on))
  select x.month, x.kind, x.currency, sum(x.amount), count(distinct x.deal_id)::int from x group by 1, 2, 3
$$;

-- The payments of one deal, what is still open of each, and where its invoice or claim stands.
create or replace function public.re_lines(p_deal uuid) returns table(id uuid, kind text, due_on date, period date, amount numeric, open numeric, invoice_id uuid, invoice_no text, invoice_status text, claim_id uuid, claim_status text)
language sql stable security definer set search_path = public as $$
  with g as (select coalesce(sum(r.amount), 0) as got from re_receipts r where r.deal_id = p_deal and r.cancelled_on is null)
  select q.id, q.kind, q.due_on, q.period, q.amount, greatest(least(q.amount, sum(q.amount) over (order by q.due_on, q.id) - g.got), 0), i.id, i.number, i.status, c.id, c.status
    from g cross join re_dues q left join acc_sales_invoices i on i.id = q.invoice_id left join vendor_claims c on c.id = q.claim_id
   where q.deal_id = p_deal and q.org_id = current_org() and has_perm(current_org(), 'property.deals.view') and not core_is_external() order by q.due_on, q.id
$$;

create or replace function public.re__may(p_perm text) returns uuid language plpgsql stable security definer set search_path = public as $$
begin
  if not is_active() or core_is_external() or not has_perm(current_org(), p_perm) then raise exception 'You are not authorised' using errcode = '42501'; end if;
  return current_org();
end $$;
create or replace function public.re__plan(p_deal uuid, p_plan jsonb, p_total numeric) returns void language plpgsql security definer set search_path = public as $$
declare s numeric;
begin
  if exists (select 1 from jsonb_array_elements(p_plan) x where coalesce((x->>'amount')::numeric, 0) <= 0 or x->>'due_on' is null) then raise exception 'Every payment needs a day and an amount'; end if;
  select coalesce(sum((x->>'amount')::numeric), 0) into s from jsonb_array_elements(p_plan) x;
  if abs(s - p_total) > 0.5 then raise exception 'The payments add up to %, it should be %', to_char(s, 'FM999,999,999,990'), to_char(p_total, 'FM999,999,999,990'); end if;
  insert into re_dues(org_id, deal_id, kind, due_on, amount) select d.org_id, d.id, coalesce(x->>'kind', 'instalment'), (x->>'due_on')::date, (x->>'amount')::numeric from re_deals d cross join jsonb_array_elements(p_plan) x where d.id = p_deal;
end $$;
-- One rent for every month of a stretch of the lease: on the pay day, or on the day of the month the lease began.
create or replace function public.re__rents(p_deal uuid, p_from date, p_to date) returns void language sql security definer set search_path = public as $$
  insert into re_dues(org_id, deal_id, kind, due_on, period, amount)
    select d.org_id, d.id, 'rent', greatest(least(m.m + coalesce(d.pay_day, extract(day from d.start_on)::int) - 1, (m.m + interval '1 month')::date - 1), p_from), m.m, round(d.amount * (1 + d.vat_pct / 100), 2)
      from re_deals d cross join lateral (select x::date as m from generate_series(date_trunc('month', p_from), p_to::timestamp, interval '1 month') x) m
     where d.id = p_deal and (m.m < date_trunc('month', p_to + 1) or m.m = date_trunc('month', p_from) or extract(day from d.start_on) = 1)
    on conflict do nothing $$;
-- A lease that nobody ended goes on: its rents are written a year further at the rent that is valid.
create or replace function public.re_roll() returns int language plpgsql security definer set search_path = public as $$
declare d record; a date; n int := 0; today date := (now() at time zone 'Europe/Istanbul')::date;
begin
  for d in select x.id, x.start_on, x.leave_on, max(q.period) as last from re_deals x join re_dues q on q.deal_id = x.id and q.kind = 'rent' where x.kind = 'lease' and x.status = 'active' group by x.id having max(q.period) < date_trunc('month', today + 31) loop
    a := (d.last + interval '1 month')::date + extract(day from d.start_on)::int - 1;
    continue when d.leave_on < a;
    perform re__rents(d.id, a, least(coalesce(d.leave_on, 'infinity'), (a + interval '1 year')::date - 1));
    n := n + 1;
  end loop;
  return n;
end $$;
create or replace function public.re__party(p_deal uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare d re_deals; v uuid;
begin
  select * into d from re_deals where id = p_deal;
  if d.party_id is not null then return d.party_id; end if;
  if d.vendor_id is not null then v := acc__party_for_vendor(d.vendor_id); end if;
  if v is null then select id into v from acc_parties where org_id = d.org_id and kind = 'customer' and lower(name) = lower(d.person) limit 1; end if;
  if v is null then insert into acc_parties(org_id, name, kind, phone, email) values (d.org_id, d.person, 'customer', d.phone, d.email) returning id into v; end if;
  update re_deals set party_id = v where id = p_deal;
  return v;
end $$;

-- ───────────── Sale ─────────────
create or replace function public.re_sell(p_unit uuid, p jsonb, p_plan jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare o uuid := re__may('property.sales.change'); u re_units; b re_buildings; s re_settings; v uuid; price numeric := (p->>'amount')::numeric; lowest numeric; day date := coalesce((p->>'signed_on')::date, (now() at time zone 'Europe/Istanbul')::date);
begin
  select * into u from re_units where id = p_unit and org_id = o for update;
  if u.id is null then raise exception 'Record not found'; end if;
  select * into b from re_buildings where id = u.building_id;
  select * into s from re_settings where org_id = o;
  if u.side <> 'ours' then raise exception 'This unit belongs to the landowner'; end if;
  if exists (select 1 from re_deals d where d.unit_id = u.id and d.kind = 'sale' and d.status = 'active') then raise exception 'This unit is sold already'; end if;
  if coalesce(price, 0) <= 0 then raise exception 'Enter the price'; end if;
  if day > (now() at time zone 'Europe/Istanbul')::date then raise exception 'The day cannot be in the future'; end if;
  if (b.occupancy_on is null or b.occupancy_on > day) and p->>'promised_on' is null then raise exception 'The building is not finished: enter the day the unit will be handed over'; end if;
  lowest := u.list_price * (1 - coalesce(s.max_discount, 5) / 100);
  if price < lowest - 0.5 and not has_perm(o, 'property.sales.decide') then raise exception 'The lowest price for this unit is %. Somebody who may allow less has to make this sale.', to_char(lowest, 'FM999,999,999,990'); end if;
  insert into re_deals(org_id, unit_id, kind, number, person, phone, email, vendor_id, signed_on, amount, currency, vat_pct, seller_id, note, list_amount, allowed_by, prepaid, promised_on)
    values (o, u.id, 'sale', 'SZ-0001', p->>'person', nullif(p->>'phone', ''), nullif(p->>'email', ''), (p->>'vendor_id')::uuid, day, price, b.currency, 0, coalesce((p->>'seller_id')::uuid, auth.uid()), nullif(p->>'note', ''), u.list_price,
      case when price < lowest - 0.5 then auth.uid() end, b.occupancy_on is null or b.occupancy_on > day, (p->>'promised_on')::date) returning id into v;
  perform re__plan(v, p_plan, price);
  update re_holds set closed_on = (now() at time zone 'Europe/Istanbul')::date, result = 'sold' where unit_id = u.id and closed_on is null;
  return v;
end $$;
-- Another payment plan for the same price. What was paid stays; payments that became a claim or an invoice stay as they are.
create or replace function public.re_replan(p_deal uuid, p_plan jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare o uuid := re__may('property.sales.change'); d re_deals; kept numeric;
begin
  select * into d from re_deals where id = p_deal and org_id = o and kind = 'sale' and status = 'active' for update;
  if d.id is null then raise exception 'Record not found'; end if;
  delete from re_dues where deal_id = d.id and invoice_id is null and claim_id is null;
  select coalesce(sum(amount), 0) into kept from re_dues where deal_id = d.id;
  perform re__plan(d.id, p_plan, d.amount - kept);
end $$;

-- ───────────── Lease ─────────────
create or replace function public.re_rent(p_unit uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare o uuid := re__may('property.leases.change'); u re_units; b re_buildings; v uuid; a date := (p->>'start_on')::date; z date := (p->>'end_on')::date; track date; today date := (now() at time zone 'Europe/Istanbul')::date; step date; dep numeric := (p->>'deposit')::numeric;
begin
  select * into u from re_units where id = p_unit and org_id = o for update;
  if u.id is null then raise exception 'Record not found'; end if;
  select * into b from re_buildings where id = u.building_id;
  if u.side <> 'ours' then raise exception 'This unit belongs to the landowner'; end if;
  if exists (select 1 from re_deals d where d.unit_id = u.id and d.kind = 'lease' and d.status = 'active') then raise exception 'This unit is rented already'; end if;
  if a is null or z is null or z <= a then raise exception 'The lease has to end after it starts'; end if;
  if coalesce((p->>'amount')::numeric, 0) <= 0 then raise exception 'Enter the rent'; end if;
  step := a; while (step + interval '1 year')::date <= today loop step := (step + interval '1 year')::date; end loop;   -- the last anniversary: the rent is valid since then
  insert into re_deals(org_id, unit_id, kind, number, person, phone, email, vendor_id, signed_on, amount, currency, vat_pct, seller_id, note, list_amount, start_on, end_on, pay_day, deposit, deposit_by, raise_by, raise_pct, raised_on)
    values (o, u.id, 'lease', 'KR-0001', p->>'person', nullif(p->>'phone', ''), nullif(p->>'email', ''), (p->>'vendor_id')::uuid, least(a, today), (p->>'amount')::numeric, b.currency, coalesce((p->>'vat_pct')::numeric, 0), auth.uid(), nullif(p->>'note', ''),
      u.list_rent, a, z, (p->>'pay_day')::int, dep, case when dep > 0 then coalesce(p->>'deposit_by', 'cash') end, coalesce(p->>'raise_by', 'cpi'), (p->>'raise_pct')::numeric, case when step > a then step end) returning id into v;
  track := greatest(coalesce((p->>'track_from')::date, greatest(a, date_trunc('month', today)::date)), a);       -- an old lease is followed from now on, not from its first month
  if dep > 0 and coalesce(p->>'deposit_by', 'cash') = 'cash' then
    insert into re_dues(org_id, deal_id, kind, due_on, amount) values (o, v, 'deposit', a, dep);
    if a < track then insert into re_receipts(org_id, deal_id, received_on, amount) values (o, v, a, dep); end if;            -- an old lease: the deposit was paid at the beginning
  end if;
  perform re__rents(v, track, case when p->>'raise_by' = 'none' then least(z, (track + interval '5 years')::date) else least(z, (step + interval '1 year')::date - 1) end);
  update re_holds set closed_on = today, result = 'rented' where unit_id = u.id and closed_on is null;
  return v;
end $$;
-- A new rent from a day on. Above the legal limit only with a reason: after five years, or by a court.
create or replace function public.re_raise(p_deal uuid, p_from date, p_amount numeric, p_until date default null, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare o uuid := re__may('property.leases.change'); d re_deals; land text; lim numeric; pct numeric;
begin
  select * into d from re_deals where id = p_deal and org_id = o and kind = 'lease' and status = 'active' for update;
  if d.id is null then raise exception 'Record not found'; end if;
  if coalesce(p_amount, 0) <= 0 then raise exception 'Enter the rent'; end if;
  if p_from is null or p_from <= coalesce(d.raised_on, d.start_on) then raise exception 'The new rent has to start after the last one'; end if;
  if exists (select 1 from re_dues q where q.deal_id = d.id and q.kind = 'rent' and q.due_on >= p_from and q.invoice_id is not null) then raise exception 'There is already an invoice for that month'; end if;
  select b.country into land from re_units u join re_buildings b on b.id = u.building_id where u.id = d.unit_id;
  select r.pct into lim from re_rates r where r.org_id = o and r.country = land and r.month <= date_trunc('month', p_from)::date order by r.month desc limit 1;    -- a month that is not published yet: the last one that is
  pct := (p_amount / d.amount - 1) * 100;
  if lim is not null and pct > lim + 0.05 and length(btrim(coalesce(p_note, ''))) < 5 then raise exception 'The law allows % percent in that month. Write why the rent goes up more.', trim_scale(lim); end if;
  insert into re_rent_steps(org_id, deal_id, from_on, old_amount, amount, cap, note) values (o, d.id, p_from, d.amount, p_amount, lim, nullif(btrim(p_note), ''));
  update re_deals set amount = p_amount, raised_on = p_from, end_on = greatest(d.end_on, coalesce(p_until, d.end_on)) where id = d.id returning * into d;
  delete from re_dues q where q.deal_id = d.id and q.kind = 'rent' and q.due_on >= p_from and q.claim_id is null;
  perform re__rents(d.id, p_from, least(d.end_on, (p_from + interval '1 year')::date - 1));
end $$;

-- ───────────── Marks and the end of a sale or a lease ─────────────
create or replace function public.re_mark(p_deal uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare d re_deals; o uuid; open numeric; a date; z date; today date := (now() at time zone 'Europe/Istanbul')::date;
begin
  select * into d from re_deals where id = p_deal and org_id = current_org() for update;
  if d.id is null then raise exception 'Record not found'; end if;
  o := re__may(case d.kind when 'sale' then 'property.sales.change' else 'property.leases.change' end);
  if p ?| array['handed_on', 'deed_on', 'refunded_on'] and greatest((p->>'handed_on')::date, (p->>'deed_on')::date, (p->>'refunded_on')::date) > today then raise exception 'The day cannot be in the future'; end if;
  if p->>'deed_on' is not null and d.deed_on is null then
    select d.amount - coalesce((select sum(q.amount) from re_dues q where q.deal_id = d.id and q.kind = 'loan'), 0) - coalesce((select sum(r.amount) from re_receipts r where r.deal_id = d.id and r.cancelled_on is null and r.method <> 'loan'), 0) into open;
    if open > 0.5 and length(btrim(coalesce(p->>'why', ''))) < 5 then raise exception 'Still open: %. Write why the title deed is given before everything is paid.', to_char(open, 'FM999,999,999,990'); end if;
  end if;
  update re_deals set phone = case when p ? 'phone' then nullif(p->>'phone', '') else phone end, email = case when p ? 'email' then nullif(p->>'email', '') else email end,
      note = case when coalesce(p->>'why', '') <> '' then concat_ws(E'\n', note, p->>'why') when p ? 'note' then nullif(p->>'note', '') else note end,
      promised_on = case when p ? 'promised_on' then (p->>'promised_on')::date else promised_on end, handed_on = case when p ? 'handed_on' then (p->>'handed_on')::date else handed_on end,
      deed_on = case when p ? 'deed_on' then (p->>'deed_on')::date else deed_on end, notice_on = case when p ? 'notice_on' then (p->>'notice_on')::date else notice_on end,
      leave_on = case when p ? 'leave_on' then (p->>'leave_on')::date else leave_on end, refunded_on = case when p ? 'refunded_on' then (p->>'refunded_on')::date else refunded_on end where id = d.id;
  if p ? 'leave_on' and d.kind = 'lease' and d.status = 'active' then                       -- no rent after the tenant has left; the rents come back when the tenant stays
    delete from re_dues q where q.deal_id = d.id and q.kind = 'rent' and q.invoice_id is null and q.claim_id is null and q.period > (p->>'leave_on')::date;
    select (max(q.period) + interval '1 month')::date + extract(day from d.start_on)::int - 1 into a from re_dues q where q.deal_id = d.id and q.kind = 'rent';
    z := least(coalesce((p->>'leave_on')::date, 'infinity'), (coalesce(d.raised_on, d.start_on) + interval '1 year')::date - 1);
    if a <= z then perform re__rents(d.id, a, z); end if;
  end if;
end $$;
create or replace function public.re_close(p_deal uuid, p_on date, p_reason text, p_refund numeric default 0) returns void
language plpgsql security definer set search_path = public as $$
declare d re_deals; o uuid; s re_settings; got numeric;
begin
  select * into d from re_deals where id = p_deal and org_id = current_org() and status = 'active' for update;
  if d.id is null then raise exception 'Record not found'; end if;
  o := re__may(case d.kind when 'sale' then 'property.sales.change' else 'property.leases.change' end);
  if p_on is null or p_on < coalesce(d.start_on, d.signed_on) then raise exception 'Enter a valid day'; end if;
  if p_on > (now() at time zone 'Europe/Istanbul')::date then raise exception 'The day cannot be in the future'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'Write the reason'; end if;
  if d.kind = 'sale' and d.deed_on is not null then raise exception 'The title deed is given: this sale can no longer be cancelled here'; end if;
  select * into s from re_settings where org_id = o;
  select coalesce(sum(amount), 0) into got from re_receipts where deal_id = d.id and cancelled_on is null;
  if coalesce(p_refund, 0) > got + 0.5 then raise exception 'More is given back than was paid (%)', to_char(got, 'FM999,999,999,990'); end if;
  delete from re_dues where deal_id = d.id and invoice_id is null and claim_id is null and (d.kind = 'sale' or kind = 'deposit' or due_on > p_on);        -- the deposit is no longer owed: it pays open rents or goes back
  update re_deals set status = case d.kind when 'sale' then 'cancelled' else 'ended' end, closed_on = p_on, close_reason = btrim(p_reason), refund = nullif(p_refund, 0),
      refund_by = case when coalesce(p_refund, 0) > 0 then p_on + case when d.kind = 'lease' then 30 when p_on <= d.signed_on + coalesce(s.withdraw_days, 14) then coalesce(s.withdraw_days, 14) else coalesce(s.refund_days, 180) end end where id = d.id;
end $$;

-- ───────────── Payments ─────────────
create or replace function public.re_books(p_org uuid, p_day date) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from re_settings s join org_modules m on m.org_id = s.org_id and m.module = 'acc' and m.enabled where s.org_id = p_org and s.books_from <= p_day) $$;
create or replace function public.re_cash() returns table(id uuid, name text, currency text) language sql stable security definer set search_path = public as $$
  select c.id, c.name, c.currency from acc_cash_accounts c where c.org_id = current_org() and has_perm(current_org(), 'property.money.change') order by c.name $$;
create or replace function public.re_receive(p_deal uuid, p_on date, p_amount numeric, p_method text default 'transfer', p_cash uuid default null, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare o uuid := re__may('property.money.change'); d re_deals; cash uuid; who uuid; i record; rest numeric := p_amount; part numeric; a uuid;
begin
  select * into d from re_deals where id = p_deal and org_id = o for update;
  if d.id is null then raise exception 'Record not found'; end if;
  if coalesce(p_amount, 0) <= 0 then raise exception 'Enter an amount'; end if;
  if p_on is null or p_on > (now() at time zone 'Europe/Istanbul')::date then raise exception 'The day cannot be in the future'; end if;
  if p_method is null or p_method = 'offset' then raise exception 'Choose how it was paid'; end if;
  if p_method = 'cheque' or not re_books(o, p_on) then
    insert into re_receipts(org_id, deal_id, received_on, amount, method, note) values (o, d.id, p_on, p_amount, p_method, nullif(btrim(p_note), ''));
    return;
  end if;
  cash := coalesce(p_cash, (select s.cash_account_id from re_settings s where s.org_id = o));
  if cash is null or not exists (select 1 from acc_cash_accounts c where c.id = cash and c.org_id = o) then raise exception 'Choose the bank account the money came to'; end if;
  who := re__party(d.id);
  for i in select n.id, n.receivable - coalesce((select sum(r.amount) from acc_receipts r where r.sales_invoice_id = n.id and r.status = 'posted'), 0) as open
      from re_dues q join acc_sales_invoices n on n.id = q.invoice_id where q.deal_id = d.id and n.status = 'issued' order by n.invoice_date, n.id loop
    exit when rest <= 0.005;
    part := least(rest, i.open);
    if part > 0 then insert into acc_receipts(org_id, kind, party_id, sales_invoice_id, cash_account_id, received_on, amount, currency, note) values (o, 'invoice', who, i.id, cash, p_on, part, d.currency, d.number); end if;   -- the trigger below writes it here
    rest := rest - greatest(part, 0);
  end loop;
  if rest > 0.005 then
    insert into acc_receipts(org_id, kind, party_id, cash_account_id, received_on, amount, currency, note) values (o, 'advance', who, cash, p_on, rest, d.currency, d.number) returning id into a;
    insert into re_receipts(org_id, deal_id, received_on, amount, method, note, receipt_id) values (o, d.id, p_on, rest, p_method, nullif(btrim(p_note), ''), a);
  end if;
end $$;
create or replace function public.re_receipt_cancel(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare o uuid := re__may('property.money.change'); r re_receipts;
begin
  select * into r from re_receipts where id = p_id and org_id = o and cancelled_on is null for update;
  if r.id is null then raise exception 'Record not found'; end if;
  if r.claim_id is not null then raise exception 'This was taken off a progress payment: it is closed with the claim'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'Write the reason'; end if;
  if r.receipt_id is not null then update acc_receipts set status = 'cancelled', cancel_reason = btrim(p_reason) where id = r.receipt_id and status = 'posted'; end if;
  update re_receipts set cancelled_on = (now() at time zone 'Europe/Istanbul')::date, cancel_reason = btrim(p_reason) where id = r.id and cancelled_on is null;
end $$;
-- A rent invoice that is paid or un-paid in accounting changes here by itself.
create or replace function public.re_from_accounting() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and new.sales_invoice_id is not null then
    insert into re_receipts(org_id, deal_id, received_on, amount, method, receipt_id, created_by)
      select q.org_id, q.deal_id, new.received_on, new.amount, 'transfer', new.id, new.created_by from re_dues q where q.invoice_id = new.sales_invoice_id limit 1 on conflict do nothing;
  elsif tg_op = 'UPDATE' and new.status = 'cancelled' and old.status = 'posted' then
    update re_receipts set cancelled_on = (now() at time zone 'Europe/Istanbul')::date, cancel_reason = left(new.cancel_reason, 300) where receipt_id = new.id and cancelled_on is null;
  end if;
  return null;
end $$;
create trigger zz_property after insert or update on public.acc_receipts for each row execute function public.re_from_accounting();
-- An invoice that accounting writes by hand for a tenant takes its place at the rent of that month, so it is not made twice.
create or replace function public.re_from_invoice() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.billing_id is null and coalesce(current_setting('imeceos.property_bill', true), '') <> 'on' then
    update re_dues set invoice_id = new.id where id = (select q.id from re_dues q join re_deals d on d.id = q.deal_id
      where d.org_id = new.org_id and d.party_id = new.party_id and d.kind = 'lease' and d.currency = new.currency and q.kind = 'rent' and q.invoice_id is null and q.period = date_trunc('month', new.invoice_date)::date
        and abs(q.amount - new.net_amount - new.vat_amount) < 1 order by q.due_on limit 1);
  end if;
  return null;
end $$;
create trigger zz_property after insert on public.acc_sales_invoices for each row execute function public.re_from_invoice();
-- The rent invoices of a month as drafts: accounting looks at them and issues them.
create or replace function public.re_bill(p_month date) returns int
language plpgsql security definer set search_path = public as $$
declare o uuid := re__may('property.money.change'); q record; who uuid; v uuid; n int := 0; m date := date_trunc('month', p_month)::date;
begin
  if not re_books(o, (m + interval '1 month')::date - 1) then raise exception 'Payments are not written in accounting yet: choose the first day in Setup'; end if;
  perform set_config('imeceos.property_bill', 'on', true);
  for q in select x.id, x.due_on, x.amount, d.id as deal, d.amount as net, d.vat_pct, d.currency, b.name || ' · ' || concat_ws('-', nullif(u.block, ''), u.code) || ' · ' || to_char(m, 'MM/YYYY') as text
      from re_dues x join re_deals d on d.id = x.deal_id join re_units u on u.id = d.unit_id join re_buildings b on b.id = u.building_id
     where x.org_id = o and x.kind = 'rent' and x.period = m and d.status = 'active' and (x.invoice_id is null or exists (select 1 from acc_sales_invoices i where i.id = x.invoice_id and i.status = 'cancelled')) and re_books(o, x.due_on) order by b.name, u.code loop
    who := re__party(q.deal);
    insert into acc_sales_invoices(org_id, party_id, invoice_date, due_date, currency, description, net_amount, vat_pct, vat_amount, status)
      values (o, who, least(m, q.due_on), greatest(q.due_on, m), q.currency, q.text, round(q.amount / (1 + q.vat_pct / 100), 2), q.vat_pct, q.amount - round(q.amount / (1 + q.vat_pct / 100), 2), 'draft') returning id into v;
    update re_dues set invoice_id = v where id = q.id;
    n := n + 1;
  end loop;
  perform set_config('imeceos.property_bill', '', true);
  return n;
end $$;
-- A firm that works for us pays by set-off: the instalment becomes a claim that is taken off its next progress payment.
create or replace function public.re_offset(p_due uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare o uuid := re__may('property.money.change'); q record; v uuid;
begin
  select x.*, d.vendor_id, d.currency, d.number into q from re_dues x join re_deals d on d.id = x.deal_id where x.id = p_due and x.org_id = o and d.status = 'active' for update of x;
  if q.id is null then raise exception 'Record not found'; end if;
  if q.vendor_id is null then raise exception 'Only for a firm that works for us'; end if;
  if q.claim_id is not null then raise exception 'This payment is on its way already'; end if;
  insert into vendor_claims(org_id, vendor_id, kind, amount, currency, due_date, owner, notes) values (o, q.vendor_id, 'property', q.amount, q.currency, q.due_on, auth.uid(), q.number || ' · ' || to_char(q.due_on, 'DD.MM.YYYY')) returning id into v;
  update re_dues set claim_id = v where id = q.id;
  return v;
end $$;
create or replace function public.re_from_claim() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'property' and new.status in ('offset', 'credit_note', 'refunded') and old.status is distinct from new.status then
    insert into re_receipts(org_id, deal_id, received_on, amount, method, claim_id) select q.org_id, q.deal_id, (now() at time zone 'Europe/Istanbul')::date, new.amount, 'offset', new.id from re_dues q where q.claim_id = new.id on conflict do nothing;
  end if;
  return null;
end $$;
create trigger zz_property after update of status on public.vendor_claims for each row execute function public.re_from_claim();
create trigger zz_doc_number before insert on public.re_deals for each row execute function public.core_doc_number('number', '^((?:SZ|KR)-)(\d+)$', 'org');

-- ───────────── Reminders ─────────────
create or replace function public.re_remind() returns int
language plpgsql security definer set search_path = public as $$
declare r record; today date := (now() at time zone 'Europe/Istanbul')::date; n int := 0; k int;
begin
  for r in
    select h.org_id, h.created_by as who, 'The hold has run out: ' || h.person || ' · ' || b.name || ' ' || concat_ws('-', nullif(u.block, ''), u.code) as title, '/app/property?b=' || b.id || '&u=' || u.id as link, 'rehold:' || h.id || ':' || h.until_on as rec
      from re_holds h join re_units u on u.id = h.unit_id join re_buildings b on b.id = u.building_id where h.closed_on is null and h.until_on < today
    union all select d.org_id, b.manager_id, 'The lease ends soon: ' || d.person || ' · ' || to_char(d.end_on, 'DD.MM.YYYY'), '/app/property/rents?id=' || d.id, 'reend:' || d.id || ':' || d.end_on
      from re_deals d join re_units u on u.id = d.unit_id join re_buildings b on b.id = u.building_id where d.kind = 'lease' and d.status = 'active' and d.end_on between today and today + 60
    union all select d.org_id, b.manager_id, 'The rent can be raised: ' || d.person || ' · ' || to_char(s.next, 'DD.MM.YYYY'), '/app/property/rents?id=' || d.id || '&do=raise', 'reraise:' || d.id || ':' || s.next
      from re_deals d join re_units u on u.id = d.unit_id join re_buildings b on b.id = u.building_id cross join lateral (select (coalesce(d.raised_on, d.start_on) + interval '1 year')::date as next) s
     where d.kind = 'lease' and d.status = 'active' and d.raise_by <> 'none' and s.next between today and today + 30 loop
    continue when r.who is null or not exists (select 1 from org_modules m where m.org_id = r.org_id and m.module = 'property' and m.enabled) or not exists (select 1 from org_members m where m.org_id = r.org_id and m.user_id = r.who and m.status = 'active');
    insert into notifications(user_id, event, title, link, critical, dedupe_key, created_by) values (r.who, 'due', r.title, r.link, false, r.rec || ':' || r.who, null) on conflict (dedupe_key) do nothing;
    get diagnostics k = row_count; n := n + k;
  end loop;
  perform re_roll();
  return n;
end $$;
do $$ begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 're-remind';
    perform cron.schedule('re-remind', '50 5 * * *', 'select public.re_remind()');
  end if;
end $$;

revoke all on function public.re__may(text), public.re__plan(uuid, jsonb, numeric), public.re__rents(uuid, date, date), public.re__party(uuid), public.re_books(uuid, date), public.re_remind(), public.re_roll(), public.re_hold_check(), public.re_from_accounting(), public.re_from_invoice(), public.re_from_claim() from public, anon, authenticated;
revoke all on function public.re_board(uuid), public.re_add_units(uuid, text, int, int, jsonb, int, text, text), public.re_reprice(uuid, text, text, numeric, text, text), public.re_state(uuid), public.re_lines(uuid), public.re_expected(), public.re_sell(uuid, jsonb, jsonb), public.re_replan(uuid, jsonb),
  public.re_rent(uuid, jsonb), public.re_raise(uuid, date, numeric, date, text), public.re_mark(uuid, jsonb), public.re_close(uuid, date, text, numeric), public.re_cash(), public.re_receive(uuid, date, numeric, text, uuid, text), public.re_receipt_cancel(uuid, text),
  public.re_bill(date), public.re_offset(uuid) from public, anon;
grant execute on function public.re_board(uuid), public.re_add_units(uuid, text, int, int, jsonb, int, text, text), public.re_reprice(uuid, text, text, numeric, text, text), public.re_state(uuid), public.re_lines(uuid), public.re_expected(), public.re_sell(uuid, jsonb, jsonb), public.re_replan(uuid, jsonb),
  public.re_rent(uuid, jsonb), public.re_raise(uuid, date, numeric, date, text), public.re_mark(uuid, jsonb), public.re_close(uuid, date, text, numeric), public.re_cash(), public.re_receive(uuid, date, numeric, text, uuid, text), public.re_receipt_cancel(uuid, text),
  public.re_bill(date), public.re_offset(uuid) to authenticated;

insert into ops.schema_versions(version) values ('0146_property') on conflict do nothing;
