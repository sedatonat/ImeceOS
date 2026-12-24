-- Completions and handover: the day each system must reach each certificate, the commissioning steps week by week, the papers of the
-- handover file, and the defects of the warranty time. Quality gets the weld log: which joints are welded, which tests are still owed.
-- Everything stands on the systems, certificates, punch items, inspections and locations that already exist.

-- ───────────── Module, permissions, department profile ─────────────
insert into public.modules(code, name_en, name_tr, is_core) values ('completions', 'Commissioning and handover', 'Devreye alma ve teslim', false) on conflict do nothing;
insert into public.org_modules(org_id, module) select id, 'completions' from public.organizations on conflict do nothing;
insert into public.permissions(key, module, name_en, name_tr) values
  ('completions.plan.change', 'completions', 'Handover plan: days, people, commissioning steps', 'Teslim planı: günler, kişiler, devreye alma adımları'),
  ('completions.steps.result', 'completions', 'Commissioning steps: enter the result', 'Devreye alma adımı: sonucu gir'),
  ('completions.papers.change', 'completions', 'Handover file: papers received and accepted', 'Teslim dosyası: evrak listesi, geldi, kabul edildi'),
  ('completions.defects.change', 'completions', 'Warranty defects: record and follow', 'Garanti kusurları: kaydet ve takip et'),
  ('qaqc.welds.change', 'qaqc', 'Weld log: joints, tests, welders', 'Kaynak kaydı: birleşim, test, kaynakçı')
on conflict do nothing;
create or replace function public.core_module_profiles(p_org uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform core_module_profile(p_org, 'contracts', 'contracts_staff', 'Sözleşme ve hukuk', array['contracts.claims.change', 'contracts.instructions.create', 'contracts.instructions.change']);
  perform core_module_profile(p_org, 'tender', 'tender_staff', 'İhale ve teklif', '{}');
  perform core_module_profile(p_org, 'design', 'design_staff', 'Tasarım ve teknik ofis', array['design.questions.change', 'design.interfaces.change']);
  perform core_module_profile(p_org, 'completions', 'completions_staff', 'Devreye alma ve teslim', array['completions.steps.result', 'completions.papers.change', 'completions.defects.change']);
end $$;
select public.core_module_profiles(id) from public.organizations;
insert into public.profile_permissions(org_id, profile_id, permission)
  select a.org_id, a.id, 'qaqc.welds.change' from public.access_profiles a where a.code in ('completions_staff', 'standard') or a.is_system and a.code = 'org_admin' on conflict do nothing;

-- ───────────── Tables ─────────────
-- When a system must have a certificate, and who brings it there.
create table public.cm_targets (
  system_id  uuid not null references public.qc_systems(id) on delete cascade,
  kind       text not null check (kind in ('MC', 'RFC', 'RFSU', 'PHO', 'PAC', 'FAC')),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  project_id uuid not null references public.projects(id) on delete cascade,
  planned_on date not null,
  owner_id   uuid references auth.users(id) on delete set null,
  note       text check (length(note) <= 500),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  primary key (system_id, kind)
);
-- What must be tried before a certificate: pressure test, flushing, energising, a first run …
create table public.cm_steps (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  project_id  uuid not null references public.projects(id) on delete cascade,
  system_id   uuid not null references public.qc_systems(id) on delete cascade,
  stage       text not null check (stage in ('MC', 'RFC', 'RFSU', 'PHO', 'PAC', 'FAC')),       -- the certificate that waits for it
  sort        int not null default 0,
  title       text not null check (btrim(title) <> '' and length(title) <= 200),
  planned_on  date not null,
  first_on    date not null,                                                                      -- the day that was promised first
  done_on     date,
  result      text check (result in ('pass', 'fail')),
  tries       int not null default 0,                                                             -- how often it has failed
  witness     text not null default 'none' check (witness in ('none', 'consultant', 'client', 'authority')),
  vendor_id   uuid references public.vendors(id) on delete set null,
  owner_id    uuid references auth.users(id) on delete set null,
  note        text check (length(note) <= 1000),
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz,
  check ((result = 'pass') = (done_on is not null))
);
create index cm_steps_open on public.cm_steps(project_id, planned_on) where result is distinct from 'pass';
-- A paper of the handover file. Without a system it belongs to the whole project.
create table public.cm_papers (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  project_id  uuid not null references public.projects(id) on delete cascade,
  system_id   uuid references public.qc_systems(id) on delete cascade,
  stage       text not null default 'PAC' check (stage in ('MC', 'RFC', 'RFSU', 'PHO', 'PAC', 'FAC')),
  kind        text not null default 'other' check (kind in ('asbuilt', 'report', 'manual', 'warranty', 'spares', 'training', 'permit', 'other')),
  title       text not null check (btrim(title) <> '' and length(title) <= 200),
  needed_on   date,
  vendor_id   uuid references public.vendors(id) on delete set null,                              -- the firm that must bring it
  owner_id    uuid references auth.users(id) on delete set null,
  document_id uuid references public.dc_documents(id) on delete set null,
  received_on date,
  accepted_on date,
  note        text check (length(note) <= 1000),
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz,
  check (accepted_on is null or received_on is not null)
);
-- A defect that shows itself after the handover, while we are still liable.
create table public.cm_defects (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  project_id  uuid not null references public.projects(id) on delete cascade,
  number      text not null default 'WD-0001',
  system_id   uuid references public.qc_systems(id) on delete set null,
  location_id uuid references public.site_locations(id) on delete set null,
  place       text check (length(place) <= 160),
  title       text not null check (btrim(title) <> '' and length(title) <= 200),
  detail      text check (length(detail) <= 2000),
  reported_on date not null default (now() at time zone 'Europe/Istanbul')::date,
  reported_by text check (length(reported_by) <= 120),
  urgent      boolean not null default false,
  vendor_id   uuid references public.vendors(id) on delete set null,                              -- the firm whose work it is
  owner_id    uuid references auth.users(id) on delete set null,
  due_on      date,
  status      text not null default 'open' check (status in ('open', 'given', 'fixed', 'closed', 'refused')),
  given_on    date,
  fixed_on    date,
  closed_on   date,
  closing_note text check (length(closing_note) <= 1000),                                         -- what was done, or why it is not ours
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz,
  unique (org_id, number)
);

-- ── Weld log ──
-- A welder and the certificate that allows him to weld.
create table public.qc_welders (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  stamp       text not null check (btrim(stamp) <> '' and length(stamp) <= 20),
  name        text not null check (btrim(name) <> '' and length(name) <= 120),
  vendor_id   uuid references public.vendors(id) on delete set null,
  methods     text check (length(methods) <= 80),                                                 -- SMAW, GTAW …
  cert_no     text check (length(cert_no) <= 60),
  cert_until  date,
  active      boolean not null default true,
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz,
  unique (org_id, stamp)
);
-- How much of a kind of joint must be tested, and how many more after each failure.
create table public.qc_weld_classes (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  project_id  uuid not null references public.projects(id) on delete cascade,
  code        text not null check (btrim(code) <> '' and length(code) <= 20),
  name        text check (length(name) <= 160),
  method      text not null default 'RT' check (method in ('RT', 'UT', 'PT', 'MT')),
  pct         numeric(5,2) not null default 10 check (pct between 0 and 100),
  extra       int not null default 2 check (extra between 0 and 10),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz,
  unique (project_id, code)
);
create table public.qc_welds (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  project_id  uuid not null references public.projects(id) on delete cascade,
  system_id   uuid references public.qc_systems(id) on delete set null,
  class_id    uuid references public.qc_weld_classes(id) on delete restrict,
  line        text not null check (btrim(line) <> '' and length(line) <= 60),                     -- pipe line, drawing sheet or member
  number      text not null check (btrim(number) <> '' and length(number) <= 20),
  kind        text not null default 'butt' check (kind in ('butt', 'fillet', 'socket')),
  shop        boolean not null default false,
  size_inch   numeric(7,2) check (size_inch > 0),
  thick_mm    numeric(7,2) check (thick_mm > 0),
  material    text check (length(material) <= 60),
  wps         text check (length(wps) <= 40),
  welder_id   uuid references public.qc_welders(id) on delete restrict,
  welded_on   date,
  visual      text check (visual in ('pass', 'fail')),
  visual_on   date,
  repairs     int not null default 0,
  repaired_on date,
  repair_welder_id uuid references public.qc_welders(id) on delete restrict,                      -- the joint still counts for the one who welded it first
  note        text check (length(note) <= 500),
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz,
  unique (project_id, line, number),
  check (visual is null or welded_on is not null)
);
create index qc_welds_lot on public.qc_welds(project_id, class_id, welder_id);
create table public.qc_weld_tests (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  weld_id     uuid not null references public.qc_welds(id) on delete cascade,
  round       int not null default 0,                                                             -- 0 before any repair, 1 after the first …
  method      text not null check (method in ('RT', 'UT', 'PT', 'MT')),
  tested_on   date not null default (now() at time zone 'Europe/Istanbul')::date,
  result      text not null check (result in ('pass', 'fail')),
  defect      text check (length(defect) <= 200),
  report_no   text check (length(report_no) <= 60),
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);

select public.core_setup_table('cm_targets', null, 'completions.plan.change');
select public.core_setup_table('cm_steps', null, 'completions.plan.change');
select public.core_setup_table('cm_papers', null, 'completions.papers.change');
select public.core_setup_table('cm_defects', null, 'completions.defects.change');
select public.core_setup_table('qc_welders', null, 'qaqc.welds.change');
select public.core_setup_table('qc_weld_classes', null, 'qaqc.welds.change');
select public.core_setup_table('qc_welds', null, 'qaqc.welds.change');
select public.core_setup_table('qc_weld_tests', null, 'qaqc.welds.change');
create trigger zz_doc_number before insert on public.cm_defects for each row execute function public.core_doc_number('number', '^(WD-)(\d+)$', 'org');

-- The project follows the system; the first promised day is kept; a paper without a system keeps the project it was given.
create or replace function public.cm_fill() returns trigger language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Europe/Istanbul')::date;
begin
  if new.system_id is not null then select s.project_id into new.project_id from qc_systems s where s.id = new.system_id; end if;
  if tg_table_name = 'cm_steps' then
    if tg_op = 'INSERT' then new.first_on := coalesce(new.first_on, new.planned_on); else new.first_on := old.first_on; end if;
  elsif tg_table_name = 'cm_papers' then
    -- A paper that is already in document control does not have to be uploaded again.
    if new.received_on is null and exists (select 1 from dc_documents d where d.id = new.document_id and d.current_rev_id is not null) then new.received_on := today; end if;
  elsif tg_table_name = 'cm_defects' then
    if new.status = 'given' and new.vendor_id is null and new.owner_id is null then raise exception 'Say who repairs it'; end if;
    if new.status = 'refused' and nullif(btrim(new.closing_note), '') is null then raise exception 'Say why it is not ours'; end if;
    new.closed_on := case when new.status in ('closed', 'refused') then coalesce(new.closed_on, today) end;
    new.fixed_on := case when new.status in ('fixed', 'closed') then coalesce(new.fixed_on, new.closed_on, today) when new.status = 'refused' then new.fixed_on end;
    new.given_on := case when new.status <> 'open' then coalesce(new.given_on, case when new.status = 'given' then today end) end;
  end if;
  return new;
end $$;
create trigger ab_fill before insert or update on public.cm_targets for each row execute function public.cm_fill();
create trigger ab_fill before insert or update on public.cm_steps for each row execute function public.cm_fill();
create trigger ab_fill before insert or update on public.cm_papers for each row execute function public.cm_fill();
create trigger ab_fill before insert or update on public.cm_defects for each row execute function public.cm_fill();
-- A weld keeps to its own project: system, class.
create or replace function public.qc_weld_check() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.line := upper(btrim(new.line)); new.number := upper(btrim(new.number));
  if new.system_id is not null and not exists (select 1 from qc_systems s where s.id = new.system_id and s.project_id = new.project_id)
     or new.class_id is not null and not exists (select 1 from qc_weld_classes c where c.id = new.class_id and c.project_id = new.project_id) then raise exception 'This system or class belongs to another project'; end if;
  if new.welded_on is not null and new.welder_id is null then raise exception 'Say who welded it'; end if;
  return new;
end $$;
create trigger ab_check before insert or update on public.qc_welds for each row execute function public.qc_weld_check();

-- A test belongs to the present life of the joint: what was found before a repair stays as history.
create or replace function public.qc_weld_test_fill() returns trigger language plpgsql security definer set search_path = public as $$
declare w qc_welds;
begin
  select * into w from qc_welds where id = new.weld_id;
  if w.welded_on is null then raise exception 'This joint is not welded yet'; end if;
  if new.tested_on > (now() at time zone 'Europe/Istanbul')::date then raise exception 'The day of the result cannot be in the future'; end if;
  if tg_op = 'INSERT' then new.round := w.repairs; end if;
  return new;
end $$;
create trigger ab_fill before insert or update on public.qc_weld_tests for each row execute function public.qc_weld_test_fill();
-- The paper is here as soon as its file is.
create or replace function public.cm_paper_came() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update cm_papers set received_on = (now() at time zone 'Europe/Istanbul')::date where id::text = new.doc_id::text and org_id = new.org_id and received_on is null;
  return null;
end $$;
create trigger cm_paper_came after insert on public.attachments for each row when (new.doc_type = 'cm_paper') execute function public.cm_paper_came();
create or replace function public.core_file_perm(p_type text) returns text language sql immutable set search_path = public as $$
  select case p_type when 'ct_claim' then 'contracts.claims.change' when 'ct_instruction' then 'contracts.instructions.create' when 'ct_paper' then 'contracts.papers.manage' when 'ct_case' then 'contracts.cases.manage'
    when 'td_tender' then 'tender.tenders.change' when 'cm_step' then 'completions.steps.result' when 'cm_paper' then 'completions.papers.change' when 'cm_defect' then 'completions.defects.change'
    when 'qc_weld' then 'qaqc.welds.change' when 'qc_welder' then 'qaqc.welds.change' end
$$;

-- ───────────── How far a joint is, and the tests still owed ─────────────
create view public.v_qc_welds with (security_invoker = true) as
  select w.id, w.org_id, w.project_id, w.system_id, w.class_id, w.line, w.number, w.kind, w.shop, w.size_inch, w.thick_mm, w.material, w.wps, w.welder_id, w.welded_on, w.visual, w.visual_on, w.repairs, w.repaired_on, w.repair_welder_id, w.note,
    c.code as class_code, c.method, c.pct, c.extra, coalesce(t.tested, false) as tested, coalesce(t.first_result = 'fail', false) as failed, t.last_on, t.last_report, t.last_defect,
    case when w.welded_on is null then 'planned'
      when w.visual = 'fail' or t.bad_now then 'repair'
      when w.visual is null then 'visual'
      when t.good_now is not true and (t.bad_before or c.pct = 100) then 'test'          -- repaired after a bad test, or a class where every joint is tested
      else 'ok' end as state
  from public.qc_welds w left join public.qc_weld_classes c on c.id = w.class_id
    left join lateral (select bool_or(q.method = c.method) as tested, (array_agg(q.result order by q.round, q.tested_on, q.created_at) filter (where q.method = c.method))[1] as first_result, max(q.tested_on) as last_on,
        (array_agg(q.report_no order by q.tested_on desc, q.created_at desc))[1] as last_report, (array_agg(q.defect order by q.tested_on desc, q.created_at desc) filter (where q.result = 'fail'))[1] as last_defect,
        bool_or(q.round = w.repairs and q.result = 'fail') as bad_now, bool_or(q.round < w.repairs and q.result = 'fail') as bad_before, bool_or(q.round = w.repairs and q.method = c.method and q.result = 'pass') as good_now
      from public.qc_weld_tests q where q.weld_id = w.id) t on true;
-- One welder's joints of one class: the share that must be tested, and the extra joints for every one that failed its first test.
create view public.v_qc_weld_lots with (security_invoker = true) as
  select x.*, greatest(0, x.required - x.tested) as owed from (
    select v.org_id, v.project_id, v.class_id, v.welder_id, v.class_code, v.method, v.pct, v.extra, count(*)::int as welded, count(*) filter (where v.tested)::int as tested, count(*) filter (where v.failed)::int as failed,
      least(count(*), ceil(count(*) * v.pct / 100) + count(*) filter (where v.failed) * v.extra)::int as required, max(v.welded_on) as last_on
    from public.v_qc_welds v where v.class_id is not null and v.welder_id is not null and v.welded_on is not null group by 1, 2, 3, 4, 5, 6, 7, 8) x;

-- How many joints are where, without sending the joints themselves.
create or replace function public.qc_weld_totals(p_project uuid, p_system uuid default null) returns jsonb
language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_object_agg(x.state, x.n), '{}') from (select state, count(*)::int as n from v_qc_welds where project_id = p_project and (p_system is null or system_id = p_system) group by 1) x
$$;
-- A joint that was opened and welded again: it is looked at and tested anew.
create or replace function public.qc_weld_repair(p_id uuid, p_on date default null, p_welder uuid default null) returns void
language plpgsql security invoker set search_path = public as $$
declare today date := (now() at time zone 'Europe/Istanbul')::date;
begin
  if coalesce(p_on, today) > today then raise exception 'The day of the result cannot be in the future'; end if;
  if (select state from v_qc_welds where id = p_id) is distinct from 'repair' then raise exception 'This joint does not wait for a repair'; end if;
  update qc_welds set repairs = repairs + 1, repaired_on = coalesce(p_on, today), repair_welder_id = coalesce(p_welder, welder_id), visual = null, visual_on = null where id = p_id;
  if not found then raise exception 'You are not authorised' using errcode = '42501'; end if;
end $$;
-- Joints pasted from Excel. A joint that is known already takes only what was filled in; names that are not known are handed back.
create or replace function public.qc_add_welds(p_project uuid, p_rows jsonb) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare r jsonb; cls uuid; sys uuid; who uuid; added int := 0; changed int := 0; unknown text[] := '{}'; fresh boolean; org uuid := current_org();
begin
  if not has_perm(org, 'qaqc.welds.change') then raise exception 'You are not authorised' using errcode = '42501'; end if;
  if jsonb_array_length(p_rows) > 5000 then raise exception 'At most 5000 rows in one go'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    continue when coalesce(btrim(r->>'line'), '') = '' or coalesce(btrim(r->>'number'), '') = '';
    cls := null; sys := null; who := null;
    if r->>'class' is not null then select id into cls from qc_weld_classes where project_id = p_project and upper(code) = upper(btrim(r->>'class')); if cls is null then unknown := unknown || (r->>'class'); end if; end if;
    if r->>'system' is not null then select id into sys from qc_systems where project_id = p_project and upper(code) = upper(btrim(r->>'system')); if sys is null then unknown := unknown || (r->>'system'); end if; end if;
    if r->>'welder' is not null then select id into who from qc_welders where org_id = org and upper(stamp) = upper(btrim(r->>'welder')); if who is null then unknown := unknown || (r->>'welder'); end if; end if;
    insert into qc_welds as w (project_id, system_id, class_id, line, number, kind, size_inch, thick_mm, material, wps, welder_id, welded_on)
      values (p_project, sys, cls, upper(btrim(r->>'line')), upper(btrim(r->>'number')), coalesce(r->>'kind', 'butt'), (r->>'size_inch')::numeric, (r->>'thick_mm')::numeric, r->>'material', r->>'wps', who, case when who is not null then (r->>'welded_on')::date end)
      on conflict (project_id, line, number) do update set system_id = coalesce(excluded.system_id, w.system_id), class_id = coalesce(excluded.class_id, w.class_id), size_inch = coalesce(excluded.size_inch, w.size_inch), thick_mm = coalesce(excluded.thick_mm, w.thick_mm),
        material = coalesce(excluded.material, w.material), wps = coalesce(excluded.wps, w.wps), welder_id = coalesce(excluded.welder_id, w.welder_id), welded_on = coalesce(excluded.welded_on, w.welded_on)
      returning w.xmax = 0 into fresh;
    if fresh then added := added + 1; else changed := changed + 1; end if;
  end loop;
  return jsonb_build_object('added', added, 'changed', changed, 'unknown', to_jsonb((select coalesce(array_agg(distinct u), '{}') from unnest(unknown) u)));
end $$;

-- ───────────── What still stands before a certificate ─────────────
-- One place counts it for any number of systems: a system with its sub-systems, and every place below the ones it covers.
create or replace function public.cm_counts(p_ids uuid[]) returns table(system_id uuid, punch_a int, punch_b int, punch_c int, inspections int, wet int, ncrs int, welds int, tests int)
language sql stable security definer set search_path = public as $$
  with recursive s as (
    select x.id as root, y.id, y.location_ids from qc_systems x join qc_systems y on y.id = x.id or y.parent_id = x.id where x.id = any(p_ids)
  ), l(root, id) as (
    select s.root, u.id from s cross join lateral unnest(s.location_ids) u(id)
    union select l.root, c.id from l join site_locations c on c.parent_id = l.id
  ), p as (
    select s.root, q.id, q.category from s join qc_punch q on q.system_id = s.id where q.status not in ('CLOSED', 'VOID')
    union select l.root, q.id, q.category from l join qc_punch q on q.location_id = l.id where q.status not in ('CLOSED', 'VOID')
  ), pn as (select root, count(*) filter (where category = 'A')::int as a, count(*) filter (where category = 'B')::int as b, count(*) filter (where category = 'C')::int as c from p group by 1
  ), i as (
    select s.root, q.id, q.status, q.result from s join qc_inspections q on q.system_id = s.id where q.status not in ('CANCELLED', 'DRAFT') and (q.result is null or q.result = 'C' or q.status = 'AWAIT_WET')
    union select l.root, q.id, q.status, q.result from l join qc_inspections q on q.location_id = l.id where q.status not in ('CANCELLED', 'DRAFT') and (q.result is null or q.result = 'C' or q.status = 'AWAIT_WET')
  ), ni as (
    select i.root, count(*) filter (where (i.result is null or i.result = 'C') and not exists (select 1 from qc_inspections c where c.parent_id = i.id and c.result in ('A', 'B')))::int as n, count(*) filter (where i.status = 'AWAIT_WET')::int as wet from i group by 1
  ), nc as (select l.root, count(distinct q.id)::int as n from l join ncr q on q.location_id = l.id where q.status not in ('closed', 'void') and q.severity in ('major', 'critical') group by 1
  ), w as (select s.root, q.class_id, q.welder_id, q.state from s join v_qc_welds q on q.system_id = s.id
  ), wn as (select root, count(*) filter (where state <> 'ok')::int as n from w group by 1
  ), wt as (select d.root, sum(o.owed)::int as n from (select distinct root, class_id, welder_id from w) d join v_qc_weld_lots o on o.class_id = d.class_id and o.welder_id = d.welder_id group by 1)
  select r.id, coalesce(pn.a, 0), coalesce(pn.b, 0), coalesce(pn.c, 0), coalesce(ni.n, 0), coalesce(ni.wet, 0), coalesce(nc.n, 0), coalesce(wn.n, 0), coalesce(wt.n, 0)
    from (select distinct root as id from s) r left join pn on pn.root = r.id left join ni on ni.root = r.id left join nc on nc.root = r.id left join wn on wn.root = r.id left join wt on wt.root = r.id
$$;
-- One row for everything that keeps one certificate of one system from being signed.
create or replace function public.cm_blocks(p_ids uuid[]) returns table(system_id uuid, kind text, ord int, what text, n int, cats text)
language sql stable security definer set search_path = public as $$
  with k(kind, ord, before) as (values ('MC', 1, null), ('RFC', 2, 'MC'), ('RFSU', 3, 'RFC'), ('PHO', 1, null), ('PAC', 4, 'RFSU'), ('FAC', 5, 'PAC')),
    kids as (select x.id as root, y.id from qc_systems x join qc_systems y on y.id = x.id or y.parent_id = x.id where x.id = any(p_ids)),
    st as (select kids.root, q.stage, count(*)::int as n from kids join cm_steps q on q.system_id = kids.id where q.result is distinct from 'pass' group by 1, 2),
    -- a paper for the whole project stands before every system of it
    pa as (select u.root, u.stage, count(*)::int as n from (select kids.root, q.stage from kids join cm_papers q on q.system_id = kids.id where q.accepted_on is null
        union all select x.id, q.stage from qc_systems x join cm_papers q on q.project_id = x.project_id and q.system_id is null where x.id = any(p_ids) and q.accepted_on is null) u group by 1, 2),
    df as (select kids.root, count(*)::int as n from kids join cm_defects q on q.system_id = kids.id where q.status in ('open', 'given', 'fixed') group by 1)
  select c.system_id, k.kind, b.ord, b.what, b.n, b.cats from cm_counts(p_ids) c cross join k
    cross join lateral (values
      (1, 'punch', case k.kind when 'MC' then c.punch_a when 'FAC' then c.punch_a + c.punch_b + c.punch_c else c.punch_a + c.punch_b end, case k.kind when 'MC' then 'A' when 'FAC' then 'A/B/C' else 'A/B' end),
      (2, 'inspection', c.inspections, null), (3, 'wet', c.wet, null), (4, 'ncr', c.ncrs, null), (5, 'weld', c.welds, null), (6, 'weldtest', c.tests, null),
      (7, 'step', (select sum(st.n)::int from st join k e on e.kind = st.stage where st.root = c.system_id and e.ord <= k.ord), null),
      (8, 'paper', (select sum(pa.n)::int from pa join k e on e.kind = pa.stage where pa.root = c.system_id and e.ord <= k.ord), null),
      (9, 'defect', case when k.kind = 'FAC' then (select df.n from df where df.root = c.system_id) end, null),
      (10, 'cert', case when k.before is not null and not exists (select 1 from qc_certificates q where q.system_id = c.system_id and q.kind = k.before and q.status = 'SIGNED') then 1 end, k.before)) b(ord, what, n, cats)
   where b.n > 0 and not (b.what = 'cert' and k.kind = 'PAC' and exists (select 1 from qc_systems x where x.id = c.system_id and x.kind in ('BUILDING', 'INFRA')))   -- a building has no start-up
$$;
-- The same list in words, for the signature itself.
create or replace function public.qc_system_blockers(sys uuid, k text) returns text[]
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.core_require_mine('qc_systems', 'id', sys::text);
  return (select coalesce(array_agg(case b.what when 'punch' then format('%s open punch items (%s)', b.n, b.cats) when 'inspection' then format('%s inspections without a result or rejected', b.n) when 'wet' then format('%s inspections are missing the wet-signed form', b.n)
      when 'ncr' then format('%s open major/critical NCRs', b.n) when 'weld' then format('%s welds are not accepted yet', b.n) when 'weldtest' then format('%s weld tests are still owed', b.n) when 'step' then format('%s commissioning steps are not finished', b.n)
      when 'paper' then format('%s papers of the handover file are not accepted', b.n) when 'defect' then format('%s warranty defects are still open', b.n) else case b.cats when 'PAC' then 'Provisional acceptance (PAC) is not signed' else format('The %s certificate is not signed', b.cats) end end order by b.ord), '{}')
    from cm_blocks(array[sys]) b where b.kind = k);
end $$;
-- All systems at once, for the board. One value, so that a long list is not cut.
create or replace function public.cm_status(p_project uuid default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('s', b.system_id, 'k', b.kind, 'w', b.what, 'n', b.n, 'c', b.cats) order by b.ord), '[]')
    from cm_blocks((select array_agg(id) from qc_systems where org_id = current_org() and (p_project is null or project_id = p_project))) b join qc_systems s on s.id = b.system_id
   where is_active() and not core_is_external() and (b.kind in ('PAC', 'FAC') or (b.kind = 'PHO') = (s.kind in ('BUILDING', 'INFRA')))
$$;
-- What a system's handover file already holds, counted from the records themselves.
create or replace function public.cm_file_counts(p_project uuid) returns table(system_id uuid, inspections int, inspections_ok int, punch int, punch_ok int, steps int, steps_ok int, welds int, welds_ok int, certs int, drawings int, drawings_ok int)
language sql stable security invoker set search_path = public as $$
  select s.id, i.n, i.ok, p.n, p.ok, t.n, t.ok, w.n, w.ok, c.n, d.n, d.ok from qc_systems s
    cross join lateral (select count(*)::int as n, count(*) filter (where q.result in ('A', 'B'))::int as ok from qc_inspections q where q.system_id = s.id and q.status not in ('CANCELLED', 'DRAFT')
        and not exists (select 1 from qc_inspections x where x.parent_id = q.id)) i          -- of an inspection that was repeated only the last one counts
    cross join lateral (select count(*)::int as n, count(*) filter (where q.status = 'CLOSED')::int as ok from qc_punch q where q.system_id = s.id and q.status <> 'VOID') p
    cross join lateral (select count(*)::int as n, count(*) filter (where q.result = 'pass')::int as ok from cm_steps q where q.system_id = s.id) t
    cross join lateral (select count(*)::int as n, count(*) filter (where q.state = 'ok')::int as ok from v_qc_welds q where q.system_id = s.id) w
    cross join lateral (select count(*)::int as n from qc_certificates q where q.system_id = s.id and q.status = 'SIGNED') c
    cross join lateral (select count(*)::int as n, count(*) filter (where q.place = 'done')::int as ok from v_en_documents q where q.project_id = s.project_id and q.discipline = any(case s.kind when 'BUILDING' then array['ARC', 'STR', 'CIV'] when 'INFRA' then array['CIV'] else array[s.discipline] end)) d
   where s.project_id = p_project
$$;

-- ───────────── Steps people take ─────────────
create or replace function public.cm_step_result(p_id uuid, p_result text, p_on date default null, p_note text default null, p_next date default null) returns void
language plpgsql security definer set search_path = public as $$
declare s cm_steps; today date := (now() at time zone 'Europe/Istanbul')::date; d date := coalesce(p_on, today); why text := nullif(btrim(p_note), ''); r record;
begin
  select * into s from cm_steps where id = p_id and org_id = current_org() for update;
  if s.id is null or not is_active() or core_is_external() then raise exception 'Record not found'; end if;
  if not (has_perm(s.org_id, 'completions.steps.result') or has_perm(s.org_id, 'completions.plan.change')) then raise exception 'You are not authorised' using errcode = '42501'; end if;
  if d > today then raise exception 'The day of the result cannot be in the future'; end if;
  if p_result = 'pass' then
    update cm_steps set result = 'pass', done_on = d, note = coalesce(why, note) where id = s.id;
  elsif p_result = 'fail' then
    if why is null then raise exception 'Say why it failed'; end if;
    if p_next is null or p_next < today then raise exception 'Enter the day of the next try'; end if;
    update cm_steps set result = 'fail', done_on = null, tries = tries + 1, planned_on = p_next, note = left(concat_ws(E'\n', to_char(d, 'DD.MM.YYYY') || ': ' || why, note), 1000) where id = s.id;
    for r in select distinct u.id from (values (s.owner_id), ((select t.owner_id from cm_targets t where t.system_id = s.system_id and t.kind = s.stage))) u(id) join org_members m on m.org_id = s.org_id and m.user_id = u.id and m.status = 'active' where u.id is distinct from auth.uid() loop
      insert into notifications(user_id, event, title, body, link, critical, dedupe_key, created_by) values (r.id, 'info', 'Commissioning step failed: ' || (select y.code from qc_systems y where y.id = s.system_id) || ' ' || s.title, why, '/app/completions/weeks?p=' || s.project_id || '&id=' || s.id, false, 'cm:' || s.id || ':' || (s.tries + 1) || ':' || r.id, auth.uid()) on conflict (dedupe_key) do nothing;
    end loop;
  else
    update cm_steps set result = null, done_on = null where id = s.id;
  end if;
end $$;
-- The days of all certificates counted back from the day the contract ends; days that are there already stay.
create or replace function public.cm_days_from_contract(p_project uuid) returns int
language plpgsql security definer set search_path = public as $$
declare e date; m int; n int;
begin
  if not has_perm(current_org(), 'completions.plan.change') then raise exception 'You are not authorised' using errcode = '42501'; end if;
  select c.end_date + coalesce((select sum(x.eot_granted_days) from fin_change_events x where x.project_id = c.project_id and x.status <> 'void'), 0)::int, coalesce(t.defects_months, 12) into e, m
    from fin_prime_contracts c left join ct_terms t on t.contract_id = c.id where c.project_id = p_project and c.org_id = current_org() order by c.created_at limit 1;
  if e is null then raise exception 'The contract of this project has no end date'; end if;
  insert into cm_targets(system_id, kind, project_id, planned_on)
    select s.id, k.kind, s.project_id, case when k.kind = 'FAC' then (e + make_interval(months => m))::date else e - k.days end
      from qc_systems s join (values ('MC', 90, false), ('RFC', 60, false), ('RFSU', 30, false), ('PHO', 45, true), ('PAC', 0, null), ('FAC', 0, null)) k(kind, days, building) on k.building is null or k.building = (s.kind in ('BUILDING', 'INFRA'))
     where s.project_id = p_project and s.org_id = current_org() on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
-- The person who is to repair a warranty defect hears of it at once.
create or replace function public.cm_defect_told() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.owner_id is not null and new.status in ('open', 'given') and new.owner_id is distinct from auth.uid() and (tg_op = 'INSERT' or old.owner_id is distinct from new.owner_id)
     and exists (select 1 from org_members m where m.org_id = new.org_id and m.user_id = new.owner_id and m.status = 'active') then
    insert into notifications(user_id, event, title, body, link, critical, dedupe_key, created_by) values (new.owner_id, 'info', 'Warranty defect for you: ' || new.number || ' ' || new.title, to_char(new.due_on, 'DD.MM.YYYY'), '/app/completions/warranty?id=' || new.id, new.urgent, 'wd:' || new.id || ':' || new.owner_id || ':' || clock_timestamp(), auth.uid()) on conflict (dedupe_key) do nothing;
  end if;
  return null;
end $$;
create trigger zz_told after insert or update on public.cm_defects for each row execute function public.cm_defect_told();

-- ───────────── Reminders ─────────────
-- A certificate a week ahead, the day before, on the day and weekly while it is late; once when nothing stands in its way any more; the rest of the week on Monday in one line.
create or replace function public.cm_remind() returns int
language plpgsql security definer set search_path = public as $$
declare r record; today date := (now() at time zone 'Europe/Istanbul')::date; n int := 0; k int; d int;
begin
  for r in with t as (select t.*, p.job_no || ' ' || s.name || ' · ' || t.kind as head from cm_targets t join qc_systems s on s.id = t.system_id join projects p on p.id = t.project_id
        where t.owner_id is not null and not exists (select 1 from qc_certificates c where c.system_id = t.system_id and c.kind = t.kind and c.status in ('SUBMITTED', 'SIGNED'))),
      x as (select t.org_id, 'day' as what, t.system_id || ':' || t.kind as rec, t.owner_id as who, t.planned_on as due, 0 as late, 0 as soon, t.head, '/app/completions?p=' || t.project_id || '&s=' || t.system_id || '&k=' || t.kind as link from t where t.planned_on between today - 56 and today + 7
        union all select t.org_id, 'ready', t.system_id || ':' || t.kind || ':' || to_char(today, 'YYYYMM'), t.owner_id, today, 0, 0, t.head, '/app/completions?p=' || t.project_id || '&s=' || t.system_id || '&k=' || t.kind from t
          where t.planned_on <= today + 60 and not exists (select 1 from cm_blocks(array[t.system_id]) b where b.kind = t.kind)
        union all select y.org_id, 'week', 'week', y.owner_id, today, count(*) filter (where y.due < today)::int, count(*) filter (where y.due >= today)::int, '', '/app/completions/weeks?mine=1' from (
            select org_id, owner_id, planned_on as due from cm_steps where result is distinct from 'pass' union all select org_id, owner_id, needed_on from cm_papers where accepted_on is null union all select org_id, owner_id, due_on from cm_defects where status in ('open', 'given')) y
          where extract(isodow from today) = 1 and y.owner_id is not null and y.due <= today + 6 group by 1, 4)
      select x.* from x join org_modules o on o.org_id = x.org_id and o.module = 'completions' and o.enabled join org_members m on m.org_id = x.org_id and m.user_id = x.who and m.status = 'active' loop
    d := r.due - today;
    continue when r.what = 'day' and not (d in (7, 1, 0) or d < 0 and d % 7 = 0);
    insert into notifications(user_id, event, title, body, link, critical, dedupe_key, created_by) values (r.who, case when d < 0 or r.late > 0 then 'overdue' when r.what = 'ready' then 'info' else 'due' end,
      case r.what when 'ready' then 'Certificate can be signed now: ' || r.head when 'week' then 'Your handover work this week: ' || r.soon || ' due, ' || r.late || ' late'
        else case when d < 0 then 'Certificate is late: ' || r.head when d = 0 then 'Certificate is due today: ' || r.head else 'Certificate in ' || d || ' days: ' || r.head end end,
      case when r.what = 'day' then to_char(r.due, 'DD.MM.YYYY') end, r.link, false, 'cm:' || r.what || ':' || r.rec || ':' || case r.what when 'ready' then '' else r.due || ':' || d end || ':' || r.who, null)
    on conflict (dedupe_key) do nothing;
    get diagnostics k = row_count; n := n + k;
  end loop;
  return n;
end $$;
do $$ begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'cm-remind';
    perform cron.schedule('cm-remind', '40 5 * * *', 'select public.cm_remind()');
  end if;
end $$;

revoke all on function public.cm_fill(), public.qc_weld_check(), public.qc_weld_test_fill(), public.cm_paper_came(), public.cm_defect_told(), public.cm_remind(), public.cm_counts(uuid[]), public.cm_blocks(uuid[]) from public, anon, authenticated;
revoke all on function public.qc_weld_repair(uuid, date, uuid), public.qc_add_welds(uuid, jsonb), public.qc_weld_totals(uuid, uuid), public.cm_status(uuid), public.cm_file_counts(uuid), public.cm_step_result(uuid, text, date, text, date), public.cm_days_from_contract(uuid) from public, anon;
grant execute on function public.qc_weld_repair(uuid, date, uuid), public.qc_add_welds(uuid, jsonb), public.qc_weld_totals(uuid, uuid), public.cm_status(uuid), public.cm_file_counts(uuid), public.cm_step_result(uuid, text, date, text, date), public.cm_days_from_contract(uuid) to authenticated;
revoke all on public.v_qc_welds, public.v_qc_weld_lots from anon;
grant select on public.v_qc_welds, public.v_qc_weld_lots to authenticated, service_role;

insert into ops.schema_versions(version) values ('0143_completions_welds') on conflict do nothing;
