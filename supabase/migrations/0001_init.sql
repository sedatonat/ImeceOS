-- SOPS008XA · initial schema
-- No access without an account; every record starts "pending" and becomes "active" once an admin approves.

create extension if not exists pgcrypto;

-- ───────────── Identity and approval ─────────────
create table if not exists public.admin_emails (
  email text primary key
);

create type public.account_status as enum ('pending','active','rejected','suspended');
create type public.account_role   as enum ('user','manager','admin');

create table if not exists public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  email        text not null,
  first_name   text,
  last_name    text,
  provider     text,                       -- email | google | apple
  status       public.account_status not null default 'pending',
  role         public.account_role   not null default 'user',
  company      text,
  department   text,
  title        text,
  note         text,                       -- note left at sign-up
  decided_by   uuid references auth.users(id),
  decided_at   timestamptz,
  reject_reason text,
  last_seen_at timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists profiles_status_idx on public.profiles(status);

create table if not exists public.audit_log (
  id         bigserial primary key,
  at         timestamptz not null default now(),
  actor      uuid references auth.users(id),
  actor_email text,
  action     text not null,                -- approve, reject, suspend, role, create_mr …
  target     text,
  detail     jsonb
);

-- Helper functions (used inside RLS)
create or replace function public.is_active() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and status = 'active');
$$;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and status = 'active' and role = 'admin');
$$;

-- New user → profile. An e-mail on the admin list becomes an active admin directly.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  is_adm boolean := exists (select 1 from admin_emails where lower(email) = lower(new.email));
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  full_name text := coalesce(meta->>'full_name', meta->>'name', '');
begin
  insert into profiles (id, email, first_name, last_name, provider, status, role, note)
  values (
    new.id, new.email,
    coalesce(nullif(meta->>'first_name',''), nullif(split_part(full_name,' ',1),'')),
    coalesce(nullif(meta->>'last_name',''),  nullif(regexp_replace(full_name,'^\S+\s*',''),'')),
    coalesce(new.raw_app_meta_data->>'provider','email'),
    case when is_adm then 'active'::account_status else 'pending'::account_status end,
    case when is_adm then 'admin'::account_role   else 'user'::account_role   end,
    nullif(meta->>'note','')
  )
  on conflict (id) do nothing;
  insert into audit_log(actor, actor_email, action, target, detail)
  values (new.id, new.email, 'signup', new.email, jsonb_build_object('provider', coalesce(new.raw_app_meta_data->>'provider','email')));
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.profiles   enable row level security;
alter table public.audit_log  enable row level security;
alter table public.admin_emails enable row level security;

create policy "profil: kendini okur" on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy "profil: aktifler isim listesi" on public.profiles for select using (public.is_active());
create policy "profil: admin günceller" on public.profiles for update using (public.is_admin()) with check (public.is_admin());
create policy "denetim: admin okur" on public.audit_log for select using (public.is_admin());
create policy "denetim: aktif yazar" on public.audit_log for insert with check (public.is_active() and actor = auth.uid());
create policy "admin listesi: admin" on public.admin_emails for all using (public.is_admin()) with check (public.is_admin());

-- Users may write only their own last-seen time and note field
create or replace function public.touch_last_seen() returns void
language sql security definer set search_path = public as $$
  update profiles set last_seen_at = now() where id = auth.uid();
$$;

-- ───────────── Master data ─────────────
create table if not exists public.projects (
  id         uuid primary key default gen_random_uuid(),
  job_no     text not null unique,         -- job number, e.g. 25669
  name       text not null,
  country    text,
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.wps_nodes (
  id        uuid primary key default gen_random_uuid(),
  code      text not null unique,          -- fixed standard number, e.g. 05.02
  name      text not null,
  parent_code text,
  created_at timestamptz not null default now()
);

create table if not exists public.vendors (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  vendor_type text not null default 'supplier', -- supplier | subcontractor | service
  tax_no      text unique,
  country     text,
  email       text,
  phone       text,
  status      text not null default 'active',   -- active | passive | blacklist
  created_at  timestamptz not null default now()
);

-- ───────────── Material / service request (MR) ─────────────
create table if not exists public.mr (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects(id),
  division    text not null default '200',
  mr_type     text not null default 'MR',
  commodity   text not null default 'GEN',
  seq         int,
  rev         int  not null default 0,
  number      text generated always as (
                 mr_type || '-' || division || '-' || commodity || '-' || lpad(seq::text, 5, '0')
              ) stored,
  title       text not null,
  remarks     text,
  private_note text,
  wps_code    text,
  ros_date    date,
  status      text not null default 'draft',   -- draft | waiting | approved | declined | closed
  originator  uuid not null references auth.users(id) default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (project_id, division, mr_type, commodity, seq)
);

create or replace function public.mr_next_seq() returns trigger
language plpgsql as $$
begin
  if new.seq is null then
    select coalesce(max(seq),0)+1 into new.seq from mr
     where project_id = new.project_id and division = new.division
       and mr_type = new.mr_type and commodity = new.commodity;
  end if;
  return new;
end $$;
drop trigger if exists mr_seq on public.mr;
create trigger mr_seq before insert on public.mr for each row execute function public.mr_next_seq();

create table if not exists public.mr_lines (
  id          uuid primary key default gen_random_uuid(),
  mr_id       uuid not null references public.mr(id) on delete cascade,
  item_no     numeric(8,2) not null,          -- decimal: 2.10 slots in between
  rev         int not null default 0,
  description text not null,
  material_type text not null default 'permanent', -- permanent | consumable | service | equipment
  item_code   text,
  cost_code   text,
  wps_code    text,
  qty         numeric(18,3) not null,
  unit        text not null default 'EA',
  est_unit_price numeric(18,4),
  currency    text default 'TRY',
  ros_date    date,
  tag_no      text,
  drawing_no  text,
  notes       text,
  deleted     boolean not null default false,  -- no physical delete, stays struck through
  created_at  timestamptz not null default now()
);

create table if not exists public.mr_approvals (
  id        uuid primary key default gen_random_uuid(),
  mr_id     uuid not null references public.mr(id) on delete cascade,
  step      int not null,
  role_name text not null,                    -- originator, cost_control, budget_owner, materials_manager, project_manager
  approver  uuid references auth.users(id),
  decision  text not null default 'waiting',  -- waiting | approved | declined | suspended
  decided_at timestamptz,
  remarks   text
);

-- ───────────── RFQ ─────────────
create table if not exists public.rfq (
  id         uuid primary key default gen_random_uuid(),
  mr_id      uuid references public.mr(id),
  number     text not null unique default ('RFQ-' || to_char(now(),'YYMMDD') || '-' || substr(gen_random_uuid()::text,1,4)),
  title      text not null,
  due_date   date,
  status     text not null default 'open',   -- open | closed | awarded | cancelled
  created_by uuid not null references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create table if not exists public.rfq_vendors (
  rfq_id    uuid references public.rfq(id) on delete cascade,
  vendor_id uuid references public.vendors(id),
  quote_total numeric(18,2),
  currency  text,
  lead_days int,
  status    text not null default 'invited',  -- invited | quoted | declined
  primary key (rfq_id, vendor_id)
);

-- ───────────── Purchase order (PO) ─────────────
create table if not exists public.po (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects(id),
  vendor_id   uuid references public.vendors(id),
  number      text not null unique default ('PO-' || to_char(now(),'YYMMDD') || '-' || substr(gen_random_uuid()::text,1,4)),
  title       text not null,
  currency    text not null default 'TRY',
  is_blanket  boolean not null default false,
  blanket_id  uuid references public.po(id),
  incoterms   text,
  status      text not null default 'draft',  -- draft | waiting | approved | closed
  rev         int not null default 0,
  created_by  uuid not null references auth.users(id) default auth.uid(),
  created_at  timestamptz not null default now()
);
create table if not exists public.po_lines (
  id          uuid primary key default gen_random_uuid(),
  po_id       uuid not null references public.po(id) on delete cascade,
  mr_line_id  uuid references public.mr_lines(id),
  item_no     numeric(8,2) not null,
  description text not null,
  qty         numeric(18,3) not null,
  unit        text not null default 'EA',
  unit_price  numeric(18,4) not null default 0,
  vat_pct     numeric(5,2) not null default 20,
  cost_code   text,
  wps_code    text,
  ros_date    date,
  deleted     boolean not null default false
);
create table if not exists public.po_payment_plan (
  id        uuid primary key default gen_random_uuid(),
  po_id     uuid not null references public.po(id) on delete cascade,
  description text not null,
  pay_type  text,                             -- wire transfer, letter of credit, cash against documents …
  amount    numeric(18,2) not null,
  due_date  date
);

-- Remaining quantity: ordered and remaining per approved request line
create or replace view public.mr_line_balance with (security_invoker = true) as
select l.id as mr_line_id, l.mr_id, l.qty,
       coalesce(sum(p.qty) filter (where not p.deleted),0) as ordered,
       l.qty - coalesce(sum(p.qty) filter (where not p.deleted),0) as remaining
from public.mr_lines l left join public.po_lines p on p.mr_line_id = l.id
where not l.deleted
group by l.id;

-- RLS: active users read and write business tables (fine-grained permission will come with the DoA module)
do $$
declare t text;
begin
  foreach t in array array['projects','wps_nodes','vendors','mr','mr_lines','mr_approvals','rfq','rfq_vendors','po','po_lines','po_payment_plan']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "aktif okur" on public.%I for select using (public.is_active())', t);
    execute format('create policy "aktif yazar" on public.%I for insert with check (public.is_active())', t);
    execute format('create policy "aktif günceller" on public.%I for update using (public.is_active()) with check (public.is_active())', t);
    execute format('create policy "admin siler" on public.%I for delete using (public.is_admin())', t);
  end loop;
end $$;

-- Seed data
insert into public.projects(job_no, name, country) values ('99997','Deneme projesi','TR') on conflict do nothing;
insert into public.wps_nodes(code,name,parent_code) values
 ('01','Genel giderler',null),('02','Altyapı',null),('03','Kaba inşaat',null),('04','İnce işler',null),
 ('05','Duvarlar',null),('05.02','Tuğla duvar','05'),('06','Mekanik',null),('07','Elektrik',null)
on conflict do nothing;
