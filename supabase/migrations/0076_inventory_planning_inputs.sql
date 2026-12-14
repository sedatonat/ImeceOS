-- 0076 · Inventory planning inputs: EOQ cost inputs and ABC override on minimum-stock rules,
-- an ABC override on inventory items, and per-organisation planning defaults.
-- Everything is additive and nullable: existing rules keep their current behaviour until a value is entered.

alter table public.min_stock add column if not exists ordering_cost numeric(18,4);      -- S: cost per order (null → company default)
alter table public.min_stock add column if not exists holding_pct numeric(7,3);         -- yearly holding rate % of unit cost (null → company default)
alter table public.min_stock add column if not exists holding_cost numeric(18,4);       -- H per unit per year; wins over holding_pct when set
alter table public.min_stock add column if not exists abc_override text;
alter table public.inventory_items add column if not exists abc_override text;
do $$ begin
  alter table public.min_stock add constraint min_stock_abc_override_chk check (abc_override in ('A', 'B', 'C'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.inventory_items add constraint inventory_items_abc_override_chk check (abc_override in ('A', 'B', 'C'));
exception when duplicate_object then null; end $$;

-- Company defaults (one row per organisation). Service levels are percentages; count intervals in days.
create table if not exists public.wh_stock_settings (
  org_id uuid primary key default public.current_org() references public.organizations(id) on delete cascade,
  ordering_cost numeric(18,4),
  holding_pct numeric(7,3),
  service_a numeric(5,2) not null default 98 check (service_a > 50 and service_a < 100),
  service_b numeric(5,2) not null default 95 check (service_b > 50 and service_b < 100),
  service_c numeric(5,2) not null default 90 check (service_c > 50 and service_c < 100),
  count_days_a int not null default 30 check (count_days_a > 0),
  count_days_b int not null default 91 check (count_days_b > 0),
  count_days_c int not null default 365 check (count_days_c > 0),
  dead_days int not null default 180 check (dead_days > 0),
  updated_by uuid default auth.uid() references auth.users(id),
  updated_at timestamptz not null default now()
);
alter table public.wh_stock_settings enable row level security;
revoke all on public.wh_stock_settings from anon;
drop policy if exists org_wall on public.wh_stock_settings;
create policy org_wall on public.wh_stock_settings as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));
drop policy if exists read on public.wh_stock_settings;
create policy read on public.wh_stock_settings for select to authenticated using (org_id = public.current_org());
drop policy if exists write on public.wh_stock_settings;
create policy write on public.wh_stock_settings for all to authenticated
  using (public.is_org_admin(org_id)) with check (public.is_org_admin(org_id) and org_id = public.current_org());

-- One material key for grouping inventory lines: stock code if present, else the normalised description.
create or replace function public.wh_item_key(p_code text, p_desc text) returns text
language sql immutable as $$ select coalesce(nullif(trim(p_code), ''), lower(trim(p_desc))) $$;

insert into ops.schema_versions(version) values ('0076_inventory_planning_inputs') on conflict do nothing;
