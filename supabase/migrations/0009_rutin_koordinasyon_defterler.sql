-- M2 · Structure derived from the work tracking archive (12 areas, ~25 thousand cards):
-- routine tasks + handover, coordination board (follow-up cards), formal instructions, meeting actions,
-- site walk observations, material delivery to the client, domestic vehicle requests.

-- ── Routine tasks ──
create table if not exists public.routine_templates (
  id uuid primary key default gen_random_uuid(),
  code text unique,
  title text not null,
  area text not null default 'genel',            -- satinalma (procurement) | ambar (warehouse) | lojistik (logistics) | kalite (quality) | genel (general)
  freq text not null default 'daily',            -- instant | daily | weekly | biweekly | monthly | yearly
  slot text,                                     -- sabah (morning) | gun (day) | aksam (evening) | gece (night)
  weekday int,                                   -- for weekly: 1=Mon … 7=Sun
  owner_id uuid references public.profiles(id) on delete set null,
  owner_role text,
  procedure text,                                -- how the work is done
  control_text text,                             -- check: what to look at, when it counts as "done"
  link text,                                     -- related screen
  auto_note text,                                -- how much of this routine the system takes on
  active boolean not null default true,
  sort int not null default 100,
  created_by uuid default auth.uid(), created_at timestamptz not null default now()
);
create table if not exists public.routine_runs (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.routine_templates(id) on delete cascade,
  period text not null,                          -- 2026-11-24 | 2026-W48 | 2026-B24 | 2026-11 | 2026
  status text not null,                          -- done | skipped | na
  note text,
  done_by uuid default auth.uid(), done_at timestamptz not null default now(),
  unique (template_id, period)
);
create table if not exists public.delegations (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references public.profiles(id) on delete cascade,
  to_user uuid not null references public.profiles(id) on delete cascade,
  start_date date not null, end_date date not null,
  reason text not null default 'izin',
  handover_note text,
  status text not null default 'active',         -- active | done | cancelled
  created_by uuid default auth.uid(), created_at timestamptz not null default now(),
  check (end_date >= start_date)
);

-- ── Coordination board ──
create table if not exists public.coord_items (
  id uuid primary key default gen_random_uuid(),
  number text unique,
  project_id uuid references public.projects(id),
  title text not null,
  description text,
  ref_no text,                                   -- MR / RFQ / PO / SO number (free text)
  mr_id uuid references public.mr(id) on delete set null,
  rfq_id uuid references public.rfq(id) on delete set null,
  po_id uuid references public.po(id) on delete set null,
  status text not null default 'todo',
  waiting_on text,                               -- whose reply is awaited (unit / party)
  hold_reason text,
  priority text not null default 'normal',       -- highest | high | normal | low
  urgent boolean not null default false,
  originator uuid default auth.uid() references public.profiles(id) on delete set null,
  assignee uuid references public.profiles(id) on delete set null,
  initial_due date,                              -- only the creator changes it
  revised_due date,                              -- the assignee can change it
  meetings text[] not null default '{}',         -- meeting dates where it was discussed
  nudges int not null default 0,
  last_update_at timestamptz not null default now(),
  closed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists coord_items_status on public.coord_items(status);
create table if not exists public.coord_notes (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.coord_items(id) on delete cascade,
  kind text not null default 'note',             -- note | nudge | status | due
  body text not null,
  created_by uuid default auth.uid(), created_at timestamptz not null default now()
);

-- ── Site / quality logs ──
create table if not exists public.authority_notices (
  id uuid primary key default gen_random_uuid(), project_id uuid references public.projects(id), number text not null unique,
  issuer text not null default 'client', notice_no text, issued_date date not null default current_date, due_date date,
  discipline text, location text, title text not null, description text, vendor_id uuid references public.vendors(id),
  response text, closed_date date, status text not null default 'open', created_at timestamptz not null default now()
);
create table if not exists public.meeting_actions (
  id uuid primary key default gen_random_uuid(), project_id uuid references public.projects(id), number text not null unique,
  meeting_ref text, meeting_date date, item_no text, title text not null, description text, discipline text,
  owner text, due_date date, closed_date date, status text not null default 'open', created_at timestamptz not null default now()
);
create table if not exists public.walkdowns (
  id uuid primary key default gen_random_uuid(), project_id uuid references public.projects(id), number text not null unique,
  walk_date date not null default current_date, zone text not null, category text, observation text not null, recommendation text,
  vendor_id uuid references public.vendors(id), owner text, due_date date, closure_note text, closed_date date,
  status text not null default 'open', created_at timestamptz not null default now()
);
create table if not exists public.handovers (
  id uuid primary key default gen_random_uuid(), project_id uuid references public.projects(id), number text not null unique,
  package text not null, discipline text, location text, planned_date date, handover_date date, client_rep text,
  qty_note text, open_points text, act_signed date, status text not null default 'planned', created_at timestamptz not null default now()
);
create table if not exists public.truck_orders (
  id uuid primary key default gen_random_uuid(), project_id uuid references public.projects(id), number text not null unique,
  origin text not null, destination text not null, requested_at timestamptz not null, carrier_id uuid references public.vendors(id), own_vehicle boolean not null default false,
  vehicle_type text, gate text, plate text, driver_name text, driver_phone text, cargo text, ref_doc text,
  arrived_at timestamptz, unloaded_at timestamptz, invoice_no text, notes text, status text not null default 'to_order', created_at timestamptz not null default now()
);

do $$ declare t text; begin
  foreach t in array array['routine_templates','routine_runs','delegations','coord_items','coord_notes','authority_notices','meeting_actions','walkdowns','handovers','truck_orders'] loop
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
