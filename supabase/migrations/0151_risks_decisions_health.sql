-- Four gaps of reports and master data: what may go wrong in a project and what it would cost, what waits for a board and what became of its decisions,
-- the holes in the master data that stop work without a word, and closing a project down to the last open item.
-- Nothing is entered twice: the signals, the findings and the open items are read from the records where they already are.

-- ───────────── Permissions ─────────────
insert into public.permissions(key, module, name_en, name_tr) values
  ('rapor.risks.view', 'rapor', 'Project risks: see all of them', 'Proje riskleri: hepsini gör'),
  ('rapor.risks.create', 'rapor', 'Project risks: report one', 'Proje riskleri: risk bildir'),
  ('rapor.risks.change', 'rapor', 'Project risks: edit, review and end', 'Proje riskleri: düzenle, gözden geçir, kapat'),
  ('rapor.decisions.view', 'rapor', 'Board decisions: see those of every board', 'Kurul kararları: bütün kurulları gör'),
  ('rapor.decisions.create', 'rapor', 'Board decisions: put a topic before a board', 'Kurul kararları: kurula konu sun'),
  ('rapor.decisions.change', 'rapor', 'Board decisions: boards, meetings and decisions', 'Kurul kararları: kurul, toplantı ve karar işle'),
  ('anaveri.health.view', 'anaveri', 'Data health: see', 'Veri sağlığı: gör'),
  ('anaveri.health.change', 'anaveri', 'Data health: leave a finding as it is', 'Veri sağlığı: bulguyu olduğu gibi bırak')
on conflict do nothing;

-- What a company starts with: everybody may report a risk and put a topic before a board; the lists belong to the department profiles.
create or replace function public.rk_defaults(p_org uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  insert into access_profiles(org_id, code, name) values (p_org, 'risk_staff', 'Proje riskleri'), (p_org, 'board_staff', 'Kurul sekreterliği'), (p_org, 'data_staff', 'Ana veri bakımı') on conflict (org_id, code) do nothing;
  insert into profile_permissions(org_id, profile_id, permission)
    select p_org, a.id, k.key from access_profiles a join permissions k on k.key like 'rapor.risks.%' or k.key like 'rapor.decisions.%' or k.key like 'anaveri.health.%'
     where a.org_id = p_org and case a.code when 'org_admin' then a.is_system when 'standard' then k.key in ('rapor.risks.create', 'rapor.decisions.create') when 'risk_staff' then k.key like 'rapor.risks.%'
       when 'board_staff' then k.key like 'rapor.decisions.%' when 'data_staff' then k.key like 'anaveri.health.%' else false end
  on conflict do nothing;
end $$;
do $do$ declare d text := pg_get_functiondef('public.core_module_profiles(uuid)'::regprocedure); a text := 'perform fin_defaults(p_org);'; begin
  if position(a in d) = 0 then raise exception 'patch: core_module_profiles'; end if;
  execute replace(d, a, a || ' perform rk_defaults(p_org);');
end $do$;
select public.rk_defaults(id) from public.organizations;

-- ───────────── 1. Project risks ─────────────
create table public.rk_risks (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  project_id  uuid references public.projects(id),                                                   -- empty = the company itself
  number      text not null,
  title       text not null check (btrim(title) <> '' and length(title) <= 200),
  kind        text not null default 'other' check (kind in ('contract', 'money', 'time', 'supply', 'people', 'ground', 'safety', 'permit', 'design', 'other')),
  cause       text check (length(cause) <= 1000),                                                    -- why it may happen and what follows
  sign        text check (length(sign) <= 500),                                                      -- what will tell us early
  chance      smallint not null default 3 check (chance between 1 and 5),                            -- 5, 20, 50, 75, 95 per cent
  amount      numeric(18,2) check (amount >= 0),                                                     -- what it costs when it happens
  currency    text not null default 'TRY' check (currency ~ '^[A-Z]{3}$'),
  days        int check (days between 0 and 3650),                                                   -- how long it delays the work
  response    text not null default 'reduce' check (response in ('avoid', 'reduce', 'transfer', 'accept')),
  action      text check (length(action) <= 1000),
  action_due  date,
  action_done date,
  owner_id    uuid references auth.users(id),
  review_on   date not null,
  reviewed_on date,
  status      text not null default 'open' check (status in ('open', 'happened', 'closed')),
  ended_on    date,
  end_note    text check (length(end_note) <= 1000),
  real_amount numeric(18,2) check (real_amount >= 0),
  real_days   int check (real_days between 0 and 3650),
  source      text check (length(source) <= 200),                                                    -- the signal it came from
  link        text check (link ~ '^/app/' and length(link) <= 300),                                  -- the record behind it
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_by  uuid,
  updated_at  timestamptz not null default now(),
  unique (org_id, number),
  check ((status = 'open') = (ended_on is null))
);
create index rk_risks_open on public.rk_risks(org_id, review_on) where status = 'open';
-- One line for each look at the risk: the arrow on the list compares the last two.
create table public.rk_notes (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  risk_id    uuid not null references public.rk_risks(id) on delete cascade,
  on_day     date not null,
  status     text not null,
  chance     smallint not null,
  amount     numeric(18,2),
  currency   text not null,
  days       int,
  note       text check (length(note) <= 1000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default clock_timestamp()
);
-- A signal somebody looked at and left out for a while.
create table public.rk_passed (
  org_id     uuid not null default public.current_org() references public.organizations(id),
  key        text not null check (length(key) <= 200),
  until      date not null,
  note       text check (length(note) <= 500),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (org_id, key)
);
select public.core_setup_table('rk_risks', '((select public.has_perm(public.current_org(), ''rapor.risks.view'')) or owner_id = (select auth.uid()) or created_by = (select auth.uid()))', null),
       public.core_setup_table('rk_notes', '(exists (select 1 from public.rk_risks r where r.id = risk_id))', null),
       public.core_setup_table('rk_passed', 'rapor.risks.view', null);
create trigger zz_doc_number before insert on public.rk_risks for each row execute function public.core_doc_number('number', '^(R-)(\d+)$', 'org');

create or replace function public.core_today() returns date language sql stable set search_path = public as $$ select (now() at time zone 'Europe/Istanbul')::date $$;
create or replace function public.core_tell(p_org uuid, p_to uuid, p_event text, p_title text, p_body text, p_link text, p_dedupe text default null) returns void language sql security definer set search_path = public as $$
  insert into notifications(org_id, user_id, event, title, body, link, dedupe_key, created_by) select p_org, p_to, p_event, p_title, p_body, p_link, p_dedupe, auth.uid() where p_to is not null and p_to is distinct from auth.uid() on conflict (dedupe_key) do nothing
$$;

-- Write or change a risk. p: id, title, project, kind, cause, sign, chance, amount, currency, days, response, action, action_due, owner, review_on, source, link
create or replace function public.rk_save(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare v_org uuid := current_org(); v uuid := nullif(p->>'id', '')::uuid; o rk_risks; w rk_risks; v_all boolean := has_perm(v_org, 'rapor.risks.change'); v_day date := core_today();
begin
  if v is null then
    if v_org is null or core_is_external() or not (v_all or has_perm(v_org, 'rapor.risks.create')) then raise exception 'You are not authorised to report a risk.' using errcode = '42501'; end if;
  else
    select * into o from rk_risks where id = v and org_id = v_org for update;
    if o.id is null or not (v_all or coalesce(auth.uid() in (o.owner_id, o.created_by), false)) then raise exception 'You are not authorised to change this risk.' using errcode = '42501'; end if;
    if o.status <> 'open' then raise exception 'This risk has ended. Open it again first.'; end if;
  end if;
  if btrim(coalesce(p->>'title', '')) = '' then raise exception 'Write what may go wrong.'; end if;
  w := o;
  w.title := left(btrim(p->>'title'), 200); w.project_id := nullif(p->>'project', '')::uuid; w.kind := coalesce(nullif(p->>'kind', ''), 'other'); w.cause := nullif(btrim(p->>'cause'), ''); w.sign := nullif(btrim(p->>'sign'), '');
  w.chance := coalesce(nullif(p->>'chance', '')::int, 3); w.amount := nullif(p->>'amount', '')::numeric; w.currency := coalesce(nullif(p->>'currency', ''), 'TRY'); w.days := nullif(p->>'days', '')::int;
  w.response := coalesce(nullif(p->>'response', ''), 'reduce'); w.action := nullif(btrim(p->>'action'), ''); w.action_due := nullif(p->>'action_due', '')::date; w.owner_id := coalesce(nullif(p->>'owner', '')::uuid, case when v is null then auth.uid() end);
  -- a dear and likely risk is looked at every two weeks, the others once a month
  w.review_on := coalesce(nullif(p->>'review_on', '')::date, o.review_on, v_day + case when w.chance >= 4 then 14 else 30 end);
  if w.project_id is not null and not exists (select 1 from projects x where x.id = w.project_id and x.org_id = v_org) then raise exception 'unknown value'; end if;
  if w.owner_id is not null and not exists (select 1 from org_members m where m.org_id = v_org and m.user_id = w.owner_id and m.status = 'active') then raise exception 'unknown value'; end if;
  if v is null then
    insert into rk_risks(org_id, project_id, number, title, kind, cause, sign, chance, amount, currency, days, response, action, action_due, owner_id, review_on, source, link)
      values (v_org, w.project_id, 'R-0001', w.title, w.kind, w.cause, w.sign, w.chance, w.amount, w.currency, w.days, w.response, w.action, w.action_due, w.owner_id, w.review_on, nullif(p->>'source', ''), nullif(p->>'link', '')) returning * into w;
  else
    update rk_risks set project_id = w.project_id, title = w.title, kind = w.kind, cause = w.cause, sign = w.sign, chance = w.chance, amount = w.amount, currency = w.currency, days = w.days, response = w.response, action = w.action,
      action_done = case when w.action is distinct from o.action then null else action_done end, action_due = w.action_due, owner_id = w.owner_id, review_on = w.review_on where id = v returning * into w;
  end if;
  if v is null or (w.chance, w.amount, w.currency, w.days) is distinct from (o.chance, o.amount, o.currency, o.days) then
    insert into rk_notes(org_id, risk_id, on_day, status, chance, amount, currency, days) values (v_org, w.id, v_day, 'open', w.chance, w.amount, w.currency, w.days);
  end if;
  if w.owner_id is distinct from o.owner_id then perform core_tell(v_org, w.owner_id, 'risk.owner', format('You look after risk %s', w.number), w.title, '/app/reports/risks?id=' || w.id); end if;
  return w.id;
end $$;

-- A look at the risk: the numbers of today, one line on what changed, the next look. p: chance, amount, days, note, next, action_done
create or replace function public.rk_review(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare v_org uuid := current_org(); o rk_risks; v_day date := core_today(); v_next date := nullif(p->>'next', '')::date;
begin
  select * into o from rk_risks where id = p_id and org_id = v_org for update;
  if o.id is null or not (has_perm(v_org, 'rapor.risks.change') or coalesce(auth.uid() in (o.owner_id, o.created_by), false)) then raise exception 'You are not authorised to change this risk.' using errcode = '42501'; end if;
  if o.status <> 'open' then raise exception 'This risk has ended. Open it again first.'; end if;
  if v_next is not null and v_next <= v_day then raise exception 'The next look must be after today.'; end if;
  update rk_risks set chance = coalesce(nullif(p->>'chance', '')::int, chance), amount = case when p ? 'amount' then nullif(p->>'amount', '')::numeric else amount end, days = case when p ? 'days' then nullif(p->>'days', '')::int else days end,
    reviewed_on = v_day, action_done = case when action is null then null when coalesce((p->>'action_done')::boolean, false) then coalesce(action_done, v_day) else null end where id = p_id returning * into o;
  update rk_risks set review_on = coalesce(v_next, v_day + case when o.chance >= 4 then 14 else 30 end) where id = p_id;
  insert into rk_notes(org_id, risk_id, on_day, status, chance, amount, currency, days, note) values (v_org, p_id, v_day, 'open', o.chance, o.amount, o.currency, o.days, nullif(btrim(p->>'note'), ''));
end $$;

-- It happened, it can no longer happen, or it is open again. p: amount, days, note
create or replace function public.rk_end(p_id uuid, p_status text, p jsonb default '{}') returns void language plpgsql security definer set search_path = public as $$
declare v_org uuid := current_org(); o rk_risks; v_day date := core_today();
begin
  select * into o from rk_risks where id = p_id and org_id = v_org for update;
  if o.id is null or not (has_perm(v_org, 'rapor.risks.change') or coalesce(auth.uid() in (o.owner_id, o.created_by), false)) then raise exception 'You are not authorised to change this risk.' using errcode = '42501'; end if;
  if p_status not in ('open', 'happened', 'closed') or (p_status = 'open') = (o.status = 'open') then raise exception 'unknown value'; end if;
  if p_status <> 'open' and btrim(coalesce(p->>'note', '')) = '' then raise exception 'Write in one line how it ended.'; end if;
  update rk_risks set status = p_status, ended_on = case when p_status <> 'open' then v_day end, end_note = case when p_status <> 'open' then left(btrim(p->>'note'), 1000) end,
    real_amount = case when p_status = 'happened' then nullif(p->>'amount', '')::numeric end, real_days = case when p_status = 'happened' then nullif(p->>'days', '')::int end,
    review_on = case when p_status = 'open' then v_day + 14 else review_on end where id = p_id;
  insert into rk_notes(org_id, risk_id, on_day, status, chance, amount, currency, days, note)
    values (v_org, p_id, v_day, p_status, o.chance, case when p_status = 'happened' then nullif(p->>'amount', '')::numeric else o.amount end, o.currency, case when p_status = 'happened' then nullif(p->>'days', '')::int else o.days end, nullif(btrim(p->>'note'), ''));
end $$;

create or replace function public.rk_pass(p_key text, p_until date, p_note text default null) returns void language plpgsql security definer set search_path = public as $$
declare v_org uuid := current_org();
begin
  if v_org is null or not has_perm(v_org, 'rapor.risks.change') then raise exception 'You are not authorised to change this risk.' using errcode = '42501'; end if;
  insert into rk_passed(org_id, key, until, note) values (v_org, p_key, coalesce(p_until, core_today() + 30), nullif(btrim(p_note), '')) on conflict (org_id, key) do update set until = excluded.until, note = excluded.note, created_by = auth.uid(), created_at = now();
end $$;

-- The money set aside for surprises, project by project: the budget of the work code named in the finance settings.
create or replace function public.rk_reserves() returns table(project_id uuid, currency text, code text, amount numeric, booked boolean) language sql stable security definer set search_path = public as $$
  select s.project_id, s.currency, s.contingency_wps, coalesce(b.v, 0) + coalesce(c.v, 0), exists (select 1 from po q join po_lines l on l.po_id = q.id and not l.deleted where q.project_id = s.project_id and q.status in ('approved', 'closed') and l.wps_code = s.contingency_wps)
    from (select current_org() as org where is_active() and not core_is_external() and can_see_price()) o join projects p on p.org_id = o.org join fin_settings s on s.project_id = p.id and s.contingency_wps is not null
    left join lateral (select sum(x.original_amount + x.approved_changes) as v from budget_lines x where x.project_id = p.id and x.wps_code = s.contingency_wps) b on true
    left join lateral (select sum(y.amount) as v from fin_budget_change_lines y join fin_budget_changes h on h.id = y.change_id and h.status = 'approved' where h.project_id = p.id and y.wps_code = s.contingency_wps) c on true
$$;

-- What the records already say: each line is a risk nobody has written down yet. The money is empty for people who may not see prices.
create or replace function public.rk_signals() returns jsonb language sql stable security definer set search_path = public as $$
  with o as materialized (select current_org() as org, can_see_price() as price, core_today() as day where is_active() and not core_is_external() and has_perm(current_org(), 'rapor.risks.view')),
  p as materialized (select x.id, o.org, o.day from o join projects x on x.org_id = o.org and x.is_active),
  k as materialized (select distinct on (c.project_id) c.project_id, c.currency, t.delay_rate_pct as rate, coalesce(t.delay_cap_pct, 100) as cap, (select sum(s.amount) from fin_prime_sov s where s.contract_id = c.id) as worth,
      c.end_date + coalesce((select sum(e.eot_granted_days)::int from fin_change_events e where e.project_id = c.project_id), 0) as till
    from p join fin_prime_contracts c on c.project_id = p.id and c.status = 'active' left join ct_terms t on t.contract_id = c.id order by c.project_id, c.start_date),
  f as materialized (select s.project_id, (select max(a.finish_date) from pl_activities a where a.schedule_id = s.id and coalesce(a.progress, 0) < 100) as finish
    from (select distinct on (x.project_id) x.project_id, x.id from p join pl_schedules x on x.project_id = p.id order by x.project_id, x.created_at) s),
  s as (
    select 'late:' || k.project_id as key, 'time' as kind, k.project_id, jsonb_build_object('n', f.finish - k.till, 'finish', f.finish, 'end', k.till) as a, round(k.worth * least(k.rate * (f.finish - k.till), k.cap) / 100) as amount, k.currency as cur, f.finish - k.till as days, 5 as weight, '/app/contracts/terms' as href
      from k join f on f.project_id = k.project_id where f.finish > k.till + 10
    union all
    select 'over:' || p.id, 'money', p.id, jsonb_build_object('pct', round((b.eac / b.projected_budget - 1) * 100, 1), 'month', b.period), round((b.eac - b.projected_budget) / lg_rate(p.org, z.currency, p.day)), z.currency, null, 4, '/app/cost?p=' || p.id
      from p join lateral (select * from fin_forecast_snapshots x where x.project_id = p.id order by x.period desc limit 1) b on b.projected_budget > 0 and b.eac > b.projected_budget * 1.03 join fin_settings z on z.project_id = p.id
    union all
    select 'unpaid:' || b.project_id || ':' || b.currency, 'money', b.project_id, jsonb_build_object('n', count(*), 'days', max(o.day - c.due_date)), sum(b.net), b.currency, null, 4, '/app/accounting/collections'
      from o cross join lateral fin__billing_net(o.org) b join fin_client_billings c on c.id = b.billing_id and c.paid_date is null and c.status = 'certified' and c.due_date < o.day - 30 join p on p.id = b.project_id group by b.project_id, b.currency
    union all
    select 'vendor:' || q.project_id || ':' || q.vendor_id || ':' || q.currency, 'supply', q.project_id, jsonb_build_object('vendor', v.name, 'status', v.status, 'n', count(distinct q.id)), sum(l.qty * l.unit_price), q.currency, null, 3, '/app/vendors/' || q.vendor_id
      from p join po q on q.project_id = p.id and q.status = 'approved' join vendors v on v.id = q.vendor_id and v.status in ('blacklist', 'disabled') join po_lines l on l.po_id = q.id and not l.deleted group by q.project_id, q.vendor_id, q.currency, v.name, v.status
    union all
    select 'material:' || m.project_id, 'supply', m.project_id, jsonb_build_object('n', count(*), 'late', count(*) filter (where l.ros_date < p.day)), null, null, null, 3, '/app/requisitions/status'
      from p join mr m on m.project_id = p.id and m.status in ('waiting', 'approved') join mr_lines l on l.mr_id = m.id and not l.deleted and l.ros_date between p.day - 120 and p.day + 21
       and not exists (select 1 from po_lines y join po q on q.id = y.po_id and q.status in ('waiting', 'approved', 'closed') where y.mr_line_id = l.id and not y.deleted)
     group by m.project_id having count(*) filter (where l.ros_date < p.day) >= 5
    union all
    select 'design:' || q.project_id, 'design', q.project_id, jsonb_build_object('n', count(*), 'days', max(p.day - q.due_date)), null, null, null, 3, '/app/design/questions'
      from p join v_en_questions q on q.project_id = p.id and q.stops_work and q.answered_on is null and q.closed_on is null and q.due_date < p.day - 10 group by q.project_id
    union all
    select 'injury:' || e.project_id, 'safety', e.project_id, jsonb_build_object('n', count(*), 'last', max(e.event_date)), null, null, null, 3, '/app/site/isg' from p join hse_events e on e.project_id = p.id and e.event_type in ('lti', 'fatality') and e.event_date > p.day - 45 group by e.project_id)
  select coalesce(jsonb_agg(jsonb_build_object('key', s.key, 'kind', s.kind, 'project_id', s.project_id, 'a', s.a, 'amount', case when o.price then s.amount end, 'cur', s.cur, 'days', s.days, 'href', s.href) order by s.weight desc, s.days desc nulls last, s.key), '[]')
    from s, o where not exists (select 1 from rk_risks r where r.org_id = o.org and r.source = s.key and r.status = 'open') and not exists (select 1 from rk_passed z where z.org_id = o.org and z.key = s.key and z.until >= o.day)
$$;

-- ───────────── 2. Boards, their meetings and decisions ─────────────
create table public.bd_boards (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  name       text not null check (btrim(name) <> '' and length(name) <= 120),
  kind       text not null default 'committee' check (kind in ('board', 'safety', 'committee')),     -- board of directors, OHS committee of a site, any other committee
  short      text not null check (short ~ '^[[:alnum:]-]{1,16}$'),                                   -- stands before the number of each decision
  unit_id    uuid references public.org_units(id),
  project_id uuid references public.projects(id),
  every_days int check (every_days between 7 and 400),                                               -- it meets at least this often
  is_active  boolean not null default true,
  note       text check (length(note) <= 500),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  unique (org_id, short)
);
create table public.bd_members (
  board_id  uuid not null references public.bd_boards(id) on delete cascade,
  person_id uuid not null references auth.users(id),
  org_id    uuid not null default public.current_org() references public.organizations(id),
  duty      text not null default 'member' check (duty in ('chair', 'member', 'secretary')),
  sort      int not null default 0,
  primary key (board_id, person_id)
);
create table public.bd_meetings (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  board_id   uuid not null references public.bd_boards(id) on delete cascade,
  on_day     date not null,
  place      text check (length(place) <= 200),
  held       boolean not null default false,                                                         -- false = planned
  present    uuid[] not null default '{}',
  minutes    text check (length(minutes) <= 8000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  unique (board_id, on_day)
);
create table public.bd_decisions (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  board_id    uuid not null references public.bd_boards(id),
  project_id  uuid references public.projects(id),
  title       text not null check (btrim(title) <> '' and length(title) <= 200),
  reason      text check (length(reason) <= 4000),                                                   -- why the board has to decide
  needed_on   date,                                                                                  -- after this day the choice is gone
  amount      numeric(18,2) check (amount >= 0),
  currency    text check (currency ~ '^[A-Z]{3}$'),
  link        text check (link ~ '^/app/' and length(link) <= 300),
  asked_by    uuid references auth.users(id),
  asked_on    date not null,
  moved       int not null default 0,                                                                -- how many meetings put it off
  status      text not null default 'waiting' check (status in ('waiting', 'decided', 'done', 'rejected', 'withdrawn')),
  number      text,
  way         text check (way in ('meeting', 'circulation')),
  meeting_id  uuid references public.bd_meetings(id),
  decided_on  date,
  body        text check (length(body) <= 8000),
  owner_id    uuid references auth.users(id),
  due_on      date,
  done_on     date,
  done_note   text check (length(done_note) <= 2000),
  registry    text not null default 'none' check (registry in ('none', 'needed', 'done')),           -- a decision that counts only after the notary or the trade registry
  registry_on date,
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_by  uuid,
  updated_at  timestamptz not null default now(),
  check (status in ('waiting', 'withdrawn') or (number is not null and decided_on is not null and btrim(coalesce(body, '')) <> '')),
  check (status <> 'done' or done_on is not null)
);
create unique index bd_decisions_number on public.bd_decisions(org_id, number) where number is not null;
create index bd_decisions_open on public.bd_decisions(org_id, board_id) where status in ('waiting', 'decided');
create table public.bd_signs (
  decision_id uuid not null references public.bd_decisions(id) on delete cascade,
  person_id   uuid not null references auth.users(id),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  vote        text not null default 'for' check (vote in ('for', 'against')),
  signed_on   date,
  primary key (decision_id, person_id)
);
create or replace function public.bd_mine() returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(m.board_id), '{}') from bd_members m where m.person_id = auth.uid() and m.org_id = current_org()
$$;
-- The names of the boards are open, what they decide is not: the right, a seat on the board, or the matter being one's own.
select public.core_setup_table('bd_boards', null, null), public.core_setup_table('bd_members', null, null),
  public.core_setup_table('bd_meetings', '((select public.has_perm(public.current_org(), ''rapor.decisions.view'')) or board_id = any((select public.bd_mine())::uuid[]))', null),
  public.core_setup_table('bd_decisions', '((select public.has_perm(public.current_org(), ''rapor.decisions.view'')) or board_id = any((select public.bd_mine())::uuid[]) or owner_id = (select auth.uid()) or asked_by = (select auth.uid()))', null),
  public.core_setup_table('bd_signs', '(exists (select 1 from public.bd_decisions d where d.id = decision_id))', null);

create or replace function public.bd__may(p_board uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from bd_boards b where b.id = p_board and b.org_id = current_org()) and not core_is_external()
     and (has_perm(current_org(), 'rapor.decisions.change') or exists (select 1 from bd_members m where m.board_id = p_board and m.person_id = auth.uid() and m.duty in ('chair', 'secretary')))
$$;

-- p: id, name, kind, short, unit, project, every, active, note, members [{person, duty}]
create or replace function public.bd_board_save(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare v_org uuid := current_org(); v uuid := nullif(p->>'id', '')::uuid; v_short text := upper(btrim(coalesce(p->>'short', '')));
begin
  if v_org is null or core_is_external() or not has_perm(v_org, 'rapor.decisions.change') then raise exception 'You are not authorised to set up boards.' using errcode = '42501'; end if;
  if btrim(coalesce(p->>'name', '')) = '' or v_short !~ '^[[:alnum:]-]{1,16}$' then raise exception 'Enter the name of the board and a short code of letters and numbers.'; end if;
  if exists (select 1 from bd_boards b where b.org_id = v_org and b.short = v_short and b.id is distinct from v) then raise exception 'Another board uses this short code.'; end if;
  if jsonb_array_length(coalesce(p->'members', '[]')) = 0 then raise exception 'Choose the members of the board.'; end if;
  if exists (select 1 from jsonb_array_elements(p->'members') x where not exists (select 1 from org_members m where m.org_id = v_org and m.user_id = (x->>'person')::uuid)) then raise exception 'unknown value'; end if;
  if v is null then
    insert into bd_boards(org_id, name, kind, short, unit_id, project_id, every_days, note)
      values (v_org, btrim(p->>'name'), coalesce(nullif(p->>'kind', ''), 'committee'), v_short, nullif(p->>'unit', '')::uuid, nullif(p->>'project', '')::uuid, nullif(p->>'every', '')::int, nullif(btrim(p->>'note'), '')) returning id into v;
  else
    update bd_boards set name = btrim(p->>'name'), kind = coalesce(nullif(p->>'kind', ''), kind), short = v_short, unit_id = nullif(p->>'unit', '')::uuid, project_id = nullif(p->>'project', '')::uuid, every_days = nullif(p->>'every', '')::int,
      is_active = coalesce((p->>'active')::boolean, true), note = nullif(btrim(p->>'note'), '') where id = v and org_id = v_org;
    if not found then raise exception 'Record not found'; end if;
  end if;
  delete from bd_members m where m.board_id = v and not exists (select 1 from jsonb_array_elements(p->'members') x where (x->>'person')::uuid = m.person_id);
  insert into bd_members(board_id, person_id, org_id, duty, sort) select v, (x.e->>'person')::uuid, v_org, coalesce(nullif(x.e->>'duty', ''), 'member'), x.n from jsonb_array_elements(p->'members') with ordinality x(e, n)
    on conflict (board_id, person_id) do update set duty = excluded.duty, sort = excluded.sort;
  return v;
end $$;

-- Put a topic before a board. p: id, board, title, reason, project, needed_on, amount, currency, link
create or replace function public.bd_ask(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare v_org uuid := current_org(); v uuid := nullif(p->>'id', '')::uuid; v_board uuid := nullif(p->>'board', '')::uuid; o bd_decisions; r record;
begin
  if btrim(coalesce(p->>'title', '')) = '' then raise exception 'Write what the board should decide.'; end if;
  if v is null then
    if v_org is null or core_is_external() or not (has_perm(v_org, 'rapor.decisions.create') or bd__may(v_board)) then raise exception 'You are not authorised to put a topic before a board.' using errcode = '42501'; end if;
    if not exists (select 1 from bd_boards b where b.id = v_board and b.org_id = v_org and b.is_active) then raise exception 'Choose a board.'; end if;
    if nullif(p->>'project', '') is not null and not exists (select 1 from projects x where x.id = (p->>'project')::uuid and x.org_id = v_org) then raise exception 'unknown value'; end if;
    insert into bd_decisions(org_id, board_id, project_id, title, reason, needed_on, amount, currency, link, asked_by, asked_on)
      values (v_org, v_board, nullif(p->>'project', '')::uuid, left(btrim(p->>'title'), 200), nullif(btrim(p->>'reason'), ''), nullif(p->>'needed_on', '')::date, nullif(p->>'amount', '')::numeric, nullif(p->>'currency', ''), nullif(p->>'link', ''), auth.uid(), core_today()) returning id into v;
    for r in select m.person_id from bd_members m where m.board_id = v_board and m.duty in ('chair', 'secretary') loop
      perform core_tell(v_org, r.person_id, 'board.topic', format('A topic waits for %s', (select name from bd_boards where id = v_board)), left(btrim(p->>'title'), 200), '/app/reports/decisions?id=' || v);
    end loop;
  else
    select * into o from bd_decisions where id = v and org_id = v_org for update;
    if o.id is null or not (o.asked_by is not distinct from auth.uid() or bd__may(o.board_id)) then raise exception 'You are not authorised to change this topic.' using errcode = '42501'; end if;
    if o.status <> 'waiting' then raise exception 'The board has already decided on this topic.'; end if;
    update bd_decisions set title = left(btrim(p->>'title'), 200), reason = nullif(btrim(p->>'reason'), ''), project_id = nullif(p->>'project', '')::uuid, needed_on = nullif(p->>'needed_on', '')::date, amount = nullif(p->>'amount', '')::numeric, currency = nullif(p->>'currency', '') where id = v;
  end if;
  return v;
end $$;

-- Plan a meeting or record that it was held. p: id, board, on, place, held, present [ids], minutes
create or replace function public.bd_meeting_save(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare v_org uuid := current_org(); v uuid := nullif(p->>'id', '')::uuid; v_board uuid := nullif(p->>'board', '')::uuid; v_on date := nullif(p->>'on', '')::date; v_held boolean := coalesce((p->>'held')::boolean, false);
  v_here uuid[] := coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(coalesce(p->'present', '[]')) x), '{}'); r record;
begin
  if v is not null then select m.board_id into v_board from bd_meetings m where m.id = v and m.org_id = v_org; end if;
  if v_board is null or not bd__may(v_board) then raise exception 'You are not authorised to record meetings of this board.' using errcode = '42501'; end if;
  if v_on is null then raise exception 'Enter the day of the meeting.'; end if;
  if v_held and v_on > core_today() then raise exception 'A meeting of a coming day cannot be recorded as held.'; end if;
  if v_held and cardinality(v_here) = 0 then raise exception 'Mark who was there.'; end if;
  if exists (select 1 from unnest(v_here) x where not exists (select 1 from org_members m where m.org_id = v_org and m.user_id = x)) then raise exception 'unknown value'; end if;
  if exists (select 1 from bd_meetings m where m.board_id = v_board and m.on_day = v_on and m.id is distinct from v) then raise exception 'This board already has a meeting on that day.'; end if;
  if v is null then
    insert into bd_meetings(org_id, board_id, on_day, place, held, present, minutes) values (v_org, v_board, v_on, nullif(btrim(p->>'place'), ''), v_held, v_here, nullif(btrim(p->>'minutes'), '')) returning id into v;
    if not v_held then
      for r in select m.person_id from bd_members m where m.board_id = v_board loop
        perform core_tell(v_org, r.person_id, 'board.meeting', format('%s meets on %s', (select name from bd_boards where id = v_board), to_char(v_on, 'DD.MM.YYYY')), nullif(btrim(p->>'place'), ''), '/app/reports/decisions/agenda?m=' || v);
      end loop;
    end if;
  else
    update bd_meetings set on_day = v_on, place = nullif(btrim(p->>'place'), ''), held = v_held, present = v_here, minutes = nullif(btrim(p->>'minutes'), '') where id = v;
  end if;
  return v;
end $$;

-- The outcome of one topic. p_result: decided, rejected, later. p: meeting | on (circulation), body, owner, due, registry, against [ids]
create or replace function public.bd_decide(p_id uuid, p_result text, p jsonb default '{}') returns void language plpgsql security definer set search_path = public as $$
declare v_org uuid := current_org(); o bd_decisions; b bd_boards; v_meet uuid := nullif(p->>'meeting', '')::uuid; v_on date; v_no int; v_who uuid[]; v_owner uuid := nullif(p->>'owner', '')::uuid;
begin
  select * into o from bd_decisions where id = p_id and org_id = v_org for update;
  if o.id is null or not bd__may(o.board_id) then raise exception 'You are not authorised to record decisions of this board.' using errcode = '42501'; end if;
  if o.status <> 'waiting' then raise exception 'The board has already decided on this topic.'; end if;
  if p_result = 'later' then update bd_decisions set moved = moved + 1, needed_on = coalesce(nullif(p->>'needed_on', '')::date, needed_on) where id = p_id; return; end if;
  if p_result not in ('decided', 'rejected') then raise exception 'unknown value'; end if;
  if btrim(coalesce(p->>'body', '')) = '' then raise exception 'Write the text of the decision.'; end if;
  select * into b from bd_boards where id = o.board_id;
  if v_meet is not null then
    select m.on_day, m.present into v_on, v_who from bd_meetings m where m.id = v_meet and m.board_id = o.board_id and m.held;
    if v_on is null then raise exception 'Record the meeting as held first.'; end if;
  else
    v_on := coalesce(nullif(p->>'on', '')::date, core_today());
    if v_on > core_today() then raise exception 'The day of the decision cannot be in the future.'; end if;
    select array_agg(m.person_id) into v_who from bd_members m where m.board_id = o.board_id and m.duty <> 'secretary';
  end if;
  if v_owner is not null and not exists (select 1 from org_members m where m.org_id = v_org and m.user_id = v_owner) then raise exception 'unknown value'; end if;
  perform core_lock('bd:' || b.id);
  select coalesce(max(substring(d.number from '(\d+)$')::int), 0) + 1 into v_no from bd_decisions d where d.board_id = b.id and d.number like b.short || '-' || extract(year from v_on)::int || '/%';
  update bd_decisions set status = p_result, number = b.short || '-' || extract(year from v_on)::int || '/' || lpad(v_no::text, 2, '0'), way = case when v_meet is null then 'circulation' else 'meeting' end, meeting_id = v_meet, decided_on = v_on, body = btrim(p->>'body'),
    owner_id = case when p_result = 'decided' then v_owner end, due_on = case when p_result = 'decided' then nullif(p->>'due', '')::date end, registry = case when p_result = 'decided' and coalesce((p->>'registry')::boolean, false) then 'needed' else 'none' end where id = p_id;
  insert into bd_signs(decision_id, person_id, org_id, vote) select p_id, x, v_org, case when coalesce(p->'against', '[]') ? x::text then 'against' else 'for' end from unnest(v_who) x where exists (select 1 from bd_members m where m.board_id = b.id and m.person_id = x and m.duty <> 'secretary');
  if p_result = 'decided' then perform core_tell(v_org, v_owner, 'board.owner', format('A decision of %s is yours to carry out', b.name), o.title, '/app/reports/decisions?id=' || p_id); end if;
  if o.asked_by is distinct from v_owner or p_result = 'rejected' then
    perform core_tell(v_org, o.asked_by, 'board.answer', format(case p_result when 'decided' then '%s has decided' else '%s has turned it down' end, b.name), o.title, '/app/reports/decisions?id=' || p_id);
  end if;
end $$;

-- What happens after the decision. p_step: done, reopen, registered, withdraw. p: on, note, due
create or replace function public.bd_step(p_id uuid, p_step text, p jsonb default '{}') returns void language plpgsql security definer set search_path = public as $$
declare v_org uuid := current_org(); o bd_decisions; v_on date := coalesce(nullif(p->>'on', '')::date, core_today()); v_note text := nullif(btrim(p->>'note'), '');
begin
  select * into o from bd_decisions where id = p_id and org_id = v_org for update;
  if o.id is null or not (bd__may(o.board_id) or (p_step in ('done', 'registered') and o.owner_id is not distinct from auth.uid()) or (p_step = 'withdraw' and o.asked_by is not distinct from auth.uid())) then raise exception 'You are not authorised to change this decision.' using errcode = '42501'; end if;
  if v_on > core_today() then raise exception 'The day cannot be in the future.'; end if;
  case p_step
    when 'done' then
      if o.status <> 'decided' then raise exception 'unknown value'; end if;
      if v_note is null then raise exception 'Write what was done.'; end if;
      if v_on < o.decided_on then raise exception 'It cannot be done before the decision.'; end if;
      update bd_decisions set status = 'done', done_on = v_on, done_note = v_note where id = p_id;
    when 'reopen' then
      if o.status <> 'done' then raise exception 'unknown value'; end if;
      update bd_decisions set status = 'decided', done_on = null, due_on = coalesce(nullif(p->>'due', '')::date, due_on) where id = p_id;
    when 'registered' then
      if o.registry <> 'needed' then raise exception 'unknown value'; end if;
      update bd_decisions set registry = 'done', registry_on = v_on where id = p_id;
    when 'withdraw' then
      if o.status <> 'waiting' then raise exception 'The board has already decided on this topic.'; end if;
      update bd_decisions set status = 'withdrawn' where id = p_id;
    else raise exception 'unknown value';
  end case;
end $$;

-- The signature in the book: the secretary marks it, or the member marks the own one.
create or replace function public.bd_sign(p_id uuid, p_person uuid, p_on date) returns void language plpgsql security definer set search_path = public as $$
declare o bd_decisions;
begin
  select * into o from bd_decisions where id = p_id and org_id = current_org();
  if o.id is null or not (bd__may(o.board_id) or p_person is not distinct from auth.uid()) then raise exception 'You are not authorised to change this decision.' using errcode = '42501'; end if;
  if p_on > core_today() or p_on < o.decided_on then raise exception 'The day of the signature must be between the decision and today.'; end if;
  update bd_signs set signed_on = p_on where decision_id = p_id and person_id = p_person;
  if not found then raise exception 'This person did not take part in the decision.'; end if;
end $$;

-- ───────────── 3. Data health ─────────────
-- One number a day for each finding: the page shows whether it gets better.
create table public.dh_counts (
  org_id uuid not null references public.organizations(id),
  day    date not null,
  key    text not null,
  n      int not null,
  primary key (org_id, day, key)
);
-- A finding that is right as it is ("the chairman has no manager") leaves the list with a reason.
create table public.dh_skips (
  org_id     uuid not null default public.current_org() references public.organizations(id),
  key        text not null,
  ref        text not null check (length(ref) <= 200),
  note       text not null check (btrim(note) <> '' and length(note) <= 500),
  until      date,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (org_id, key, ref)
);
select public.core_setup_table('dh_counts', 'anaveri.health.view', null), public.core_setup_table('dh_skips', 'anaveri.health.view', null);

create or replace function public.dh_find(p_org uuid) returns table(key text, ref text, label text, a jsonb, href text) language sql stable security definer set search_path = public as $$
  with d as materialized (select core_today() as day),
  hold as materialized (select distinct u.role_name as role, u.user_id, u.project_id from user_roles u join org_members m on m.user_id = u.user_id and m.org_id = p_org and m.status = 'active' where coalesce(u.org_id, p_org) = p_org),
  roles as materialized (select r.role, coalesce((select x.name from access_roles x where x.code = r.role and coalesce(x.org_id, p_org) = p_org order by x.org_id nulls last limit 1), r.role) as name,
      (select count(*) from mr_approvals w join mr q on q.id = w.mr_id and q.status = 'waiting' where w.org_id = p_org and w.role_name = r.role and coalesce(w.decision, 'waiting') = 'waiting')
      + (select count(*) from po_approvals w join po q on q.id = w.po_id and q.status = 'waiting' where w.org_id = p_org and w.role_name = r.role and coalesce(w.decision, 'waiting') = 'waiting') as waits
    from (select distinct x.role_name as role from approval_matrix x where x.org_id = p_org and x.is_active and x.role_name <> 'originator') r),
  live as materialized (select p.id, p.job_no, p.name from projects p where p.org_id = p_org and p.is_active),
  people as materialized (select e.id, e.user_id, e.manager_id, e.end_date, btrim(e.first_name || ' ' || e.last_name) as name, e.title from hr_employees e where e.org_id = p_org),
  firms as materialized (select v.id, v.name, btrim(coalesce(v.tax_no, '')) as tax, btrim(coalesce(v.bank_iban, '')) as iban, v.country from vendors v where v.org_id = p_org and v.merged_into is null and v.status not in ('merged', 'candidate', 'blacklist', 'disabled'))
  -- authority
  select 'role_empty', r.role, r.name, jsonb_build_object('n', r.waits), '/admin/roles' from roles r where not exists (select 1 from hold h where h.role = r.role)
  union all
  select 'role_part', r.role, r.name, jsonb_build_object('projects', string_agg(l.job_no, ', ' order by l.job_no), 'n', r.waits), '/admin/roles' from roles r join live l on not exists (select 1 from hold h where h.role = r.role and (h.project_id is null or h.project_id = l.id))
    where exists (select 1 from hold h where h.role = r.role) group by r.role, r.name, r.waits
  union all
  select distinct on (r.role) 'role_away', r.role, r.name, jsonb_build_object('who', e.name, 'from', l.start_date, 'until', l.end_date, 'n', r.waits), '/admin/roles'
    from d, roles r join (select h.role, (array_agg(h.user_id))[1] as user_id from hold h group by 1 having count(distinct h.user_id) = 1) h on h.role = r.role join people e on e.user_id = h.user_id
    join hr_leaves l on l.employee_id = e.id and l.status = 'approved' and l.end_date >= (select day from d) and l.start_date <= (select day from d) + 7
   where not exists (select 1 from delegations g where g.from_user = h.user_id and (g.role_name is null or g.role_name = r.role) and g.start_date <= greatest(l.start_date, d.day) and g.end_date >= l.end_date and coalesce(g.status, '') not in ('rejected', 'cancelled', 'ended'))
  union all
  select 'left_active', e.id::text, e.name, jsonb_build_object('on', e.end_date), '/admin/users' from d, people e join org_members m on m.user_id = e.user_id and m.org_id = p_org and m.status = 'active'
    where e.end_date < d.day and not exists (select 1 from people x where x.user_id = e.user_id and (x.end_date is null or x.end_date >= d.day))
  union all
  select 'no_right', m.user_id::text, coalesce(nullif(btrim(coalesce(f.first_name, '') || ' ' || coalesce(f.last_name, '')), ''), f.email), '{}', '/admin/users' from org_members m join profiles f on f.id = m.user_id
    where m.org_id = p_org and m.kind = 'member' and m.status = 'active' and f.status = 'active' and f.role <> 'admin' and not exists (select 1 from member_profiles x where x.member_id = m.id)
  union all
  select 'boss_left', b.id::text, b.name, jsonb_build_object('on', b.end_date, 'n', count(*)), '/app/hr' from d, people e join people b on b.id = e.manager_id where b.end_date < d.day and (e.end_date is null or e.end_date >= d.day) group by b.id, b.name, b.end_date
  union all
  select 'no_boss', e.id::text, e.name, jsonb_build_object('title', e.title), '/app/hr' from d, people e where e.user_id is not null and e.manager_id is null and (e.end_date is null or e.end_date >= d.day)
  -- vendors
  union all
  select 'vendor_tax', v.id::text, v.name, jsonb_build_object('n', count(*)), '/app/vendors/' || v.id from firms v join po q on q.vendor_id = v.id and q.status = 'approved' where v.tax = '' group by v.id, v.name
  union all
  select 'vendor_iban', v.id::text, v.name, jsonb_build_object('n', count(*)), '/app/vendors/' || v.id from firms v join invoices i on i.vendor_id = v.id and i.status = 'approved' where v.iban = '' group by v.id, v.name
  union all
  select 'vendor_twin', v.tax, string_agg(v.name, ' · ' order by v.name), jsonb_build_object('n', count(*), 'tax', v.tax), '/app/vendors/duplicates' from firms v where v.tax <> '' group by v.tax having count(*) > 1
  -- materials
  union all
  select 'code_twin', min(c.code), min(c.description), jsonb_build_object('n', count(*), 'codes', left(string_agg(c.code, ', ' order by c.code), 120)), '/app/master-data?t=stok&q=' || min(c.code) from stock_codes c
    where c.org_id = p_org and c.status not in ('passive', 'cancelled', 'rejected') group by lower(regexp_replace(btrim(c.description), '\s+', ' ', 'g')), lower(coalesce(c.unit, '')), coalesce(c.size_info, ''), c.group_code having count(*) > 1
  union all
  select 'code_free', md5(lower(regexp_replace(btrim(l.description), '\s+', ' ', 'g'))), min(l.description), jsonb_build_object('n', count(*)), '/app/requisitions/items' from d, mr_lines l join mr q on q.id = l.mr_id and q.status in ('waiting', 'approved')
    where l.org_id = p_org and l.stock_code is null and not l.deleted and l.created_at > d.day - 180 group by lower(regexp_replace(btrim(l.description), '\s+', ' ', 'g')) having count(*) > 1
  union all
  select 'stock_minus', i.id::text || ':' || w.id, i.description, jsonb_build_object('qty', b.q, 'unit', i.unit, 'store', w.name, 'no', i.inv_no), '/app/warehouse/envanter?stok=1'
    from (select s.inventory_item_id, s.warehouse_id, sum(s.qty) as q from stock_balance s group by 1, 2 having sum(s.qty) < -0.001) b join inventory_items i on i.id = b.inventory_item_id and i.org_id = p_org join warehouses w on w.id = b.warehouse_id
  -- projects
  union all
  select 'project_gap', g.id::text, g.job_no || ' ' || g.name, jsonb_build_object('missing', to_jsonb(g.missing)), '/app/projects/' || g.id from (select l.*, array_remove(array[case when not exists (select 1 from fin_prime_contracts x where x.project_id = l.id) then 'contract' end,
      case when not exists (select 1 from budget_lines x where x.project_id = l.id) then 'budget' end, case when not exists (select 1 from pl_schedules x where x.project_id = l.id) then 'plan' end, case when not exists (select 1 from warehouses x where x.project_id = l.id and x.is_active) then 'store' end,
      case when not exists (select 1 from site_locations x where x.project_id = l.id) then 'places' end], null) as missing from live l) g where cardinality(g.missing) > 0
  -- money
  union all
  select 'order_code', q.id::text, q.number, jsonb_build_object('n', count(*), 'title', q.title), '/app/orders/' || q.id from po q join live p on p.id = q.project_id join po_lines l on l.po_id = q.id and not l.deleted
    where q.status = 'approved' and exists (select 1 from budget_lines x where x.project_id = q.project_id) and not exists (select 1 from budget_lines x where x.project_id = q.project_id and (l.wps_code = x.wps_code or starts_with(l.wps_code, x.wps_code || '.'))) group by q.id, q.number, q.title
  union all
  select 'rate_old', c.cur, c.cur, jsonb_build_object('last', r.last), '/app/misc/rates' from d, (select distinct q.currency as cur from po q where q.org_id = p_org and q.status = 'approved' union select x.currency from fin_prime_contracts x where x.org_id = p_org and x.status = 'active') c
    left join lateral (select max(e.rate_date) as last from exchange_rates e where e.currency = c.cur and (e.org_id = p_org or e.org_id is null)) r on true where c.cur <> 'TRY' and (r.last is null or r.last < d.day - 5)
  union all
  select 'month_open', to_char(x.end_date, 'YYYY'), to_char(x.end_date, 'YYYY'), jsonb_build_object('n', count(*), 'first', min(x.start_date)), '/app/accounting/month-end' from d, acc_periods x where x.org_id = p_org and x.status = 'open' and x.end_date < d.day - 45 group by to_char(x.end_date, 'YYYY')
  union all
  select 'asset_card', e.id::text, e.code || ' ' || e.name, '{}', '/app/accounting/assets' from eq_assets e where e.org_id = p_org and e.ownership = 'OWN' and e.status not in ('SOLD', 'SCRAPPED', 'DISPOSED') and not exists (select 1 from acc_fixed_assets f where f.eq_asset_id = e.id)
$$;

create or replace function public.dh_state() returns jsonb language sql stable security definer set search_path = public as $$
  with o as materialized (select current_org() as org, core_today() as day where is_active() and not core_is_external() and has_perm(current_org(), 'anaveri.health.view')),
  f as materialized (select x.*, s.note is not null as left_out, s.note, s.until, row_number() over (partition by x.key, s.note is null order by coalesce((x.a->>'n')::numeric, 0) desc, x.label) as rn
    from o cross join lateral dh_find(o.org) x left join dh_skips s on s.org_id = o.org and s.key = x.key and s.ref = x.ref and (s.until is null or s.until >= o.day)),
  g as (select f.key, count(*) filter (where not f.left_out) as n, count(*) filter (where f.left_out) as skipped,
      coalesce(jsonb_agg(jsonb_build_object('ref', f.ref, 'label', f.label, 'a', f.a, 'href', f.href) order by f.rn) filter (where not f.left_out and f.rn <= 200), '[]') as rows,
      coalesce(jsonb_agg(jsonb_build_object('ref', f.ref, 'label', f.label, 'a', f.a, 'href', f.href, 'note', f.note, 'until', f.until) order by f.rn) filter (where f.left_out), '[]') as out from f group by f.key)
  select jsonb_build_object('checks', coalesce((select jsonb_agg(to_jsonb(g)) from g), '[]'),
    -- the first count of the last thirty days or so: what it is compared with
    'before', coalesce((select jsonb_object_agg(c.key, c.n) from dh_counts c join o on c.org_id = o.org where c.day = (select min(x.day) from dh_counts x where x.org_id = o.org and x.day >= o.day - 30)), '{}'),
    'since', (select min(x.day) from dh_counts x join o on x.org_id = o.org where x.day >= o.day - 30))
$$;

create or replace function public.dh_skip(p_key text, p_ref text, p_note text, p_until date default null) returns void language plpgsql security definer set search_path = public as $$
declare v_org uuid := current_org();
begin
  if v_org is null or core_is_external() or not has_perm(v_org, 'anaveri.health.change') then raise exception 'You are not authorised to leave a finding as it is.' using errcode = '42501'; end if;
  if p_note is null then delete from dh_skips where org_id = v_org and key = p_key and ref = p_ref; return; end if;                                    -- back on the list
  if btrim(p_note) = '' then raise exception 'Write why it is right as it is.'; end if;
  insert into dh_skips(org_id, key, ref, note, until) values (v_org, p_key, p_ref, btrim(p_note), p_until) on conflict (org_id, key, ref) do update set note = excluded.note, until = excluded.until, created_by = auth.uid(), created_at = now();
end $$;

-- Once a day: the counts of every company. Findings that were left out do not count.
create or replace function public.dh_daily() returns void language plpgsql security definer set search_path = public as $$
declare r record; v_day date := core_today();
begin
  for r in select id from organizations loop
    insert into dh_counts(org_id, day, key, n)
      select r.id, v_day, x.key, count(*) from dh_find(r.id) x where not exists (select 1 from dh_skips s where s.org_id = r.id and s.key = x.key and s.ref = x.ref and (s.until is null or s.until >= v_day)) group by x.key
    on conflict (org_id, day, key) do update set n = excluded.n;
    insert into dh_counts(org_id, day, key, n) values (r.id, v_day, '-', 0) on conflict do nothing;                                                    -- a day without findings is a day too
  end loop;
  delete from dh_counts where day < v_day - 400;
end $$;

-- ───────────── 4. Closing a project ─────────────
alter table public.projects add column closing_since date, add column closed_on date, add column closed_by uuid references auth.users(id), add column close_note text check (length(close_note) <= 2000);
create index projects_closed_by on public.projects(closed_by) where closed_by is not null;
-- What no record knows: signatures, clearances, subscriptions, the archive.
create table public.pc_steps (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  project_id uuid not null references public.projects(id) on delete cascade,
  key        text check (length(key) <= 40),                                                         -- one of the usual steps; empty for an own one
  title      text not null check (btrim(title) <> '' and length(title) <= 200),
  sort       int not null default 100,
  owner_id   uuid references auth.users(id),
  due_on     date,
  status     text not null default 'open' check (status in ('open', 'done', 'skipped')),
  done_on    date,
  note       text check (length(note) <= 1000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  check ((status = 'done') = (done_on is not null))
);
create unique index pc_steps_key on public.pc_steps(project_id, key) where key is not null;
select public.core_setup_table('pc_steps', null, 'anaveri.projects.change');

-- What is still open in a project, read from the records. Sums are kept apart by currency; without the right to see prices they stay empty.
create or replace function public.pc__open(p_project uuid, p_price boolean) returns table(key text, n bigint, sums jsonb, since date) language sql stable security definer set search_path = public as $$
  with pay as materialized (select v.* from v_payables v where v.project_id = p_project and v.open_amount > 0.5),
  bill as materialized (select b.*, c.due_date from (select x.org_id from projects x where x.id = p_project) o cross join lateral fin__billing_net(o.org_id) b join fin_client_billings c on c.id = b.billing_id and c.paid_date is null where b.project_id = p_project),
  bond as materialized (select * from fin_bonds b where b.project_id = p_project and b.status = 'active'),
  chq as materialized (select * from fin_cheques c where c.project_id = p_project and c.status in ('portfolio', 'bank', 'given')),
  stock as materialized (select i.currency, sum(b.q * coalesce(i.unit_price, 0)) as worth, count(*) as n from (select s.inventory_item_id, sum(s.qty) as q from stock_balance s join warehouses w on w.id = s.warehouse_id and w.project_id = p_project group by 1 having sum(s.qty) > 0.001) b
    join inventory_items i on i.id = b.inventory_item_id group by i.currency)
  select x.key, x.n, case when p_price then x.sums end, x.since from (
    select 'mr' as key, count(*) as n, null::jsonb as sums, min(q.created_at)::date as since, 10 as s from mr q where q.project_id = p_project and q.status in ('draft', 'waiting')
    union all select 'po', count(*), null, min(least(q.opening_date, q.created_at::date)), 11 from po q where q.project_id = p_project and q.status in ('draft', 'waiting', 'approved')
    union all select 'ship', count(*), null, min(q.created_at)::date, 12 from shipments q where q.project_id = p_project and q.status not in ('at_site', 'cancelled')
    union all select 'pay', (select count(*) from pay), (select jsonb_object_agg(t.currency, t.v) from (select currency, round(sum(open_amount)) as v from pay group by 1) t), (select min(due_date) from pay), 20
    union all select 'bill', (select count(*) from bill), (select jsonb_object_agg(t.currency, t.v) from (select currency, round(sum(net)) as v from bill group by 1) t), (select min(due_date) from bill), 21
    union all select 'bond_out', count(*), (select jsonb_object_agg(t.currency, t.v) from (select currency, round(sum(amount)) as v from bond where direction = 'given' group by 1) t), min(b.issue_date), 22 from bond b where b.direction = 'given'
    union all select 'bond_in', count(*), (select jsonb_object_agg(t.currency, t.v) from (select currency, round(sum(amount)) as v from bond where direction <> 'given' group by 1) t), min(b.issue_date), 23 from bond b where b.direction <> 'given'
    union all select 'cheque', count(*), (select jsonb_object_agg(t.currency, t.v) from (select currency, round(sum(amount)) as v from chq group by 1) t), min(c.due_on), 24 from chq c
    union all select 'change', count(*), null, min(e.created_at)::date, 25 from fin_change_events e where e.project_id = p_project and e.status = 'open' and e.claim_status = 'none'
    union all select 'claim', count(*), null, min(e.created_at)::date, 26 from fin_change_events e where e.project_id = p_project and e.status = 'open' and e.claim_status <> 'none'
    union all select 'ncr', count(*), null, min(q.created_at)::date, 30 from ncr q where q.project_id = p_project and q.status not in ('closed', 'void')
    union all select 'punch', count(*), null, min(q.created_at)::date, 31 from qc_punch q where q.project_id = p_project and q.status not in ('CLOSED', 'VOID')
    union all select 'handover', count(*), null, min(q.planned_date), 32 from handovers q where q.project_id = p_project and q.status <> 'signed'
    union all select 'defect', count(*), null, min(q.reported_on), 33 from cm_defects q where q.project_id = p_project and q.status not in ('closed', 'refused')
    union all select 'permit', count(*), null, min(q.valid_from)::date, 40 from work_permits q where q.project_id = p_project and q.status in ('open', 'suspended')
    union all select 'stock', coalesce((select sum(n) from stock), 0), (select jsonb_object_agg(coalesce(currency, 'TRY'), round(worth)) from stock where worth > 0), null, 41
    union all select 'machine', count(*), null, min(coalesce(q.actual_start, q.start_date)), 42 from eq_assignments q where q.project_id = p_project and q.status in ('ON_SITE', 'MOBILIZING')
    union all select 'rental', count(*), null, min(q.on_hire), 43 from eq_rentals q where q.project_id = p_project and q.status in ('ON_HIRE', 'OFF_HIRE_REQ')
    union all select 'people', count(*), null, null, 50 from hr_employees q where q.project_id = p_project and (q.end_date is null or q.end_date >= core_today())
    union all select 'bed', count(*), null, min(q.arrived_on), 51 from cp_stays q join cp_camps c on c.id = q.camp_id where c.project_id = p_project and q.left_on is null
    union all select 'device', count(*), null, null, 52 from it_assets q join hr_employees e on e.id = q.employee_id where e.project_id = p_project and q.status = 'in_use'
    union all select 'paper', count(*), null, min(q.expires_on), 60 from ct_papers q where q.project_id = p_project and q.status = 'active'
    union all select 'action', count(*), null, min(q.due_date), 61 from meeting_actions q where q.project_id = p_project and q.status <> 'closed'
    union all select 'lesson', case when exists (select 1 from lessons_learned q where q.project_id = p_project) then 0 else 1 end, null, null, 62) x where x.n > 0 order by x.s
$$;

-- One project with everything that is open, or all of them with the number only. The material of a store counts as one job, however many kinds there are.
create or replace function public.pc_state(p_project uuid default null) returns jsonb language sql stable security definer set search_path = public as $$
  with o as materialized (select current_org() as org, can_see_price() as price, core_today() as day where is_active() and not core_is_external()),
  p as materialized (select x.*, o.price, k.end_date, f.finish, g.done from o join projects x on x.org_id = o.org and (p_project is null or x.id = p_project)
    left join lateral (select c.end_date from fin_prime_contracts c where c.project_id = x.id and c.status <> 'draft' order by c.start_date limit 1) k on true
    left join lateral (select s.id from pl_schedules s where s.project_id = x.id order by s.created_at limit 1) h on true
    left join lateral (select max(a.finish_date) as finish from pl_activities a where a.schedule_id = h.id) f on true
    left join lateral (select round(sum(a.progress * coalesce(a.weight, 1)) / nullif(sum(coalesce(a.weight, 1)), 0), 1) as done from pl_activities a where a.schedule_id = h.id) g on true),
  q as (select p.*, p.closing_since is not null or not p.is_active or p.end_date < (select day from o) + 120 or p.done >= 95 as near from p),
  i as (select q.id, jsonb_agg(jsonb_build_object('key', z.key, 'n', z.n, 'sums', z.sums, 'since', z.since)) as rows, sum(case z.key when 'stock' then 1 else z.n end) as n from q cross join lateral pc__open(q.id, q.price) z where q.near or p_project is not null group by q.id),
  t as (select s.project_id, count(*) filter (where s.status = 'open') as open, count(*) as n from pc_steps s join q on q.id = s.project_id group by 1)
  select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'job_no', q.job_no, 'name', q.name, 'active', q.is_active, 'near', q.near, 'since', q.closing_since, 'closed_on', q.closed_on, 'closed_by', q.closed_by, 'note', q.close_note, 'end', q.end_date, 'finish', q.finish, 'done', q.done,
      'rows', i.rows, 'n', coalesce(i.n, 0), 'kinds', coalesce(jsonb_array_length(i.rows), 0), 'steps_open', coalesce(t.open, 0), 'steps', coalesce(t.n, 0)) order by q.is_active, q.closing_since nulls last, q.end_date nulls last, q.job_no), '[]')
    from q left join i on i.id = q.id left join t on t.project_id = q.id
$$;

-- Closing begins: the usual steps are laid out. p_steps: [{key, title, sort, owner, due}]
create or replace function public.pc_start(p_project uuid, p_on date, p_steps jsonb default '[]') returns void language plpgsql security definer set search_path = public as $$
declare v_org uuid := current_org(); r record; v_day date := coalesce(p_on, core_today());
begin
  if v_org is null or core_is_external() or not has_perm(v_org, 'anaveri.projects.change') then raise exception 'You are not authorised to close projects.' using errcode = '42501'; end if;
  update projects set closing_since = v_day, closed_on = null, closed_by = null where id = p_project and org_id = v_org and closed_on is null;
  if not found then raise exception 'Record not found'; end if;
  for r in select x.e->>'key' as key, x.e->>'title' as title, coalesce((x.e->>'sort')::int, 100) as sort, nullif(x.e->>'owner', '')::uuid as owner, nullif(x.e->>'due', '')::date as due from jsonb_array_elements(p_steps) x(e) loop
    insert into pc_steps(org_id, project_id, key, title, sort, owner_id, due_on) values (v_org, p_project, r.key, r.title, r.sort, r.owner, r.due) on conflict do nothing;
  end loop;
  for r in select s.owner_id, count(*) as n from pc_steps s where s.project_id = p_project and s.status = 'open' and s.owner_id is not null group by 1 loop
    perform core_tell(v_org, r.owner_id, 'project.closing', format('%s is being closed: %s steps are yours', (select job_no from projects where id = p_project), r.n), null, '/app/projects/closing?p=' || p_project, 'pc:' || p_project || ':' || r.owner_id);
  end loop;
end $$;

-- One step: done, not needed (with the reason), or open again. The person it belongs to may do this without the right to close projects.
create or replace function public.pc_step(p_id uuid, p_status text, p_on date default null, p_note text default null) returns void language plpgsql security definer set search_path = public as $$
declare v_org uuid := current_org(); o pc_steps; v_on date := coalesce(p_on, core_today()); v_note text := nullif(btrim(p_note), '');
begin
  select * into o from pc_steps where id = p_id and org_id = v_org for update;
  if o.id is null or core_is_external() or not (has_perm(v_org, 'anaveri.projects.change') or o.owner_id is not distinct from auth.uid()) then raise exception 'You are not authorised to close projects.' using errcode = '42501'; end if;
  if p_status not in ('open', 'done', 'skipped') then raise exception 'unknown value'; end if;
  if p_status = 'done' and v_on > core_today() then raise exception 'The day cannot be in the future.'; end if;
  if p_status = 'skipped' and v_note is null then raise exception 'Write why this step is not needed.'; end if;
  update pc_steps set status = p_status, done_on = case when p_status = 'done' then v_on end, note = coalesce(v_note, note) where id = p_id;
end $$;

-- The last word. What is still open is counted; closing over it needs a reason, and the reason stays on the project.
create or replace function public.pc_close(p_project uuid, p_note text default null) returns void language plpgsql security definer set search_path = public as $$
declare v_org uuid := current_org(); v_n bigint; v_steps bigint;
begin
  if v_org is null or core_is_external() or not has_perm(v_org, 'anaveri.projects.change') then raise exception 'You are not authorised to close projects.' using errcode = '42501'; end if;
  if not exists (select 1 from projects p where p.id = p_project and p.org_id = v_org) then raise exception 'Record not found'; end if;
  select coalesce(sum(n), 0) into v_n from pc__open(p_project, false);
  select count(*) into v_steps from pc_steps s where s.project_id = p_project and s.status = 'open';
  if v_n + v_steps > 0 and btrim(coalesce(p_note, '')) = '' then raise exception 'Some items are still open. Write why the project is closed all the same.'; end if;
  update projects set is_active = false, closing_since = coalesce(closing_since, core_today()), closed_on = core_today(), closed_by = auth.uid(), close_note = nullif(btrim(p_note), '') where id = p_project;
end $$;
create or replace function public.pc_reopen(p_project uuid) returns void language plpgsql security definer set search_path = public as $$
declare v_org uuid := current_org();
begin
  if v_org is null or core_is_external() or not has_perm(v_org, 'anaveri.projects.change') then raise exception 'You are not authorised to close projects.' using errcode = '42501'; end if;
  update projects set is_active = true, closed_on = null, closed_by = null, closing_since = null where id = p_project and org_id = v_org;
  if not found then raise exception 'Record not found'; end if;
end $$;

-- ───────────── Files, reminders ─────────────
do $do$ declare d text := pg_get_functiondef('public.core_file_perm(text)'::regprocedure); a text := $q$when 'pr_site' then 'payroll.declarations.change'$q$; begin
  if position(a in d) = 0 then raise exception 'patch: core_file_perm'; end if;
  execute replace(d, a, a || $q$ when 'pc_step' then 'anaveri.projects.change' when 'bd_meeting' then 'rapor.decisions.change' when 'bd_decision' then 'rapor.decisions.change'$q$);
end $do$;
-- The papers of a board are read by those who may read its decisions.
create policy bd_file_wall on public.attachments as restrictive for all to public using (doc_type not in ('bd_meeting', 'bd_decision') or exists (select 1 from public.bd_decisions d where doc_type = 'bd_decision' and d.id = doc_id) or exists (select 1 from public.bd_meetings m where doc_type = 'bd_meeting' and m.id = doc_id));

-- Every morning: a risk whose look is due, a decision whose day has come, a closing step that is late. One message each, not one a day.
create or replace function public.rk_remind() returns void language plpgsql security definer set search_path = public as $$
declare v_day date := core_today();
begin
  insert into notifications(org_id, user_id, event, title, body, link, dedupe_key)
    select r.org_id, r.owner_id, 'risk.review', format('Look at risk %s again', r.number), r.title, '/app/reports/risks?id=' || r.id, 'rk:' || r.id || ':' || r.review_on from rk_risks r where r.status = 'open' and r.owner_id is not null and r.review_on <= v_day
    union all
    select d.org_id, d.owner_id, 'board.due', format('Decision %s is due', d.number), d.title, '/app/reports/decisions?id=' || d.id, 'bd:' || d.id || ':' || d.due_on from bd_decisions d where d.status = 'decided' and d.owner_id is not null and d.due_on <= v_day + 3
    union all
    select s.org_id, s.owner_id, 'project.step', format('A closing step of %s is late', p.job_no), s.title, '/app/projects/closing?p=' || s.project_id, 'pc:' || s.id || ':' || s.due_on from pc_steps s join projects p on p.id = s.project_id where s.status = 'open' and s.owner_id is not null and s.due_on < v_day
  on conflict (dedupe_key) do nothing;
end $$;
do $do$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('rk-remind', '55 5 * * *', 'select public.rk_remind()');
    perform cron.schedule('dh-daily', '10 3 * * *', 'select public.dh_daily()');
  end if;
end $do$;

revoke all on function public.rk_defaults(uuid), public.core_tell(uuid, uuid, text, text, text, text, text), public.dh_find(uuid), public.dh_daily(), public.pc__open(uuid, boolean), public.rk_remind(), public.bd__may(uuid) from public, anon, authenticated;
revoke all on function public.core_today(), public.rk_save(jsonb), public.rk_review(uuid, jsonb), public.rk_end(uuid, text, jsonb), public.rk_pass(text, date, text), public.rk_reserves(), public.rk_signals(), public.bd_mine(), public.bd_board_save(jsonb), public.bd_ask(jsonb), public.bd_meeting_save(jsonb),
  public.bd_decide(uuid, text, jsonb), public.bd_step(uuid, text, jsonb), public.bd_sign(uuid, uuid, date), public.dh_state(), public.dh_skip(text, text, text, date), public.pc_state(uuid), public.pc_start(uuid, date, jsonb), public.pc_step(uuid, text, date, text), public.pc_close(uuid, text), public.pc_reopen(uuid) from public, anon;
grant execute on function public.core_today(), public.rk_save(jsonb), public.rk_review(uuid, jsonb), public.rk_end(uuid, text, jsonb), public.rk_pass(text, date, text), public.rk_reserves(), public.rk_signals(), public.bd_mine(), public.bd_board_save(jsonb), public.bd_ask(jsonb), public.bd_meeting_save(jsonb),
  public.bd_decide(uuid, text, jsonb), public.bd_step(uuid, text, jsonb), public.bd_sign(uuid, uuid, date), public.dh_state(), public.dh_skip(text, text, text, date), public.pc_state(uuid), public.pc_start(uuid, date, jsonb), public.pc_step(uuid, text, date, text), public.pc_close(uuid, text), public.pc_reopen(uuid) to authenticated;

-- Four older refusals did not refuse when the person column was empty: `x = null` is neither true nor false, so the condition fell through.
do $do$
declare r record; v_def text;
begin
  for r in select * from (values
    ('en_interface_move', 'me = i.giver_id', 'me is not distinct from i.giver_id'), ('en_interface_move', 'me = i.taker_id', 'me is not distinct from i.taker_id'),
    ('po_overage_request', 'auth.uid() = o.created_by', 'auth.uid() is not distinct from o.created_by'),
    ('core_check_child', '(r->>''approver'')::uuid = auth.uid())', '(r->>''approver'')::uuid is not distinct from auth.uid())'),
    ('qc_punch_guard', 'if not (qc_is_dept() or auth.uid() in (new.approver_id, new.manager_id, new.created_by)) then', 'if auth.uid() is not null and not (qc_is_dept() or coalesce(auth.uid() in (new.approver_id, new.manager_id, new.created_by), false)) then')
  ) t(fn, was, becomes) loop
    select pg_get_functiondef(p.oid) into v_def from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = r.fn;
    if position(r.was in v_def) = 0 then raise exception 'text not found in %: %', r.fn, r.was; end if;
    execute replace(v_def, r.was, r.becomes);
  end loop;
end $do$;

insert into ops.schema_versions(version) values ('0151_risks_decisions_health') on conflict do nothing;
