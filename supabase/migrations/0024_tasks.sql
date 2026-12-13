-- M10 · Task Management (Jira logic) · T-01…T-08 · details: claude/task-management-jira.md
--
--  Space (area: project × department, IST01-PRC; PRC at head office)  ── members (role)
--   └─ Work item (tm_items: key IST01-PRC-142)
--        ├─ type (tm_work_types) → workflow (tm_workflows → tm_transitions: condition / validator / post-function / screen / approval)
--        ├─ subtask (parent_id) · checklist · co-assignees · watchers
--        ├─ link (blocks / relates / duplicates) · ERP record (WPS, CC, ITM, MR, RFQ, PO, SHP, TRP, NCR, MTG …)
--        ├─ approval steps (tm_approvals) · comment · immutable history (tm_history)
--        └─ recurrence rule (tm_recurrences) → new task when due (cron)
--  Meeting (tm_meetings) → actions are tasks of type ACT.
-- Old tables (coord_items, routine_templates, meeting_actions) are not dropped; their data is moved here (T-08).
-- Re-runnable.

-- ───────────── Statuses ─────────────
create table if not exists public.tm_statuses (
  code text primary key,                                   -- TODO, IN_PROGRESS …
  name text not null,                                      -- shown on screen (TR)
  name_en text not null,
  category text not null check (category in ('TODO', 'IN_PROGRESS', 'DONE')),
  color text,
  sort int not null default 0
);
insert into public.tm_statuses (code, name, name_en, category, color, sort) values
  ('BACKLOG', 'Backlog', 'Backlog', 'TODO', 'muted', 0),
  ('TODO', 'Yapılacak', 'To Do', 'TODO', 'muted', 10),
  ('IN_PROGRESS', 'Devam ediyor', 'In Progress', 'IN_PROGRESS', 'accent', 20),
  ('ON_HOLD', 'Beklemede', 'On Hold', 'IN_PROGRESS', 'warn', 30),
  ('WAITING', 'Cevap bekleniyor', 'Waiting', 'IN_PROGRESS', 'warn', 35),
  ('IN_REVIEW', 'Onayda', 'In Review', 'IN_PROGRESS', 'gold', 40),
  ('DONE', 'Tamamlandı', 'Done', 'DONE', 'ok', 50),
  ('CANCELLED', 'İptal', 'Cancelled', 'DONE', 'muted', 60)
on conflict (code) do update set name = excluded.name, name_en = excluded.name_en, category = excluded.category, color = excluded.color, sort = excluded.sort;

-- ───────────── Workflows and transitions ─────────────
create table if not exists public.tm_workflows (
  code text primary key,
  name text not null,
  version int not null default 1,
  statuses text[] not null,                                -- statuses used in this workflow (column order)
  initial text not null references public.tm_statuses(code),
  note text
);
create table if not exists public.tm_transitions (
  id text primary key,                                     -- STD-START
  workflow_code text not null references public.tm_workflows(code) on delete cascade,
  from_status text references public.tm_statuses(code),   -- empty = from any status (global transition)
  to_status text not null references public.tm_statuses(code),
  name text not null,
  conditions jsonb not null default '[]',                  -- ["assignee_or_lead", "subtasks_done" …]
  validators jsonb not null default '[]',                  -- ["comment_required", "wps_cc", "checklist_done", "subtasks_done"]
  post jsonb not null default '[]',                        -- ["set_start", "resolution_done", "start_approvals", "clear_resolution", "notify_lead"]
  screen text,                                             -- hold | reject | resolve (form opened on transition)
  approval jsonb,                                          -- [{"label":"Chief","rule":"lead"}, {"label":"Manager","rule":"space_admin"}]
  sort int not null default 0
);

insert into public.tm_workflows (code, name, statuses, initial, note) values
  ('STANDARD', 'Standart', array['TODO','IN_PROGRESS','ON_HOLD','IN_REVIEW','DONE'], 'TODO', 'Proje ekibi ve merkez alanları. In Review onay adımlarını başlatır.'),
  ('SIMPLE', 'Basit', array['TODO','IN_PROGRESS','DONE'], 'TODO', 'Toplantı aksiyonu, tekrar eden görev, saha notu.'),
  ('REQUEST', 'Talep', array['TODO','IN_PROGRESS','WAITING','DONE'], 'TODO', 'Başka birimden gelen iş talebi.'),
  ('APPROVAL', 'Onay', array['TODO','IN_REVIEW','DONE','CANCELLED'], 'TODO', 'Yalnız onay için açılan iş (belge, ödeme, izin).')
on conflict (code) do update set name = excluded.name, statuses = excluded.statuses, initial = excluded.initial, note = excluded.note;

insert into public.tm_transitions (id, workflow_code, from_status, to_status, name, conditions, validators, post, screen, approval, sort) values
  ('STD-START',   'STANDARD', 'TODO',        'IN_PROGRESS', 'Başlat',        '["assignee_or_lead"]', '[]', '["set_start"]', null, null, 10),
  ('STD-HOLD',    'STANDARD', 'IN_PROGRESS', 'ON_HOLD',     'Beklet',        '["assignee_or_lead"]', '["comment_required"]', '["notify_lead"]', 'hold', null, 20),
  ('STD-HOLD2',   'STANDARD', 'TODO',        'ON_HOLD',     'Beklet',        '["assignee_or_lead"]', '["comment_required"]', '["notify_lead"]', 'hold', null, 21),
  ('STD-RESUME',  'STANDARD', 'ON_HOLD',     'IN_PROGRESS', 'Devam et',      '["assignee_or_lead"]', '[]', '[]', null, null, 30),
  ('STD-REVIEW',  'STANDARD', 'IN_PROGRESS', 'IN_REVIEW',   'Onaya gönder',  '["assignee_or_lead"]', '["subtasks_done","checklist_done"]', '["start_approvals"]', null,
     '[{"label":"Ekip lideri","rule":"lead"},{"label":"Alan yöneticisi","rule":"space_admin"}]', 40),
  ('STD-APPROVE', 'STANDARD', 'IN_REVIEW',   'DONE',        'Onayla',        '["current_approver"]', '[]', '["resolution_done"]', null, null, 50),
  ('STD-REJECT',  'STANDARD', 'IN_REVIEW',   'TODO',        'Reddet',        '["current_approver"]', '["comment_required"]', '["reset_approvals"]', 'reject', null, 60),
  ('STD-DONE',    'STANDARD', 'IN_PROGRESS', 'DONE',        'Tamamla',       '["assignee_or_lead"]', '["subtasks_done","checklist_done"]', '["resolution_done"]', null, null, 70),
  ('STD-REOPEN',  'STANDARD', 'DONE',        'IN_PROGRESS', 'Yeniden aç',    '["lead"]', '[]', '["clear_resolution"]', null, null, 80),
  ('STD-CANCEL',  'STANDARD', null,          'DONE',        'İptal et',      '["lead"]', '["comment_required"]', '["resolution_cancelled"]', 'reject', null, 90),

  ('SMP-START',   'SIMPLE', 'TODO',        'IN_PROGRESS', 'Başlat',    '["assignee_or_lead"]', '[]', '["set_start"]', null, null, 10),
  ('SMP-DONE',    'SIMPLE', 'IN_PROGRESS', 'DONE',        'Tamamla',   '["assignee_or_lead"]', '["checklist_done"]', '["resolution_done"]', null, null, 20),
  ('SMP-QUICK',   'SIMPLE', 'TODO',        'DONE',        'Yapıldı',   '["assignee_or_lead"]', '["checklist_done"]', '["resolution_done"]', null, null, 30),
  ('SMP-REOPEN',  'SIMPLE', 'DONE',        'TODO',        'Yeniden aç','["lead"]', '[]', '["clear_resolution"]', null, null, 40),
  ('SMP-SKIP',    'SIMPLE', null,          'DONE',        'Yapılmadı', '["assignee_or_lead"]', '["comment_required"]', '["resolution_skipped"]', 'reject', null, 50),

  ('REQ-START',   'REQUEST', 'TODO',        'IN_PROGRESS', 'Üstlen',          '[]', '[]', '["assign_me","set_start"]', null, null, 10),
  ('REQ-WAIT',    'REQUEST', 'IN_PROGRESS', 'WAITING',     'Talep sahibine sor','["assignee_or_lead"]', '["comment_required"]', '["notify_reporter"]', 'hold', null, 20),
  ('REQ-BACK',    'REQUEST', 'WAITING',     'IN_PROGRESS', 'Cevap geldi',     '[]', '[]', '[]', null, null, 30),
  ('REQ-DONE',    'REQUEST', 'IN_PROGRESS', 'DONE',        'Çözüldü',         '["assignee_or_lead"]', '["comment_required"]', '["resolution_done","notify_reporter"]', 'resolve', null, 40),

  ('APR-SUBMIT',  'APPROVAL', 'TODO',      'IN_REVIEW', 'Onaya gönder', '["assignee_or_lead"]', '[]', '["start_approvals"]', null,
     '[{"label":"Ekip lideri","rule":"lead"},{"label":"Alan yöneticisi","rule":"space_admin"}]', 10),
  ('APR-APPROVE', 'APPROVAL', 'IN_REVIEW', 'DONE',      'Onayla',       '["current_approver"]', '[]', '["resolution_done"]', null, null, 20),
  ('APR-REJECT',  'APPROVAL', 'IN_REVIEW', 'TODO',      'Reddet',       '["current_approver"]', '["comment_required"]', '["reset_approvals"]', 'reject', null, 30),
  ('APR-CANCEL',  'APPROVAL', null,        'CANCELLED', 'İptal et',     '["lead"]', '["comment_required"]', '["resolution_cancelled"]', 'reject', null, 40)
on conflict (id) do update set workflow_code = excluded.workflow_code, from_status = excluded.from_status, to_status = excluded.to_status, name = excluded.name,
  conditions = excluded.conditions, validators = excluded.validators, post = excluded.post, screen = excluded.screen, approval = excluded.approval, sort = excluded.sort;

-- ───────────── Work types ─────────────
create table if not exists public.tm_work_types (
  code text primary key,                                   -- TSK, ACT …
  name text not null,
  level int not null default 0,                            -- 2 initiative · 1 epic · 0 standard · -1 subtask
  workflow_code text not null references public.tm_workflows(code),
  icon text,
  sort int not null default 0
);
insert into public.tm_work_types (code, name, level, workflow_code, icon, sort) values
  ('INI', 'Hedef', 2, 'SIMPLE', 'Target', 0),
  ('EPC', 'Ana iş', 1, 'SIMPLE', 'Layers', 5),
  ('TSK', 'Görev', 0, 'STANDARD', 'ListChecks', 10),
  ('ACT', 'Toplantı aksiyonu', 0, 'SIMPLE', 'ListTodo', 20),
  ('REQ', 'Talep', 0, 'REQUEST', 'Inbox', 30),
  ('APR', 'Onay', 0, 'APPROVAL', 'Stamp', 40),
  ('EXP', 'Expediting', 0, 'STANDARD', 'Radar', 50),
  ('WDN', 'Saha notu', 0, 'SIMPLE', 'Footprints', 60),
  ('ISS', 'Risk · engel', 0, 'STANDARD', 'AlertTriangle', 70),
  ('MLS', 'Kilometre taşı', 0, 'SIMPLE', 'Target', 80),
  ('SUB', 'Alt görev', -1, 'SIMPLE', 'ListChecks', 90)
on conflict (code) do update set name = excluded.name, level = excluded.level, workflow_code = excluded.workflow_code, icon = excluded.icon, sort = excluded.sort;

-- ───────────── Spaces ─────────────
create table if not exists public.tm_spaces (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[A-Z0-9]+(-[A-Z0-9]+)*$'),   -- IST01-PRC · PRC
  name text not null,
  category text not null default 'project' check (category in ('central', 'project', 'site', 'personal')),
  project_id uuid references public.projects(id) on delete set null,
  department text,                                          -- PRC, LOG, WH, QC, HSE, DSN, PLN …
  team_code text,                                           -- teams.code (FK added below if the teams table exists)
  lead_id uuid references public.profiles(id) on delete set null,
  wip jsonb not null default '{"IN_PROGRESS": 5}',          -- WIP limit per column
  cycles boolean not null default false,                    -- T-05: period is optional
  seq int not null default 0,
  description text,
  archived_at timestamptz,
  created_by uuid default auth.uid(), created_at timestamptz not null default now()
);
-- link if the teams table (0013) is installed; otherwise the space works without a team
do $$ begin
  if to_regclass('public.teams') is not null and not exists (select 1 from pg_constraint where conname = 'tm_spaces_team_fk') then
    alter table public.tm_spaces add constraint tm_spaces_team_fk foreign key (team_code) references public.teams(code) on update cascade on delete set null;
  end if;
end $$;
create table if not exists public.tm_space_members (
  space_id uuid not null references public.tm_spaces(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'lead', 'member', 'contributor', 'viewer', 'external')),
  primary key (space_id, user_id)
);

-- ───────────── Tasks ─────────────
create table if not exists public.tm_items (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.tm_spaces(id) on delete cascade,
  seq int not null,
  key text not null unique,                                 -- IST01-PRC-142 (T-04)
  type_code text not null references public.tm_work_types(code),
  parent_id uuid references public.tm_items(id) on delete cascade,
  title text not null,
  description text,
  status text not null references public.tm_statuses(code),
  resolution text,                                          -- done | cancelled | skipped | duplicate
  priority text not null default 'normal' check (priority in ('highest', 'high', 'normal', 'low')),
  assignee_id uuid references public.profiles(id) on delete set null,
  reporter_id uuid default auth.uid() references public.profiles(id) on delete set null,
  start_date date,
  due_date date,
  estimate_min int,
  rank double precision not null default extract(epoch from now()),
  confidential boolean not null default false,
  labels text[] not null default '{}',
  recurrence_id uuid,
  meeting_id uuid,
  source text,                                              -- coord | routine | meeting_action | automation …
  source_ref text,                                          -- id of the source record (so migration does not duplicate)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz,
  archived_at timestamptz,
  unique (space_id, seq)
);
create index if not exists tm_items_space on public.tm_items(space_id, status);
create index if not exists tm_items_assignee on public.tm_items(assignee_id) where resolved_at is null;
create index if not exists tm_items_parent on public.tm_items(parent_id);
create unique index if not exists tm_items_source on public.tm_items(source, source_ref) where source_ref is not null;

create table if not exists public.tm_item_assignees (
  item_id uuid not null references public.tm_items(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (item_id, user_id)
);
create table if not exists public.tm_watchers (
  item_id uuid not null references public.tm_items(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (item_id, user_id)
);
create table if not exists public.tm_links (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references public.tm_items(id) on delete cascade,
  to_id uuid not null references public.tm_items(id) on delete cascade,
  link_type text not null check (link_type in ('blocks', 'relates', 'duplicates', 'clones')),  -- from "blocks" to
  created_at timestamptz not null default now(),
  unique (from_id, to_id, link_type),
  check (from_id <> to_id)
);
create table if not exists public.tm_record_links (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.tm_items(id) on delete cascade,
  record_type text not null check (record_type in ('PRJ', 'WPS', 'CC', 'ITM', 'MR', 'RFQ', 'PO', 'SHP', 'TRP', 'NCR', 'MRR', 'VAR', 'MTG', 'DOC', 'ACTV', 'EQ')),
  record_ref text not null,                                 -- 03.02.04 · C-3240 · PO-2026-0418
  unique (item_id, record_type, record_ref)
);
create index if not exists tm_record_links_ref on public.tm_record_links(record_type, record_ref);
create table if not exists public.tm_checklist (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.tm_items(id) on delete cascade,
  text text not null,
  done boolean not null default false,
  assignee_id uuid references public.profiles(id) on delete set null,
  due_date date,
  sort int not null default 0
);
create table if not exists public.tm_comments (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.tm_items(id) on delete cascade,
  author_id uuid default auth.uid() references public.profiles(id) on delete set null,
  body text not null,
  internal boolean not null default false,                  -- not visible to outside parties (External)
  created_at timestamptz not null default now()
);
create table if not exists public.tm_history (
  id bigint generated always as identity primary key,
  item_id uuid not null references public.tm_items(id) on delete cascade,
  actor_id uuid default auth.uid() references public.profiles(id) on delete set null,
  field text not null,
  old_value text,
  new_value text,
  at timestamptz not null default now()
);
create index if not exists tm_history_item on public.tm_history(item_id, at desc);
create table if not exists public.tm_approvals (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.tm_items(id) on delete cascade,
  step int not null,
  label text not null,
  approver_id uuid references public.profiles(id) on delete set null,
  delegated_from uuid references public.profiles(id) on delete set null,   -- delegation (delegations)
  decision text not null default 'pending' check (decision in ('pending', 'approved', 'rejected', 'void')),
  reason text,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists tm_approvals_open on public.tm_approvals(approver_id) where decision = 'pending';

-- ───────────── Recurring tasks ─────────────
create table if not exists public.tm_recurrences (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.tm_spaces(id) on delete cascade,
  title text not null,
  description text,
  type_code text not null default 'TSK' references public.tm_work_types(code),
  assignee_id uuid references public.profiles(id) on delete set null,
  checklist text[] not null default '{}',
  freq text not null default 'daily' check (freq in ('daily', 'weekly', 'biweekly', 'monthly', 'last_workday')),
  weekdays text not null default '123456',                  -- Mon=1 … Sun=7 (daily / weekly)
  at_time text not null default '08:00',
  due_days int not null default 0,                          -- due date this many days after opening
  mode text not null default 'on_schedule' check (mode in ('on_schedule', 'on_complete')),
  active boolean not null default true,
  last_run date,
  source_ref text unique,                                   -- routine_templates.id (migration)
  created_by uuid default auth.uid(), created_at timestamptz not null default now()
);
alter table public.tm_items drop constraint if exists tm_items_recurrence_fk;
alter table public.tm_items add constraint tm_items_recurrence_fk foreign key (recurrence_id) references public.tm_recurrences(id) on delete set null;

-- ───────────── Meetings ─────────────
create table if not exists public.tm_meetings (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.tm_spaces(id) on delete cascade,
  number text not null unique,                              -- MTG-0001
  title text not null,
  meeting_date date not null default current_date,
  attendees text,
  notes text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now()
);
alter table public.tm_items drop constraint if exists tm_items_meeting_fk;
alter table public.tm_items add constraint tm_items_meeting_fk foreign key (meeting_id) references public.tm_meetings(id) on delete set null;

-- ───────────── Saved filters ─────────────
create table if not exists public.tm_filters (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid default auth.uid() references public.profiles(id) on delete cascade,
  name text not null,
  tql text not null,
  shared boolean not null default false,
  created_at timestamptz not null default now()
);

-- ───────────── Key generation ─────────────
-- Increments the space counter and writes the key (IST01-PRC-142). A moved item gets a new key.
create or replace function public.tm_item_key() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text; n int;
begin
  if tg_op = 'INSERT' or new.space_id is distinct from old.space_id then
    update tm_spaces set seq = seq + 1 where id = new.space_id returning key, seq into k, n;
    new.seq := n; new.key := k || '-' || n;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists tm_item_key on public.tm_items;
create trigger tm_item_key before insert or update of space_id on public.tm_items for each row execute function public.tm_item_key();

create or replace function public.tm_touch() returns trigger language plpgsql as $$
begin
  if new.updated_at is not distinct from old.updated_at then new.updated_at := now(); end if;  -- a manually given value is kept (migration / demo)
  return new;
end $$;
drop trigger if exists tm_touch on public.tm_items;
create trigger tm_touch before update on public.tm_items for each row when (old.space_id is not distinct from new.space_id) execute function public.tm_touch();

create or replace function public.tm_next_meeting() returns text
language sql security definer set search_path = public as $$
  select 'MTG-' || lpad((coalesce(max(substring(number from 5)::int), 0) + 1)::text, 4, '0') from tm_meetings where number ~ '^MTG-[0-9]+$';
$$;

-- ───────────── Permissions ─────────────
-- Membership: admins and internal users who are not space members (not External) read all spaces; T-07: External sees only tasks linked to them.
create or replace function public.tm_is_external() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from tm_space_members where user_id = auth.uid() and role = 'external')
     and not exists (select 1 from tm_space_members where user_id = auth.uid() and role <> 'external')
     and not public.is_admin();
$$;
create or replace function public.tm_can_see(i public.tm_items) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_active() and (
    (not public.tm_is_external() and (not i.confidential or public.is_admin()
       or exists (select 1 from tm_space_members m where m.space_id = i.space_id and m.user_id = auth.uid())
       or i.assignee_id = auth.uid() or i.reporter_id = auth.uid()))
    or i.assignee_id = auth.uid()
    or exists (select 1 from tm_item_assignees a where a.item_id = i.id and a.user_id = auth.uid())
  );
$$;
create or replace function public.tm_item_visible(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from tm_items i where i.id = p and public.tm_can_see(i));
$$;

do $$ declare t text; begin
  foreach t in array array['tm_statuses','tm_workflows','tm_transitions','tm_work_types','tm_spaces','tm_space_members','tm_items','tm_item_assignees','tm_watchers','tm_links','tm_record_links','tm_checklist','tm_comments','tm_history','tm_approvals','tm_recurrences','tm_meetings','tm_filters'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists tm_read on public.%I', t);
    execute format('drop policy if exists tm_write on public.%I', t);
  end loop;
  -- Catalogue: everyone reads, only admin writes
  foreach t in array array['tm_statuses','tm_workflows','tm_transitions','tm_work_types'] loop
    execute format('create policy tm_read on public.%I for select to authenticated using (public.is_active())', t);
    execute format('create policy tm_write on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
  -- Spaces and internal records: active internal users (not External)
  foreach t in array array['tm_spaces','tm_space_members','tm_recurrences','tm_meetings'] loop
    execute format('create policy tm_read on public.%I for select to authenticated using (public.is_active())', t);
    execute format('create policy tm_write on public.%I for all to authenticated using (public.is_active() and not public.tm_is_external()) with check (public.is_active() and not public.tm_is_external())', t);
  end loop;
  -- Child records of a task: whoever can see the task reads and writes
  foreach t in array array['tm_item_assignees','tm_watchers','tm_record_links','tm_checklist','tm_comments','tm_history','tm_approvals'] loop
    execute format('create policy tm_read on public.%I for select to authenticated using (public.tm_item_visible(item_id))', t);
    execute format('create policy tm_write on public.%I for all to authenticated using (public.tm_item_visible(item_id)) with check (public.tm_item_visible(item_id))', t);
  end loop;
end $$;
drop policy if exists tm_read on public.tm_items;
drop policy if exists tm_write on public.tm_items;
drop policy if exists tm_insert on public.tm_items;
drop policy if exists tm_update on public.tm_items;
drop policy if exists tm_delete on public.tm_items;
create policy tm_read on public.tm_items for select to authenticated using (public.tm_can_see(tm_items.*));
create policy tm_insert on public.tm_items for insert to authenticated with check (public.is_active() and not public.tm_is_external());
create policy tm_update on public.tm_items for update to authenticated using (public.tm_can_see(tm_items.*)) with check (public.is_active());
create policy tm_delete on public.tm_items for delete to authenticated using (public.is_admin());
drop policy if exists tm_read on public.tm_links;
drop policy if exists tm_write on public.tm_links;
create policy tm_read on public.tm_links for select to authenticated using (public.tm_item_visible(from_id) and public.tm_item_visible(to_id));
create policy tm_write on public.tm_links for all to authenticated using (public.tm_item_visible(from_id)) with check (public.tm_item_visible(from_id));
drop policy if exists tm_read on public.tm_filters;
drop policy if exists tm_write on public.tm_filters;
create policy tm_read on public.tm_filters for select to authenticated using (public.is_active() and (shared or owner_id = auth.uid()));
create policy tm_write on public.tm_filters for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
-- History cannot be changed: insert only
drop policy if exists tm_write on public.tm_history;
drop policy if exists tm_hist_ins on public.tm_history;
create policy tm_hist_ins on public.tm_history for insert to authenticated with check (public.tm_item_visible(item_id));

-- ───────────── Migration (T-08): old records into the new structure ─────────────
-- 1) Spaces: <job no>-PRC for project records, central PRC for those without a project; routine areas into department spaces.
insert into public.tm_spaces (key, name, category, department, description)
values ('PRC', 'Satın alma · Merkez', 'central', 'PRC', 'Merkez satın alma ekibi'),
       ('WH', 'Ambar · Merkez', 'central', 'WH', 'Merkez ambar'),
       ('LOG', 'Lojistik · Merkez', 'central', 'LOG', 'Merkez lojistik'),
       ('QC', 'Kalite · İSG · Merkez', 'central', 'QC', 'Merkez kalite ve İSG'),
       ('SCM', 'SCM · Genel', 'central', 'SCM', 'Tedarik zinciri yönetimi')
on conflict (key) do nothing;

do $$
declare r record; sp uuid; k text;
begin
  if to_regclass('public.coord_items') is not null then
    for r in select distinct c.project_id, p.job_no, p.name from coord_items c join projects p on p.id = c.project_id loop
      k := upper(regexp_replace(r.job_no, '[^A-Za-z0-9]', '', 'g')) || '-PRC';
      insert into tm_spaces (key, name, category, project_id, department) values (k, r.job_no || ' · Satın alma', 'project', r.project_id, 'PRC') on conflict (key) do nothing;
    end loop;
    insert into tm_items (space_id, type_code, title, description, status, resolution, priority, assignee_id, reporter_id, due_date, source, source_ref, created_at, resolved_at, labels)
    select coalesce((select s.id from tm_spaces s join projects p on p.id = s.project_id where s.department = 'PRC' and p.id = c.project_id limit 1), (select id from tm_spaces where key = 'PRC')),
           'TSK', c.title,
           concat_ws(E'\n', c.description, case when c.ref_no is not null then 'Referans: ' || c.ref_no end, case when c.waiting_on is not null then 'Bekleniyor: ' || c.waiting_on end, case when c.hold_reason is not null then 'Bekleme nedeni: ' || c.hold_reason end),
           case c.status when 'done' then 'DONE' when 'hold' then 'ON_HOLD' when 'todo' then 'TODO' when 'approval' then 'IN_REVIEW' else 'IN_PROGRESS' end,
           case when c.status = 'done' then 'done' end,
           c.priority, c.assignee, c.originator, coalesce(c.revised_due, c.initial_due), 'coord', c.id::text, c.created_at, c.closed_at,
           case when c.status not in ('todo','done','hold','approval') then array[c.status] else '{}' end || case when c.urgent then array['acil'] else '{}'::text[] end
    from coord_items c
    where not exists (select 1 from tm_items x where x.source = 'coord' and x.source_ref = c.id::text)   -- so the counter is not advanced needlessly
    on conflict (source, source_ref) where source_ref is not null do nothing;
    insert into tm_record_links (item_id, record_type, record_ref)
    select i.id, x.t, x.r from coord_items c join tm_items i on i.source = 'coord' and i.source_ref = c.id::text
    cross join lateral (values ('MR', (select number from mr where id = c.mr_id)), ('RFQ', (select number from rfq where id = c.rfq_id)), ('PO', (select number from po where id = c.po_id))) x(t, r)
    where x.r is not null on conflict do nothing;
    insert into tm_comments (item_id, author_id, body, created_at)
    select i.id, n.created_by, n.body, n.created_at from coord_notes n join tm_items i on i.source = 'coord' and i.source_ref = n.item_id::text
    where not exists (select 1 from tm_comments x where x.item_id = i.id and x.created_at = n.created_at and x.body = n.body);
  end if;

  if to_regclass('public.routine_templates') is not null then
    insert into tm_recurrences (space_id, title, description, assignee_id, checklist, freq, weekdays, at_time, active, source_ref)
    select (select id from tm_spaces where key = case t.area when 'satinalma' then 'PRC' when 'ambar' then 'WH' when 'lojistik' then 'LOG' when 'kalite' then 'QC' else 'SCM' end),
           t.title, concat_ws(E'\n\n', t.purpose, t.procedure, case when t.control_text is not null then 'Kontrol: ' || t.control_text end, case when t.evidence_text is not null then 'Kanıt: ' || t.evidence_text end),
           t.owner_id,
           coalesce(array(select regexp_replace(trim(x), '^[-•·☐[:space:]]+', '') from unnest(string_to_array(coalesce(t.checklist, ''), E'\n')) x where trim(x) <> ''), '{}'),
           case t.freq when 'weekly' then 'weekly' when 'biweekly' then 'biweekly' when 'monthly' then 'monthly' else 'daily' end,
           coalesce(t.weekdays, case when t.weekday is not null then t.weekday::text else '123456' end),
           coalesce(t.due_time, '08:00'), t.active, t.id::text
    from routine_templates t
    on conflict (source_ref) do nothing;
  end if;

  if to_regclass('public.meeting_actions') is not null then
    insert into tm_items (space_id, type_code, title, description, status, resolution, due_date, source, source_ref, created_at, labels)
    select coalesce((select s.id from tm_spaces s where s.project_id = a.project_id and s.department = 'PRC' limit 1), (select id from tm_spaces where key = 'SCM')),
           'ACT', a.title, concat_ws(E'\n', a.description, case when a.meeting_ref is not null then 'Toplantı: ' || a.meeting_ref || coalesce(' · ' || a.meeting_date, '') end, case when a.owner is not null then 'Sorumlu: ' || a.owner end),
           case when a.status in ('closed', 'done') then 'DONE' else 'TODO' end, case when a.status in ('closed', 'done') then 'done' end,
           a.due_date, 'meeting_action', a.id::text, a.created_at, case when a.discipline is not null then array[a.discipline] else '{}' end
    from meeting_actions a
    where not exists (select 1 from tm_items x where x.source = 'meeting_action' and x.source_ref = a.id::text)
    on conflict (source, source_ref) where source_ref is not null do nothing;
  end if;
end $$;

-- Module record (feedback / roadmap) — skipped if the feedback table (0007) does not exist
do $$ begin
  if to_regclass('public.feedback') is not null then
    execute $q$
      insert into public.feedback (module, title, body, kind, status, release_version, release_note)
      select 'Task Management', 'Jira mantığında görev yönetimi', 'Alan (space), görev anahtarı, iş akışı motoru, pano, liste, onay, tekrar eden görev, toplantı aksiyonları. Eski koordinasyon panosu, rutinler ve toplantı aksiyonları aktarıldı.', 'idea', 'released', 'v0.9',
        'v0.9: /app/tasks · alanlar · pano (sürükle-bırak, geçiş kuralları) · liste ve sorgu (TQL) · görev detayı · onay adımları · tekrar eden görevler · toplantılar'
      where not exists (select 1 from public.feedback where title = 'Jira mantığında görev yönetimi')
    $q$;
  end if;
end $$;
