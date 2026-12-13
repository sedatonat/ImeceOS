-- M8 · DCC (Document Control Centre) · Aconex + Trimble Viewpoint For Projects model.
-- Multi-company common data environment (CDE): each company has its own document register and mailbox;
-- another company sees a document only once it has been sent to it by transmittal.
--
--  Company (dc_orgs) ─┬─ members (dc_org_members)        A user not linked to any company is in the "home company" (is_home).
--                     └─ project participation (dc_project_orgs)
--  Document (dc_documents) ── revision (dc_revisions) ── share (dc_shares: which rev went to which company)
--  Mail (dc_mail) ── recipient (dc_mail_recipients) ── document (dc_mail_docs, transmittal) ── link (dc_mail_links)
--  Review (dc_reviews) ── step (dc_review_steps) ── task (dc_review_tasks) ── comment (dc_review_comments, CRS)
--  Vendor documents: vdr_items extended (PO-linked VDRL).
--  Distribution matrix (dc_dist_rules), workflow template (dc_wf_templates), number counters (dc_counters).

-- ───────────── Companies ─────────────
create table if not exists public.dc_orgs (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,                         -- used in numbers: ANA-RFI-000012
  name text not null,
  kind text not null default 'other' check (kind in ('home', 'client', 'consultant', 'contractor', 'subcontractor', 'vendor', 'authority', 'other')),
  vendor_id uuid,                                    -- vendors.id (no FK: so the company is not lost when demo data is deleted)
  email_domain text,                                 -- users registering with @company.com are suggested
  is_home boolean not null default false,            -- the company that set up the system (only one)
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists dc_orgs_one_home on public.dc_orgs ((true)) where is_home;

create table if not exists public.dc_org_members (
  org_id uuid not null references public.dc_orgs(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('member', 'controller', 'admin')),  -- controller: document controller
  created_at timestamptz not null default now(),
  primary key (org_id, user_id),
  unique (user_id)                                   -- a user belongs to one company
);

create table if not exists public.dc_project_orgs (
  project_id uuid not null references public.projects(id) on delete cascade,
  org_id uuid not null references public.dc_orgs(id) on delete cascade,
  role text,                                         -- e.g. Client, Consultant, Mechanical subcontractor
  primary key (project_id, org_id)
);

-- ───────────── Helper functions (inside RLS; they bypass RLS so there is no recursion) ─────────────
create or replace function public.dc_ensure_home() returns uuid
language plpgsql security definer set search_path = public as $$
declare h uuid;
begin
  select id into h from dc_orgs where is_home limit 1;
  if h is null then
    insert into dc_orgs (code, name, kind, is_home) values ('ANA', 'Ana firma', 'home', true)
    on conflict (code) do update set is_home = true returning id into h;
  end if;
  return h;
end $$;

create or replace function public.dc_my_orgs() returns setof uuid
language sql stable security definer set search_path = public as $$
  select org_id from dc_org_members where user_id = auth.uid()
  union all
  select id from dc_orgs where is_home and not exists (select 1 from dc_org_members where user_id = auth.uid());
$$;
create or replace function public.dc_my_org() returns uuid
language sql stable security definer set search_path = public as $$ select public.dc_my_orgs() limit 1; $$;
create or replace function public.dc_is_home() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from dc_orgs where is_home and id in (select public.dc_my_orgs()));
$$;

-- ───────────── Counters: sequence number per company + project + type ─────────────
create table if not exists public.dc_counters (
  project_id uuid not null references public.projects(id) on delete cascade,
  org_id uuid not null references public.dc_orgs(id) on delete cascade,
  code text not null,                                -- RFI, TRN, WF, DOC-STR-DWG …
  last int not null default 0,
  primary key (project_id, org_id, code)
);
create or replace function public.dc_next(p_project uuid, p_org uuid, p_code text) returns int
language sql volatile security definer set search_path = public as $$
  insert into dc_counters (project_id, org_id, code, last) values (p_project, p_org, p_code, 1)
  on conflict (project_id, org_id, code) do update set last = dc_counters.last + 1
  returning last;
$$;

-- ───────────── Document register ─────────────
create table if not exists public.dc_documents (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  owner_org_id uuid not null references public.dc_orgs(id),
  number text not null,                              -- 10001-STR-DWG-0301
  title text not null,
  discipline text,                                   -- CIV STR ARC MEC PIP ELE INS HVAC GEN
  doc_type text,                                     -- DWG SPC CAL MS ITP RPT LST DS VDR MAN COR
  wps_code text,
  area text,                                         -- block / zone / system
  po_id uuid references public.po(id) on delete set null,
  confidential boolean not null default false,
  current_rev_id uuid,
  status text not null default 'active' check (status in ('active', 'void')),
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, owner_org_id, number)
);
create index if not exists dc_documents_project on public.dc_documents(project_id, discipline, doc_type);

create table if not exists public.dc_revisions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.dc_documents(id) on delete cascade,
  rev text not null,                                 -- 00, 01, A, B …
  version int not null default 1,                    -- corrected copy of the same revision (Aconex "version")
  purpose text,                                      -- IFR IFA IFC IFI IFT AB
  state text not null default 'current' check (state in ('wip', 'current', 'superseded', 'void')),
  review_code text check (review_code in ('A', 'B', 'C', 'D')),
  review_status text not null default 'none' check (review_status in ('none', 'in_review', 'reviewed')),
  revision_date date not null default current_date,
  file_name text,
  storage_path text,
  size_bytes bigint,
  mime text,
  description text,                                  -- revision note
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (document_id, rev, version)
);
create index if not exists dc_revisions_doc on public.dc_revisions(document_id, created_at desc);
alter table public.dc_documents drop constraint if exists dc_documents_current_rev_fk;
alter table public.dc_documents add constraint dc_documents_current_rev_fk foreign key (current_rev_id) references public.dc_revisions(id) on delete set null;

-- A new current revision marks the old one "superseded" and updates the document's current revision.
create or replace function public.dc_rev_after_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.state = 'current' then
    update dc_revisions set state = 'superseded' where document_id = new.document_id and id <> new.id and state = 'current';
    update dc_documents set current_rev_id = new.id, updated_at = now() where id = new.document_id;
  end if;
  return new;
end $$;
drop trigger if exists dc_rev_after_insert on public.dc_revisions;
create trigger dc_rev_after_insert after insert on public.dc_revisions for each row execute function public.dc_rev_after_insert();

-- Revisions sent to another company: this is the receiving company's register.
create table if not exists public.dc_shares (
  revision_id uuid not null references public.dc_revisions(id) on delete cascade,
  org_id uuid not null references public.dc_orgs(id) on delete cascade,
  document_id uuid not null references public.dc_documents(id) on delete cascade,
  mail_id uuid,                                      -- transmittal (FK below)
  shared_at timestamptz not null default now(),
  primary key (revision_id, org_id)
);
create index if not exists dc_shares_org on public.dc_shares(org_id, document_id);

-- ───────────── Mail ─────────────
create table if not exists public.dc_mail (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  number text not null unique,                       -- ANA-RFI-000012
  mail_type text not null,                           -- TRN RFI TQ LET SI NOT MOM VOR SUB GEN (lib/dcc.ts)
  subject text not null,
  body text,
  from_user uuid references public.profiles(id) on delete set null,
  from_org uuid not null references public.dc_orgs(id),
  thread_id uuid,                                    -- first letter of the chain
  parent_id uuid references public.dc_mail(id) on delete set null,
  status text not null default 'sent' check (status in ('draft', 'sent')),
  response_type text check (response_type in ('reply', 'action', 'approval', 'info')),
  due_date date,
  purpose text,                                      -- transmittal purpose: IFR IFA IFC IFI IFT
  confidential boolean not null default false,
  broadcast boolean not null default false,          -- announcement: to all companies on the project
  pinned_until date,                                 -- announcement stays on top of the board until this date
  attributes jsonb not null default '{}'::jsonb,     -- discipline, wps_code, cost_code, area
  is_response boolean not null default false,        -- counts as a reply to the parent letter (closes the process)
  sent_at timestamptz,
  closed_at timestamptz,
  closed_by uuid references public.profiles(id) on delete set null,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists dc_mail_thread on public.dc_mail(thread_id, created_at);
create index if not exists dc_mail_project on public.dc_mail(project_id, mail_type, sent_at desc);
create or replace function public.dc_mail_before_insert() returns trigger language plpgsql as $$
begin
  if new.thread_id is null then new.thread_id := coalesce((select thread_id from public.dc_mail where id = new.parent_id), new.id); end if;
  if new.status = 'sent' and new.sent_at is null then new.sent_at := now(); end if;
  return new;
end $$;
drop trigger if exists dc_mail_before_insert on public.dc_mail;
create trigger dc_mail_before_insert before insert on public.dc_mail for each row execute function public.dc_mail_before_insert();
alter table public.dc_shares drop constraint if exists dc_shares_mail_fk;
alter table public.dc_shares add constraint dc_shares_mail_fk foreign key (mail_id) references public.dc_mail(id) on delete set null;

create table if not exists public.dc_mail_recipients (
  id uuid primary key default gen_random_uuid(),
  mail_id uuid not null references public.dc_mail(id) on delete cascade,
  kind text not null default 'to' check (kind in ('to', 'cc', 'bcc')),
  user_id uuid references public.profiles(id) on delete cascade,
  org_id uuid not null references public.dc_orgs(id),
  read_at timestamptz,
  responded_at timestamptz,
  response_mail_id uuid references public.dc_mail(id) on delete set null,
  unique (mail_id, user_id)
);
create index if not exists dc_mail_rcp_user on public.dc_mail_recipients(user_id, read_at);
create index if not exists dc_mail_rcp_org on public.dc_mail_recipients(org_id);

create table if not exists public.dc_mail_docs (
  mail_id uuid not null references public.dc_mail(id) on delete cascade,
  revision_id uuid not null references public.dc_revisions(id) on delete cascade,
  document_id uuid not null references public.dc_documents(id) on delete cascade,
  sort int not null default 0,
  primary key (mail_id, revision_id)
);
create index if not exists dc_mail_docs_rev on public.dc_mail_docs(revision_id);

create table if not exists public.dc_mail_links (
  mail_id uuid not null references public.dc_mail(id) on delete cascade,
  link_type text not null check (link_type in ('po', 'ncr', 'task', 'wps', 'meeting', 'mail', 'document', 'review', 'vdr')),
  ref text not null,
  label text,
  created_at timestamptz not null default now(),
  primary key (mail_id, link_type, ref)
);

-- ───────────── Distribution matrix: discipline × type → company / person (suggests transmittal recipients) ─────────────
create table if not exists public.dc_dist_rules (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  discipline text,                                   -- empty = all disciplines
  doc_type text,                                     -- empty = all types
  org_id uuid not null references public.dc_orgs(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,  -- empty = the company's document controllers
  action text not null default 'info' check (action in ('action', 'info')),  -- action → To, info → Cc
  created_at timestamptz not null default now()
);

-- ───────────── Review workflow ─────────────
create table if not exists public.dc_wf_templates (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete cascade,   -- empty = all projects
  name text not null,
  steps jsonb not null,                              -- [{name, mode:'all'|'any', days, reviewers:[{kind:'user'|'team'|'org', ref, label}]}]
  created_at timestamptz not null default now()
);

create table if not exists public.dc_reviews (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  number text not null unique,                       -- ANA-WF-000003
  title text not null,
  template_id uuid references public.dc_wf_templates(id) on delete set null,
  initiator uuid references public.profiles(id) on delete set null,
  initiator_org uuid not null references public.dc_orgs(id),
  status text not null default 'active' check (status in ('active', 'completed', 'terminated')),
  outcome text check (outcome in ('A', 'B', 'C', 'D')),
  due_date date,
  return_to_org uuid references public.dc_orgs(id),  -- when finished the result returns to this company by transmittal (vendor)
  vdr_item_id uuid,
  notes text,
  started_at timestamptz not null default now(),
  completed_at timestamptz
);
create table if not exists public.dc_review_docs (
  review_id uuid not null references public.dc_reviews(id) on delete cascade,
  revision_id uuid not null references public.dc_revisions(id) on delete cascade,
  outcome text check (outcome in ('A', 'B', 'C', 'D')),
  primary key (review_id, revision_id)
);
create table if not exists public.dc_review_steps (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.dc_reviews(id) on delete cascade,
  seq int not null,
  name text not null,
  mode text not null default 'all' check (mode in ('all', 'any')),   -- all: everyone decides · any: the first decision is enough
  days int not null default 5,
  reviewers jsonb not null default '[]'::jsonb,      -- selector values: ["u:<id>", "t:<team>", "o:<company>"]; expanded to people when the step starts
  due_date date,
  status text not null default 'pending' check (status in ('pending', 'active', 'done', 'skipped')),
  started_at timestamptz,
  completed_at timestamptz,
  unique (review_id, seq)
);
create table if not exists public.dc_review_tasks (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.dc_reviews(id) on delete cascade,
  step_id uuid not null references public.dc_review_steps(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  via text,                                          -- team / company name (assignment source)
  status text not null default 'pending' check (status in ('pending', 'done', 'reassigned', 'skipped')),
  decision text check (decision in ('A', 'B', 'C', 'D')),
  doc_decisions jsonb,                               -- different code per document: {revision_id: 'B'}
  comment text,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.dc_review_tasks add column if not exists doc_decisions jsonb;
alter table public.dc_review_steps add column if not exists reviewers jsonb not null default '[]'::jsonb;
create index if not exists dc_review_tasks_user on public.dc_review_tasks(user_id, status);
create table if not exists public.dc_review_comments (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.dc_reviews(id) on delete cascade,
  revision_id uuid references public.dc_revisions(id) on delete cascade,
  task_id uuid references public.dc_review_tasks(id) on delete set null,
  ref text,                                          -- page / sheet / clause
  comment text not null,
  severity text not null default 'minor' check (severity in ('major', 'minor', 'info')),
  response text,
  response_by uuid references public.profiles(id) on delete set null,
  response_at timestamptz,
  status text not null default 'open' check (status in ('open', 'responded', 'closed')),
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ───────────── Vendor documents (VDRL): existing vdr_items is extended ─────────────
alter table public.vdr_items
  add column if not exists project_id uuid references public.projects(id) on delete cascade,
  add column if not exists vendor_org_id uuid references public.dc_orgs(id) on delete set null,
  add column if not exists document_id uuid references public.dc_documents(id) on delete set null,
  add column if not exists last_revision_id uuid references public.dc_revisions(id) on delete set null,
  add column if not exists review_id uuid references public.dc_reviews(id) on delete set null,
  add column if not exists discipline text,
  add column if not exists doc_type text,
  add column if not exists required_for text not null default 'IFA',     -- IFA for approval · IFI for information
  add column if not exists review_days int not null default 10,
  add column if not exists submissions int not null default 0,
  add column if not exists returned_date date,
  add column if not exists created_at timestamptz not null default now();
alter table public.dc_reviews drop constraint if exists dc_reviews_vdr_fk;
alter table public.dc_reviews add constraint dc_reviews_vdr_fk foreign key (vdr_item_id) references public.vdr_items(id) on delete set null;

-- ───────────── Visibility functions ─────────────
-- Note: SELECT policies are evaluated with the row's own columns (INSERT … RETURNING cannot see the new row from inside a function).
-- Functions only look at other tables written earlier (share, recipient, task).
create or replace function public.dc_doc_shared_to_me(p_doc uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from dc_shares s where s.document_id = p_doc and s.org_id in (select public.dc_my_orgs()));
$$;
create or replace function public.dc_can_see_doc(p_doc uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or public.dc_doc_shared_to_me(p_doc)
    or exists (select 1 from dc_documents d where d.id = p_doc and d.owner_org_id in (select public.dc_my_orgs()));
$$;
-- Revision: visible to the owning company, the company that received it by transmittal, or a person reviewing it.
create or replace function public.dc_rev_visible(p_doc uuid, p_rev uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin()
    or exists (select 1 from dc_documents d where d.id = p_doc and d.owner_org_id in (select public.dc_my_orgs()))
    or exists (select 1 from dc_shares s where s.revision_id = p_rev and s.org_id in (select public.dc_my_orgs()))
    or exists (select 1 from dc_review_docs rd join dc_review_tasks t on t.review_id = rd.review_id where rd.revision_id = p_rev and t.user_id = auth.uid());
$$;
create or replace function public.dc_can_see_rev(p_rev uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from dc_revisions r where r.id = p_rev and public.dc_rev_visible(r.document_id, r.id));
$$;
create or replace function public.dc_mail_rcp_me(p_mail uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from dc_mail_recipients r where r.mail_id = p_mail and r.user_id = auth.uid());
$$;
create or replace function public.dc_mail_rcp_myorg(p_mail uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from dc_mail_recipients r where r.mail_id = p_mail and r.org_id in (select public.dc_my_orgs()));
$$;
create or replace function public.dc_review_task_me(p_review uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from dc_review_tasks t where t.review_id = p_review and t.user_id = auth.uid());
$$;
create or replace function public.dc_can_see_mail(p_mail uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from dc_mail m where m.id = p_mail and (
      m.from_user = auth.uid() or m.created_by = auth.uid()
      or (m.status = 'sent' and exists (select 1 from dc_mail_recipients r where r.mail_id = m.id and r.user_id = auth.uid()))
      or (not m.confidential and m.status = 'sent' and (
            m.from_org in (select public.dc_my_orgs())
            or exists (select 1 from dc_mail_recipients r where r.mail_id = m.id and r.org_id in (select public.dc_my_orgs()))))
));
$$;
create or replace function public.dc_is_sender_org(p_mail uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (select 1 from dc_mail m where m.id = p_mail and m.from_org in (select public.dc_my_orgs()));
$$;
create or replace function public.dc_can_see_review(p_review uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from dc_reviews w where w.id = p_review and (
      w.initiator_org in (select public.dc_my_orgs())
      or w.return_to_org in (select public.dc_my_orgs())
      or exists (select 1 from dc_review_tasks t where t.review_id = w.id and t.user_id = auth.uid())));
$$;

-- ───────────── Security (RLS) ─────────────
do $$ declare t text; begin
  foreach t in array array['dc_orgs','dc_org_members','dc_project_orgs','dc_counters','dc_documents','dc_revisions','dc_shares','dc_mail','dc_mail_recipients','dc_mail_docs','dc_mail_links','dc_dist_rules','dc_wf_templates','dc_reviews','dc_review_docs','dc_review_steps','dc_review_tasks','dc_review_comments'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "dc okur" on public.%I', t);
    execute format('drop policy if exists "dc yazar" on public.%I', t);
    execute format('drop policy if exists "dc günceller" on public.%I', t);
    execute format('drop policy if exists "dc siler" on public.%I', t);
  end loop;
end $$;

-- Settings tables: everyone reads; home company users and admins write.
do $$ declare t text; begin
  foreach t in array array['dc_orgs','dc_org_members','dc_project_orgs','dc_dist_rules','dc_wf_templates'] loop
    execute format('create policy "dc okur" on public.%I for select using (public.is_active())', t);
    execute format('create policy "dc yazar" on public.%I for insert with check (public.is_active() and public.dc_is_home())', t);
    execute format('create policy "dc günceller" on public.%I for update using (public.is_active() and public.dc_is_home()) with check (public.is_active() and public.dc_is_home())', t);
    execute format('create policy "dc siler" on public.%I for delete using (public.is_active() and public.dc_is_home())', t);
  end loop;
end $$;
create policy "dc okur" on public.dc_counters for select using (public.is_active());

-- Document: visible to the owning company and companies that received it by transmittal; only the owner changes it.
create policy "dc okur" on public.dc_documents for select using (public.is_active() and (public.is_admin() or owner_org_id in (select public.dc_my_orgs()) or public.dc_doc_shared_to_me(id)));
create policy "dc yazar" on public.dc_documents for insert with check (public.is_active() and (public.is_admin() or owner_org_id in (select public.dc_my_orgs())));
create policy "dc günceller" on public.dc_documents for update using (public.is_active() and (public.is_admin() or owner_org_id in (select public.dc_my_orgs())));
create policy "dc siler" on public.dc_documents for delete using (public.is_admin());

create policy "dc okur" on public.dc_revisions for select using (public.is_active() and public.dc_rev_visible(document_id, id));
create policy "dc yazar" on public.dc_revisions for insert with check (public.is_active() and exists (select 1 from public.dc_documents d where d.id = document_id and (public.is_admin() or d.owner_org_id in (select public.dc_my_orgs()))));
create policy "dc günceller" on public.dc_revisions for update using (public.is_active() and public.dc_rev_visible(document_id, id));
create policy "dc siler" on public.dc_revisions for delete using (public.is_admin());

create policy "dc okur" on public.dc_shares for select using (public.is_active() and (public.is_admin() or org_id in (select public.dc_my_orgs()) or public.dc_can_see_doc(document_id)));
create policy "dc yazar" on public.dc_shares for insert with check (public.is_active() and public.dc_can_see_rev(revision_id));

-- Mail: visible to sender, recipient and (if not confidential) company users on both sides.
create policy "dc okur" on public.dc_mail for select using (public.is_active() and (
  public.is_admin() or from_user = auth.uid() or created_by = auth.uid()
  or (status = 'sent' and public.dc_mail_rcp_me(id))
  or (not confidential and status = 'sent' and (from_org in (select public.dc_my_orgs()) or public.dc_mail_rcp_myorg(id)))));
create policy "dc yazar" on public.dc_mail for insert with check (public.is_active() and (public.is_admin() or from_org in (select public.dc_my_orgs())));
create policy "dc günceller" on public.dc_mail for update using (public.is_active() and (from_user = auth.uid() or created_by = auth.uid() or public.dc_is_sender_org(id)));
create policy "dc siler" on public.dc_mail for delete using (public.is_active() and status = 'draft' and (created_by = auth.uid() or public.is_admin()));

create policy "dc okur" on public.dc_mail_recipients for select using (public.is_active() and public.dc_can_see_mail(mail_id));
create policy "dc yazar" on public.dc_mail_recipients for insert with check (public.is_active() and public.dc_is_sender_org(mail_id));
create policy "dc günceller" on public.dc_mail_recipients for update using (public.is_active() and (user_id = auth.uid() or org_id in (select public.dc_my_orgs()) or public.dc_is_sender_org(mail_id)));
create policy "dc siler" on public.dc_mail_recipients for delete using (public.is_active() and public.dc_is_sender_org(mail_id));

do $$ declare t text; begin
  foreach t in array array['dc_mail_docs','dc_mail_links'] loop
    execute format('create policy "dc okur" on public.%I for select using (public.is_active() and public.dc_can_see_mail(mail_id))', t);
    execute format('create policy "dc yazar" on public.%I for insert with check (public.is_active() and public.dc_can_see_mail(mail_id))', t);
    execute format('create policy "dc siler" on public.%I for delete using (public.is_active() and public.dc_is_sender_org(mail_id))', t);
  end loop;
end $$;

-- Review: visible to the initiating company, the company receiving the result and task owners.
create policy "dc okur" on public.dc_reviews for select using (public.is_active() and (public.is_admin() or initiator_org in (select public.dc_my_orgs()) or return_to_org in (select public.dc_my_orgs()) or public.dc_review_task_me(id)));
create policy "dc yazar" on public.dc_reviews for insert with check (public.is_active() and (public.is_admin() or initiator_org in (select public.dc_my_orgs())));
create policy "dc günceller" on public.dc_reviews for update using (public.is_active() and public.dc_can_see_review(id));
do $$ declare t text; begin
  foreach t in array array['dc_review_docs','dc_review_steps','dc_review_tasks','dc_review_comments'] loop
    execute format('create policy "dc okur" on public.%I for select using (public.is_active() and public.dc_can_see_review(review_id))', t);
    execute format('create policy "dc yazar" on public.%I for insert with check (public.is_active() and public.dc_can_see_review(review_id))', t);
    execute format('create policy "dc günceller" on public.%I for update using (public.is_active() and public.dc_can_see_review(review_id))', t);
    execute format('create policy "dc siler" on public.%I for delete using (public.is_active() and public.dc_can_see_review(review_id))', t);
  end loop;
end $$;

-- ───────────── Notification rules ─────────────
insert into public.notify_rules (event, label, recipients, timing, email, push, digest, sort) values
  ('dc_mail', 'DCC · size yazı geldi', 'To / Cc alıcıları', 'Hemen', true, true, false, 20),
  ('dc_response', 'DCC · yazınıza cevap geldi', 'Gönderen', 'Hemen', true, false, false, 21),
  ('dc_due', 'DCC · cevap süresi yaklaşıyor / geçti', 'Cevap beklenen alıcılar, gönderen', '2 gün kala ve her gün', true, true, true, 22),
  ('dc_transmittal', 'DCC · transmittal ile doküman geldi', 'Alıcı firmanın kullanıcıları', 'Hemen', true, false, true, 23),
  ('dc_review', 'DCC · size inceleme görevi atandı', 'Adımdaki inceleyiciler', 'Hemen', true, true, false, 24),
  ('dc_review_done', 'DCC · inceleme tamamlandı', 'Başlatan, tedarikçi', 'Hemen', true, false, false, 25),
  ('dc_notice', 'DCC · duyuru', 'Projedeki herkes', 'Hemen', false, true, true, 26)
on conflict (event) do nothing;

-- ───────────── Transfer from the old register ─────────────
-- documents_register rows (each revision a separate row) → document + revision. Re-runnable.
create or replace function public.dc_import_legacy() returns int
language plpgsql security definer set search_path = public as $$
declare h uuid := public.dc_ensure_home(); r record; d uuid; n int := 0;
begin
  for r in select * from documents_register where project_id is not null order by project_id, number, rev, created_at loop
    insert into dc_documents (project_id, owner_org_id, number, title, discipline, doc_type, created_at)
      values (r.project_id, h, r.number, r.title, r.discipline, r.doc_type, r.created_at)
      on conflict (project_id, owner_org_id, number) do update set title = excluded.title
      returning id into d;
    if not exists (select 1 from dc_revisions where document_id = d and rev = r.rev) then
      insert into dc_revisions (document_id, rev, purpose, state, review_code, review_status, revision_date, description, created_at)
        values (d, r.rev, case when r.status = 'SUP' then null else r.status end, case when r.status = 'SUP' then 'superseded' else 'current' end,
                r.review_code, case when r.review_code is null then 'none' else 'reviewed' end, coalesce(r.issued_date, r.created_at::date),
                nullif(concat_ws(' · ', case when r.transmittal_no is not null then 'Eski transmittal: ' || r.transmittal_no end, case when r.originator is not null then 'Hazırlayan: ' || r.originator end, r.notes), ''), r.created_at);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
select public.dc_import_legacy();
