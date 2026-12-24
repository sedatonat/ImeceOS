-- Tender and estimating: the file of a tender (dates, decision, papers, questions), the priced bill built on our own production
-- and past purchases, what came out of it, and the hand-over to the project. It stands on the opportunities that already exist (crm_tenders).

-- ───────────── A new business table in one call ─────────────
-- Company wall, closed to outside users, read and write rule (a permission name, or a condition when it holds a space or a bracket),
-- organisation filled from the linked records, an index on every link, the usual "last change" stamp.
create or replace function public.core_setup_table(p_table text, p_read text, p_write text) returns void
language plpgsql set search_path = public as $$
declare t regclass := ('public.' || quote_ident(p_table))::regclass; r record; fill text := ''; rd text; wr text;
begin
  rd := case when p_read is null then '(select public.is_active())' when p_read ~ '[ (]' then p_read else format('(select public.has_perm(public.current_org(), %L))', p_read) end;
  wr := case when p_write ~ '[ (]' then p_write else format('(select public.has_perm(public.current_org(), %L))', p_write) end;
  execute format('alter table %s enable row level security', t);
  execute format('revoke all on %s from anon', t);
  execute format('create policy org_wall on %s as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()))', t);
  execute format('create policy ext_wall on %s as restrictive for all to public using (not (select public.core_is_external())) with check (not (select public.core_is_external()))', t);
  execute format('create policy read on %s for select to authenticated using (%s)', t, rd);
  if p_write is not null then
    execute format('create policy add on %s for insert to authenticated with check (%s)', t, wr);
    execute format('create policy change on %s for update to authenticated using (%s) with check (%s)', t, wr, wr);
    execute format('create policy remove on %s for delete to authenticated using (%s)', t, wr);
  end if;
  for r in select a.attname as col, c.confrelid as parent, (select attname from pg_attribute where attrelid = c.confrelid and attnum = c.confkey[1]) as pk,
             exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1]) as indexed
      from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.conrelid = t and c.contype = 'f' and array_length(c.conkey, 1) = 1 order by a.attnum loop
    if not r.indexed then execute format('create index %I on %s(%I)', left(p_table || '_' || r.col, 63), t, r.col); end if;
    if r.col <> 'org_id' and (select relnamespace from pg_class where oid = r.parent) = 'public'::regnamespace
       and exists (select 1 from pg_attribute where attrelid = r.parent and attname = 'org_id' and not attisdropped) then
      fill := fill || format(', %L', r.col || ':' || (select relname from pg_class where oid = r.parent) || ':' || r.pk);
    end if;
  end loop;
  execute format('create trigger aa_fill_org before insert or update on %s for each row execute function public.core_fill_wall(''org_id''%s)', t, fill);
  if exists (select 1 from pg_attribute where attrelid = t and attname = 'updated_at' and not attisdropped) then
    execute format('create trigger zz_touch before insert or update on %s for each row execute function public.core_touch()', t);
  end if;
end $$;
revoke all on function public.core_setup_table(text, text, text) from public, anon, authenticated;

-- What the signed-in person may do in one module: one call for a whole page.
create or replace function public.core_my_rights(p_module text) returns text[]
language sql stable security invoker set search_path = public as $$
  select coalesce(array_agg(p.key order by p.key), '{}') from permissions p where p.module = p_module and has_perm(current_org(), p.key)
$$;
revoke all on function public.core_my_rights(text) from public, anon;
grant execute on function public.core_my_rights(text) to authenticated;

-- ───────────── Module, permissions, department profile ─────────────
insert into public.modules(code, name_en, name_tr, is_core) values ('tender', 'Tender and estimating', 'İhale ve keşif', false) on conflict do nothing;
insert into public.org_modules(org_id, module) select id, 'tender' from public.organizations on conflict do nothing;
insert into public.permissions(key, module, name_en, name_tr) values
  ('tender.tenders.view', 'tender', 'Tenders: view', 'İhaleler: gör'),
  ('tender.tenders.change', 'tender', 'Tenders: dates, papers, questions, result', 'İhaleler: tarih, belge, soru, sonuç'),
  ('tender.tenders.decide', 'tender', 'Tenders: decide to bid or not', 'İhaleler: girip girmemeye karar ver'),
  ('tender.prices.change', 'tender', 'Tender price: bill and unit prices', 'Teklif fiyatı: keşif ve birim fiyatlar'),
  ('tender.handover.run', 'tender', 'Won tender: hand over to the project', 'Kazanılan iş: projeye devret')
on conflict do nothing;
create or replace function public.core_module_profiles(p_org uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform core_module_profile(p_org, 'contracts', 'contracts_staff', 'Sözleşme ve hukuk', array['contracts.claims.change', 'contracts.instructions.create', 'contracts.instructions.change']);
  perform core_module_profile(p_org, 'tender', 'tender_staff', 'İhale ve teklif', '{}');
end $$;
select public.core_module_profiles(id) from public.organizations;

-- ───────────── The opportunity itself ─────────────
-- "We did not bid" is not a lost tender: it has its own stage and stays out of the win rate.
alter table public.crm_tenders drop constraint crm_tenders_stage_check, add constraint crm_tenders_stage_check check (stage in ('lead', 'preparing', 'submitted', 'won', 'lost', 'declined'));
do $$ declare p record; begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'crm_tenders' and permissive = 'PERMISSIVE' loop execute format('drop policy %I on public.crm_tenders', p.policyname); end loop; end $$;
create policy read on public.crm_tenders for select to authenticated
  using (((select public.has_perm(public.current_org(), 'maliyet.opportunities.change')) or (select public.has_perm(public.current_org(), 'tender.tenders.view'))) and (select public.can_see_price()));
create policy add on public.crm_tenders for insert to authenticated
  with check ((select public.has_perm(public.current_org(), 'maliyet.opportunities.create')) or (select public.has_perm(public.current_org(), 'tender.tenders.change')));
create policy change on public.crm_tenders for update to authenticated
  using ((select public.has_perm(public.current_org(), 'maliyet.opportunities.change')) or (select public.has_perm(public.current_org(), 'tender.tenders.change')))
  with check ((select public.has_perm(public.current_org(), 'maliyet.opportunities.change')) or (select public.has_perm(public.current_org(), 'tender.tenders.change')));

-- ───────────── File of a tender ─────────────
create table public.td_files (
  tender_id      uuid primary key references public.crm_tenders(id) on delete cascade,
  org_id         uuid not null default public.current_org() references public.organizations(id),
  kind           text not null default 'public' check (kind in ('public', 'invited', 'private', 'negotiated')),
  work_type      text not null default 'building' check (work_type in ('building', 'infrastructure', 'energy', 'industrial', 'marine', 'other')),
  country        text check (country ~ '^[A-Z]{2}$'),
  place          text check (length(place) <= 160),
  lead_id        uuid references auth.users(id) on delete set null,
  -- dates; the bid day itself is crm_tenders.due_date
  docs_on        date,
  visit_on       date,
  questions_by   date,
  opens_on       date,
  valid_until    date,
  starts_on      date,
  duration_days  int check (duration_days between 1 and 7300),
  bond_amount    numeric(18,2) check (bond_amount >= 0),
  -- to bid or not
  scores         jsonb not null default '{}' check (jsonb_typeof(scores) = 'object' and length(scores::text) <= 2000),
  decision       text not null default 'open' check (decision in ('open', 'go', 'no_go')),
  decided_by     uuid references auth.users(id) on delete set null,
  decided_on     date,
  decision_note  text check (length(decision_note) <= 1000),
  -- price
  labour_rate    numeric(12,2) check (labour_rate >= 0),              -- cost of one man-hour, in the currency of the tender
  overhead_pct   numeric(6,2) not null default 0 check (overhead_pct between 0 and 200),
  risk_pct       numeric(6,2) not null default 0 check (risk_pct between 0 and 200),
  profit_pct     numeric(6,2) not null default 0 check (profit_pct between -50 and 200),
  -- result
  result_on      date,
  reason         text check (reason in ('price', 'terms', 'finance', 'qualification', 'time', 'client', 'other')),
  bidders        int check (bidders between 1 and 200),
  our_rank       int check (our_rank between 1 and 200),
  winner         text check (length(winner) <= 160),
  winner_amount  numeric(18,2) check (winner_amount >= 0),
  lesson         text check (length(lesson) <= 2000),
  -- hand-over
  project_id     uuid references public.projects(id) on delete set null,
  handed_over_on date,
  handed_over_by uuid references auth.users(id) on delete set null,
  updated_by     uuid references auth.users(id) on delete set null,
  updated_at     timestamptz,
  check (visit_on is null or docs_on is null or visit_on >= docs_on)
);
-- What has to be ready before the bid day: papers, guarantee, prices.
create table public.td_tasks (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  tender_id  uuid not null references public.crm_tenders(id) on delete cascade,
  kind       text not null default 'paper' check (kind in ('paper', 'bond', 'price', 'visit', 'method', 'other')),
  title      text not null check (btrim(title) <> '' and length(title) <= 200),
  due_on     date,
  owner_id   uuid references auth.users(id) on delete set null,
  paper_id   uuid references public.ct_papers(id) on delete set null,   -- one of our papers that expire: it must still be valid on the bid day
  status     text not null default 'open' check (status in ('open', 'done', 'not_needed')),
  done_on    date,
  note       text check (length(note) <= 1000),
  sort       int not null default 0,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  check ((status = 'done') = (done_on is not null))
);
-- Questions to the client before the bid; an answer can change the price.
create table public.td_questions (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org() references public.organizations(id),
  tender_id    uuid not null references public.crm_tenders(id) on delete cascade,
  question     text not null check (btrim(question) <> '' and length(question) <= 2000),
  asked_on     date,
  answer       text check (length(answer) <= 2000),
  answered_on  date,
  price_effect boolean not null default false,
  created_by   uuid default auth.uid() references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_by   uuid references auth.users(id) on delete set null,
  updated_at   timestamptz
);
-- What the price rests on. After the hand-over the project reads this list and says it has seen it.
create table public.td_notes (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  tender_id  uuid not null references public.crm_tenders(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,    -- filled at the hand-over
  kind       text not null default 'assumption' check (kind in ('assumption', 'exclusion', 'promise', 'risk')),
  body       text not null check (btrim(body) <> '' and length(body) <= 1000),
  seen_by    uuid references auth.users(id) on delete set null,
  seen_on    date,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
-- The bill. A unit price is made of man-hours, material, machine and subcontract, each for one unit.
create table public.td_items (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org() references public.organizations(id),
  tender_id    uuid not null references public.crm_tenders(id) on delete cascade,
  sort         int not null default 0,
  code         text check (length(code) <= 40),
  section      text check (length(section) <= 120),
  description  text not null check (btrim(description) <> '' and length(description) <= 500),
  unit         text check (length(unit) <= 20),
  qty          numeric(18,3) not null default 0 check (qty >= 0),
  work_code    text check (length(work_code) <= 40),                    -- our own work item: production rates and the budget
  labour_hours numeric(12,4) check (labour_hours >= 0),
  material     numeric(18,4) check (material >= 0),
  machine      numeric(18,4) check (machine >= 0),
  subcontract  numeric(18,4) check (subcontract >= 0),
  source       text check (source in ('own_rate', 'purchase', 'quote', 'estimate')),
  source_note  text check (length(source_note) <= 300),
  updated_by   uuid references auth.users(id) on delete set null,
  updated_at   timestamptz
);
create index td_items_order on public.td_items(tender_id, sort);

select public.core_setup_table('td_files', '((select public.has_perm(public.current_org(), ''maliyet.opportunities.change'')) or (select public.has_perm(public.current_org(), ''tender.tenders.view''))) and (select public.can_see_price())',
  '(select public.has_perm(public.current_org(), ''tender.tenders.change'')) or (select public.has_perm(public.current_org(), ''tender.tenders.decide'')) or (select public.has_perm(public.current_org(), ''tender.prices.change''))');
select public.core_setup_table('td_tasks', 'tender.tenders.view', 'tender.tenders.change');
select public.core_setup_table('td_questions', 'tender.tenders.view', 'tender.tenders.change');
select public.core_setup_table('td_notes', '(select public.has_perm(public.current_org(), ''tender.tenders.view'')) or (project_id is not null and (select public.is_active()))', 'tender.tenders.change');
select public.core_setup_table('td_items', '(select public.has_perm(public.current_org(), ''tender.tenders.view'')) and (select public.can_see_price())', 'tender.prices.change');

-- Deciding to bid is its own permission; price settings belong to the people who price.
create or replace function public.td_file_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare o td_files; me uuid := auth.uid();
begin
  if tg_op = 'UPDATE' then o := old; else o.decision := 'open'; o.overhead_pct := 0; o.risk_pct := 0; o.profit_pct := 0; end if;
  if new.decision is distinct from o.decision then
    if me is not null and not has_perm(new.org_id, 'tender.tenders.decide') then raise exception 'You are not allowed to decide whether we bid' using errcode = '42501'; end if;
    if me is not null then new.decided_by := case when new.decision = 'open' then null else me end; new.decided_on := case when new.decision = 'open' then null else (now() at time zone 'Europe/Istanbul')::date end; end if;
    update crm_tenders set stage = case new.decision when 'go' then 'preparing' when 'no_go' then 'declined' else 'lead' end
     where id = new.tender_id and stage = case o.decision when 'no_go' then 'declined' else 'lead' end;
  end if;
  if me is not null and (new.labour_rate, new.overhead_pct, new.risk_pct, new.profit_pct) is distinct from (o.labour_rate, o.overhead_pct, o.risk_pct, o.profit_pct) and not has_perm(new.org_id, 'tender.prices.change') then
    raise exception 'You are not allowed to change the tender price' using errcode = '42501';
  end if;
  if me is not null and (new.project_id, new.handed_over_on) is distinct from (o.project_id, o.handed_over_on) and current_setting('app.td_hand_over', true) is distinct from 'on' then
    raise exception 'A tender is handed over with its own button';
  end if;
  return new;
end $$;
create trigger td_file_guard before insert or update on public.td_files for each row execute function public.td_file_guard();
create or replace function public.td_task_done() returns trigger language plpgsql set search_path = public as $$
begin
  new.done_on := case when new.status = 'done' then coalesce(new.done_on, (now() at time zone 'Europe/Istanbul')::date) end;
  return new;
end $$;
create trigger td_task_done before insert or update on public.td_tasks for each row execute function public.td_task_done();
-- The project of a note is always the project the tender was handed to; a note written later reaches its people too.
create or replace function public.td_note_project() returns trigger language plpgsql security definer set search_path = public as $$
begin
  select f.project_id into new.project_id from td_files f where f.tender_id = new.tender_id and f.handed_over_on is not null;
  return new;
end $$;
create trigger td_note_project before insert or update on public.td_notes for each row execute function public.td_note_project();

-- ───────────── Reading ─────────────
create view public.v_td_tenders with (security_invoker = true) as
select t.id, t.org_id, t.title, t.client, t.contact, t.stage, t.amount, t.currency, t.probability, t.due_date, t.note, t.lost_reason, t.created_by, t.created_at,
  f.kind, f.work_type, f.country, f.place, f.lead_id, f.docs_on, f.visit_on, f.questions_by, f.opens_on, f.valid_until, f.starts_on, f.duration_days, f.bond_amount,
  coalesce(f.scores, '{}') as scores, coalesce(f.decision, case when t.stage in ('lead', 'declined') then 'open' else 'go' end) as decision, f.decided_by, f.decided_on, f.decision_note,
  f.labour_rate, coalesce(f.overhead_pct, 0) as overhead_pct, coalesce(f.risk_pct, 0) as risk_pct, coalesce(f.profit_pct, 0) as profit_pct,
  f.result_on, f.reason, f.bidders, f.our_rank, f.winner, f.winner_amount, f.lesson, f.project_id, f.handed_over_on, f.handed_over_by,
  coalesce(k.total, 0)::int as tasks, coalesce(k.done, 0)::int as tasks_done, coalesce(k.late, 0)::int as tasks_late, coalesce(k.lapsing, 0)::int as papers_lapsing,
  coalesce(i.items, 0)::int as items, coalesce(i.unpriced, 0)::int as unpriced, i.direct
from public.crm_tenders t
left join public.td_files f on f.tender_id = t.id
left join lateral (select count(*) filter (where x.status <> 'not_needed') as total, count(*) filter (where x.status = 'done') as done,
    count(*) filter (where x.status = 'open' and x.due_on < (now() at time zone 'Europe/Istanbul')::date) as late,
    count(*) filter (where x.status <> 'not_needed' and p.expires_on < t.due_date) as lapsing
  from public.td_tasks x left join public.ct_papers p on p.id = x.paper_id where x.tender_id = t.id) k on true
left join lateral (select count(*) as items, count(*) filter (where coalesce(x.labour_hours, x.material, x.machine, x.subcontract) is null) as unpriced,
    sum(x.qty * (coalesce(x.labour_hours, 0) * coalesce(f.labour_rate, 0) + coalesce(x.material, 0) + coalesce(x.machine, 0) + coalesce(x.subcontract, 0))) as direct
  from public.td_items x where x.tender_id = t.id) i on true;
revoke all on public.v_td_tenders from anon;
grant select on public.v_td_tenders to authenticated, service_role;

-- What one unit has cost us in man-hours, project by project: crews' hours against the quantities of the daily reports.
create or replace function public.td_own_rates(p_work text) returns table(project_id uuid, unit text, qty numeric, hours numeric, per_unit numeric, first_day date, last_day date)
language sql stable security invoker set search_path = public as $$
  with l as (select r.project_id, l.unit, sum(l.qty) as qty, min(r.report_date) as a, max(r.report_date) as b from daily_report_lines l join daily_reports r on r.id = l.report_id
              where l.category = 'progress' and l.qty > 0 and l.unit is not null and (l.wps_code = p_work or l.wps_code like p_work || '.%') group by 1, 2),
    h as (select t.project_id, sum(t.headcount * t.hours) as hours from timesheets t where t.wps_code = p_work or t.wps_code like p_work || '.%' group by 1)
  select l.project_id, l.unit, l.qty, h.hours, round(h.hours / l.qty, 3), l.a, l.b from l join h using (project_id) where h.hours > 0 and btrim(p_work) <> '' order by l.b desc
$$;
-- What we paid before: every word of the search has to be in the line. Prices only for people who may see them.
create or replace function public.td_past_prices(p_search text) returns table(id uuid, description text, po_id uuid, po_number text, vendor text, job_no text, bought_on date, qty numeric, unit text, unit_price numeric, currency text)
language sql stable security invoker set search_path = public as $$
  select l.id, l.description, l.po_id, l.po_number, l.vendor_name, l.job_no, coalesce(o.opening_date, o.created_at::date), l.qty, l.unit, l.unit_price, l.currency
  from v_po_lines l join po o on o.id = l.po_id
  where length(btrim(p_search)) >= 2 and not coalesce(l.deleted, false) and l.unit_price > 0 and o.status in ('approved', 'closed')
    and l.description ilike all (array(select '%' || w || '%' from regexp_split_to_table(btrim(p_search), '\s+') w))
  order by 7 desc limit 25
$$;

-- ───────────── Hand-over ─────────────
-- The cost side of the bill becomes the budget of the project (without profit), if asked; the assumptions go to the project's people.
create or replace function public.td_hand_over(p_tender uuid, p_project uuid, p_budget boolean default true) returns int
language plpgsql security definer set search_path = public as $$
declare t crm_tenders; f td_files; n int := 0; v_direct numeric;
begin
  if not has_perm(current_org(), 'tender.handover.run') or not can_see_price() then raise exception 'You are not authorised' using errcode = '42501'; end if;
  select * into t from crm_tenders where id = p_tender and org_id = current_org() for update;
  if t.id is null then raise exception 'Tender not found'; end if;
  if t.stage <> 'won' then raise exception 'Only a won tender can be handed over'; end if;
  if not exists (select 1 from projects where id = p_project and org_id = t.org_id) then raise exception 'Choose the project'; end if;
  insert into td_files(tender_id, org_id) values (t.id, t.org_id) on conflict do nothing;
  select * into f from td_files where tender_id = t.id for update;
  if f.handed_over_on is not null then raise exception 'This tender has already been handed over'; end if;
  select sum(i.qty * (coalesce(i.labour_hours, 0) * coalesce(f.labour_rate, 0) + coalesce(i.material, 0) + coalesce(i.machine, 0) + coalesce(i.subcontract, 0))) into v_direct from td_items i where i.tender_id = t.id;
  if p_budget and v_direct > 0 and exists (select 1 from budget_lines where project_id = p_project) then raise exception 'This project already has a budget. Hand over without the bill, or empty the budget first.'; end if;
  if p_budget then insert into budget_lines(org_id, project_id, wps_code, cost_code, description, original_amount, currency, qty, unit, cost_type)
    select t.org_id, p_project, x.code, x.code, x.name, round(x.amount, 2), t.currency, 1, 'LS', x.typ from (
      select coalesce(nullif(btrim(i.work_code), ''), '00') as code, coalesce(max(w.name), max(i.section), 'Diğer işler') as name, v.typ,
        sum(i.qty * case v.typ when 'LAB' then coalesce(i.labour_hours, 0) * coalesce(f.labour_rate, 0) when 'MAT' then coalesce(i.material, 0) when 'EQP' then coalesce(i.machine, 0) else coalesce(i.subcontract, 0) end) as amount
      from td_items i cross join (values ('LAB'), ('MAT'), ('EQP'), ('SUB')) v(typ) left join work_items w on w.code = btrim(i.work_code) and w.org_id = i.org_id
      where i.tender_id = t.id group by 1, 3
      union all select '00', 'Genel gider payı', 'OVH', v_direct * f.overhead_pct / 100
      union all select '00', 'Risk payı', 'OVH', v_direct * f.risk_pct / 100) x where x.amount > 0;
  get diagnostics n = row_count; end if;
  perform set_config('app.td_hand_over', 'on', true);
  update td_files set project_id = p_project, handed_over_on = (now() at time zone 'Europe/Istanbul')::date, handed_over_by = auth.uid() where tender_id = t.id;
  perform set_config('app.td_hand_over', '', true);
  update td_notes set project_id = p_project where tender_id = t.id;
  return n;
end $$;
-- "I have read it": anyone of the project may say so; only the stamp changes.
create or replace function public.td_note_seen(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_active() or core_is_external() then raise exception 'You are not authorised' using errcode = '42501'; end if;
  update td_notes set seen_by = auth.uid(), seen_on = (now() at time zone 'Europe/Istanbul')::date where id = p_id and org_id = current_org() and project_id is not null and seen_on is null;
end $$;

-- ───────────── Reminders ─────────────
-- The tender lead: site visit, last day for questions, bid day, end of our offer. The person of a task: a week, three days, one day before, then weekly.
create or replace function public.td_remind() returns int
language plpgsql security definer set search_path = public as $$
declare r record; today date := (now() at time zone 'Europe/Istanbul')::date; n int := 0; k int; d int;
begin
  for r in select x.* from (
      select t.org_id, t.id as tender, t.id as rec, v.step, v.due, coalesce(f.lead_id, t.created_by) as who, t.title as head, array[14, 7, 3, 1, 0] as days from crm_tenders t join td_files f on f.tender_id = t.id
        cross join lateral (values ('Site visit', f.visit_on), ('Last day for questions', f.questions_by), ('Bid day', t.due_date), ('Last day of our offer', f.valid_until)) v(step, due)
       where v.due is not null and case when v.step = 'Last day of our offer' then t.stage = 'submitted' else t.stage in ('lead', 'preparing') end
      union all select t.org_id, t.id, k.id, 'Task', k.due_on, coalesce(k.owner_id, f.lead_id, t.created_by), k.title || ' · ' || t.title, array[7, 3, 1, 0] from td_tasks k join crm_tenders t on t.id = k.tender_id left join td_files f on f.tender_id = t.id
       where k.status = 'open' and k.due_on is not null and t.stage in ('lead', 'preparing')) x
      join org_modules o on o.org_id = x.org_id and o.module = 'tender' and o.enabled join org_members m on m.org_id = x.org_id and m.user_id = x.who and m.status = 'active' loop
    d := r.due - today;
    continue when not (d = any(r.days) or (r.step = 'Task' and d < 0 and d >= -56 and d % 7 = 0));
    insert into notifications(user_id, event, title, body, link, critical, dedupe_key, created_by) values (r.who, case when d < 0 then 'overdue' else 'due' end,
      case when d < 0 then 'Tender task is late: ' when r.step = 'Task' and d = 0 then 'Tender task is due today: ' when r.step = 'Task' then 'Tender task in ' || d || ' days: ' when d = 0 then r.step || ' is today: ' else r.step || ' in ' || d || ' days: ' end || r.head,
      to_char(r.due, 'DD.MM.YYYY'), '/app/tender/' || r.tender, r.step = 'Bid day' and d between 0 and 1, 'td:' || r.rec || ':' || r.step || ':' || r.due || ':' || d || ':' || r.who, null)
    on conflict (dedupe_key) do nothing;
    get diagnostics k = row_count; n := n + k;
  end loop;
  return n;
end $$;
do $$ begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'td-remind';
    perform cron.schedule('td-remind', '25 5 * * *', 'select public.td_remind()');
  end if;
end $$;

-- Files of a tender.
create or replace function public.core_file_perm(p_type text) returns text language sql immutable set search_path = public as $$
  select case p_type when 'ct_claim' then 'contracts.claims.change' when 'ct_instruction' then 'contracts.instructions.create' when 'ct_paper' then 'contracts.papers.manage' when 'ct_case' then 'contracts.cases.manage'
    when 'td_tender' then 'tender.tenders.change' end
$$;
create policy td_file_wall on public.attachments as restrictive for all to public
  using (doc_type <> 'td_tender' or exists (select 1 from public.crm_tenders t where t.id = attachments.doc_id)) with check (doc_type <> 'td_tender' or exists (select 1 from public.crm_tenders t where t.id = attachments.doc_id));

revoke all on function public.td_file_guard(), public.td_task_done(), public.td_note_project(), public.td_remind() from public, anon, authenticated;
revoke all on function public.td_own_rates(text), public.td_past_prices(text), public.td_hand_over(uuid, uuid, boolean), public.td_note_seen(uuid) from public, anon;
grant execute on function public.td_own_rates(text), public.td_past_prices(text), public.td_hand_over(uuid, uuid, boolean), public.td_note_seen(uuid) to authenticated;

insert into ops.schema_versions(version) values ('0141_tender') on conflict do nothing;
