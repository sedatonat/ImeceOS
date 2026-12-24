-- The day on site: extra work is written down and signed on the same day, the result of yesterday is known per crew, and the talk before work is on record.
-- Nothing is entered twice: a quantity goes into the daily report, hours come from the timesheets, a signed ticket becomes a change with its lines.

-- ───────────── Permissions ─────────────
insert into public.permissions(key, module, name_en, name_tr) values
  ('saha.tickets.create', 'saha', 'Extra work: write a ticket and have it signed', 'Ek iş: fiş yaz ve imzalat'),
  ('saha.tickets.decide', 'saha', 'Extra work: price it and pass it on', 'Ek iş: fiyatla ve değişikliğe aktar'),
  ('saha.jobs.change', 'saha', 'Crew result: norms, hour cost, firms of the crews', 'Ekip sonucu: normlar, saat maliyeti, ekiplerin firmaları'),
  ('hse.talks.create', 'hse', 'Toolbox talks: record', 'İşbaşı konuşması: kaydet'),
  ('hse.topics.change', 'hse', 'Toolbox talks: topics', 'İşbaşı konuşması: konular')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select a.org_id, a.id, k.key from public.access_profiles a join public.permissions k on k.key in ('saha.tickets.create', 'saha.tickets.decide', 'saha.jobs.change', 'hse.talks.create', 'hse.topics.change')
   where a.code = 'standard' or a.is_system and a.code = 'org_admin' on conflict do nothing;

-- ───────────── Which firm a crew belongs to (empty = our own people) ─────────────
create table public.st_crews (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  project_id uuid not null references public.projects(id) on delete cascade,
  crew       text not null check (btrim(crew) <> '' and length(crew) <= 120),
  vendor_id  uuid not null references public.vendors(id) on delete cascade,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  unique (project_id, crew)
);
select public.core_setup_table('st_crews', null, 'saha.jobs.change');
create or replace function public.st_crew_firm() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.vendor_id is null then select c.vendor_id into new.vendor_id from st_crews c where c.project_id = new.project_id and c.crew = new.crew; end if;
  return new;
end $$;
create trigger ab_crew_firm before insert on public.timesheets for each row execute function public.st_crew_firm();
create index if not exists timesheets_org_day on public.timesheets(org_id, work_date);
-- Every crew that was on site lately, with its latest head count.
create or replace function public.st_crew_list(p_days int default 14) returns table(project_id uuid, crew text, trade text, vendor_id uuid, people int, last_day date)
language sql stable security invoker set search_path = public as $$
  select distinct on (t.project_id, t.crew) t.project_id, t.crew, t.trade, coalesce(t.vendor_id, c.vendor_id), t.headcount, t.work_date
    from timesheets t left join st_crews c on c.project_id = t.project_id and c.crew = t.crew
   where t.work_date between (now() at time zone 'Europe/Istanbul')::date - least(greatest(p_days, 1), 120) and (now() at time zone 'Europe/Istanbul')::date
   order by t.project_id, t.crew, t.work_date desc
$$;

-- ───────────── Extra-work tickets ─────────────
create table public.st_tickets (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null default public.current_org() references public.organizations(id),
  project_id     uuid not null references public.projects(id) on delete restrict,
  number         text not null default 'EW-' || to_char(now() at time zone 'Europe/Istanbul', 'YYYY') || '-0001',
  side           text not null default 'client' check (side in ('client', 'firm')),                   -- client: we did it outside our contract; firm: a firm did it for us
  vendor_id      uuid references public.vendors(id) on delete restrict,
  work_date      date not null default (now() at time zone 'Europe/Istanbul')::date,
  crew           text check (length(crew) <= 120),                                                     -- our crew that did it: these hours do not count against its result
  place          text check (length(place) <= 200),
  work           text not null check (btrim(work) <> '' and length(work) <= 2000),
  asked_by       text check (length(asked_by) <= 160),
  instruction_id uuid references public.ct_instructions(id) on delete set null,
  status         text not null default 'open' check (status in ('open', 'signed', 'refused', 'passed', 'dropped')),
  signer         text check (length(signer) <= 160),
  signer_role    text check (length(signer_role) <= 120),
  signed_at      timestamptz,
  signed_how     text check (signed_how in ('screen', 'paper')),
  signature      text check (length(signature) <= 40000 and signature ~ '^[ML0-9 .]+$'),              -- the strokes drawn on the screen, 320 x 120
  reason         text check (length(reason) <= 1000),                                                  -- why it was not signed, or why it was closed
  currency       text not null default 'TRY' check (currency ~ '^[A-Z]{3}$'),                          -- of the contract, set by the database
  markup_pct     numeric(5,2) not null default 0 check (markup_pct between 0 and 100),
  event_id       uuid references public.fin_change_events(id) on delete set null,
  passed_on      date,
  created_by     uuid default auth.uid() references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_by     uuid references auth.users(id) on delete set null,
  updated_at     timestamptz,
  unique (org_id, number),
  check (side = 'client' or vendor_id is not null),
  check (status <> 'signed' or signed_at is not null),
  check (signed_at is null or btrim(coalesce(signer, '')) <> '' and signed_how is not null),
  check (status not in ('refused', 'dropped') or btrim(coalesce(reason, '')) <> '')
);
create index st_tickets_open on public.st_tickets(org_id, work_date) where status in ('open', 'signed', 'refused');
create table public.st_ticket_lines (
  id        uuid primary key default gen_random_uuid(),
  org_id    uuid not null default public.current_org() references public.organizations(id),
  ticket_id uuid not null references public.st_tickets(id) on delete cascade,
  sort      int not null default 0,
  kind      text not null check (kind in ('labour', 'machine', 'material')),
  what      text not null check (btrim(what) <> '' and length(what) <= 160),
  people    numeric(6,1) check (people > 0),                                                           -- heads or machines; empty for material
  qty       numeric(12,2) not null check (qty > 0),                                                    -- hours of each, or the amount of material
  unit      text not null default 'h' check (btrim(unit) <> '' and length(unit) <= 20),
  total     numeric(16,2) generated always as (coalesce(people, 1) * qty) stored
);
create table public.st_ticket_prices (
  line_id uuid primary key references public.st_ticket_lines(id) on delete cascade,
  org_id  uuid not null default public.current_org() references public.organizations(id),
  rate    numeric(14,2) not null check (rate >= 0)
);
select public.core_setup_table('st_tickets', null, 'saha.tickets.create'), public.core_setup_table('st_ticket_lines', null, 'saha.tickets.create');
select public.core_setup_table('st_ticket_prices', '(select public.can_see_price())', '((select public.can_see_price()) and (select public.has_perm(public.current_org(), ''saha.tickets.decide'')))');
create policy decide on public.st_tickets for update to authenticated using ((select public.has_perm(public.current_org(), 'saha.tickets.decide'))) with check ((select public.has_perm(public.current_org(), 'saha.tickets.decide')));
create trigger zz_doc_number before insert on public.st_tickets for each row execute function public.core_doc_number('number', '^(EW-\d{4}-)(\d+)$', 'org');

-- What somebody signed stays as it was signed.
create or replace function public.st_ticket_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.currency := coalesce((select c.currency from fin_prime_contracts c where c.project_id = new.project_id order by c.created_at limit 1), 'TRY');
  end if;
  if auth.uid() is null then return case when tg_op = 'DELETE' then old else new end; end if;
  if tg_op = 'DELETE' then
    if old.signed_at is not null or old.status = 'passed' then raise exception 'A signed ticket cannot be deleted; close it with a reason.'; end if;
    return old;
  end if;
  if new.work_date > (now() at time zone 'Europe/Istanbul')::date then raise exception 'The day of the work cannot be in the future.'; end if;
  if tg_op = 'UPDATE' then
    if old.status = 'passed' and (new.status, new.markup_pct) is distinct from (old.status, old.markup_pct) then raise exception 'This ticket has already become a change.'; end if;
    if old.signed_at is not null and (new.project_id, new.number, new.side, new.vendor_id, new.work_date, new.crew, new.place, new.work, new.asked_by, new.signer, new.signer_role, new.signed_at, new.signed_how, new.signature, new.currency)
        is distinct from (old.project_id, old.number, old.side, old.vendor_id, old.work_date, old.crew, old.place, old.work, old.asked_by, old.signer, old.signer_role, old.signed_at, old.signed_how, old.signature, old.currency) then
      raise exception 'A signed ticket cannot be changed; write a new one.';
    end if;
    if old.signed_at is null and new.signed_at is not null and not exists (select 1 from st_ticket_lines l where l.ticket_id = new.id) then raise exception 'A ticket without hours, machines or material cannot be signed.'; end if;
    if new.status = 'passed' and new.event_id is null then raise exception 'A ticket is passed on to a change.'; end if;
  end if;
  return new;
end $$;
create trigger ab_guard before insert or update or delete on public.st_tickets for each row execute function public.st_ticket_guard();
create or replace function public.st_line_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and exists (select 1 from st_tickets t where t.id = case when tg_op = 'DELETE' then old.ticket_id else new.ticket_id end and (t.signed_at is not null or t.status = 'passed')) then
    raise exception 'A signed ticket cannot be changed; write a new one.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger ab_guard before insert or update or delete on public.st_ticket_lines for each row execute function public.st_line_guard();

-- Writes a ticket with its lines in one step: at the desk and from the phone.
create or replace function public.st_ticket_save(p_id uuid, p jsonb) returns uuid language plpgsql security invoker set search_path = public as $$
declare v uuid := p_id; r record; n int := 0;
begin
  if nullif(btrim(p->>'work'), '') is null then raise exception 'Write what was done.'; end if;
  if v is null then
    insert into st_tickets(project_id, side, vendor_id, work_date, crew, place, work, asked_by, instruction_id)
      values ((p->>'project')::uuid, coalesce(nullif(p->>'side', ''), 'client'), case when p->>'side' = 'firm' then nullif(p->>'vendor', '')::uuid end, coalesce(nullif(p->>'day', '')::date, (now() at time zone 'Europe/Istanbul')::date), nullif(btrim(p->>'crew'), ''),
        nullif(btrim(p->>'place'), ''), btrim(p->>'work'), nullif(btrim(p->>'asked_by'), ''), nullif(p->>'instruction', '')::uuid) returning id into v;
  else
    update st_tickets set side = coalesce(nullif(p->>'side', ''), side), vendor_id = case when coalesce(nullif(p->>'side', ''), side) = 'firm' then nullif(p->>'vendor', '')::uuid end, work_date = coalesce(nullif(p->>'day', '')::date, work_date), crew = nullif(btrim(p->>'crew'), ''),
        place = nullif(btrim(p->>'place'), ''), work = btrim(p->>'work'), asked_by = nullif(btrim(p->>'asked_by'), '') where id = v returning id into v;
    if v is null then raise exception 'You are not authorised' using errcode = '42501'; end if;
    delete from st_ticket_lines where ticket_id = v;
  end if;
  for r in select x.* from jsonb_to_recordset(coalesce(p->'lines', '[]')) as x(kind text, what text, people numeric, qty numeric, unit text) where btrim(coalesce(x.what, '')) <> '' and x.qty > 0 loop
    n := n + 1;
    insert into st_ticket_lines(ticket_id, sort, kind, what, people, qty, unit)
      values (v, n, r.kind, btrim(r.what), case when r.kind <> 'material' then coalesce(r.people, 1) end, r.qty, case when r.kind = 'material' then coalesce(nullif(btrim(r.unit), ''), 'pcs') else 'h' end);
  end loop;
  if n = 0 then raise exception 'Write at least one line: people, a machine or material.'; end if;
  if nullif(p->>'signature', '') is not null then
    update st_tickets set status = 'signed', signer = nullif(btrim(p->>'signer'), ''), signer_role = nullif(btrim(p->>'signer_role'), ''), signed_at = now(), signed_how = 'screen', signature = p->>'signature' where id = v;
  end if;
  return v;
end $$;

-- What a ticket costs, and what the same item cost on the last ticket (this site first). Empty for people who may not see prices.
create or replace function public.st_ticket_sums(p_project uuid default null) returns table(ticket_id uuid, lines int, priced int, cost numeric)
language sql stable security invoker set search_path = public as $$
  select l.ticket_id, count(*)::int, count(p.line_id)::int, coalesce(sum(l.total * p.rate), 0) from st_tickets t join st_ticket_lines l on l.ticket_id = t.id left join st_ticket_prices p on p.line_id = l.id
   where p_project is null or t.project_id = p_project group by 1
$$;
create or replace function public.st_rate_hints(p_ticket uuid) returns table(line_id uuid, rate numeric, number text, work_date date)
language sql stable security invoker set search_path = public as $$
  select l.id, h.rate, h.number, h.work_date from st_ticket_lines l join st_tickets t on t.id = l.ticket_id
    cross join lateral (select p.rate, o.number, o.work_date from st_ticket_prices p join st_ticket_lines k on k.id = p.line_id join st_tickets o on o.id = k.ticket_id
      where o.id <> t.id and o.side = t.side and o.vendor_id is not distinct from t.vendor_id and o.currency = t.currency and k.kind = l.kind and k.unit = l.unit and lower(btrim(k.what)) = lower(btrim(l.what))
      order by o.project_id = t.project_id desc, o.work_date desc limit 1) h
   where t.id = p_ticket
$$;
-- The ticket becomes a change, or joins one that is open. For the client side the day of the work starts the days of notice.
create or replace function public.st_ticket_pass(p_id uuid, p_work text, p_event uuid default null) returns uuid language plpgsql security invoker set search_path = public as $$
declare t st_tickets; v uuid := p_event; v_po uuid;
begin
  if not has_perm(current_org(), 'saha.tickets.decide') or not can_see_price() then raise exception 'You are not authorised' using errcode = '42501'; end if;
  select * into t from st_tickets where id = p_id for update;
  if t.id is null then raise exception 'The record was not found.'; end if;
  if t.status not in ('signed', 'refused') then raise exception 'Only a ticket that was signed or refused can be passed on.'; end if;
  if exists (select 1 from st_ticket_lines l where l.ticket_id = p_id and not exists (select 1 from st_ticket_prices p where p.line_id = l.id)) then raise exception 'Every line needs a price first.'; end if;
  if nullif(btrim(p_work), '') is null then raise exception 'Choose the work item.'; end if;
  if v is null then
    insert into fin_change_events(project_id, number, title, origin, origin_ref, scope, ce_type, description, aware_date)
      values (t.project_id, fin_next(t.project_id, 'CE', 4), left(split_part(t.work, E'\n', 1), 160), case when t.instruction_id is not null then 'SI' when t.side = 'client' then 'CLIENT' else 'SITE' end, t.number,
        case when t.side = 'client' then 'out' else 'in' end, case when t.side = 'client' then 'owner_change' else 'contingency' end, t.work, case when t.side = 'client' then t.work_date end) returning id into v;
  elsif not exists (select 1 from fin_change_events e where e.id = v and e.project_id = t.project_id and e.status = 'open') then
    raise exception 'Choose an open change of the same project.';
  end if;
  if t.side = 'firm' then select min(o.id::text)::uuid into v_po from po o where o.project_id = t.project_id and o.vendor_id = t.vendor_id and o.status in ('approved', 'closed') having count(*) = 1; end if;
  insert into fin_change_event_lines(event_id, wps_code, cost_type, description, po_id, rom_cost, rom_revenue)
    select v, btrim(p_work), case when t.side = 'firm' then 'SUB' else case l.kind when 'labour' then 'LAB' when 'machine' then 'EQP' else 'MAT' end end, t.number || ' · ' || string_agg(l.what, ', ' order by l.sort), v_po,
      round(sum(l.total * p.rate), 2), case when t.side = 'client' then round(sum(l.total * p.rate) * (1 + t.markup_pct / 100), 2) else 0 end
      from st_ticket_lines l join st_ticket_prices p on p.line_id = l.id where l.ticket_id = p_id group by l.kind;
  if t.side = 'client' and has_perm(current_org(), 'contracts.claims.change') then
    insert into ct_evidence(event_id, kind, ref_id, label, happened_on, note) values (v, 'other', t.id, t.number || ' · ' || left(split_part(t.work, E'\n', 1), 200), t.work_date, case when t.signed_at is not null then concat_ws(', ', t.signer, t.signer_role) else t.reason end) on conflict do nothing;
  end if;
  update ct_instructions set event_id = v where id = t.instruction_id and event_id is null;
  update st_tickets set status = 'passed', event_id = v, passed_on = (now() at time zone 'Europe/Istanbul')::date where id = p_id;
  return v;
end $$;

-- ───────────── What one unit of a job should take ─────────────
create table public.st_jobs (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  project_id uuid not null references public.projects(id) on delete cascade,
  name       text not null check (btrim(name) <> '' and length(name) <= 120),
  unit       text not null check (btrim(unit) <> '' and length(unit) <= 20),
  hours      numeric(10,3) not null check (hours > 0),                                                 -- man-hours for one unit
  crew       text check (length(crew) <= 120),                                                         -- the crew that usually does it
  work_code  text check (length(work_code) <= 40),
  source     text not null default 'own' check (source in ('own', 'tender')),
  is_active  boolean not null default true,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  unique (project_id, name)
);
create table public.st_rates (
  project_id uuid primary key references public.projects(id) on delete cascade,
  org_id     uuid not null default public.current_org() references public.organizations(id),
  hour_cost  numeric(12,2) not null check (hour_cost > 0),                                             -- what one man-hour costs us on this site, all included
  currency   text not null default 'TRY' check (currency ~ '^[A-Z]{3}$'),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz
);
select public.core_setup_table('st_jobs', null, 'saha.jobs.change'), public.core_setup_table('st_rates', '(select public.can_see_price())', '((select public.can_see_price()) and (select public.has_perm(public.current_org(), ''saha.jobs.change'')))');

-- Quantities and lost hours live in the daily report: these three columns say whose they are.
alter table public.daily_report_lines add column job_id uuid references public.st_jobs(id) on delete set null, add column crew text check (length(crew) <= 120),
  add column reason text check (reason in ('material', 'drawing', 'permit', 'equipment', 'crew', 'previous', 'weather', 'other'));
create index daily_report_lines_job on public.daily_report_lines(job_id) where job_id is not null;
create index daily_report_lines_crew on public.daily_report_lines(report_id) where crew is not null;
drop trigger aa_fill_org on public.daily_report_lines;
create trigger aa_fill_org before insert or update on public.daily_report_lines for each row execute function public.core_fill_wall('org_id', 'report_id:daily_reports:id', 'job_id:st_jobs:id');

-- [{crew, out: [{job, qty}], reason, lost, note}] replaces what these crews had in the report of that day.
create or replace function public.st_day_lines(p_report uuid, p_rows jsonb) returns int language plpgsql security invoker set search_path = public as $$
declare v_project uuid; c record; o record; n int := 0; v_was text;
begin
  select project_id into v_project from daily_reports where id = p_report;
  if v_project is null then raise exception 'The record was not found.'; end if;
  for c in select btrim(x.crew) as crew, x.out, nullif(x.reason, '') as reason, x.lost, nullif(btrim(x.note), '') as note from jsonb_to_recordset(coalesce(p_rows, '[]')) as x(crew text, out jsonb, reason text, lost numeric, note text) where btrim(coalesce(x.crew, '')) <> '' loop
    -- the words written for a lost hour stay as long as its reason stays
    select l.description into v_was from daily_report_lines l where l.report_id = p_report and l.crew = c.crew and l.reason = c.reason limit 1;
    delete from daily_report_lines where report_id = p_report and crew = c.crew and (job_id is not null or reason is not null);
    for o in select j.*, x.qty from jsonb_to_recordset(coalesce(c.out, '[]')) as x(job uuid, qty numeric) join st_jobs j on j.id = x.job and j.project_id = v_project where x.qty > 0 loop
      insert into daily_report_lines(report_id, category, description, qty, unit, wps_code, crew, job_id) values (p_report, 'progress', o.name, o.qty, o.unit, o.work_code, c.crew, o.id); n := n + 1;
    end loop;
    if c.reason is not null or c.lost > 0 then
      insert into daily_report_lines(report_id, category, description, qty, unit, crew, reason) values (p_report, 'delay', coalesce(c.note, v_was, c.crew), nullif(c.lost, 0), 'h', c.crew, coalesce(c.reason, 'other')); n := n + 1;
    end if;
  end loop;
  return n;
end $$;
create or replace function public.st_day_save(p_project uuid, p_day date, p_rows jsonb) returns uuid language plpgsql security invoker set search_path = public as $$
declare v uuid;
begin
  if not has_perm(current_org(), 'saha.daily_reports.create', null, p_project) then raise exception 'You are not authorised' using errcode = '42501'; end if;
  if p_day > (now() at time zone 'Europe/Istanbul')::date then raise exception 'The day of the work cannot be in the future.'; end if;
  select id into v from daily_reports where project_id = p_project and report_date = p_day;
  if v is null then insert into daily_reports(project_id, report_date) values (p_project, p_day) returning id into v; end if;
  perform st_day_lines(v, p_rows);
  return v;
end $$;

-- Hours of each crew on each day, and how many of them went into signed or open extra work for the client.
create or replace function public.st_crew_hours(p_from date, p_to date, p_project uuid default null) returns table(project_id uuid, work_date date, crew text, trade text, vendor_id uuid, people numeric, spent numeric, extra numeric)
language sql stable security invoker set search_path = public as $$
  with t as (select t.project_id, t.work_date, t.crew, min(t.trade) as trade, min(t.vendor_id::text)::uuid as vendor_id, sum(t.headcount)::numeric as people, sum(t.headcount * (t.hours + t.overtime_hours)) as spent
               from timesheets t where t.work_date between p_from and p_to and (p_project is null or t.project_id = p_project) group by 1, 2, 3),
    x as (select k.project_id, k.work_date, k.crew, sum(l.total) as hours from st_tickets k join st_ticket_lines l on l.ticket_id = k.id and l.kind = 'labour'
           where k.side = 'client' and k.status <> 'dropped' and k.crew is not null and k.work_date between p_from and p_to and (p_project is null or k.project_id = p_project) group by 1, 2, 3)
  select t.project_id, t.work_date, t.crew, t.trade, coalesce(t.vendor_id, c.vendor_id), t.people, t.spent, least(coalesce(x.hours, 0), t.spent)
    from t left join x on (x.project_id, x.work_date, x.crew) = (t.project_id, t.work_date, t.crew) left join st_crews c on (c.project_id, c.crew) = (t.project_id, t.crew)
$$;
-- The result: hours that the finished work should have taken against hours spent. `earned` is empty when nobody wrote a quantity.
create or replace function public.st_results(p_from date, p_to date, p_project uuid default null)
returns table(project_id uuid, work_date date, crew text, trade text, vendor_id uuid, people numeric, spent numeric, extra numeric, earned numeric, lost numeric, reason text)
language sql stable security invoker set search_path = public as $$
  with o as (select r.project_id, r.report_date, l.crew, sum(l.qty * j.hours) as earned, sum(l.qty) filter (where l.reason is not null) as lost, (array_agg(l.reason order by l.qty desc nulls last) filter (where l.reason is not null))[1] as reason
               from daily_reports r join daily_report_lines l on l.report_id = r.id and l.crew is not null left join st_jobs j on j.id = l.job_id
              where r.report_date between p_from and p_to and (p_project is null or r.project_id = p_project) group by 1, 2, 3)
  select h.project_id, h.work_date, h.crew, h.trade, h.vendor_id, h.people, h.spent, h.extra, o.earned, o.lost, o.reason
    from st_crew_hours(p_from, p_to, p_project) h left join o on (o.project_id, o.report_date, o.crew) = (h.project_id, h.work_date, h.crew)
$$;
-- The same per site and day, and the hours that were lost with their reasons.
create or replace function public.st_site_days(p_from date, p_to date) returns table(project_id uuid, work_date date, people numeric, spent numeric, measured numeric, earned numeric, crews int, measured_crews int)
language sql stable security invoker set search_path = public as $$
  select r.project_id, r.work_date, sum(r.people), sum(r.spent - r.extra), coalesce(sum(r.spent - r.extra) filter (where r.earned is not null), 0), coalesce(sum(r.earned), 0), count(*)::int, count(r.earned)::int from st_results(p_from, p_to) r group by 1, 2
$$;
create or replace function public.st_lost_hours(p_from date, p_to date, p_project uuid default null) returns table(project_id uuid, reason text, hours numeric, times int)
language sql stable security invoker set search_path = public as $$
  select r.project_id, l.reason, coalesce(sum(l.qty), 0), count(*)::int from daily_reports r join daily_report_lines l on l.report_id = r.id and l.reason is not null
   where r.report_date between p_from and p_to and (p_project is null or r.project_id = p_project) group by 1, 2
$$;
-- What a job really took: the hours of a crew are shared out over its jobs of that day.
create or replace function public.st_job_rates(p_from date, p_project uuid default null) returns table(job_id uuid, qty numeric, hours numeric, first_day date, last_day date)
language sql stable security invoker set search_path = public as $$
  with o as (select r.project_id, r.report_date as day, l.crew, l.job_id, sum(l.qty) as qty, sum(l.qty * j.hours) as earned from daily_reports r join daily_report_lines l on l.report_id = r.id and l.job_id is not null and l.qty > 0 and l.crew is not null join st_jobs j on j.id = l.job_id
              where r.report_date >= p_from and (p_project is null or r.project_id = p_project) group by 1, 2, 3, 4),
    c as (select o.project_id, o.day, o.crew, sum(o.earned) as earned from o group by 1, 2, 3)
  select o.job_id, sum(o.qty), round(sum((h.spent - h.extra) * o.earned / c.earned), 1), min(o.day), max(o.day)
    from o join c on (c.project_id, c.day, c.crew) = (o.project_id, o.day, o.crew) join st_crew_hours(p_from, (now() at time zone 'Europe/Istanbul')::date, p_project) h on (h.project_id, h.work_date, h.crew) = (o.project_id, o.day, o.crew) group by 1
$$;
-- The estimator sees the same figures: what a work item really took on our sites (0141), now also crew by crew.
create or replace function public.td_own_rates(p_work text) returns table(project_id uuid, unit text, qty numeric, hours numeric, per_unit numeric, first_day date, last_day date)
language sql stable security invoker set search_path = public as $$
  with l as (select r.project_id, l.unit, sum(l.qty) as qty, min(r.report_date) as a, max(r.report_date) as b from daily_report_lines l join daily_reports r on r.id = l.report_id
              where l.category = 'progress' and l.job_id is null and l.qty > 0 and l.unit is not null and (l.wps_code = p_work or l.wps_code like p_work || '.%') group by 1, 2),
    h as (select t.project_id, sum(t.headcount * t.hours) as hours from timesheets t where t.wps_code = p_work or t.wps_code like p_work || '.%' group by 1),
    j as (select j.project_id, j.unit, sum(x.qty) as qty, sum(x.hours) as hours, min(x.first_day) as a, max(x.last_day) as b from st_job_rates((now() at time zone 'Europe/Istanbul')::date - 180) x join st_jobs j on j.id = x.job_id
           where j.work_code = p_work or j.work_code like p_work || '.%' group by 1, 2)
  select * from (select l.project_id, l.unit, l.qty, h.hours, round(h.hours / l.qty, 3), l.a, l.b from l join h using (project_id) where h.hours > 0 and btrim(p_work) <> ''
    union all select j.project_id, j.unit, j.qty, j.hours, round(j.hours / j.qty, 3), j.a, j.b from j where j.hours > 0 and btrim(p_work) <> '') z order by 7 desc
$$;

-- ───────────── Talks before work ─────────────
create table public.hse_topics (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  code       text not null check (code ~ '^[a-z0-9_]{2,30}$'),
  title      text not null check (btrim(title) <> '' and length(title) <= 120),
  title_en   text check (length(title_en) <= 120),
  points     text not null check (btrim(points) <> '' and length(points) <= 2000),                     -- one point per line
  points_en  text check (length(points_en) <= 2000),
  permits    text[] not null default '{}',                                                             -- work permits it belongs to
  words      text[] not null default '{}',                                                             -- words that name it in an incident
  weather    text[] not null default '{}' check (weather <@ array['hot', 'cold', 'wet', 'wind']),
  is_active  boolean not null default true,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  unique (org_id, code)
);
create table public.hse_talks (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  project_id uuid not null references public.projects(id) on delete restrict,
  held_on    date not null default (now() at time zone 'Europe/Istanbul')::date,
  topic_id   uuid references public.hse_topics(id) on delete set null,
  title      text not null check (btrim(title) <> '' and length(title) <= 160),
  crew       text check (length(crew) <= 120),                                                         -- empty = everybody on the site
  led_by     text not null check (btrim(led_by) <> '' and length(led_by) <= 160),
  people     int not null check (people between 1 and 5000),
  names      text check (length(names) <= 20000),                                                      -- one name per line, if a list was kept
  minutes    int not null default 10 check (minutes between 1 and 240),
  note       text check (length(note) <= 1000),                                                        -- what people asked or reported
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index hse_talks_day on public.hse_talks(org_id, held_on);
select public.core_setup_table('hse_topics', null, 'hse.topics.change'), public.core_setup_table('hse_talks', null, 'hse.talks.create');

-- What to talk about today: work permits that are open, what happened in the last two weeks, the weather; not what was told a few days ago.
create or replace function public.hse_talk_advice(p_project uuid default null) returns table(project_id uuid, topic_id uuid, score numeric, permits int, events int, weather text, last_on date)
language sql stable security invoker set search_path = public as $$
  with d as materialized (select (now() at time zone 'Europe/Istanbul')::date as today),
    p as materialized (select id from projects where is_active and (p_project is null or id = p_project)),
    w as materialized (select distinct on (r.project_id) r.project_id, array_remove(array[case when r.temp_max >= 30 then 'hot' end, case when r.temp_min <= 0 or r.weather ~* '\m(kar|buz|snow|ice)' then 'cold' end,
          case when r.weather ~* '(yağmur|yağış|sağanak|\mkar|fırtına|rain|snow|storm)' then 'wet' end, case when coalesce(r.weather, '') || coalesce(r.wind, '') ~* '(fırtına|kuvvetli|storm|strong)' then 'wind' end], null) as tags
        from daily_reports r, d where r.report_date between d.today - 3 and d.today order by r.project_id, r.report_date desc),
    q as materialized (select k.project_id, k.permit_type, count(*)::int as n from work_permits k, d where k.status in ('open', 'approved') and (k.valid_to is null or k.valid_to >= now()) group by 1, 2),
    e as materialized (select v.project_id, lower(v.description) as text from hse_events v, d where v.event_date between d.today - 14 and d.today),
    c as materialized (select l.project_id, count(*) as n from st_crew_list(14) l group by 1),
    -- How much of the site has heard it in the last two weeks: a talk without a crew was for everybody.
    s as materialized (select t.project_id, t.topic_id, max(t.held_on) as last_on, case when bool_or(t.crew is null and t.held_on > d.today - 14) then 1 else count(distinct t.crew) filter (where t.held_on > d.today - 14) / greatest(coalesce(min(c.n), 1), 1)::numeric end as part
          from hse_talks t cross join d left join c on c.project_id = t.project_id where t.topic_id is not null group by 1, 2),
    x as (select p.id as project_id, t.id as topic_id, cardinality(t.permits) as kinds, cardinality(t.weather) as tags, coalesce((select sum(q.n) from q where q.project_id = p.id and q.permit_type = any (t.permits)), 0)::int as permits,
            (select count(*) from e where e.project_id = p.id and exists (select 1 from unnest(t.words) k where position(k in e.text) > 0))::int as events,
            (select k from unnest(t.weather) k where k = any (w.tags) limit 1) as weather, s.last_on, least(coalesce(s.part, 0), 1) as part, d.today
          from p cross join hse_topics t cross join d left join w on w.project_id = p.id left join s on s.project_id = p.id and s.topic_id = t.id where t.is_active)
  select x.project_id, x.topic_id, round((case when x.permits > 0 then 3 + least(x.permits, 4) * 0.5 else 0 end + least(x.events, 3) * 2.5
      + case when x.weather is not null then case when x.kinds = 0 or x.permits > 0 then 2 else 0.5 end when x.kinds = 0 and x.tags > 0 and x.events = 0 then -5 else 0 end  -- frost is no topic in July
      - 20 * x.part + case when x.last_on is null then 1 else least((x.today - x.last_on) / 60.0, 1) end * case when x.kinds = 0 or x.permits > 0 then 1 else 0.4 end)::numeric, 2), x.permits, x.events, x.weather, x.last_on from x
$$;

create or replace function public.hse_default_topics(p_org uuid) returns void language sql security definer set search_path = public as $$
  insert into hse_topics(org_id, code, title, title_en, points, points_en, permits, words, weather)
    select p_org, v.code, v.title, v.title_en, replace(v.points, ' | ', E'\n'), replace(v.points_en, ' | ', E'\n'), v.permits::text[], v.words::text[], v.weather::text[] from (values
    ('height', 'Yüksekte çalışma', 'Working at height', 'Kemer takılı değilse kenara yaklaşılmaz. | Kemeri nereye bağlayacağınızı çıkmadan önce gösterin. | Döşeme boşluklarının kapağı kaldırıldıysa iş bitince yerine konur. | Korkuluk söküldüyse o kata kimse çıkmaz.',
      'Nobody goes near an edge without a harness. | Show where you will clip on before you go up. | A cover taken off an opening goes back as soon as the job is done. | If a guard rail is missing, nobody works on that floor.', '{height}', '{yüksek,düşme,kemer,korkuluk,height,harness}', '{wind}'),
    ('ladder', 'Merdiven ve seyyar platform', 'Ladders and mobile platforms', 'Merdiven yalnız çıkmak içindir, üstünde uzun iş yapılmaz. | Merdivenin ayağını biri tutar ya da bağlanır. | Platform üstünde adam varken itilmez. | Kırık basamaklı merdiven hemen sahadan çıkarılır.',
      'A ladder is for climbing, not for long work. | Somebody holds the foot of the ladder, or it is tied. | A platform is never pushed with a person on it. | A ladder with a broken rung leaves the site at once.', '{height}', '{merdiven,platform,ladder}', '{}'),
    ('scaffold', 'İskele', 'Scaffolding', 'İskeleye yalnız yeşil etiketi varsa çıkılır. | Kalas, çapraz ya da korkuluk kendi başınıza sökülmez. | İskeleye izin verilen yükten fazlası konmaz. | Fırtınadan sonra iskele yeniden kontrol edilir.',
      'Climb a scaffold only when it carries a green tag. | Do not take out a board, a brace or a rail on your own. | Do not load it above what the tag allows. | After a storm the scaffold is checked again.', '{height}', '{iskele,scaffold}', '{wind}'),
    ('digging', 'Kazı ve şev', 'Digging and slopes', 'Kazıya girmeden önce şev ya da iksa kontrol edilir. | Kazı kenarına bir metreden yakın malzeme ve araç konmaz. | Yerde kablo ya da boru olabilir, önce plan ve el kazısı. | Yağmurdan sonra kazıya kontrol edilmeden inilmez.',
      'Check the slope or the shoring before anybody goes in. | Keep material and vehicles one metre away from the edge. | There may be a cable or a pipe: look at the plan and dig by hand first. | After rain nobody goes down before it has been checked.', '{excavation}', '{kazı,şev,göçük,iksa,excavation,trench}', '{wet}'),
    ('crane', 'Vinçle kaldırma', 'Lifting with a crane', 'Yükün altından kimse geçmez. | İşaretçi bir kişidir, operatör yalnız onu izler. | Sapan ve kanca her kaldırmadan önce gözle kontrol edilir. | Rüzgâr sınırı geçilince kaldırma durur.',
      'Nobody walks under a load. | One person gives the signals and the operator follows only that person. | Look at the sling and the hook before every lift. | Lifting stops when the wind passes the limit.', '{lifting}', '{vinç,sapan,kanca,kaldırma,crane,sling}', '{wind}'),
    ('hot_work', 'Sıcak iş ve yangın', 'Hot work and fire', 'Kaynak ve taşlamadan önce çevredeki yanıcılar kaldırılır. | Yangın söndürücü elinizin altında durur. | İş bittikten sonra en az yarım saat bekleyip bakılır. | Oksijen ve gaz tüpleri dik ve bağlı durur.',
      'Clear away everything that burns before welding or grinding. | Keep an extinguisher within reach. | Stay and watch for at least half an hour after the job. | Oxygen and gas bottles stand upright and tied.', '{hot}', '{yangın,kaynak,kıvılcım,duman,tüp,fire,spark,weld}', '{hot}'),
    ('confined', 'Kapalı alan', 'Confined spaces', 'Tank, rögar ve kuyuya ölçüm yapılmadan girilmez. | Dışarıda bir gözcü durur ve yerinden ayrılmaz. | İçeride biri bayılırsa arkasından girilmez, yardım çağrılır. | Hava, iş sürdükçe verilir.',
      'Nobody enters a tank, a manhole or a shaft before the air is measured. | One person stays outside and does not leave. | If somebody faints inside, do not go in after them; call for help. | Fresh air is blown in as long as the work goes on.', '{confined}', '{kapalı alan,rögar,tank,gaz ölç,confined}', '{}'),
    ('electric', 'Elektrik', 'Electricity', 'Panoyu yalnız elektrikçi açar. | Çalışmadan önce enerji kesilir, kilit ve etiket takılır. | Soyulmuş kablo bantlanmaz, değiştirilir. | Islak zeminde uzatma kablosu yerden kaldırılır.',
      'Only an electrician opens a panel. | Cut the power, lock it and tag it before you start. | A damaged cable is replaced, not taped. | On wet ground extension cables are lifted off the floor.', '{electrical}', '{elektrik,kablo,pano,çarpıl,electric,cable}', '{wet}'),
    ('machines', 'Makine ve insan aynı yerde', 'Machines and people in one place', 'Çalışan makinenin dönüş alanına girilmez. | Operatörle göz göze gelmeden arkadan geçilmez. | Geri manevrada mutlaka bir işaretçi olur. | Makineyi yalnız belgesi olan kullanır.',
      'Stay out of the swing of a working machine. | Do not pass behind it before the operator has seen you. | There is always a guide when it reverses. | Only somebody with a licence drives a machine.', '{}', '{ekskavatör,kamyon,forklift,geri manevra,makine,loder,mikser,vehicle,excavator,truck}', '{}'),
    ('tidy', 'Düzen, takılma ve kayma', 'A tidy site, no tripping', 'Yürüme yolu gün boyu boş kalır. | Çivili tahta hemen toplanır ya da çivisi bükülür. | Kablo ve hortum yolun üstünden geçirilmez. | Herkes işini bitirince kendi yerini temizler.',
      'The walkway stays free all day. | Boards with nails are collected at once, or the nails are bent. | Cables and hoses do not run across a walkway. | Everybody clears their own place when they finish.', '{general}', '{takıl,kayma,kaydı,dağınık,çivi,düzen,trip,slip}', '{wet}'),
    ('hand_tools', 'El aletleri ve taşlama', 'Hand tools and grinding', 'Taşlama makinesinin siperi sökülmez. | Disk değiştirirken fiş çekilir. | Gözlük ve yüz siperi takmadan taşlama yapılmaz. | Arızalı alet depoya geri verilir, başkasına bırakılmaz.',
      'The guard stays on the grinder. | Pull the plug before you change a disc. | No grinding without glasses and a face shield. | A faulty tool goes back to the store, not to the next person.', '{}', '{taşlama,el alet,matkap,spiral,testere,kesik,kesildi,grinder,drill}', '{}'),
    ('by_hand', 'Elle taşıma', 'Lifting by hand', 'Ağır yükü iki kişi kaldırın ya da makine isteyin. | Dizden kalkın, belden değil. | Yükle birlikte dönmeyin, ayağınızı çevirin. | Taşıyacağınız yolu önce boşaltın.',
      'Lift a heavy load with two people or ask for a machine. | Lift with your knees, not with your back. | Do not twist with a load; turn your feet. | Clear the way before you carry.', '{}', '{elle taşı,bel ağrı,sırt,incin,sprain}', '{}'),
    ('gear', 'Baret, ayakkabı, gözlük, eldiven', 'Helmet, boots, glasses, gloves', 'Baret ve çelik burunlu ayakkabı kapıdan girerken takılır. | İşe uygun eldiven seçilir, dönen makinede eldiven takılmaz. | Kırık baret ve çizik gözlük aynı gün değiştirilir. | Yelek üstte görünür durur.',
      'Helmet and safety boots go on at the gate. | Choose the right glove for the job; no gloves at a rotating machine. | A cracked helmet or scratched glasses are replaced the same day. | The vest is worn on top, where it can be seen.', '{general}', '{baret,gözlük,eldiven,kkd,yelek,göze,helmet,ppe,eye}', '{}'),
    ('formwork', 'Kalıp ve beton dökümü', 'Formwork and pouring concrete', 'Kalıp, sorumlusu görmeden yüklenmez. | Döküm sırasında kalıbın altında kimse durmaz. | Pompa hortumunun ucunu iki kişi tutar. | Beton deriye değerse hemen yıkanır.',
      'Formwork is not loaded before the person in charge has seen it. | Nobody stands under the formwork during a pour. | Two people hold the end of the pump hose. | Wash concrete off your skin at once.', '{}', '{kalıp,döküm,pompa,beton,formwork,pour}', '{}'),
    ('rebar', 'Demir uçları ve demir bağlama', 'Rebar ends and tying steel', 'Açıkta kalan demir uçlarına mantar takılır. | Demir üstünde tahta yoldan yürünür. | Demet askıdayken elle yön verilmez, ip kullanılır. | Tel kırpıntıları toplanır.',
      'Put caps on open rebar ends. | Walk on boards, not on the steel. | Do not guide a hanging bundle by hand; use a rope. | Collect the offcuts of wire.', '{}', '{demir,filiz,donatı,rebar}', '{}'),
    ('falling', 'Yukarıdan düşen malzeme', 'Things that fall from above', 'Kenarda ve iskelede gevşek malzeme bırakılmaz. | Aşağıya malzeme atılmaz, indirilir. | El aletleri yüksekte iple bağlanır. | Alt kattaki alan şeritle kapatılır.',
      'Leave nothing loose on an edge or a scaffold. | Do not throw material down; lower it. | Tie hand tools when you work high up. | Close off the area below with tape.', '{lifting}', '{malzeme düş,düşen,parça düş,dropped,falling}', '{wind}'),
    ('chemicals', 'Kimyasal, boya ve çözücü', 'Chemicals, paint and solvents', 'Etiketsiz kap kullanılmaz. | Boya ve çözücü ile kapalı yerde havalandırma açılır. | Göze kaçarsa on beş dakika suyla yıkanır. | Dökülen malzeme kanala verilmez, kumla toplanır.',
      'Do not use a container without a label. | Ventilate when you use paint or solvents indoors. | If it gets into an eye, rinse with water for fifteen minutes. | A spill does not go into the drain; collect it with sand.', '{}', '{kimyasal,boya,çözücü,asit,yağ sız,dökül,sızıntı,chemical,spill,solvent}', '{}'),
    ('traffic', 'Şantiye içi yol ve araç', 'Traffic on site', 'Araç yolu ile yaya yolu ayrıdır, kestirme yapılmaz. | Şantiyede hız en çok yirmi kilometredir. | Kamyon kasasında insan taşınmaz. | Park eden araç takoz ve el freniyle bırakılır.',
      'The road for vehicles and the path for people are separate; no shortcuts. | The speed limit on site is twenty. | Nobody rides on the back of a truck. | A parked vehicle is left with a wedge and the handbrake on.', '{}', '{trafik,araç,servis,çarpma,çarptı,traffic}', '{}'),
    ('heat', 'Sıcakta çalışma', 'Working in the heat', 'Susamadan su içilir, saatte en az iki bardak. | En ağır iş sabah saatlerine alınır. | Baş dönmesi ya da mide bulantısında iş bırakılır, gölgeye geçilir. | Birbirinize bakın, önce arkadaşınız fark eder.',
      'Drink before you are thirsty, at least two glasses an hour. | Do the hardest work in the morning. | If you feel dizzy or sick, stop and go into the shade. | Watch each other; a colleague notices it first.', '{}', '{sıcak çarp,bayıl,heat stroke}', '{hot}'),
    ('cold', 'Soğuk, kar ve buz', 'Cold, snow and ice', 'İşe başlamadan yollar ve basamaklar tuzlanır. | Kat kat giyinilir, ıslak giysi değiştirilir. | Buzlu iskeleye temizlenmeden çıkılmaz. | Kapalı yerde ateş ya da mangal yakılmaz.',
      'Salt the paths and steps before work starts. | Wear layers and change wet clothes. | Nobody climbs an icy scaffold before it is cleared. | No fire or barbecue in a closed room.', '{}', '{buz,donma,soğuk,ice,frost}', '{cold}'),
    ('wind', 'Rüzgârlı havada çalışma', 'Working in the wind', 'Pano, levha ve brandalar bağlanmadan bırakılmaz. | Kule vinç rüzgâr sınırında durdurulur ve serbest bırakılır. | Yüksekte levha taşınmaz. | Uçabilecek her şey akşam çıkmadan toplanır.',
      'Do not leave panels, sheets or covers untied. | The tower crane stops at its wind limit and is left free to turn. | Do not carry sheets high up. | Collect everything that can fly away before you leave.', '{}', '{rüzgâr,rüzgar,fırtına,uçtu,wind}', '{wind}'),
    ('near_miss', 'Ramak kalanı bildir', 'Tell us what nearly happened', 'Kimse yaralanmadıysa da anlatın, bir dahakine yaralanır. | Bildiren kişi suçlanmaz. | Telefonla fotoğraf çekmek yeter. | Bildirilen her şeyin sonucu ertesi konuşmada anlatılır.',
      'Tell it even if nobody was hurt; the next time somebody will be. | Whoever reports is not blamed. | A photo with the phone is enough. | At the next talk everybody hears what became of it.', '{}', '{}', '{}'),
    ('emergency', 'Acil durumda ne yapılır', 'What to do in an emergency', 'Toplanma yeri neresi, herkes göstersin. | Kaza olursa önce alan güvene alınır, sonra yardım çağrılır. | İlk yardımcıların adı ve telefonu panoda yazılıdır. | Yaralı, tehlike yoksa yerinden oynatılmaz.',
      'Where is the assembly point? Let everybody show it. | After an accident make the place safe first, then call for help. | Names and phones of the first-aiders are on the board. | Do not move an injured person unless there is danger.', '{}', '{}', '{}'),
    ('new_people', 'Aramıza yeni katılanlar', 'New people on site', 'İlk hafta yalnız çalışılmaz, yanında tecrübeli biri olur. | Bilmediğini sormak ayıp değildir. | Eğitimi ve sağlık raporu olmayan işe başlamaz. | Ustalar bugün yeni gelenleri tanıtsın.',
      'Nobody works alone in the first week. | Asking is not a shame. | Without training and a health check nobody starts. | Foremen, introduce the new people today.', '{}', '{}', '{}')
    ) v(code, title, title_en, points, points_en, permits, words, weather)
   where not exists (select 1 from hse_topics t where t.org_id = p_org);
$$;

-- An organisation opened from now on gets the topics as well.
do $do$ declare d text := pg_get_functiondef('public.core_module_profiles(uuid)'::regprocedure); begin
  if position('perform re_defaults(p_org);' in d) = 0 then raise exception 'patch: core_module_profiles'; end if;
  execute replace(d, 'perform re_defaults(p_org);', 'perform re_defaults(p_org); perform hse_default_topics(p_org);');
end $do$;
select public.hse_default_topics(id) from public.organizations;

-- ───────────── Files ─────────────
create or replace function public.core_file_perm(p_type text) returns text language sql immutable set search_path = public as $$
  select case p_type when 'ct_claim' then 'contracts.claims.change' when 'ct_instruction' then 'contracts.instructions.create' when 'ct_paper' then 'contracts.papers.manage' when 'ct_case' then 'contracts.cases.manage'
    when 'td_tender' then 'tender.tenders.change' when 'cm_step' then 'completions.steps.result' when 'cm_paper' then 'completions.papers.change' when 'cm_defect' then 'completions.defects.change'
    when 'qc_weld' then 'qaqc.welds.change' when 'qc_welder' then 'qaqc.welds.change' when 're_sale' then 'property.sales.change' when 're_lease' then 'property.leases.change'
    when 'st_ticket' then 'saha.tickets.create' when 'hse_talk' then 'hse.talks.create' end
$$;

-- ───────────── From the phone ─────────────
create or replace function public.field_extra_can(p_org uuid) returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object('instruction', has_perm(p_org, 'contracts.instructions.create'), 'ticket', has_perm(p_org, 'saha.tickets.create'), 'talk', has_perm(p_org, 'hse.talks.create'))
$$;
-- Lists the phone keeps for work without a connection: jobs of each crew, topics with today's advice, firms and the people who signed before.
create or replace function public.field_more(p_org uuid) returns jsonb language sql stable security invoker set search_path = public as $$
  with m as materialized (select has_perm(p_org, 'saha.daily_reports.create') as d, has_perm(p_org, 'saha.tickets.create') as t, has_perm(p_org, 'hse.talks.create') as k)
  select jsonb_build_object(
    'jobs', (select coalesce(jsonb_agg(jsonb_build_object('id', j.id, 'p', j.project_id, 'crew', j.crew, 'name', j.name, 'unit', j.unit) order by j.name), '[]') from st_jobs j, m where m.d and j.is_active and j.crew is not null),
    'crews', (select coalesce(jsonb_agg(jsonb_build_object('p', c.project_id, 'crew', c.crew, 'n', c.people) order by c.crew), '[]') from m, st_crew_list(14) c where m.t or m.k),
    'firms', (select coalesce(jsonb_agg(distinct jsonb_build_object('p', c.project_id, 'id', c.vendor_id, 'name', v.name)), '[]') from st_crews c join vendors v on v.id = c.vendor_id, m where m.t),
    'signers', (select coalesce(jsonb_agg(jsonb_build_object('p', s.project_id, 'name', s.signer, 'role', s.signer_role)), '[]') from (select distinct on (x.project_id, x.signer) x.project_id, x.signer, x.signer_role from st_tickets x, m where m.t and x.signed_at > now() - interval '120 days' order by x.project_id, x.signer, x.signed_at desc) s),
    'topics', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'tr', t.title, 'en', coalesce(t.title_en, t.title), 'ptr', t.points, 'pen', coalesce(t.points_en, t.points)) order by t.title), '[]') from hse_topics t, m where m.k and t.is_active),
    'advice', (select coalesce(jsonb_agg(jsonb_build_object('p', a.project_id, 't', a.topic_id) order by a.score desc), '[]') from (select x.*, row_number() over (partition by x.project_id order by x.score desc, x.topic_id) as n from m, hse_talk_advice() x where m.k) a where a.n <= 3))
$$;
create or replace function public.field_extra(p_kind text, p_data jsonb, p_day date, p_name text) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare v_id uuid; v_no text; v_project uuid := (p_data->>'project')::uuid; v_text text := nullif(btrim(p_data->>'text'), '');
begin
  if p_kind = 'instruction' then
    if v_project is null or v_text is null or nullif(btrim(p_data->>'who'), '') is null then raise exception 'PHONE: write who gave the instruction and what was asked.'; end if;
    insert into ct_instructions(project_id, given_on, given_by, given_role, place, instruction, affects_cost, affects_time)
      values (v_project, p_day, btrim(p_data->>'who'), case when p_data->>'side' in ('client', 'other') then p_data->>'side' else 'consultant' end, nullif(btrim(p_data->>'place'), ''), v_text,
        coalesce((p_data->>'cost')::boolean, false), coalesce((p_data->>'time')::boolean, false)) returning id, number into v_id, v_no;
    return jsonb_build_object('record', v_id, 'type', 'ct_instruction', 'number', v_no, 'link', '/app/contracts/instructions?id=' || v_id);
  elsif p_kind = 'ticket' then
    if v_project is null or v_text is null then raise exception 'PHONE: choose the site and write what was done.'; end if;
    if nullif(p_data->>'signature', '') is not null and nullif(btrim(p_data->>'signer'), '') is null then raise exception 'PHONE: write the name of the person who signs.'; end if;
    v_id := st_ticket_save(null, p_data || jsonb_build_object('work', v_text, 'day', p_day));
    select number into v_no from st_tickets where id = v_id;
    return jsonb_build_object('record', v_id, 'type', 'st_ticket', 'number', v_no, 'link', '/app/site/extra?id=' || v_id);
  elsif p_kind = 'talk' then
    if v_project is null or coalesce((p_data->>'people')::numeric, 0) < 1 then raise exception 'PHONE: choose the site and enter how many people were there.'; end if;
    insert into hse_talks(project_id, held_on, topic_id, title, crew, led_by, people, note)
      select v_project, p_day, t.id, coalesce(t.title, v_text), nullif(btrim(p_data->>'crew'), ''), coalesce(nullif(btrim(p_data->>'led_by'), ''), p_name), (p_data->>'people')::int, case when t.id is not null then v_text end
        from (select 1) one left join hse_topics t on t.id = nullif(p_data->>'topic', '')::uuid returning id into v_id;
    return jsonb_build_object('record', v_id, 'type', 'hse_talk', 'number', null, 'link', '/app/site/talks?id=' || v_id);
  end if;
  raise exception 'Unknown record type' using errcode = '22023';
end $$;
do $do$ declare r record; d text; begin
  for r in select * from (values
    ('field_start', $q$'projects', (select coalesce($q$, $q$'more', field_more(v_org), 'projects', (select coalesce($q$),
    ('field_submit', $q$v_link := '/app/site/daily/' || v_id;$q$, $q$if jsonb_array_length(coalesce(p_data->'out', '[]')) > 0 then perform st_day_lines(v_id, p_data->'out'); end if;
    v_link := '/app/site/daily/' || v_id;$q$)) v(fn, old, new) loop
    d := pg_get_functiondef(('public.' || r.fn)::regproc);
    if position(r.old in d) = 0 then raise exception 'patch: % does not contain %', r.fn, r.old; end if;
    execute replace(d, r.old, r.new);
  end loop;
end $do$;

revoke all on function public.st_crew_firm(), public.st_ticket_guard(), public.st_line_guard(), public.hse_default_topics(uuid) from public, anon, authenticated;
revoke all on function public.st_crew_list(int), public.st_ticket_save(uuid, jsonb), public.st_ticket_sums(uuid), public.st_rate_hints(uuid), public.st_ticket_pass(uuid, text, uuid), public.st_day_lines(uuid, jsonb), public.st_day_save(uuid, date, jsonb), public.st_crew_hours(date, date, uuid),
  public.st_results(date, date, uuid), public.st_site_days(date, date), public.st_lost_hours(date, date, uuid), public.st_job_rates(date, uuid), public.hse_talk_advice(uuid), public.field_more(uuid) from public, anon;
grant execute on function public.st_crew_list(int), public.st_ticket_save(uuid, jsonb), public.st_ticket_sums(uuid), public.st_rate_hints(uuid), public.st_ticket_pass(uuid, text, uuid), public.st_day_lines(uuid, jsonb), public.st_day_save(uuid, date, jsonb), public.st_crew_hours(date, date, uuid),
  public.st_results(date, date, uuid), public.st_site_days(date, date), public.st_lost_hours(date, date, uuid), public.st_job_rates(date, uuid), public.hse_talk_advice(uuid), public.field_more(uuid) to authenticated;

insert into ops.schema_versions(version) values ('0147_site_day') on conflict do nothing;
