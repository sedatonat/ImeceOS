-- Month end: a list of what is still missing before a period is closed, the company's own steps, fixed asset cards and monthly depreciation.
insert into public.permissions(key, module, name_en, name_tr) values
  ('acc.assets.manage', 'acc', 'Fixed assets: cards and monthly depreciation', 'Demirbaş: kart ve aylık amortisman'),
  ('acc.month_end.manage', 'acc', 'Month end: own steps and marking them as done', 'Ay sonu: kendi adımları ve tamamlandı işareti')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, k from public.access_profiles p cross join unnest(array['acc.assets.manage', 'acc.month_end.manage']) k where p.code = 'accountant' or (p.is_system and p.code = 'org_admin')
on conflict do nothing;

create table public.acc_fixed_assets (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null default public.current_org() references public.organizations(id),
  number             text,
  name               text not null check (btrim(name) <> '' and length(name) <= 200),
  account_id         uuid not null,                       -- 25x / 26x
  expense_account_id uuid,                                -- empty = the posting rule
  project_id         uuid references public.projects(id) on delete set null,
  eq_asset_id        uuid references public.eq_assets(id) on delete set null,
  acquired_on        date not null,
  start_on           date not null,                       -- first month that is depreciated
  cost               numeric(18,2) not null check (cost > 0),
  opening_amount     numeric(18,2) not null default 0,    -- depreciation booked before this card was opened
  life_months        int not null check (life_months between 1 and 600),
  disposed_on        date,
  note               text check (length(note) <= 1000),
  created_by         uuid default auth.uid() references auth.users(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_by         uuid references auth.users(id) on delete set null,
  updated_at         timestamptz,
  unique (org_id, number), unique (org_id, id),
  check (opening_amount between 0 and cost), check (start_on >= date_trunc('month', acquired_on)::date), check (disposed_on is null or disposed_on >= acquired_on),
  foreign key (org_id, account_id) references public.acc_accounts(org_id, id),
  foreign key (org_id, expense_account_id) references public.acc_accounts(org_id, id)
);
create unique index acc_fixed_assets_equipment on public.acc_fixed_assets(eq_asset_id) where eq_asset_id is not null;
create index acc_fixed_assets_account on public.acc_fixed_assets(org_id, account_id);
create index acc_fixed_assets_expense on public.acc_fixed_assets(org_id, expense_account_id);
create index acc_fixed_assets_project on public.acc_fixed_assets(project_id);
create index acc_fixed_assets_created_by on public.acc_fixed_assets(created_by);
create index acc_fixed_assets_updated_by on public.acc_fixed_assets(updated_by);
create trigger aa_fill_org before insert or update on public.acc_fixed_assets for each row execute function public.core_fill_wall('org_id', 'project_id:projects:id', 'eq_asset_id:eq_assets:id');
create trigger zz_touch before insert or update on public.acc_fixed_assets for each row execute function public.core_touch();

create table public.acc_depreciation_runs (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  period_id   uuid not null,
  journal_id  uuid,
  total       numeric(18,2) not null default 0,
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  undone_by   uuid references auth.users(id) on delete set null,
  undone_at   timestamptz,
  unique (org_id, id),
  foreign key (org_id, period_id) references public.acc_periods(org_id, id),
  foreign key (org_id, journal_id) references public.acc_journals(org_id, id)
);
create unique index acc_depreciation_runs_one on public.acc_depreciation_runs(period_id) where undone_at is null;
create index acc_depreciation_runs_journal on public.acc_depreciation_runs(org_id, journal_id);
create index acc_depreciation_runs_period on public.acc_depreciation_runs(org_id, period_id);
create index acc_depreciation_runs_created_by on public.acc_depreciation_runs(created_by);
create index acc_depreciation_runs_undone_by on public.acc_depreciation_runs(undone_by);
create table public.acc_depreciation_lines (
  id       uuid primary key default gen_random_uuid(),
  org_id   uuid not null default public.current_org() references public.organizations(id),
  run_id   uuid not null,
  asset_id uuid not null,
  amount   numeric(18,2) not null check (amount > 0),
  unique (run_id, asset_id),
  foreign key (org_id, run_id) references public.acc_depreciation_runs(org_id, id) on delete cascade,
  foreign key (org_id, asset_id) references public.acc_fixed_assets(org_id, id)          -- a card with bookings cannot be deleted
);
create index acc_depreciation_lines_asset on public.acc_depreciation_lines(org_id, asset_id);
create index acc_depreciation_lines_run on public.acc_depreciation_lines(org_id, run_id);

create table public.acc_close_steps (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  title      text not null check (btrim(title) <> '' and length(title) <= 200),
  sort       int not null default 0,
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  unique (org_id, id)
);
create table public.acc_close_marks (
  step_id   uuid not null,
  period_id uuid not null,
  org_id    uuid not null default public.current_org() references public.organizations(id),
  done_by   uuid default auth.uid() references auth.users(id) on delete set null,
  done_at   timestamptz not null default now(),
  primary key (step_id, period_id),
  foreign key (org_id, step_id) references public.acc_close_steps(org_id, id) on delete cascade,
  foreign key (org_id, period_id) references public.acc_periods(org_id, id) on delete cascade
);
create index acc_close_marks_step on public.acc_close_marks(org_id, step_id);
create index acc_close_marks_period on public.acc_close_marks(org_id, period_id);
create index acc_close_marks_done_by on public.acc_close_marks(done_by);

do $$ declare t text; begin
  foreach t in array array['acc_fixed_assets', 'acc_depreciation_runs', 'acc_depreciation_lines', 'acc_close_steps', 'acc_close_marks'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create index %I on public.%I(org_id)', t || '_org', t);
    execute format('create policy org_wall on public.%I as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()))', t);
    execute format('create policy ext_wall on public.%I as restrictive for all to public using (not (select public.core_is_external())) with check (not (select public.core_is_external()))', t);
    execute format('create policy read on public.%I for select to authenticated using (public.has_perm(org_id, ''acc.books.view'') or public.has_perm(org_id, ''acc.assets.manage''))', t);
  end loop; end $$;
-- Runs are written only by the functions below.
revoke insert, update, delete on public.acc_depreciation_runs, public.acc_depreciation_lines from authenticated;
create policy add on public.acc_fixed_assets for insert to authenticated with check (public.has_perm(org_id, 'acc.assets.manage'));
create policy change on public.acc_fixed_assets for update to authenticated using (public.has_perm(org_id, 'acc.assets.manage')) with check (public.has_perm(org_id, 'acc.assets.manage'));
create policy remove on public.acc_fixed_assets for delete to authenticated using (public.has_perm(org_id, 'acc.assets.manage'));
create policy add on public.acc_close_steps for insert to authenticated with check (public.has_perm(org_id, 'acc.month_end.manage'));
create policy change on public.acc_close_steps for update to authenticated using (public.has_perm(org_id, 'acc.month_end.manage')) with check (public.has_perm(org_id, 'acc.month_end.manage'));
create policy add on public.acc_close_marks for insert to authenticated with check (public.has_perm(org_id, 'acc.month_end.manage') and done_by = (select auth.uid()));
create policy remove on public.acc_close_marks for delete to authenticated using (public.has_perm(org_id, 'acc.month_end.manage'));

create or replace function public.acc_asset_number() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then new.number := coalesce(nullif(btrim(new.number), ''), acc__next(new.org_id, 'DV', extract(year from new.acquired_on)::int, 4));
  else new.number := old.number; end if;
  if not exists (select 1 from acc_accounts a where a.id = new.account_id and a.org_id = new.org_id and left(a.code, 2) in ('25', '26') and left(a.code, 3) not in ('257', '268')) then
    raise exception 'A fixed asset needs an account of group 25 or 26';
  end if;
  return new;
end $$;
revoke all on function public.acc_asset_number() from public, anon, authenticated;
create trigger ab_number before insert or update on public.acc_fixed_assets for each row execute function public.acc_asset_number();

-- The account of a rule; a company without the rule uses the standard account.
insert into public.acc_posting_rules(org_id, rule_key, account_id, name_tr)
  select a.org_id, r.k, a.id, r.n from (values ('depreciation_expense', '770', 'Amortisman · gider'), ('depreciation_accumulated', '257', 'Amortisman · birikmiş amortisman')) r(k, c, n)
  join public.acc_accounts a on a.code = r.c on conflict do nothing;
create or replace function public.acc__rule_or(p_org uuid, p_key text, p_code text) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v uuid;
begin
  select account_id into v from acc_posting_rules where org_id = p_org and rule_key = p_key;
  if v is null then select id into v from acc_accounts where org_id = p_org and code = p_code; end if;
  if v is null then raise exception 'Posting rule missing: % (Accounting, Chart of accounts, Posting rules)', p_key; end if;
  return v;
end $$;
revoke all on function public.acc__rule_or(uuid, text, text) from public, anon, authenticated;

-- What each asset still has to be depreciated up to the end of a month (straight line). Months that were skipped are caught up; the last month takes the rounding.
create or replace function public.acc__depreciation_due(p_org uuid, p_end date) returns table(asset_id uuid, due numeric, months int)
language sql stable security definer set search_path = public as $$
  select a.id, greatest(round(a.cost * m.n / a.life_months, 2) - a.opening_amount - coalesce(b.booked, 0), 0), m.n
  from acc_fixed_assets a
    cross join lateral (select least(p_end, coalesce((date_trunc('month', a.disposed_on) + interval '1 month - 1 day')::date, p_end)) as until) u
    cross join lateral (select least(greatest((extract(year from u.until) - extract(year from a.start_on)) * 12 + extract(month from u.until) - extract(month from a.start_on) + 1, 0), a.life_months)::int as n) m
    left join lateral (select sum(l.amount) as booked from acc_depreciation_lines l join acc_depreciation_runs r on r.id = l.run_id and r.undone_at is null where l.asset_id = a.id) b on true
  where a.org_id = p_org
$$;
revoke all on function public.acc__depreciation_due(uuid, date) from public, anon, authenticated;

create or replace function public.acc_depreciation_preview(p_period uuid) returns table(asset_id uuid, due numeric)
language plpgsql stable security definer set search_path = public as $$
declare e date;
begin
  if not (has_perm(current_org(), 'acc.books.view') or has_perm(current_org(), 'acc.assets.manage')) then return; end if;
  select end_date into e from acc_periods where id = p_period and org_id = current_org();
  return query select d.asset_id, d.due from acc__depreciation_due(current_org(), e) d where d.due > 0;
end $$;

create or replace function public.acc_depreciation_run(p_period uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare org uuid := current_org(); p acc_periods%rowtype; run uuid; lines jsonb; j uuid; accum uuid; exp uuid;
begin
  if not has_perm(org, 'acc.assets.manage') then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  select * into p from acc_periods where id = p_period and org_id = org for update;
  if p.id is null then raise exception 'Record not found'; end if;
  if acc_period_closed(org, p.end_date) then raise exception 'The period is closed: depreciation cannot be booked'; end if;
  if exists (select 1 from acc_depreciation_runs where period_id = p.id and undone_at is null) then raise exception 'Depreciation is already booked for this month'; end if;
  if exists (select 1 from acc_depreciation_runs r join acc_periods q on q.id = r.period_id where r.org_id = org and r.undone_at is null and q.start_date > p.start_date) then
    raise exception 'Depreciation is already booked for a later month'; end if;
  insert into acc_depreciation_runs(org_id, period_id) values (org, p.id) returning id into run;
  insert into acc_depreciation_lines(org_id, run_id, asset_id, amount) select org, run, d.asset_id, d.due from acc__depreciation_due(org, p.end_date) d where d.due > 0;
  if not found then raise exception 'There is nothing to depreciate this month'; end if;
  accum := acc__rule_or(org, 'depreciation_accumulated', '257'); exp := acc__rule_or(org, 'depreciation_expense', '770');
  select jsonb_agg(x) into lines from (
    select jsonb_build_object('account', coalesce(a.expense_account_id, exp), 'project', a.project_id, 'amount', sum(l.amount), 'text', 'Amortisman ' || to_char(p.start_date, 'MM.YYYY')) as x
      from acc_depreciation_lines l join acc_fixed_assets a on a.id = l.asset_id where l.run_id = run group by a.expense_account_id, a.project_id
    union all select jsonb_build_object('account', accum, 'amount', -sum(l.amount), 'text', 'Amortisman ' || to_char(p.start_date, 'MM.YYYY')) from acc_depreciation_lines l where l.run_id = run) s;
  j := acc__auto(org, p.end_date, 'Amortisman · ' || to_char(p.start_date, 'MM.YYYY'), 'acc_depreciation_runs', run, lines);
  if j is null then raise exception 'The accounting module is off: depreciation was not booked'; end if;
  update acc_depreciation_runs set journal_id = j, total = (select sum(amount) from acc_depreciation_lines where run_id = run) where id = run;
  return run;
end $$;

-- Takes back the last run with a reversing entry in the same month.
create or replace function public.acc_depreciation_undo(p_run uuid) returns void
language plpgsql security definer set search_path = public as $$
declare org uuid := current_org(); r record;
begin
  if not has_perm(org, 'acc.assets.manage') then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  select x.*, p.start_date, p.end_date into r from acc_depreciation_runs x join acc_periods p on p.id = x.period_id where x.id = p_run and x.org_id = org and x.undone_at is null for update of x;
  if r.id is null then raise exception 'Record not found'; end if;
  if exists (select 1 from acc_depreciation_runs x join acc_periods q on q.id = x.period_id where x.org_id = org and x.undone_at is null and q.start_date > r.start_date) then raise exception 'Undo the later months first'; end if;
  if acc_period_closed(org, r.end_date) then raise exception 'The period is closed: depreciation cannot be undone'; end if;
  perform acc__reverse(r.journal_id, r.end_date, 'Amortisman geri alındı');
  update acc_depreciation_runs set undone_at = now(), undone_by = auth.uid() where id = r.id;
end $$;

-- Cards for own machines that have a purchase cost and no card yet. Depreciation before p_first is taken as already booked, so nothing old is written now.
create or replace function public.acc_assets_from_equipment(p_first date, p_life int) returns int
language plpgsql security definer set search_path = public as $$
declare org uuid := current_org(); n int; f date := date_trunc('month', p_first)::date;
begin
  if not has_perm(org, 'acc.assets.manage') then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  if p_life is null or p_life not between 1 and 600 or f is null then raise exception 'Enter the first month and the useful life'; end if;
  insert into acc_fixed_assets(org_id, name, account_id, project_id, eq_asset_id, acquired_on, start_on, cost, opening_amount, life_months)
  select org, left(e.code || ' · ' || e.name, 200), v.id, null, e.id, e.purchase_date, date_trunc('month', e.purchase_date)::date, c.v,
    least(round(c.v * least(greatest((extract(year from f) - extract(year from e.purchase_date)) * 12 + extract(month from f) - extract(month from e.purchase_date), 0), p_life) / p_life, 2), c.v), p_life
  from eq_assets e join acc_accounts v on v.org_id = org and v.code = case when e.class_code in ('VEH', 'TRK') then '254' else '253' end   -- vehicles, otherwise machines
    cross join lateral (select round(e.purchase_cost * acc_fx_rate(org, e.currency, e.purchase_date), 2) as v) c
  where e.org_id = org and e.ownership = 'OWN' and e.purchase_cost > 0 and e.purchase_date is not null and c.v > 0 and not exists (select 1 from acc_fixed_assets a where a.eq_asset_id = e.id)
  order by e.purchase_date, e.code;
  get diagnostics n = row_count;
  return n;
end $$;

-- What is still missing in a month: [{key, n, amount}]. Only counts; the screens behind the links keep their own rules.
create or replace function public.acc_month_end(p_period uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare org uuid := current_org(); p acc_periods%rowtype; a date; b date; r jsonb;
begin
  if not (has_perm(org, 'acc.books.view') or has_perm(org, 'acc.period.close')) then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  select * into p from acc_periods where id = p_period and org_id = org;
  if p.id is null then raise exception 'Record not found'; end if;
  a := p.start_date; b := p.end_date;
  with auto as (select source_table t, source_id i from acc_journals where org_id = org and kind = 'auto' and source_id is not null)
  select jsonb_object_agg(k, n) into r from (
    select 'invoices' k, count(*) n from invoices where org_id = org and invoice_date between a and b and status not in ('approved', 'paid')
    union all select 'hakedis', count(*) from hakedis where org_id = org and period_end between a and b and status in ('draft', 'waiting')
    union all select 'billings', count(*) from fin_client_billings where org_id = org and period_end between a and b and status in ('draft', 'submitted')
    union all select 'expenses', count(*) from exp_claims where org_id = org and spent_on between a and b and status = 'pending'
    union all select 'receipts', count(*) from stock_docs where org_id = org and doc_date between a and b and status in ('draft', 'waiting')
    union all select 'drafts', count(*) from acc_journals where org_id = org and entry_date between a and b and status = 'draft'
    union all select 'sales_drafts', count(*) from acc_sales_invoices where org_id = org and invoice_date between a and b and status = 'draft'
    union all select 'no_entry', (select count(*) from invoices x where x.org_id = org and x.invoice_date between a and b and x.status in ('approved', 'paid') and x.net_amount + x.vat_amount <> 0 and not exists (select 1 from auto where t = 'invoices' and i = x.id))
        + (select count(*) from hakedis x where x.org_id = org and x.period_end between a and b and x.status in ('approved', 'paid') and not exists (select 1 from auto where t = 'hakedis' and i = x.id))
        + (select count(*) from fin_payments x where x.org_id = org and x.paid_on between a and b and not exists (select 1 from auto where t = 'fin_payments' and i = x.id))
    union all select 'no_bank', count(*) from fin_payments where org_id = org and paid_on between a and b and cash_account_id is null
    union all select 'no_rate', count(*) from (select distinct l.currency c from acc_journal_lines l join acc_journals j on j.id = l.journal_id where j.org_id = org and j.entry_date between a and b and l.currency <> 'TRY') q
        where not exists (select 1 from exchange_rates x where x.currency = q.c and (x.org_id = org or x.org_id is null) and x.rate_date between b - 7 and b)
    union all select 'minus_cash', count(*) from (select l.account_id from acc_journal_lines l join acc_journals j on j.id = l.journal_id and j.status = 'posted' join acc_accounts c on c.id = l.account_id
        where j.org_id = org and j.entry_date <= b and left(c.code, 3) = '100' group by 1 having sum(l.debit - l.credit) < -0.005) q
    union all select 'depreciation', case when exists (select 1 from acc_depreciation_runs where period_id = p.id and undone_at is null) then 0 else (select count(*) from acc__depreciation_due(org, b) d where d.due > 0) end
    union all select 'earlier_open', count(*) from acc_periods where org_id = org and status = 'open' and fiscal_year_id = p.fiscal_year_id and end_date < a
  ) s;
  return r;
end $$;
revoke all on function public.acc_depreciation_preview(uuid), public.acc_depreciation_run(uuid), public.acc_depreciation_undo(uuid), public.acc_assets_from_equipment(date, int), public.acc_month_end(uuid) from public, anon;
grant execute on function public.acc_depreciation_preview(uuid), public.acc_depreciation_run(uuid), public.acc_depreciation_undo(uuid), public.acc_assets_from_equipment(date, int), public.acc_month_end(uuid) to authenticated, service_role;

create view public.v_acc_fixed_assets with (security_invoker = true) as
select a.*, c.code as account_code, c.name as account_name, a.opening_amount + coalesce(b.booked, 0) as accumulated, a.cost - a.opening_amount - coalesce(b.booked, 0) as book_value, b.last_month
from public.acc_fixed_assets a join public.acc_accounts c on c.id = a.account_id
left join lateral (select sum(l.amount) as booked, max(p.start_date) as last_month from public.acc_depreciation_lines l join public.acc_depreciation_runs r on r.id = l.run_id and r.undone_at is null join public.acc_periods p on p.id = r.period_id where l.asset_id = a.id) b on true;
revoke all on public.v_acc_fixed_assets from anon;
grant select on public.v_acc_fixed_assets to authenticated, service_role;

insert into ops.schema_versions(version) values ('0134_month_end_assets') on conflict do nothing;
