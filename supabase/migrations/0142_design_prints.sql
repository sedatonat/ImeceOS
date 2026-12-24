-- Design: the drawing list against its plan, the drawings each work waits for, who holds a question, what one discipline owes another,
-- and the paper copies on site. Everything stands on the document register, the letters and the work programme that already exist.

-- ───────────── Reading documents quickly ─────────────
-- The same people see the same documents as before; the usual case (documents of one's own company) is now answered for the whole list at once.
alter policy "dc okur" on public.dc_revisions using ((select public.is_active()) and ((select public.is_admin())
  or document_id in (select d.id from public.dc_documents d where d.owner_org_id in (select public.dc_my_orgs())) or public.dc_rev_visible(document_id, id)));
do $$ declare t text; begin
  foreach t in array array['dc_review_docs', 'dc_review_tasks', 'dc_review_steps'] loop
    execute format('alter policy "dc okur" on public.%I using ((select public.is_active()) and ((select public.is_admin())
      or review_id in (select w.id from public.dc_reviews w where w.initiator_org in (select public.dc_my_orgs()) or w.return_to_org in (select public.dc_my_orgs())) or public.dc_can_see_review(review_id)))', t);
  end loop;
end $$;

alter policy "dc okur" on public.dc_mail_recipients using ((select public.is_active()) and ((select public.is_admin())
  or mail_id in (select m.id from public.dc_mail m where m.status = 'sent' and not m.confidential and m.from_org in (select public.dc_my_orgs())) or public.dc_can_see_mail(mail_id)));

-- The next free number continues after the documents that are already in the register, also when they came in with their own numbers.
create or replace function public.dc_next(p_project uuid, p_org uuid, p_code text) returns int
language sql volatile security definer set search_path = public as $$
  insert into dc_counters (project_id, org_id, code, last) values (p_project, p_org, p_code, 1 + coalesce((select max(substring(d.number from '-(\d{1,6})$')::int) from dc_documents d
      where p_code like 'DOC-%' and d.project_id = p_project and d.owner_org_id = p_org and d.number like '%-' || substr(p_code, 5) || '-%'), 0))
  on conflict (project_id, org_id, code) do update set last = greatest(dc_counters.last + 1, excluded.last)
  returning last;
$$;

-- ───────────── Module, permissions, department profile ─────────────
insert into public.modules(code, name_en, name_tr, is_core) values ('design', 'Design', 'Tasarım', false) on conflict do nothing;
insert into public.org_modules(org_id, module) select id, 'design' from public.organizations on conflict do nothing;
insert into public.permissions(key, module, name_en, name_tr) values
  ('design.plan.change', 'design', 'Drawing list: dates, person, works that wait', 'Çizim listesi: tarih, kişi, bekleyen işler'),
  ('design.questions.change', 'design', 'Questions: which work stops, does the price change', 'Sorular: hangi iş duruyor, fiyat değişir mi'),
  ('design.interfaces.change', 'design', 'Interfaces: open and change', 'Arayüzler: aç ve değiştir'),
  ('dokuman.prints.change', 'dokuman', 'Prints on site: hand out and collect', 'Sahadaki baskılar: dağıt ve topla')
on conflict do nothing;
create or replace function public.core_module_profiles(p_org uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform core_module_profile(p_org, 'contracts', 'contracts_staff', 'Sözleşme ve hukuk', array['contracts.claims.change', 'contracts.instructions.create', 'contracts.instructions.change']);
  perform core_module_profile(p_org, 'tender', 'tender_staff', 'İhale ve teklif', '{}');
  perform core_module_profile(p_org, 'design', 'design_staff', 'Tasarım ve teknik ofis', array['design.questions.change', 'design.interfaces.change']);
end $$;
select public.core_module_profiles(id) from public.organizations;
insert into public.profile_permissions(org_id, profile_id, permission)
  select a.org_id, a.id, 'dokuman.prints.change' from public.access_profiles a where a.code in ('design_staff', 'standard') or a.is_system and a.code = 'org_admin' on conflict do nothing;

-- ───────────── How far a document is ─────────────
-- 0 not issued, 1 issued, 2 approved, 3 released for the site. Both the purpose of issue and the document status are read, whichever is used.
create or replace function public.en_rev_stage(p_purpose text, p_status text, p_code text, p_review text, p_placeholder boolean) returns int
language sql immutable set search_path = public as $$
  select case when coalesce(p_placeholder, false) then 0
              when coalesce(p_code, '') = 'C' or coalesce(p_status, '') = 'REJ' then 1
              when (coalesce(p_purpose, '') in ('IFC', 'IFU', 'AB') or coalesce(p_status, '') in ('FC', 'AB', 'FIN')) then case when p_review = 'in_review' then 2 else 3 end
              when coalesce(p_code, '') in ('A', 'B') or coalesce(p_status, '') in ('APP', 'APC') then 2
              else 1 end
$$;

-- Plan of a document. The day the site needs it is enough; the earlier days are counted back from it.
create table public.en_plans (
  document_id uuid primary key references public.dc_documents(id) on delete cascade,
  org_id      uuid not null default public.current_org() references public.organizations(id),
  project_id  uuid not null references public.projects(id) on delete cascade,
  first_on    date,
  approval_on date,
  site_on     date,
  last_stage  text not null default 'site' check (last_stage in ('approval', 'site')),   -- a calculation ends with its approval, a drawing goes to the site
  weight      numeric(8,2) not null default 1 check (weight > 0 and weight <= 1000),
  owner_id    uuid references auth.users(id) on delete set null,
  note        text check (length(note) <= 500),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz,
  constraint en_plans_order check (first_on <= approval_on and approval_on <= site_on and first_on <= site_on)
);
-- Which drawings a work of the programme cannot start without.
create table public.en_needs (
  activity_id uuid not null references public.pl_activities(id) on delete cascade,
  document_id uuid not null references public.dc_documents(id) on delete cascade,
  org_id      uuid not null default public.current_org() references public.organizations(id),
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  primary key (activity_id, document_id)
);
-- What a question to the client or the designer does to the work.
create table public.en_questions (
  mail_id      uuid primary key references public.dc_mail(id) on delete cascade,
  org_id       uuid not null default public.current_org() references public.organizations(id),
  activity_id  uuid references public.pl_activities(id) on delete set null,
  stops_work   boolean not null default false,
  price_effect boolean not null default false,
  note         text check (length(note) <= 500),
  updated_by   uuid references auth.users(id) on delete set null,
  updated_at   timestamptz
);
-- Information one discipline or company needs from another.
create table public.en_interfaces (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org() references public.organizations(id),
  project_id   uuid not null references public.projects(id) on delete cascade,
  number       text not null default 'IF-0001',
  title        text not null check (btrim(title) <> '' and length(title) <= 200),
  detail       text check (length(detail) <= 2000),
  giver        text not null check (length(giver) between 1 and 40),              -- discipline
  taker        text not null check (length(taker) between 1 and 40),
  giver_org_id uuid references public.dc_orgs(id) on delete set null,             -- another company; empty = us
  taker_org_id uuid references public.dc_orgs(id) on delete set null,
  giver_id     uuid references auth.users(id) on delete set null,
  taker_id     uuid references auth.users(id) on delete set null,
  needed_on    date not null,
  document_id  uuid references public.dc_documents(id) on delete set null,        -- the drawing or calculation that carries the answer
  status       text not null default 'open' check (status in ('open', 'given', 'accepted', 'dropped')),
  given_on     date,
  accepted_on  date,
  created_by   uuid default auth.uid() references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_by   uuid references auth.users(id) on delete set null,
  updated_at   timestamptz,
  unique (org_id, number),
  check (giver <> taker or giver_org_id is distinct from taker_org_id)
);
create table public.en_interface_log (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org() references public.organizations(id),
  interface_id uuid not null references public.en_interfaces(id) on delete cascade,
  event        text not null check (event in ('opened', 'date', 'given', 'returned', 'accepted', 'dropped')),
  note         text check (length(note) <= 1000),
  old_on       date,
  new_on       date,
  created_by   uuid default auth.uid() references auth.users(id) on delete set null,
  created_at   timestamptz not null default now()
);
-- A paper copy that left the document centre: which revision, where, with whom, and whether it came back.
create table public.dc_prints (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  project_id  uuid not null references public.projects(id) on delete cascade,
  document_id uuid not null references public.dc_documents(id) on delete cascade,
  revision_id uuid not null references public.dc_revisions(id) on delete cascade,
  copies      int not null default 1 check (copies between 1 and 200),
  location_id uuid references public.site_locations(id) on delete set null,
  place       text check (length(place) <= 120),
  holder      text check (length(holder) <= 120),                                  -- foreman, subcontractor, site office
  holder_id   uuid references auth.users(id) on delete set null,
  handed_on   date not null default (now() at time zone 'Europe/Istanbul')::date,
  handed_by   uuid default auth.uid() references auth.users(id) on delete set null,
  returned_on date,
  returned_by uuid references auth.users(id) on delete set null,
  token       text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 16),
  scans       int not null default 0,
  last_scan_at timestamptz,
  created_at  timestamptz not null default now(),
  check (returned_on is null or returned_on >= handed_on)
);
create index dc_prints_out on public.dc_prints(document_id) where returned_on is null;

-- The project of a plan or a print is the project of its document; earlier days are counted back.
create or replace function public.en_plan_fill() returns trigger language plpgsql security definer set search_path = public as $$
begin
  select d.project_id into new.project_id from dc_documents d where d.id = new.document_id;
  if tg_table_name = 'en_plans' then
    if new.last_stage = 'approval' then new.site_on := null; end if;
    if new.approval_on is null and new.site_on is not null then new.approval_on := new.site_on - 14; end if;
    if new.first_on is null and new.approval_on is not null then new.first_on := new.approval_on - 21; end if;
    if new.first_on > new.approval_on or new.approval_on > new.site_on then raise exception 'The days must follow each other: first issue, approval, site'; end if;
  elsif not exists (select 1 from dc_revisions r where r.id = new.revision_id and r.document_id = new.document_id) then raise exception 'This revision belongs to another document';
  end if;
  return new;
end $$;
create trigger ab_fill before insert or update on public.en_plans for each row execute function public.en_plan_fill();
create trigger ab_fill before insert or update on public.dc_prints for each row execute function public.en_plan_fill();

select public.core_setup_table('en_plans', null, 'design.plan.change');
select public.core_setup_table('en_needs', null, '(select public.has_perm(public.current_org(), ''design.plan.change'')) or (select public.has_perm(public.current_org(), ''saha.pl_constraints.change''))');
select public.core_setup_table('en_questions', 'mail_id in (select m.id from public.dc_mail m)', 'design.questions.change');
select public.core_setup_table('en_interfaces', null, 'design.interfaces.change');
select public.core_setup_table('en_interface_log', null, null);
select public.core_setup_table('dc_prints', null, 'dokuman.prints.change');
create trigger zz_doc_number before insert on public.en_interfaces for each row execute function public.core_doc_number('number', '^(IF-)(\d+)$', 'org');

-- ───────────── The drawing list ─────────────
create view public.v_en_documents with (security_invoker = true) as
with v as (
  select x.revision_id, max(w.completed_at)::date as done_on, bool_or(w.status = 'active') as busy,
         min(w.started_at) filter (where w.status = 'active')::date as since, min(w.due_date) filter (where w.status = 'active') as due_on
    from public.dc_review_docs x join public.dc_reviews w on w.id = x.review_id group by 1
), x as (
  select r.id, r.document_id, r.rev, r.created_at, public.en_rev_stage(r.purpose, r.doc_status, r.review_code, r.review_status, r.placeholder) as stage,
         coalesce(r.revision_date, r.created_at::date) as issued_on, v.done_on, coalesce(v.busy, false) as busy, v.since, v.due_on, r.review_code
    from public.dc_revisions r left join v on v.revision_id = r.id
), g as (
  select document_id, max(stage) as stage, min(issued_on) filter (where stage >= 1) as first_done, min(coalesce(done_on, issued_on)) filter (where stage >= 2) as approval_done,
         min(coalesce(done_on, issued_on)) filter (where stage = 3) as site_done, (array_agg(id order by created_at desc) filter (where stage = 3))[1] as site_rev_id,
         (array_agg(rev order by created_at desc) filter (where stage = 3))[1] as site_rev, count(*) filter (where stage >= 1)::int as issues
    from x group by 1
), n as (
  select k.document_id, min(a.start_date) as work_on, count(*)::int as works from public.en_needs k join public.pl_activities a on a.id = k.activity_id where a.progress < 100 group by 1
)
select d.id, d.org_id, d.project_id, d.number, d.title, d.discipline, d.doc_type, d.area, d.wps_code, d.owner_org_id, d.current_rev_id,
  p.first_on, p.approval_on, p.site_on, coalesce(p.last_stage, 'site') as last_stage, coalesce(p.weight, 1) as weight, p.owner_id, p.note, p.document_id is not null as planned,
  coalesce(g.stage, 0) as stage, g.first_done, g.approval_done, g.site_done, g.site_rev_id, g.site_rev, coalesce(g.issues, 0) as issues,
  c.rev as cur_rev, coalesce(c.stage, 0) as cur_stage, c.issued_on as cur_on, c.review_code as cur_code,
  n.work_on, coalesce(n.works, 0) as works,
  case when coalesce(g.stage, 0) >= case when p.last_stage = 'approval' then 2 else 3 end and coalesce(c.stage, 0) >= case when p.last_stage = 'approval' then 2 else 3 end then 'done'
       when coalesce(c.stage, 0) = 0 then 'start' when c.busy then 'review' when c.stage = 1 and c.review_code is not null then 'revise' when c.stage = 1 then 'review' else 'next' end as place,
  case when c.busy then c.since when coalesce(c.stage, 0) = 0 then null else coalesce(c.done_on, c.issued_on) end as place_since,
  c.due_on as review_due,
  case coalesce(g.stage, 0) when 0 then p.first_on when 1 then p.approval_on when 2 then p.site_on end as next_on
from public.dc_documents d
left join public.en_plans p on p.document_id = d.id
left join g on g.document_id = d.id
left join x c on c.id = d.current_rev_id
left join n on n.document_id = d.id
where d.status <> 'void';

-- Paper copies against the revision that is valid on site today.
create view public.v_dc_prints with (security_invoker = true) as
select t.id, t.org_id, t.project_id, t.document_id, t.revision_id, t.copies, t.location_id, t.place, t.holder, t.holder_id, t.handed_on, t.handed_by, t.returned_on, t.returned_by, t.token, t.scans, t.last_scan_at,
  d.number, d.title, d.discipline, r.rev, l.code as location_code, l.name as location_name, s.rev as valid_rev, s.on_day as valid_since, c.rev as cur_rev,
  case when t.returned_on is not null then 'returned' when d.status = 'void' then 'void'
       when s.id is not null and s.id <> r.id and s.created_at > r.created_at then 'old'
       when public.en_rev_stage(r.purpose, r.doc_status, r.review_code, r.review_status, r.placeholder) < 3 then 'not_for_site'
       when c.id <> r.id and c.created_at > r.created_at then 'changing' else 'ok' end as state
from public.dc_prints t
join public.dc_documents d on d.id = t.document_id
join public.dc_revisions r on r.id = t.revision_id
left join public.dc_revisions c on c.id = d.current_rev_id
left join public.site_locations l on l.id = t.location_id
left join lateral (select x.id, x.rev, x.created_at, coalesce(x.revision_date, x.created_at::date) as on_day from public.dc_revisions x
   where x.document_id = t.document_id and public.en_rev_stage(x.purpose, x.doc_status, x.review_code, x.review_status, x.placeholder) = 3 order by x.created_at desc limit 1) s on true;

-- Letters that ask for an answer: who holds each one, since when, and what it does to the work.
create view public.v_en_questions with (security_invoker = true) as
with t as (
  select r.mail_id, string_agg(distinct o.code, ', ' order by o.code) as to_codes, string_agg(distinct o.name, ', ' order by o.name) as to_names, coalesce(bool_or(o.is_home), false) as to_us,
         case when bool_and(r.responded_at is not null) then max(r.responded_at)::date end as answered_on, (array_agg(r.response_mail_id) filter (where r.response_mail_id is not null))[1] as answer_id
    from public.dc_mail_recipients r join public.dc_orgs o on o.id = r.org_id where r.kind = 'to' group by 1
)
select m.id, m.org_id, m.project_id, m.number, m.mail_type, m.subject, m.response_type, m.sent_at::date as sent_on, m.due_date, m.closed_at::date as closed_on,
  f.code as from_code, f.name as from_name, coalesce(f.is_home, false) as from_us, t.to_codes, t.to_names, t.to_us, t.answered_on, t.answer_id,
  q.activity_id, coalesce(q.stops_work, false) as stops_work, coalesce(q.price_effect, false) as price_effect, q.note, a.name as activity_name, a.start_date as activity_on, a.progress as activity_progress
from public.dc_mail m join t on t.mail_id = m.id
left join public.dc_orgs f on f.id = m.from_org left join public.en_questions q on q.mail_id = m.id left join public.pl_activities a on a.id = q.activity_id
where m.status = 'sent' and m.response_type in ('reply', 'action', 'approval');
do $$ declare v text; begin foreach v in array array['v_en_documents', 'v_dc_prints', 'v_en_questions'] loop
  execute format('revoke all on public.%I from anon', v); execute format('grant select on public.%I to authenticated, service_role', v); end loop; end $$;

-- ───────────── Writing ─────────────
-- Planned drawings, many at once: each becomes a register row that waits for its file. A number that exists only gets its dates.
create or replace function public.en_add_planned(p_project uuid, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb; home uuid; job text; v_doc uuid; v_rev uuid; v_no text; v_new int := 0; v_dated int := 0; disc text; typ text;
begin
  if not has_perm(current_org(), 'design.plan.change') then raise exception 'You are not authorised' using errcode = '42501'; end if;
  select job_no into job from projects where id = p_project and org_id = current_org();
  if job is null then raise exception 'Choose the project'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 2000 then raise exception 'Between 1 and 2000 rows at once'; end if;
  select id into home from dc_orgs where org_id = current_org() and is_home limit 1;
  if home is null then perform dc_ensure_home(); select id into home from dc_orgs where org_id = current_org() and is_home limit 1; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    v_no := upper(nullif(btrim(r->>'number'), '')); disc := coalesce(nullif(btrim(r->>'discipline'), ''), 'GEN'); typ := coalesce(nullif(btrim(r->>'doc_type'), ''), 'DWG'); v_doc := null;
    if v_no is not null then select id into v_doc from dc_documents where project_id = p_project and owner_org_id = home and number = v_no; end if;
    if v_doc is null then
      if nullif(btrim(r->>'title'), '') is null then raise exception 'Every new drawing needs a title'; end if;
      v_no := coalesce(v_no, job || '-' || disc || '-' || typ || '-' || lpad(dc_next(p_project, home, 'DOC-' || disc || '-' || typ)::text, 4, '0'));
      insert into dc_documents(project_id, owner_org_id, number, title, discipline, doc_type, area, wps_code, created_by) values (p_project, home, v_no, left(btrim(r->>'title'), 300), disc, typ, nullif(btrim(r->>'area'), ''), nullif(btrim(r->>'wps_code'), ''), auth.uid()) returning id into v_doc;
      insert into dc_revisions(document_id, rev, version, state, placeholder, doc_status, title, planned_submission, created_by) values (v_doc, '00', 1, 'current', true, 'NS', left(btrim(r->>'title'), 300), (r->>'first_on')::date, auth.uid()) returning id into v_rev;
      update dc_documents set current_rev_id = v_rev where id = v_doc;
      v_new := v_new + 1;
    else v_dated := v_dated + 1; end if;
    insert into en_plans(document_id, project_id, first_on, approval_on, site_on, last_stage, weight) values (v_doc, p_project, (r->>'first_on')::date, (r->>'approval_on')::date, (r->>'site_on')::date, case when typ in ('DWG', 'MOD') then 'site' else 'approval' end, coalesce((r->>'weight')::numeric, 1))
      on conflict (document_id) do update set first_on = coalesce(excluded.first_on, en_plans.first_on), approval_on = coalesce(excluded.approval_on, en_plans.approval_on), site_on = coalesce(excluded.site_on, en_plans.site_on);
  end loop;
  return jsonb_build_object('added', v_new, 'dated', v_dated);
end $$;

-- Drawings that a work waits for and that have no site day yet: two weeks before the work starts.
create or replace function public.en_dates_from_work(p_project uuid) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not has_perm(current_org(), 'design.plan.change') then raise exception 'You are not authorised' using errcode = '42501'; end if;
  insert into en_plans(document_id, project_id, site_on) select k.document_id, d.project_id, min(a.start_date) - 14 from en_needs k join pl_activities a on a.id = k.activity_id join dc_documents d on d.id = k.document_id
     where d.project_id = p_project and d.org_id = current_org() and a.progress < 100 and a.start_date is not null group by 1, 2
    on conflict (document_id) do update set site_on = excluded.site_on, approval_on = least(en_plans.approval_on, excluded.site_on), first_on = least(en_plans.first_on, en_plans.approval_on, excluded.site_on) where en_plans.site_on is null and en_plans.last_stage = 'site';
  get diagnostics n = row_count;
  return n;
end $$;

-- One step of an interface. The two people named on it may take their own steps without the general permission.
create or replace function public.en_interface_move(p_id uuid, p_action text, p_note text default null, p_on date default null, p_document uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare i en_interfaces; me uuid := auth.uid(); full_right boolean; today date := (now() at time zone 'Europe/Istanbul')::date; o date;
begin
  select * into i from en_interfaces where id = p_id and org_id = current_org() for update;
  if i.id is null or not is_active() or core_is_external() then raise exception 'Record not found'; end if;
  full_right := has_perm(i.org_id, 'design.interfaces.change');
  if not (full_right or p_action in ('given', 'date') and me = i.giver_id or p_action in ('accepted', 'returned', 'date') and me = i.taker_id) then raise exception 'You are not authorised' using errcode = '42501'; end if;
  if p_action = 'date' then
    if i.status not in ('open', 'given') or p_on is null then raise exception 'Enter the new day'; end if;
    if nullif(btrim(p_note), '') is null then raise exception 'Say why the day changes'; end if;
    o := i.needed_on; update en_interfaces set needed_on = p_on where id = i.id;
  elsif p_action = 'given' then
    if i.status <> 'open' then raise exception 'This information has already been given'; end if;
    if nullif(btrim(p_note), '') is null and p_document is null then raise exception 'Say what was given, or choose the document'; end if;
    update en_interfaces set status = 'given', given_on = coalesce(p_on, today), document_id = coalesce(p_document, document_id) where id = i.id;
  elsif p_action in ('accepted', 'returned') then
    if i.status <> 'given' then raise exception 'Nothing has been given yet'; end if;
    if p_action = 'returned' and nullif(btrim(p_note), '') is null then raise exception 'Say what is missing'; end if;
    update en_interfaces set status = case p_action when 'accepted' then 'accepted' else 'open' end, accepted_on = case p_action when 'accepted' then coalesce(p_on, today) end, given_on = case p_action when 'accepted' then given_on end where id = i.id;
  elsif p_action = 'dropped' then update en_interfaces set status = 'dropped' where id = i.id;
  else raise exception 'Unknown step'; end if;
  insert into en_interface_log(org_id, interface_id, event, note, old_on, new_on, created_by) values (i.org_id, i.id, p_action, nullif(btrim(p_note), ''), o, case when p_action = 'date' then p_on end, me);
  -- the other side hears about it
  insert into notifications(user_id, event, title, body, link, critical, dedupe_key, created_by)
    select u, 'info', case p_action when 'given' then 'Information you waited for: ' when 'accepted' then 'Accepted: ' when 'returned' then 'Sent back, something is missing: ' when 'date' then 'New day for: ' else 'No longer needed: ' end || i.number || ' ' || i.title,
      nullif(btrim(p_note), ''), '/app/design/interfaces?id=' || i.id, false, 'if:' || i.id || ':' || p_action || ':' || u || ':' || clock_timestamp(), me
    from (select distinct u from unnest(array[i.giver_id, i.taker_id]) u where u is not null and u is distinct from me) z;
end $$;
create or replace function public.en_interface_opened() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into en_interface_log(org_id, interface_id, event, new_on, created_by, created_at) values (new.org_id, new.id, 'opened', new.needed_on, new.created_by, new.created_at);
  if auth.uid() is not null and new.giver_id is distinct from auth.uid() and new.giver_id is not null then
    insert into notifications(user_id, event, title, body, link, critical, dedupe_key, created_by) values (new.giver_id, 'info', 'They need information from you: ' || new.number || ' ' || new.title, to_char(new.needed_on, 'DD.MM.YYYY'), '/app/design/interfaces?id=' || new.id, false, 'if:' || new.id || ':opened', auth.uid()) on conflict (dedupe_key) do nothing;
  end if;
  return null;
end $$;
create trigger en_interface_opened after insert on public.en_interfaces for each row execute function public.en_interface_opened();

-- ───────────── Prints ─────────────
-- Scanning the label of a print: valid, old or not meant for the site. Counted, so that a forgotten copy shows itself.
create or replace function public.dc_print_scan(p_token text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not is_active() or core_is_external() then raise exception 'You are not authorised' using errcode = '42501'; end if;
  update dc_prints set scans = scans + 1, last_scan_at = now() where token = p_token and org_id = current_org() returning id into v;
  return v;
end $$;
-- A new revision for the site makes the copies out there old; whoever handed them out and whoever holds them hears it once.
create or replace function public.dc_prints_old() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if en_rev_stage(new.purpose, new.doc_status, new.review_code, new.review_status, new.placeholder) = 3 and (tg_op = 'INSERT' or en_rev_stage(old.purpose, old.doc_status, old.review_code, old.review_status, old.placeholder) < 3) then
    insert into notifications(user_id, event, title, body, link, critical, dedupe_key, created_by)
      select z.u, 'overdue', 'Old print on site: ' || d.number, 'Rev ' || o.rev || ' → ' || new.rev || ' · ' || z.n, '/app/dcc/prints?q=' || d.number, true, 'dp:' || new.id || ':' || z.u, null
        from (select u, min(p.revision_id::text)::uuid as rev_id, sum(p.copies) || ' ' || min(coalesce(p.holder, p.place, '')) as n from dc_prints p cross join lateral unnest(array[p.handed_by, p.holder_id]) u
               where p.document_id = new.document_id and p.returned_on is null and p.revision_id <> new.id and u is not null group by u) z join dc_documents d on d.id = new.document_id join dc_revisions o on o.id = z.rev_id
      on conflict (dedupe_key) do nothing;
  end if;
  return null;
end $$;
create trigger dc_prints_old after insert or update of purpose, doc_status, review_code, review_status, placeholder on public.dc_revisions for each row execute function public.dc_prints_old();

-- ───────────── The look-ahead knows its drawings ─────────────
-- As before, plus: once somebody says which drawings a work needs, "drawing" is answered by the register and no longer by hand.
create or replace function public.pl_constraint_state(p_schedule uuid)
returns table(activity_id uuid, kind text, status text, auto boolean, n int, note text, updated_by uuid, updated_at timestamptz)
language sql stable security invoker set search_path = public as $$
  with a as materialized (
    select a.id, a.wps_code, a.start_date, a.finish_date, s.project_id from pl_activities a join pl_schedules s on s.id = a.schedule_id where a.schedule_id = p_schedule and a.progress < 100
  ), ln as materialized (
    select l.wps_code, v.ros_date, count(*)::int as n from v_mr_line_status v join mr_lines l on l.id = v.mr_line_id join mr m on m.id = l.mr_id
     where m.project_id = (select project_id from pl_schedules where id = p_schedule) and l.wps_code is not null
       and v.stage in ('mr_approval', 'mr_approved', 'rfq', 'awarded', 'po_approval', 'ordered', 'shipped', 'qc_hold') group by 1, 2
  ), mat as (   -- lines of the same WPS code needed while the activity runs, up to six weeks ahead, and not in the warehouse yet
    select a.id, coalesce(sum(ln.n) filter (where ln.ros_date < current_date), 0)::int as late, coalesce(sum(ln.n), 0)::int as n
      from a left join ln on ln.wps_code = a.wps_code and ln.ros_date >= a.start_date - 14 and ln.ros_date <= least(a.finish_date, current_date + 42) group by a.id
  ), prev as (  -- FS waits for the finish; SS waits for the start; FF does not hold the start
    select a.id, count(p.id) filter (where (k.link_type = 'FS' and p.progress < 100) or (k.link_type = 'SS' and p.progress = 0))::int as n
      from a left join pl_links k on k.succ_id = a.id left join pl_activities p on p.id = k.pred_id group by a.id
  ), dr as (    -- drawings the work needs and that are not released for the site yet
    select k.activity_id as id, count(*) filter (where not exists (select 1 from dc_revisions r left join en_plans e on e.document_id = r.document_id where r.document_id = k.document_id
              and en_rev_stage(r.purpose, r.doc_status, r.review_code, r.review_status, r.placeholder) >= case when e.last_stage = 'approval' then 2 else 3 end))::int as n
      from en_needs k where k.activity_id in (select a.id from a) group by 1
  )
  select a.id, k.kind,
         coalesce(c.status, case k.kind when 'material' then case when a.wps_code is null then 'unchecked' when mat.late > 0 then 'blocked' when mat.n > 0 then 'open' else 'clear' end
                                        when 'previous' then case when prev.n > 0 then 'open' else 'clear' end
                                        when 'drawing' then case when dr.id is null then 'unchecked' when dr.n = 0 then 'clear' when a.start_date <= current_date + 7 then 'blocked' else 'open' end else 'unchecked' end),
         c.id is null and (k.kind in ('material', 'previous') or k.kind = 'drawing' and dr.id is not null),
         case k.kind when 'material' then mat.n when 'previous' then prev.n when 'drawing' then dr.n end, c.note, c.updated_by, c.updated_at
    from a cross join (values ('material'), ('drawing'), ('permit'), ('equipment'), ('crew'), ('previous')) k(kind)
    join mat on mat.id = a.id join prev on prev.id = a.id left join dr on dr.id = a.id
    left join pl_constraints c on c.activity_id = a.id and c.kind = k.kind
$$;

-- ───────────── Reminders ─────────────
-- Drawings: one line a week for each person, on Monday. An interface: its giver hears it a week, three days, one day before and on the day, then weekly.
create or replace function public.en_remind() returns int
language plpgsql security definer set search_path = public as $$
declare r record; today date := (now() at time zone 'Europe/Istanbul')::date; n int := 0; k int; d int;
begin
  for r in select x.* from (
      select d.org_id, null::uuid as rec, d.owner_id as who, today as due, count(*) filter (where d.next_on < today)::int as late, count(*) filter (where d.next_on >= today)::int as soon, '' as head from v_en_documents d
       where extract(isodow from today) = 1 and d.owner_id is not null and d.place in ('start', 'revise', 'next') and d.next_on <= today + 6 group by 1, 3
      union all select i.org_id, i.id, i.giver_id, i.needed_on, 0, 0, i.number || ' ' || i.title from en_interfaces i where i.status = 'open' and i.giver_id is not null and i.needed_on between today - 56 and today + 7) x
      join org_modules o on o.org_id = x.org_id and o.module = 'design' and o.enabled join org_members m on m.org_id = x.org_id and m.user_id = x.who and m.status = 'active' loop
    d := r.due - today;
    continue when r.rec is not null and not (d in (7, 3, 1, 0) or d < 0 and d % 7 = 0);
    insert into notifications(user_id, event, title, body, link, critical, dedupe_key, created_by) values (r.who, case when d < 0 or r.late > 0 then 'overdue' else 'due' end,
      case when r.rec is null then 'Your drawings this week: ' || r.soon || ' due, ' || r.late || ' late' when d < 0 then 'Interface is late: ' || r.head when d = 0 then 'Interface is due today: ' || r.head else 'Interface in ' || d || ' days: ' || r.head end,
      case when r.rec is not null then to_char(r.due, 'DD.MM.YYYY') end, case when r.rec is null then '/app/design/list?mine=1' else '/app/design/interfaces?id=' || r.rec end, false, 'en:' || coalesce(r.rec::text, 'list') || ':' || r.due || ':' || d || ':' || r.who, null)
    on conflict (dedupe_key) do nothing;
    get diagnostics k = row_count; n := n + k;
  end loop;
  return n;
end $$;
do $$ begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'en-remind';
    perform cron.schedule('en-remind', '35 5 * * *', 'select public.en_remind()');
  end if;
end $$;

revoke all on function public.en_plan_fill(), public.en_interface_opened(), public.dc_prints_old(), public.en_remind() from public, anon, authenticated;
revoke all on function public.en_rev_stage(text, text, text, text, boolean), public.en_add_planned(uuid, jsonb), public.en_dates_from_work(uuid), public.en_interface_move(uuid, text, text, date, uuid), public.dc_print_scan(text) from public, anon;
grant execute on function public.en_rev_stage(text, text, text, text, boolean), public.en_add_planned(uuid, jsonb), public.en_dates_from_work(uuid), public.en_interface_move(uuid, text, text, date, uuid), public.dc_print_scan(text) to authenticated;

insert into ops.schema_versions(version) values ('0142_design_prints') on conflict do nothing;
