-- 0027 · Brings DCC into line with the Oracle Aconex structure one-to-one.
-- Source: Aconex Support Central (Mail, Documents, Workflows, Supplier Documents, Project Admin) and
-- the Oracle Construction Intelligence "Aconex - Mails / Documents / Workflows" field dictionaries.
-- Re-runnable. Built on top of 0022_dcc.sql.

-- ───────────── 1. Setup: project lists (Aconex › Setup › Project Settings) ─────────────
-- list_key: reason_for_issue · doc_status · doc_type · discipline · category · print_size · mail_attr1..4 · doc_attr1..4 · label
-- project_id empty = default for all projects.
create table if not exists public.dc_lists (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete cascade,
  list_key text not null,
  code text not null,
  label text not null,
  color text,                                        -- ok · warn · danger · gold · info · muted
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists dc_lists_uq on public.dc_lists (coalesce(project_id, '00000000-0000-0000-0000-000000000000'::uuid), list_key, code);

-- Mail types (Aconex "mail types"): response expectation, duration and type detail fields per type.
create table if not exists public.dc_mail_types (
  code text primary key,                             -- shown in the number: ANA-RFI-000012
  label text not null,
  en text,
  description text,
  response text not null default '',                 -- '' · reply · action · approval · info
  days int not null default 0,
  reply_type text,                                   -- type suggested when replying
  transmittal boolean not null default false,        -- carries documents from the register
  fields jsonb not null default '[]'::jsonb,         -- [{key,label,type:text|textarea|select|yesno|date|number, options?:[], required?}]
  active boolean not null default true,
  sort int not null default 0
);

-- Review outcome sets (Aconex "Workflow Status Sets"): at most 6 labels; least impact at the top, rejection at the bottom.
create table if not exists public.dc_review_sets (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete cascade,
  name text not null,
  is_default boolean not null default false,
  labels jsonb not null,                             -- [{code,label,color,doc_status}]
  auto_doc_status boolean not null default false,    -- update document status on entering and finishing the workflow
  entry_doc_status text,                             -- status to set on entry (e.g. For Review)
  created_at timestamptz not null default now()
);

-- Saved searches (Aconex "Save Search As…")
create table if not exists public.dc_saved_searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  module text not null check (module in ('mail', 'documents', 'workflows', 'supplier')),
  name text not null,
  query text not null,
  created_at timestamptz not null default now()
);

-- ───────────── 2. Mail ─────────────
alter table public.dc_mail
  add column if not exists details jsonb not null default '{}'::jsonb,       -- values of the type detail fields
  add column if not exists reply_type text not null default 'original',       -- original · reply · forward
  add column if not exists registered boolean not null default false,         -- record of incoming external mail (Register Incoming Mail)
  add column if not exists registered_by uuid references public.profiles(id) on delete set null,
  add column if not exists external_ref text,                                 -- other party's reference number / date
  add column if not exists external_date date;
alter table public.dc_mail drop constraint if exists dc_mail_reply_type_check;
alter table public.dc_mail add constraint dc_mail_reply_type_check check (reply_type in ('original', 'reply', 'forward'));
alter table public.dc_mail_recipients add column if not exists hard_copy boolean not null default false;

-- ───────────── 3. Documents ─────────────
alter table public.dc_documents
  add column if not exists locked boolean not null default false,
  add column if not exists locked_by uuid references public.profiles(id) on delete set null,
  add column if not exists locked_at timestamptz;
-- Aconex: metadata belongs to each version (Revision, Status, Title, Author, Print Size, Vendor Doc No …)
alter table public.dc_revisions
  add column if not exists doc_status text,                 -- Draft · For Review · For Construction … (doc_status list)
  add column if not exists title text,                      -- title on the version (document title if empty)
  add column if not exists author text,
  add column if not exists print_size text,
  add column if not exists category text,
  add column if not exists attrs jsonb not null default '{}'::jsonb,   -- doc_attr1..4
  add column if not exists vendor_doc_no text,
  add column if not exists vendor_rev text,
  add column if not exists contractor_doc_no text,
  add column if not exists contractor_rev text,
  add column if not exists package_no text,
  add column if not exists tag_no text,
  add column if not exists comments text,
  add column if not exists date_created date,
  add column if not exists planned_submission date,
  add column if not exists milestone_date date,
  add column if not exists placeholder boolean not null default false; -- record without a file (Aconex placeholder)
-- Review codes come from custom sets (A–F): the fixed A–D constraint is removed.
alter table public.dc_revisions drop constraint if exists dc_revisions_review_code_check;
alter table public.dc_reviews drop constraint if exists dc_reviews_outcome_check;
alter table public.dc_review_docs drop constraint if exists dc_review_docs_outcome_check;
alter table public.dc_review_tasks drop constraint if exists dc_review_tasks_decision_check;

-- Document event log (Aconex "Event Log" / "Document Activity")
create table if not exists public.dc_doc_events (
  id bigint generated always as identity primary key,
  document_id uuid not null references public.dc_documents(id) on delete cascade,
  revision_id uuid references public.dc_revisions(id) on delete set null,
  event text not null,                               -- registered · superseded · edited · viewed · downloaded · transmitted · workflow · locked · unlocked · no_longer_in_use · restored
  detail text,
  actor uuid default auth.uid() references public.profiles(id) on delete set null,
  org_id uuid references public.dc_orgs(id) on delete set null,
  at timestamptz not null default now()
);
create index if not exists dc_doc_events_doc on public.dc_doc_events(document_id, at desc);

-- ───────────── 4. Workflows ─────────────
alter table public.dc_wf_templates
  add column if not exists note text,
  add column if not exists status text not null default 'active',
  add column if not exists outcome_rule text not null default 'final',          -- final: outcome of the last step · lowest: lowest step outcome
  add column if not exists init_change_days boolean not null default true,
  add column if not exists init_change_people boolean not null default true,
  add column if not exists init_skip boolean not null default true,
  add column if not exists reason_for_issue text,
  add column if not exists attrs jsonb not null default '{}'::jsonb,
  add column if not exists parallel_rule text not null default 'all',           -- parallel steps: all when all finish · any when one finishes
  add column if not exists on_reject text not null default 'continue',          -- continue · return (back to initiator) · terminate
  add column if not exists final_cc jsonb not null default '[]'::jsonb,
  add column if not exists review_set_id uuid references public.dc_review_sets(id) on delete set null,
  add column if not exists created_by uuid default auth.uid() references public.profiles(id) on delete set null;
alter table public.dc_wf_templates drop constraint if exists dc_wf_templates_status_check;
alter table public.dc_wf_templates add constraint dc_wf_templates_status_check check (status in ('draft', 'active'));
alter table public.dc_wf_templates drop constraint if exists dc_wf_templates_outcome_rule_check;
alter table public.dc_wf_templates add constraint dc_wf_templates_outcome_rule_check check (outcome_rule in ('final', 'lowest'));
alter table public.dc_wf_templates drop constraint if exists dc_wf_templates_on_reject_check;
alter table public.dc_wf_templates add constraint dc_wf_templates_on_reject_check check (on_reject in ('continue', 'return', 'terminate'));

alter table public.dc_reviews
  add column if not exists note text,
  add column if not exists outcome_rule text not null default 'final',
  add column if not exists parallel_rule text not null default 'all',
  add column if not exists on_reject text not null default 'continue',
  add column if not exists review_set_id uuid references public.dc_review_sets(id) on delete set null,
  add column if not exists reason_for_issue text,
  add column if not exists original_due date,
  add column if not exists final_cc jsonb not null default '[]'::jsonb,
  add column if not exists parent_review_id uuid references public.dc_reviews(id) on delete set null,
  add column if not exists parent_doc_step_id uuid,
  add column if not exists sd_item_id uuid;
alter table public.dc_review_steps
  add column if not exists stage int,                -- steps in the same stage run in parallel
  add column if not exists cc jsonb not null default '[]'::jsonb;
update public.dc_review_steps set stage = seq where stage is null;

-- Document × step row (Aconex "Workflow Doc Step"): each document's status, outcome and due dates at each step.
create table if not exists public.dc_wf_doc_steps (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.dc_reviews(id) on delete cascade,
  step_id uuid not null references public.dc_review_steps(id) on delete cascade,
  revision_id uuid not null references public.dc_revisions(id) on delete cascade,
  status text not null default 'not_started' check (status in ('not_started', 'in_progress', 'completed', 'skipped', 'terminated')),
  outcome text,                                      -- code from the review set; empty = Pending
  comment text,
  assignees uuid[] not null default '{}',
  date_in timestamptz,
  date_due date,
  original_due date,
  completed_at timestamptz,
  completed_by uuid references public.profiles(id) on delete set null,
  delegated_from uuid references public.profiles(id) on delete set null,
  sub_review_id uuid references public.dc_reviews(id) on delete set null,
  unique (step_id, revision_id)
);
create index if not exists dc_wf_doc_steps_review on public.dc_wf_doc_steps(review_id);
create index if not exists dc_wf_doc_steps_open on public.dc_wf_doc_steps using gin (assignees) where status = 'in_progress';

-- Convert existing reviews into document × step rows (re-runnable).
insert into public.dc_wf_doc_steps (review_id, step_id, revision_id, status, outcome, assignees, date_in, date_due, original_due, completed_at)
select st.review_id, st.id, rd.revision_id,
       case st.status when 'done' then 'completed' when 'skipped' then 'skipped' when 'active' then 'in_progress' else 'not_started' end,
       case when st.status = 'done' then coalesce(rd.outcome, w.outcome) end,
       coalesce((select array_agg(t.user_id) from public.dc_review_tasks t where t.step_id = st.id), '{}'),
       st.started_at, st.due_date, st.due_date, st.completed_at
from public.dc_review_steps st
join public.dc_reviews w on w.id = st.review_id
join public.dc_review_docs rd on rd.review_id = st.review_id
on conflict (step_id, revision_id) do nothing;
update public.dc_reviews set original_due = due_date where original_due is null;

-- ───────────── 5. Supplier Documents (Aconex package model) ─────────────
create table if not exists public.dc_sd_packages (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  number text not null,
  description text,
  owner_org uuid not null references public.dc_orgs(id),          -- company requesting the documents
  supplied_by uuid not null references public.dc_orgs(id),        -- supplier company
  send_to jsonb not null default '[]'::jsonb,                     -- people at the supplier who will submit documents (selector values)
  recipients jsonb not null default '[]'::jsonb,                  -- our colleagues who will receive the submission
  supplier_days int not null default 14,                          -- Turnaround (supplier response)
  review_days int not null default 10,                            -- Turnaround (your review)
  template_id uuid references public.dc_wf_templates(id) on delete set null,
  po_id uuid references public.po(id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'active', 'closed')),
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  activated_at timestamptz,
  unique (project_id, number)
);
alter table public.vdr_items alter column po_id drop not null;
alter table public.vdr_items
  add column if not exists package_id uuid references public.dc_sd_packages(id) on delete set null,
  add column if not exists submission_status text not null default 'not_started',
  add column if not exists required_date date,
  add column if not exists comments_out text,
  add column if not exists last_outcome text,
  add column if not exists last_submitted_at timestamptz,
  add column if not exists requested_at timestamptz;
alter table public.vdr_items drop constraint if exists vdr_items_submission_status_check;
alter table public.vdr_items add constraint vdr_items_submission_status_check check (submission_status in ('not_started', 'submission_required', 'submitted', 'canceled', 'completed'));
update public.vdr_items set submission_status = case status
  when 'submitted' then 'submitted' when 'in_review' then 'submitted' when 'returned' then 'submission_required'
  when 'accepted' then 'completed' when 'info' then 'completed' when 'cancelled' then 'canceled' else 'not_started' end
where submission_status = 'not_started' and status <> 'expected';
alter table public.dc_reviews drop constraint if exists dc_reviews_sd_fk;
alter table public.dc_reviews add constraint dc_reviews_sd_fk foreign key (sd_item_id) references public.vdr_items(id) on delete set null;

create table if not exists public.dc_sd_history (
  id bigint generated always as identity primary key,
  item_id uuid not null references public.vdr_items(id) on delete cascade,
  cycle int not null default 1,
  event text not null check (event in ('requested', 'submitted', 'reviewed', 'canceled', 'completed', 'marked_submitted')),
  revision_id uuid references public.dc_revisions(id) on delete set null,
  mail_id uuid references public.dc_mail(id) on delete set null,
  review_id uuid references public.dc_reviews(id) on delete set null,
  outcome text,
  note text,
  by_user uuid default auth.uid() references public.profiles(id) on delete set null,
  by_org uuid references public.dc_orgs(id) on delete set null,
  at timestamptz not null default now()
);
create index if not exists dc_sd_history_item on public.dc_sd_history(item_id, at);

-- ───────────── 6. Visibility ─────────────
create or replace function public.dc_sd_pkg_visible(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (select 1 from dc_sd_packages k where k.id = p and (k.owner_org in (select public.dc_my_orgs()) or (k.status <> 'draft' and k.supplied_by in (select public.dc_my_orgs()))));
$$;
revoke execute on function public.dc_sd_pkg_visible(uuid) from public, anon;
grant execute on function public.dc_sd_pkg_visible(uuid) to authenticated;

do $$ declare t text; begin
  foreach t in array array['dc_lists','dc_mail_types','dc_review_sets','dc_saved_searches','dc_doc_events','dc_wf_doc_steps','dc_sd_packages','dc_sd_history'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "dc okur" on public.%I', t);
    execute format('drop policy if exists "dc yazar" on public.%I', t);
    execute format('drop policy if exists "dc günceller" on public.%I', t);
    execute format('drop policy if exists "dc siler" on public.%I', t);
  end loop;
  -- Settings: everyone reads, home company writes
  foreach t in array array['dc_lists','dc_mail_types','dc_review_sets'] loop
    execute format('create policy "dc okur" on public.%I for select using (public.is_active())', t);
    execute format('create policy "dc yazar" on public.%I for insert with check (public.is_active() and public.dc_is_home())', t);
    execute format('create policy "dc günceller" on public.%I for update using (public.is_active() and public.dc_is_home()) with check (public.is_active() and public.dc_is_home())', t);
    execute format('create policy "dc siler" on public.%I for delete using (public.is_active() and public.dc_is_home())', t);
  end loop;
end $$;
create policy "dc okur" on public.dc_saved_searches for select using (user_id = auth.uid());
create policy "dc yazar" on public.dc_saved_searches for insert with check (user_id = auth.uid());
create policy "dc siler" on public.dc_saved_searches for delete using (user_id = auth.uid());

create policy "dc okur" on public.dc_doc_events for select using (public.is_active() and public.dc_can_see_doc(document_id));
create policy "dc yazar" on public.dc_doc_events for insert with check (public.is_active() and public.dc_can_see_doc(document_id));

create policy "dc okur" on public.dc_wf_doc_steps for select using (public.is_active() and (auth.uid() = any(assignees) or public.dc_can_see_review(review_id)));
create policy "dc yazar" on public.dc_wf_doc_steps for insert with check (public.is_active() and public.dc_can_see_review(review_id));
create policy "dc günceller" on public.dc_wf_doc_steps for update using (public.is_active() and (auth.uid() = any(assignees) or public.dc_can_see_review(review_id)));
create policy "dc siler" on public.dc_wf_doc_steps for delete using (public.is_active() and public.dc_can_see_review(review_id));

create policy "dc okur" on public.dc_sd_packages for select using (public.is_active() and (public.is_admin() or owner_org in (select public.dc_my_orgs()) or (status <> 'draft' and supplied_by in (select public.dc_my_orgs()))));
create policy "dc yazar" on public.dc_sd_packages for insert with check (public.is_active() and (public.is_admin() or owner_org in (select public.dc_my_orgs())));
create policy "dc günceller" on public.dc_sd_packages for update using (public.is_active() and (public.is_admin() or owner_org in (select public.dc_my_orgs())));
create policy "dc siler" on public.dc_sd_packages for delete using (public.is_active() and status = 'draft' and (public.is_admin() or owner_org in (select public.dc_my_orgs())));

create policy "dc okur" on public.dc_sd_history for select using (public.is_active() and exists (select 1 from public.vdr_items v where v.id = item_id and (v.package_id is null or public.dc_sd_pkg_visible(v.package_id))));
create policy "dc yazar" on public.dc_sd_history for insert with check (public.is_active() and exists (select 1 from public.vdr_items v where v.id = item_id and (v.package_id is null or public.dc_sd_pkg_visible(v.package_id))));

-- Vendor document: the home company sees all, a supplier sees only its own packages.
drop policy if exists "aktif okur" on public.vdr_items;
drop policy if exists "aktif yazar" on public.vdr_items;
drop policy if exists "aktif günceller" on public.vdr_items;
drop policy if exists "aktif siler" on public.vdr_items;
drop policy if exists "dc okur" on public.vdr_items;
drop policy if exists "dc yazar" on public.vdr_items;
drop policy if exists "dc günceller" on public.vdr_items;
drop policy if exists "dc siler" on public.vdr_items;
create policy "dc okur" on public.vdr_items for select using (public.is_active() and (public.dc_is_home() or vendor_org_id in (select public.dc_my_orgs()) or (package_id is not null and public.dc_sd_pkg_visible(package_id))));
create policy "dc yazar" on public.vdr_items for insert with check (public.is_active() and (public.dc_is_home() or (package_id is not null and public.dc_sd_pkg_visible(package_id))));
create policy "dc günceller" on public.vdr_items for update using (public.is_active() and (public.dc_is_home() or vendor_org_id in (select public.dc_my_orgs()) or (package_id is not null and public.dc_sd_pkg_visible(package_id))));
create policy "dc siler" on public.vdr_items for delete using (public.is_active() and public.dc_is_home());

-- ───────────── 7. Defaults ─────────────
insert into public.dc_mail_types (code, label, en, description, response, days, reply_type, transmittal, sort, fields) values
  ('TRN', 'Transmittal', 'Transmittal', 'Kayıt defterindeki dokümanları revizyonuyla gönderir; alıcının kayıt defterine düşer.', '', 10, 'RES', true, 10, '[]'),
  ('RFI', 'Bilgi talebi (RFI)', 'Request for Information', 'Cevap bekleyen soru; süre geçince gecikmiş görünür.', 'reply', 7, 'RES', false, 20,
    '[{"key":"discipline","label":"Disiplin","type":"list","list":"discipline","required":true},{"key":"question","label":"Soru / açıklama","type":"textarea","required":true},{"key":"proposal","label":"Önerilen çözüm","type":"textarea"},{"key":"schedule","label":"Programa etkisi var mı?","type":"yesno","required":true},{"key":"schedule_detail","label":"Program etkisi ayrıntısı","type":"textarea"},{"key":"cost","label":"Maliyete etkisi var mı?","type":"yesno"},{"key":"location","label":"Konum / bölge","type":"text"},{"key":"drawing_ref","label":"İlgili çizim no","type":"text"}]'),
  ('TQ', 'Teknik sorgu (TQ)', 'Technical Query', 'Tasarım / şartname yorumu; mühendislik cevabı beklenir.', 'reply', 5, 'RES', false, 30,
    '[{"key":"discipline","label":"Disiplin","type":"list","list":"discipline","required":true},{"key":"question","label":"Sorgu","type":"textarea","required":true},{"key":"spec_ref","label":"Şartname / madde","type":"text"}]'),
  ('SI', 'Saha talimatı (SI)', 'Site Instruction', 'İşveren / müşavirden yükleniciye talimat; yerine getirilmesi beklenir.', 'action', 7, 'RES', false, 40,
    '[{"key":"instruction","label":"Talimat","type":"textarea","required":true},{"key":"location","label":"Konum","type":"text"},{"key":"cost","label":"Maliyet etkisi","type":"yesno"},{"key":"time","label":"Süre etkisi","type":"yesno"}]'),
  ('LET', 'Resmi yazı / mektup', 'Letter', 'Sözleşmesel yazışma; numarası ve tarihi delildir.', '', 14, 'LET', false, 50, '[]'),
  ('NOT', 'Duyuru', 'Notice', 'Projedeki tüm firmalara ya da seçilen alıcılara duyuru; panoda sabitlenebilir.', 'info', 0, 'GEN', false, 60, '[]'),
  ('MOM', 'Toplantı tutanağı', 'Minutes of Meeting', 'Toplantı kararları ve aksiyonları.', 'info', 3, 'GEN', false, 70,
    '[{"key":"meeting_date","label":"Toplantı tarihi","type":"date","required":true},{"key":"attendees","label":"Katılımcılar","type":"textarea"},{"key":"next_meeting","label":"Sonraki toplantı","type":"date"}]'),
  ('VOR', 'Değişiklik talebi (VOR)', 'Variation Request', 'Kapsam / fiyat değişikliği; onay beklenir.', 'approval', 14, 'RES', false, 80,
    '[{"key":"reason","label":"Değişiklik nedeni","type":"textarea","required":true},{"key":"cost_estimate","label":"Tahmini tutar","type":"number"},{"key":"time_impact","label":"Süre etkisi (gün)","type":"number"}]'),
  ('SUB', 'Onay sunumu (malzeme / numune)', 'Submittal', 'Malzeme, numune, katalog onayı.', 'approval', 10, 'RES', true, 90,
    '[{"key":"spec_section","label":"Şartname bölümü","type":"text"},{"key":"manufacturer","label":"Üretici","type":"text"}]'),
  ('RES', 'Cevap', 'Response', 'Bir yazıya resmi cevap; üst yazının sürecini kapatır.', '', 0, 'RES', false, 100, '[]'),
  ('GEN', 'Genel yazışma', 'General Correspondence', 'Günlük iletişim.', '', 0, 'GEN', false, 110, '[]')
on conflict (code) do nothing;

insert into public.dc_lists (project_id, list_key, code, label, color, sort) values
  -- Reason for Issue (transmittal and workflow)
  (null, 'reason_for_issue', 'IFR', 'İnceleme için (Issued for Review)', null, 10),
  (null, 'reason_for_issue', 'IFA', 'Onay için (Issued for Approval)', null, 20),
  (null, 'reason_for_issue', 'IFC', 'Uygulama için (Issued for Construction)', null, 30),
  (null, 'reason_for_issue', 'IFI', 'Bilgi için (Issued for Information)', null, 40),
  (null, 'reason_for_issue', 'IFT', 'İhale için (Issued for Tender)', null, 50),
  (null, 'reason_for_issue', 'IFU', 'Kullanım için (Issued for Use)', null, 60),
  (null, 'reason_for_issue', 'AB', 'As-built', null, 70),
  -- Document Status (Oracle Aconex playbook recommendation)
  (null, 'doc_status', 'NS', 'Başlamadı (Not Started)', 'muted', 5),
  (null, 'doc_status', 'DRAFT', 'Taslak (Draft)', 'muted', 10),
  (null, 'doc_status', 'FD', 'Tasarım için (For Design)', 'info', 20),
  (null, 'doc_status', 'FR', 'İnceleme için (For Review)', 'warn', 30),
  (null, 'doc_status', 'FA', 'Onay için (For Approval)', 'warn', 40),
  (null, 'doc_status', 'APP', 'Onaylandı (Approved)', 'ok', 50),
  (null, 'doc_status', 'APC', 'Notlu onay (Approved with Comments)', 'gold', 55),
  (null, 'doc_status', 'REJ', 'Reddedildi (Rejected)', 'danger', 60),
  (null, 'doc_status', 'FC', 'Uygulama için (For Construction)', 'ok', 70),
  (null, 'doc_status', 'FI', 'Bilgi için (For Information)', 'muted', 80),
  (null, 'doc_status', 'FT', 'İhale için (For Tender)', 'info', 90),
  (null, 'doc_status', 'FIN', 'Nihai (Final)', 'ok', 95),
  (null, 'doc_status', 'AB', 'As-built', 'ok', 100),
  -- Discipline, type
  (null, 'discipline', 'CIV', 'İnşaat', null, 10), (null, 'discipline', 'STR', 'Çelik / yapı', null, 20), (null, 'discipline', 'ARC', 'Mimari', null, 30),
  (null, 'discipline', 'MEC', 'Mekanik', null, 40), (null, 'discipline', 'PIP', 'Borulama', null, 50), (null, 'discipline', 'ELE', 'Elektrik', null, 60),
  (null, 'discipline', 'INS', 'Enstrümantasyon', null, 70), (null, 'discipline', 'HVAC', 'HVAC', null, 80), (null, 'discipline', 'FPR', 'Yangın', null, 90), (null, 'discipline', 'GEN', 'Genel', null, 100),
  (null, 'doc_type', 'DWG', 'Çizim', null, 10), (null, 'doc_type', 'SPC', 'Şartname', null, 20), (null, 'doc_type', 'CAL', 'Hesap', null, 30), (null, 'doc_type', 'MS', 'Yöntem açıklaması', null, 40),
  (null, 'doc_type', 'ITP', 'Muayene ve test planı', null, 50), (null, 'doc_type', 'RPT', 'Rapor', null, 60), (null, 'doc_type', 'LST', 'Liste', null, 70), (null, 'doc_type', 'DS', 'Veri föyü', null, 80),
  (null, 'doc_type', 'CAT', 'Katalog', null, 90), (null, 'doc_type', 'MAN', 'Kullanım / bakım kılavuzu', null, 100), (null, 'doc_type', 'CRT', 'Sertifika', null, 110), (null, 'doc_type', 'PRC', 'Prosedür', null, 120),
  (null, 'doc_type', 'SCH', 'İş programı', null, 130), (null, 'doc_type', 'MOD', 'Model (IFC / RVT)', null, 140), (null, 'doc_type', 'COR', 'Yazışma eki', null, 150),
  (null, 'print_size', 'A0', 'A0', null, 10), (null, 'print_size', 'A1', 'A1', null, 20), (null, 'print_size', 'A2', 'A2', null, 30), (null, 'print_size', 'A3', 'A3', null, 40), (null, 'print_size', 'A4', 'A4', null, 50),
  (null, 'category', 'DES', 'Tasarım', null, 10), (null, 'category', 'CON', 'Yapım', null, 20), (null, 'category', 'VEN', 'Tedarikçi', null, 30), (null, 'category', 'QA', 'Kalite', null, 40), (null, 'category', 'HO', 'Teslim (handover)', null, 50),
  -- Field labels (renaming Attribute 1–4)
  (null, 'label', 'mail_attr1', 'Disiplin', null, 1), (null, 'label', 'mail_attr2', 'WPS / iş paketi', null, 2), (null, 'label', 'mail_attr3', 'Maliyet kodu', null, 3), (null, 'label', 'mail_attr4', 'Bölge', null, 4),
  (null, 'label', 'doc_attr1', 'Bölge / blok', null, 1), (null, 'label', 'doc_attr2', 'Sistem', null, 2), (null, 'label', 'doc_attr3', 'Kat', null, 3), (null, 'label', 'doc_attr4', 'Sözleşme paketi', null, 4)
on conflict do nothing;

insert into public.dc_review_sets (project_id, name, is_default, labels, auto_doc_status, entry_doc_status)
select null, 'Standart (A–D)', true,
  '[{"code":"D","label":"Bilgi için alındı","color":"muted","doc_status":"FI"},{"code":"A","label":"Onaylandı","color":"ok","doc_status":"APP"},{"code":"B","label":"Notlu onay","color":"gold","doc_status":"APC"},{"code":"C","label":"Revize et, tekrar sun","color":"danger","doc_status":"REJ"}]'::jsonb,
  true, 'FR'
where not exists (select 1 from public.dc_review_sets where project_id is null);

-- Give existing versions a status: by review code, otherwise by issue purpose.
update public.dc_revisions set doc_status = case review_code when 'A' then 'APP' when 'B' then 'APC' when 'C' then 'REJ' when 'D' then 'FI' else
  case purpose when 'IFC' then 'FC' when 'IFA' then 'FA' when 'IFR' then 'FR' when 'IFI' then 'FI' when 'IFT' then 'FT' when 'AB' then 'AB' else 'DRAFT' end end
where doc_status is null;

-- Notification rules for new events
insert into public.notify_rules (event, label, recipients, timing, email, push, digest, sort) values
  ('dc_sd_request', 'DCC · tedarikçi dokümanı istendi', 'Paketteki tedarikçi kişileri', 'Hemen', true, true, false, 27),
  ('dc_sd_submit', 'DCC · tedarikçi doküman sundu', 'Paket sahibi ve alıcılar', 'Hemen', true, false, false, 28)
on conflict (event) do nothing;
