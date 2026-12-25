-- Financing: what every bank allows us and how much of it is used, loans and leases with their payment plan, offers compared by what they really cost,
-- and letters of credit. Nothing is entered twice: guarantee letters are read from the bonds, instalments and letters of credit stand in the weekly cash
-- by themselves, and an instalment that is paid reaches the books.

-- ───────────── Module, permissions, department profile ─────────────
insert into public.modules(code, name_en, name_tr, is_core) values ('financing', 'Financing', 'Finansman', false) on conflict do nothing;
insert into public.org_modules(org_id, module) select id, 'financing' from public.organizations on conflict do nothing;
insert into public.permissions(key, module, name_en, name_tr) values
  ('financing.records.view', 'financing', 'Financing: see limits, loans and letters of credit', 'Finansman: limitleri, kredileri ve akreditifleri gör'),
  ('financing.limits.change', 'financing', 'Financing: banks and their limits', 'Finansman: bankalar ve limitleri'),
  ('financing.loans.change', 'financing', 'Financing: enter loans, leases and offers', 'Finansman: kredi, leasing ve teklif gir'),
  ('financing.loans.decide', 'financing', 'Financing: choose an offer', 'Finansman: teklif seç'),
  ('financing.payments.change', 'financing', 'Financing: money that came, instalments that were paid', 'Finansman: gelen para, ödenen taksit'),
  ('financing.letters.change', 'financing', 'Financing: letters of credit', 'Finansman: akreditifler')
on conflict do nothing;
do $do$ declare d text := pg_get_functiondef('public.core_module_profiles(uuid)'::regprocedure); a text := $a$perform core_module_profile(p_org, 'property', 'property_staff', 'Gayrimenkul', '{}');$a$; begin
  if position(a in d) = 0 then raise exception 'patch: core_module_profiles'; end if;
  if position('financing_staff' in d) = 0 then execute replace(d, a, a || $b$
  perform core_module_profile(p_org, 'financing', 'financing_staff', 'Finansman', '{}');$b$); end if;
end $do$;
select public.core_module_profiles(id) from public.organizations;

-- ───────────── Tables ─────────────
create table public.fn_banks (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  name       text not null check (btrim(name) <> '' and length(name) <= 120),                        -- as it is written on the guarantee letters
  kind       text not null default 'bank' check (kind in ('bank', 'lessor')),
  contact    text check (length(contact) <= 160),
  phone      text check (length(phone) <= 40),
  note       text check (length(note) <= 500),
  is_active  boolean not null default true,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (org_id, name)
);
create table public.fn_limits (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  bank_id     uuid not null references public.fn_banks(id) on delete cascade,
  kind        text not null check (kind in ('all', 'loan', 'guarantee', 'letter', 'lease')),         -- all = the ceiling over everything this bank gives us
  currency    text not null default 'TRY' check (currency ~ '^[A-Z]{3}$'),
  amount      numeric(18,2) not null check (amount > 0),
  valid_until date,
  note        text check (length(note) <= 300),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz,
  unique (bank_id, kind)
);
-- Something money is needed for. The offers of the banks hang on it; one of them is chosen.
create table public.fn_needs (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  title      text not null check (btrim(title) <> '' and length(title) <= 160),
  project_id uuid references public.projects(id) on delete set null,
  currency   text not null default 'TRY' check (currency ~ '^[A-Z]{3}$'),
  amount     numeric(18,2) not null check (amount > 0),
  needed_on  date,
  note       text check (length(note) <= 1000),
  closed_on  date,
  decided_by uuid references auth.users(id) on delete set null,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.fn_loans (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  bank_id    uuid not null references public.fn_banks(id),
  need_id    uuid references public.fn_needs(id) on delete set null,
  kind       text not null default 'loan' check (kind in ('loan', 'lease')),
  title      text not null check (btrim(title) <> '' and length(title) <= 160),
  number     text check (length(number) <= 60),                                                      -- the contract number of the bank
  project_id uuid references public.projects(id) on delete set null,
  currency   text not null default 'TRY' check (currency ~ '^[A-Z]{3}$'),
  amount     numeric(18,2) not null check (amount > 0),
  rate       numeric(9,5) not null check (rate >= 0 and rate < 200),                                 -- interest in percent, per month or per year
  rate_per   text not null default 'month' check (rate_per in ('month', 'year')),
  floating   boolean not null default false,                                                         -- the bank may change the rate
  plan       text not null default 'equal' check (plan in ('equal', 'principal', 'interest', 'end', 'own')),
  every      int not null default 1 check (every in (1, 2, 3, 4, 6, 12)),                            -- months between two payments
  months     int not null check (months between 1 and 360),
  grace      int not null default 0 check (grace >= 0 and grace < months),                           -- first months in which only interest is paid
  tax_pct    numeric(6,3) not null default 0 check (tax_pct >= 0 and tax_pct <= 50),                 -- tax on the interest
  fee        numeric(18,2) not null default 0 check (fee >= 0),                                      -- kept by the bank on the first day
  start_on   date not null,                                                                          -- the day the money comes
  money_on   date,                                                                                   -- the day it came; empty while it is expected
  cash_account_id uuid references public.acc_cash_accounts(id),
  account    text not null default '300' check (account ~ '^[0-9]{3}(\.[0-9A-Za-z]+)*$'),
  status     text not null default 'offer' check (status in ('offer', 'refused', 'active', 'closed')),
  closed_on  date,
  collateral text check (length(collateral) <= 500),
  note       text check (length(note) <= 1000),
  journal_id uuid references public.acc_journals(id) on delete set null,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  check (fee < amount),
  check (money_on is null or status in ('active', 'closed'))
);
create index fn_loans_live on public.fn_loans(org_id) where status = 'active';
create table public.fn_dues (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  loan_id    uuid not null references public.fn_loans(id) on delete cascade,
  no         int not null check (no > 0),
  due_on     date not null,
  principal  numeric(18,2) not null default 0 check (principal >= 0),
  interest   numeric(18,2) not null default 0 check (interest >= 0),
  tax        numeric(18,2) not null default 0 check (tax >= 0),
  fee        numeric(18,2) not null default 0 check (fee >= 0),
  paid_on    date,
  cash_account_id uuid references public.acc_cash_accounts(id),
  invoice_id uuid references public.invoices(id) on delete set null,                                 -- a leasing company invoices each instalment: then the invoice is paid, not this line
  journal_id uuid references public.acc_journals(id) on delete set null,
  unique (loan_id, no),
  check (invoice_id is null or paid_on is null)
);
create index fn_dues_open on public.fn_dues(org_id, due_on) where paid_on is null;
create table public.fn_letters (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  bank_id    uuid not null references public.fn_banks(id),
  number     text check (length(number) <= 60),
  po_id      uuid references public.po(id) on delete set null,
  vendor_id  uuid references public.vendors(id),
  project_id uuid references public.projects(id) on delete set null,
  goods      text check (length(goods) <= 300),
  currency   text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  amount     numeric(18,2) not null check (amount > 0),
  over_pct   numeric(5,2) not null default 0 check (over_pct >= 0 and over_pct <= 20),               -- the documents may be this much above the amount
  opened_on  date,
  ship_by    date,                                                                                   -- last day of shipment
  valid_until date,                                                                                  -- last day to present the documents
  present_days int not null default 21 check (present_days between 1 and 120),                       -- days after shipment to present them
  pay_days   int not null default 0 check (pay_days between 0 and 720),                              -- 0 = at sight
  papers     text check (length(papers) <= 1000),                                                    -- documents the bank asks for
  status     text not null default 'asked' check (status in ('asked', 'open', 'closed', 'cancelled')),
  note       text check (length(note) <= 1000),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  check (status <> 'open' or (opened_on is not null and valid_until is not null)),
  check (ship_by is null or valid_until is null or valid_until >= ship_by)
);
-- One set of documents that reached the bank, and the day the bank takes the money from us.
create table public.fn_letter_draws (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  letter_id  uuid not null references public.fn_letters(id) on delete cascade,
  docs_on    date not null,
  amount     numeric(18,2) not null check (amount > 0),
  pay_on     date not null,
  invoice_id uuid references public.invoices(id) on delete set null,
  remark     text check (length(remark) <= 500),                                                     -- what the bank found wrong in the documents
  paid_on    date,
  cash_account_id uuid references public.acc_cash_accounts(id),
  payment_id uuid references public.fin_payments(id) on delete set null,
  journal_id uuid references public.acc_journals(id) on delete set null,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (pay_on >= docs_on)
);
create index fn_letter_draws_open on public.fn_letter_draws(org_id, pay_on) where paid_on is null;
select public.core_setup_table(t, 'financing.records.view', w) from (values ('fn_banks', 'financing.limits.change'), ('fn_limits', 'financing.limits.change'), ('fn_needs', 'financing.loans.change'), ('fn_letters', 'financing.letters.change'),
  ('fn_loans', null), ('fn_dues', null), ('fn_letter_draws', null)) x(t, w);                         -- without a right of their own: written only by the functions below, because the books hang on them
-- A guarantee letter costs money as long as it is out.
alter table public.fin_bonds
  add column commission_pct numeric(7,4) check (commission_pct >= 0 and commission_pct <= 20),       -- a year, of the amount of the letter
  add column commission_every int not null default 3 check (commission_every in (1, 3, 6, 12));      -- months; paid at the beginning

-- ───────────── Used of the limits ─────────────
-- In the currency of each record; the page compares it with the limit at today's rate. `bank` is filled only for letters of a bank that is not on our list.
create or replace function public.fn_use() returns table(bank_id uuid, bank text, kind text, currency text, amount numeric, items int)
language sql stable security definer set search_path = public as $$
  with o as materialized (select current_org() as id where has_perm(current_org(), 'financing.records.view') and is_active() and not core_is_external()),
    b as (select k.id, lower(btrim(k.name)) as key from o join fn_banks k on k.org_id = o.id),
    x as (select l.bank_id, null::text as bank, l.kind, l.currency, l.amount - coalesce((select sum(d.principal) from fn_dues d left join invoices i on i.id = d.invoice_id where d.loan_id = l.id and (d.paid_on is not null or i.status = 'paid')), 0) as amount
          from o join fn_loans l on l.org_id = o.id and l.status = 'active' and l.money_on is not null
        union all select b.id, coalesce(nullif(btrim(g.issuer_bank), ''), '—'), 'guarantee', g.currency, g.amount from o join fin_bonds g on g.org_id = o.id and g.direction = 'given' and g.status = 'active' and coalesce(g.issue_date, core_today()) <= core_today()
          left join b on b.key = lower(btrim(g.issuer_bank))
        union all select c.bank_id, null, 'letter', c.currency, c.amount - coalesce((select sum(d.amount) from fn_letter_draws d where d.letter_id = c.id and d.paid_on is not null), 0) from o join fn_letters c on c.org_id = o.id and c.status = 'open')
  select x.bank_id, case when x.bank_id is null then x.bank end, x.kind, x.currency, round(sum(x.amount), 2), count(*)::int from x where x.amount > 0.005 group by 1, 2, 3, 4
$$;

-- Guarantee letters that still fill the limit and cost commission although they could come back: the day has passed, the site is closing, or the client has taken most of its advance back already.
create or replace function public.fn_back() returns table(bond_id uuid, number text, type text, bank text, project_id uuid, currency text, amount numeric, free numeric, why text, expiry_date date, commission_pct numeric)
language sql stable security definer set search_path = public as $$
  with o as materialized (select current_org() as id where has_perm(current_org(), 'financing.records.view') and is_active() and not core_is_external()),
    b as (select g.*, p.closing_since, p.closed_on, k.advance_amount, (select sum(y.advance_recovery) from fin_client_billings y where y.contract_id = g.contract_id and y.status in ('certified', 'paid')) as got
      from o join fin_bonds g on g.org_id = o.id and g.direction = 'given' and g.status = 'active' left join projects p on p.id = g.project_id left join fin_prime_contracts k on k.id = g.contract_id and k.currency = g.currency),
    x as (select b.*, case when b.expiry_date < core_today() then 'expired' when b.bond_type <> 'warranty' and coalesce(b.closing_since, b.closed_on) is not null then 'closing' when b.bond_type = 'advance' and b.got > 0 and b.amount - greatest(b.advance_amount - b.got, 0) >= b.amount / 50 then 'recovered' end as w from b)
  select x.id, x.bond_no, x.bond_type, x.issuer_bank, x.project_id, x.currency, x.amount, round(case x.w when 'recovered' then x.amount - greatest(x.advance_amount - x.got, 0) else x.amount end, 2), x.w, x.expiry_date, x.commission_pct from x where x.w is not null
$$;

-- ───────────── Loans, leases and offers ─────────────
create or replace function public.fn__may(p_key text) returns uuid language plpgsql stable security definer set search_path = public as $$
declare o uuid := current_org();
begin
  if not is_active() or core_is_external() or not has_perm(o, p_key) then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  return o;
end $$;
-- p_plan: [{ due_on, principal, interest, tax, fee }]; the principal parts have to add up to p_sum.
create or replace function public.fn__plan(p_loan public.fn_loans, p_plan jsonb, p_sum numeric, p_from int) returns void language plpgsql security definer set search_path = public as $$
declare r record; n int := p_from; s numeric;
begin
  if jsonb_typeof(p_plan) is distinct from 'array' or jsonb_array_length(p_plan) = 0 then raise exception 'Write at least one payment.'; end if;
  select round(sum(coalesce((e->>'principal')::numeric, 0)), 2) into s from jsonb_array_elements(p_plan) e;
  if abs(s - p_sum) > 0.05 then raise exception 'The principal parts add up to %, it should be %', to_char(s, 'FM999,999,999,999,990.00'), to_char(p_sum, 'FM999,999,999,999,990.00'); end if;
  for r in select nullif(e->>'due_on', '')::date as due_on, round(coalesce((e->>'principal')::numeric, 0), 2) as principal, round(coalesce((e->>'interest')::numeric, 0), 2) as interest, round(coalesce((e->>'tax')::numeric, 0), 2) as tax,
      round(coalesce((e->>'fee')::numeric, 0), 2) as fee from jsonb_array_elements(p_plan) e order by 1 nulls first loop
    if r.due_on is null then raise exception 'Write the day of every payment.'; end if;
    if r.due_on < p_loan.start_on then raise exception 'A payment is before the day the money comes.'; end if;
    insert into fn_dues(org_id, loan_id, no, due_on, principal, interest, tax, fee) values (p_loan.org_id, p_loan.id, n, r.due_on, r.principal, r.interest, r.tax, r.fee);
    n := n + 1;
  end loop;
end $$;
-- p: the columns of fn_loans by name, and `running`: the money has come already (a loan we had before). An offer is chosen with fn_choose.
create or replace function public.fn_loan_save(p_id uuid, p jsonb, p_plan jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare org uuid := fn__may('financing.loans.change'); l fn_loans; v_kind text := coalesce(nullif(p->>'kind', ''), 'loan'); running boolean := coalesce((p->>'running')::boolean, false);
begin
  if nullif(btrim(p->>'title'), '') is null or nullif(p->>'bank_id', '') is null or coalesce((p->>'amount')::numeric, 0) <= 0 or nullif(p->>'start_on', '') is null then raise exception 'Enter the bank, the name, the amount and the day.'; end if;
  if running and (p->>'start_on')::date > core_today() then raise exception 'This day has not come yet.'; end if;
  if p_id is null then
    insert into fn_loans(org_id, bank_id, title, amount, rate, months, start_on, kind) values (org, (p->>'bank_id')::uuid, btrim(p->>'title'), (p->>'amount')::numeric, 0, 1, (p->>'start_on')::date, v_kind) returning * into l;
  else
    select * into l from fn_loans where id = p_id and org_id = org for update;
    if l.id is null then raise exception 'Record not found'; end if;
    if l.status not in ('offer', 'active') then raise exception 'This one is closed.'; end if;
    if l.journal_id is not null or exists (select 1 from fn_dues d where d.loan_id = l.id and (d.paid_on is not null or d.invoice_id is not null)) then raise exception 'Payments have begun. Change the rest of the plan instead.'; end if;
  end if;
  update fn_loans set bank_id = (p->>'bank_id')::uuid, need_id = case when p ? 'need_id' then nullif(p->>'need_id', '')::uuid else need_id end, kind = v_kind, title = btrim(p->>'title'), number = nullif(btrim(p->>'number'), ''), project_id = nullif(p->>'project_id', '')::uuid,
      currency = coalesce(nullif(p->>'currency', ''), 'TRY'), amount = round((p->>'amount')::numeric, 2), rate = coalesce((p->>'rate')::numeric, 0), rate_per = coalesce(nullif(p->>'rate_per', ''), 'month'),
      floating = coalesce((p->>'floating')::boolean, false), plan = coalesce(nullif(p->>'plan', ''), 'equal'), every = coalesce((p->>'every')::int, 1), months = coalesce((p->>'months')::int, 1), grace = coalesce((p->>'grace')::int, 0), tax_pct = coalesce((p->>'tax_pct')::numeric, 0),
      fee = round(coalesce((p->>'fee')::numeric, 0), 2), start_on = (p->>'start_on')::date, account = coalesce(nullif(btrim(p->>'account'), ''), case when v_kind = 'lease' then '309' when coalesce((p->>'months')::int, 1) > 12 then '400' else '300' end),
      collateral = nullif(btrim(p->>'collateral'), ''), note = nullif(btrim(p->>'note'), ''), status = case when running then 'active' else status end, money_on = case when running then (p->>'start_on')::date else money_on end
   where id = l.id returning * into l;
  delete from fn_dues where loan_id = l.id;
  perform fn__plan(l, p_plan, l.amount, 1);
  return l.id;
end $$;
-- What may be corrected at any time, because no amount hangs on it.
create or replace function public.fn_loan_note(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := fn__may('financing.loans.change'); begin
  update fn_loans set title = coalesce(nullif(btrim(p->>'title'), ''), title), number = nullif(btrim(p->>'number'), ''), project_id = nullif(p->>'project_id', '')::uuid, collateral = nullif(btrim(p->>'collateral'), ''), note = nullif(btrim(p->>'note'), ''),
      account = coalesce(nullif(btrim(p->>'account'), ''), account) where id = p_id and org_id = org;
  if not found then raise exception 'Record not found'; end if;
end $$;
create or replace function public.fn_choose(p_loan uuid, p_back boolean default false) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := fn__may('financing.loans.decide'); l fn_loans;
begin
  select * into l from fn_loans where id = p_loan and org_id = org for update;
  if l.id is null then raise exception 'Record not found'; end if;
  if p_back then
    if l.status <> 'active' or l.money_on is not null then raise exception 'The money has come already.'; end if;
    update fn_loans set status = 'offer' where id = l.id or (need_id = l.need_id and status = 'refused');
    update fn_needs set closed_on = null, decided_by = null where id = l.need_id;
    return;
  end if;
  if l.status <> 'offer' then raise exception 'This offer is not open any more.'; end if;
  update fn_loans set status = 'active' where id = l.id;
  update fn_loans set status = 'refused' where need_id = l.need_id and id <> l.id and status = 'offer';
  update fn_needs set closed_on = core_today(), decided_by = auth.uid() where id = l.need_id;
end $$;
-- The bank accounts, for those who enter what was paid; without a balance.
create or replace function public.fn_tills() returns table(id uuid, name text, currency text) language sql stable security definer set search_path = public as $$
  select c.id, c.name, c.currency from acc_cash_accounts c where c.org_id = (select public.current_org()) and c.is_active and c.kind in ('bank', 'cash') and is_active() and has_perm(current_org(), 'financing.payments.change') order by c.kind, c.is_default desc, c.name $$;
create or replace function public.fn__till(p_org uuid, p_id text, p_currency text) returns uuid language plpgsql stable security definer set search_path = public as $$
declare v uuid;
begin
  select id into v from acc_cash_accounts where id = nullif(p_id, '')::uuid and org_id = p_org and kind in ('bank', 'cash') and currency = p_currency;
  if v is null then raise exception 'Choose a bank account in %', p_currency; end if;
  return v;
end $$;
create or replace function public.fn__account(p_org uuid, p_code text) returns uuid language plpgsql stable security definer set search_path = public as $$
declare v uuid;
begin
  select id into v from acc_accounts where org_id = p_org and code = p_code;
  if v is null then raise exception 'There is no account % in the chart of accounts.', p_code; end if;
  return v;
end $$;
-- The money has come. p: { on, account, book, plan }. For a lease it is the day the machine was handed over; its asset card is written in accounting.
create or replace function public.fn_loan_money(p_loan uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := fn__may('financing.payments.change'); l fn_loans; d date := coalesce(nullif(p->>'on', '')::date, core_today()); till uuid; r numeric; j uuid; book boolean := coalesce((p->>'book')::boolean, true); txt text;
begin
  select * into l from fn_loans where id = p_loan and org_id = org for update;
  if l.id is null then raise exception 'Record not found'; end if;
  if l.status <> 'active' then raise exception 'Choose the offer first.'; end if;
  if l.money_on is not null then raise exception 'The money has come already.'; end if;
  if d > core_today() then raise exception 'This day has not come yet.'; end if;
  if jsonb_typeof(p->'plan') = 'array' and jsonb_array_length(p->'plan') > 0 then
    update fn_loans set start_on = d where id = l.id returning * into l;
    delete from fn_dues where loan_id = l.id; perform fn__plan(l, p->'plan', l.amount, 1);
  elsif d > (select min(x.due_on) from fn_dues x where x.loan_id = l.id) then raise exception 'A payment is before the day the money comes.'; end if;
  if l.kind = 'loan' and (book or nullif(p->>'account', '') is not null) then till := fn__till(org, p->>'account', l.currency); end if;
  if l.kind = 'loan' and book then
    r := acc_fx_rate(org, l.currency, d); txt := 'Kredi kullanımı · ' || l.title;
    j := acc__auto(org, d, txt, 'fn_loans', gen_random_uuid(), jsonb_build_array(
      jsonb_build_object('account', acc__cash_gl(org, till), 'amount', round(l.amount * r, 2) - round(l.fee * r, 2), 'text', txt, 'currency', l.currency, 'rate', r, 'fc', l.amount - l.fee),
      jsonb_build_object('account', acc__rule_or(org, 'loan_cost', '780'), 'amount', round(l.fee * r, 2), 'text', txt || ' · masraf', 'project', l.project_id, 'currency', l.currency, 'rate', r, 'fc', l.fee),
      jsonb_build_object('account', fn__account(org, l.account), 'amount', -round(l.amount * r, 2), 'text', txt, 'currency', l.currency, 'rate', r, 'fc', l.amount)));
  end if;
  update fn_loans set money_on = d, cash_account_id = till, journal_id = j where id = l.id;
end $$;
create or replace function public.fn_loan_money_undo(p_loan uuid) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := fn__may('financing.payments.change'); l fn_loans;
begin
  select * into l from fn_loans where id = p_loan and org_id = org for update;
  if l.id is null or l.money_on is null then raise exception 'Record not found'; end if;
  if exists (select 1 from fn_dues d where d.loan_id = l.id and (d.paid_on is not null or d.invoice_id is not null)) then raise exception 'Take back the instalments first.'; end if;
  if l.journal_id is not null then perform acc__reverse(l.journal_id, l.money_on, 'Kredi kullanımı geri alındı'); end if;
  update fn_loans set money_on = null, cash_account_id = null, journal_id = null where id = l.id;
end $$;
-- The part of the plan that is not paid is written anew: another rate, a payment before its time, or the table the bank sent.
create or replace function public.fn_replan(p_loan uuid, p jsonb, p_plan jsonb) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := fn__may('financing.loans.change'); l fn_loans; done numeric; n int;
begin
  select * into l from fn_loans where id = p_loan and org_id = org for update;
  if l.id is null then raise exception 'Record not found'; end if;
  if l.status <> 'active' then raise exception 'This one is closed.'; end if;
  select coalesce(sum(principal), 0), coalesce(max(no), 0) into done, n from fn_dues where loan_id = l.id and (paid_on is not null or invoice_id is not null);
  delete from fn_dues where loan_id = l.id and paid_on is null and invoice_id is null;
  update fn_loans set rate = coalesce(nullif(p->>'rate', '')::numeric, rate), note = coalesce(nullif(btrim(p->>'note'), ''), note) where id = l.id;
  perform fn__plan(l, p_plan, l.amount - done, n + 1);
end $$;
create or replace function public.fn_loan_drop(p_loan uuid) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := fn__may('financing.loans.change'); l fn_loans;
begin
  select * into l from fn_loans where id = p_loan and org_id = org for update;
  if l.id is null then raise exception 'Record not found'; end if;
  if l.journal_id is not null or exists (select 1 from fn_dues d where d.loan_id = l.id and (d.journal_id is not null or d.invoice_id is not null)) then raise exception 'It stands in the books. Take the payments back first.'; end if;
  if l.status = 'active' and l.need_id is not null then raise exception 'Take the choice back first.'; end if;
  delete from fn_loans where id = l.id;
end $$;

-- ───────────── Instalments ─────────────
-- p: { on, account, interest, tax, fee, book }. A changed interest is stored with the line, so that the year adds up to what was really paid.
create or replace function public.fn_due_pay(p_due uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := fn__may('financing.payments.change'); d fn_dues; l fn_loans; v_on date := coalesce(nullif(p->>'on', '')::date, core_today()); book boolean := coalesce((p->>'book')::boolean, true); till uuid; r0 numeric; r1 numeric; a numeric; c numeric; t numeric; j uuid; txt text; lines jsonb;
begin
  select * into d from fn_dues where id = p_due and org_id = org for update;
  select * into l from fn_loans where id = d.loan_id for update;
  if d.id is null then raise exception 'Record not found'; end if;
  if l.money_on is null then raise exception 'The money of this loan has not come yet.'; end if;
  if d.paid_on is not null then raise exception 'This instalment is paid already.'; end if;
  if d.invoice_id is not null then raise exception 'This instalment is paid with its invoice.'; end if;
  if v_on > core_today() then raise exception 'This day has not come yet.'; end if;
  if v_on < l.money_on then raise exception 'A payment is before the day the money comes.'; end if;
  d.interest := round(coalesce(nullif(p->>'interest', '')::numeric, d.interest), 2); d.tax := round(coalesce(nullif(p->>'tax', '')::numeric, d.tax), 2); d.fee := round(coalesce(nullif(p->>'fee', '')::numeric, d.fee), 2);
  if book or nullif(p->>'account', '') is not null then till := fn__till(org, p->>'account', l.currency); end if;
  if book then
    r0 := acc_fx_rate(org, l.currency, l.money_on); r1 := acc_fx_rate(org, l.currency, v_on); txt := case l.kind when 'lease' then 'Leasing' else 'Kredi' end || ' taksiti ' || d.no || ' · ' || l.title;
    a := round(d.principal * r0, 2); c := round((d.interest + d.tax + d.fee) * r1, 2); t := round((d.principal + d.interest + d.tax + d.fee) * r1, 2);
    lines := jsonb_build_array(jsonb_build_object('account', fn__account(org, l.account), 'amount', a, 'text', txt, 'currency', l.currency, 'rate', r0, 'fc', d.principal),
      jsonb_build_object('account', acc__rule_or(org, 'loan_cost', '780'), 'amount', c, 'text', txt || ' · faiz ve vergi', 'project', l.project_id, 'currency', l.currency, 'rate', r1, 'fc', d.interest + d.tax + d.fee),
      jsonb_build_object('account', acc__cash_gl(org, till), 'amount', -t, 'text', txt, 'currency', l.currency, 'rate', r1, 'fc', d.principal + d.interest + d.tax + d.fee));
    if t - a - c <> 0 then lines := lines || jsonb_build_object('account', acc__rule(org, case when t - a - c > 0 then 'fx_loss' else 'fx_gain' end), 'amount', t - a - c, 'text', 'Kur farkı · ' || txt); end if;
    j := acc__auto(org, v_on, txt, 'fn_dues', gen_random_uuid(), lines);
  end if;
  update fn_dues set paid_on = v_on, interest = d.interest, tax = d.tax, fee = d.fee, cash_account_id = till, journal_id = j where id = d.id;
  if not exists (select 1 from fn_dues x where x.loan_id = l.id and x.paid_on is null) then update fn_loans set status = 'closed', closed_on = v_on where id = l.id; end if;
end $$;
create or replace function public.fn_due_undo(p_due uuid) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := fn__may('financing.payments.change'); d fn_dues;
begin
  select * into d from fn_dues where id = p_due and org_id = org for update;
  if d.id is null or d.paid_on is null then raise exception 'Record not found'; end if;
  if d.journal_id is not null then perform acc__reverse(d.journal_id, d.paid_on, 'taksit ödemesi geri alındı'); end if;
  update fn_dues set paid_on = null, cash_account_id = null, journal_id = null where id = d.id;
  update fn_loans set status = 'active', closed_on = null where id = d.loan_id and status = 'closed';
end $$;
-- The invoice of the leasing company stands for the instalment; null takes it off again.
create or replace function public.fn_due_invoice(p_due uuid, p_invoice uuid) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := fn__may('financing.payments.change'); d fn_dues; cur text;
begin
  select * into d from fn_dues where id = p_due and org_id = org for update;
  if d.id is null then raise exception 'Record not found'; end if;
  if d.paid_on is not null then raise exception 'This instalment is paid already.'; end if;
  if p_invoice is not null then
    select l.currency into cur from fn_loans l where l.id = d.loan_id;
    if not exists (select 1 from invoices i where i.id = p_invoice and i.org_id = org and i.currency = cur and i.status <> 'cancelled') then raise exception 'Choose an invoice in %', cur; end if;
    if exists (select 1 from fn_dues x where x.invoice_id = p_invoice and x.id <> d.id) then raise exception 'This invoice stands for another instalment already.'; end if;
  end if;
  update fn_dues set invoice_id = p_invoice where id = d.id;
end $$;

-- ───────────── Letters of credit ─────────────
-- p: { id, on, amount, pay_on, invoice_id, remark }. For a letter at sight the bank has five working days to look at the documents.
create or replace function public.fn_draw_save(p_letter uuid, p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare org uuid := fn__may('financing.letters.change'); c fn_letters; x fn_letter_draws; v uuid := nullif(p->>'id', '')::uuid; d date := coalesce(nullif(p->>'on', '')::date, core_today()); v_pay date; v_amount numeric := round((p->>'amount')::numeric, 2); used numeric; inv uuid := nullif(p->>'invoice_id', '')::uuid;
begin
  select * into c from fn_letters where id = p_letter and org_id = org for update;
  if c.id is null then raise exception 'Record not found'; end if;
  if c.status <> 'open' then raise exception 'This letter of credit is not open.'; end if;
  if v is not null then select * into x from fn_letter_draws where id = v and letter_id = c.id for update; if x.id is null or x.paid_on is not null then raise exception 'It is paid already.'; end if; end if;
  if d > core_today() then raise exception 'This day has not come yet.'; end if;
  if coalesce(v_amount, 0) <= 0 then raise exception 'Enter the amount of the documents.'; end if;
  v_pay := coalesce(nullif(p->>'pay_on', '')::date, case when c.pay_days > 0 then core_next_workday(org, d + c.pay_days) else core_next_workday(org, d + 7) end);
  select coalesce(sum(y.amount), 0) into used from fn_letter_draws y where y.letter_id = c.id and y.id is distinct from v;
  if used + v_amount > round(c.amount * (1 + c.over_pct / 100), 2) + 0.005 then raise exception 'The documents add up to more than the letter of credit allows.'; end if;
  if inv is not null and not exists (select 1 from invoices i where i.id = inv and i.org_id = org and i.currency = c.currency and i.status <> 'cancelled' and (c.vendor_id is null or i.vendor_id = c.vendor_id)) then raise exception 'The invoice belongs to another supplier'; end if;
  if v is null then insert into fn_letter_draws(org_id, letter_id, docs_on, amount, pay_on, invoice_id, remark) values (org, c.id, d, v_amount, v_pay, inv, nullif(btrim(p->>'remark'), '')) returning id into v;
  else update fn_letter_draws set docs_on = d, amount = v_amount, pay_on = v_pay, invoice_id = inv, remark = nullif(btrim(p->>'remark'), '') where id = v; end if;
  return v;
end $$;
-- p: { on, account, book }. With an invoice the payment is entered on the invoice, so that it is closed as well; without one it goes to the account of the supplier.
create or replace function public.fn_draw_pay(p_draw uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := fn__may('financing.payments.change'); x fn_letter_draws; c fn_letters; d date := coalesce(nullif(p->>'on', '')::date, core_today()); till uuid; j uuid; pay uuid; r numeric; rest numeric; txt text; was text; no text;
begin
  select * into x from fn_letter_draws where id = p_draw and org_id = org for update;
  if x.id is null then raise exception 'Record not found'; end if;
  if x.paid_on is not null then raise exception 'It is paid already.'; end if;
  if d > core_today() then raise exception 'This day has not come yet.'; end if;
  if d < x.docs_on then raise exception 'The payment is before the documents.'; end if;
  select * into c from fn_letters where id = x.letter_id for update;
  till := fn__till(org, p->>'account', c.currency); txt := 'Akreditif ' || coalesce(c.number, '') || ' ödemesi';
  if x.invoice_id is not null then
    if not has_perm(org, 'maliyet.invoices.decide') then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
    select round(i.net_amount + i.vat_amount - coalesce((select sum(f.amount) from fin_payments f where f.invoice_id = i.id), 0), 2), i.status, i.invoice_no into rest, was, no from invoices i where i.id = x.invoice_id;
    if rest > 0.005 and was <> 'approved' then raise exception 'Invoice % is not approved yet: approve it first, then enter this payment.', no; end if;
    if rest > 0.005 then insert into fin_payments(org_id, invoice_id, paid_on, amount, note, cash_account_id) values (org, x.invoice_id, d, least(rest, x.amount), txt, till) returning id into pay; end if;
  elsif coalesce((p->>'book')::boolean, true) then
    r := acc_fx_rate(org, c.currency, d);
    j := acc__auto(org, d, txt, 'fn_letter_draws', gen_random_uuid(), jsonb_build_array(
      jsonb_build_object('account', acc__rule(org, 'payable'), 'amount', round(x.amount * r, 2), 'party', acc__party_for_vendor(c.vendor_id), 'project', c.project_id, 'text', txt, 'currency', c.currency, 'rate', r, 'fc', x.amount),
      jsonb_build_object('account', acc__cash_gl(org, till), 'amount', -round(x.amount * r, 2), 'text', txt, 'currency', c.currency, 'rate', r, 'fc', x.amount)));
  end if;
  update fn_letter_draws set paid_on = d, cash_account_id = till, payment_id = pay, journal_id = j where id = x.id;
end $$;
create or replace function public.fn_draw_undo(p_draw uuid) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := fn__may('financing.payments.change'); x fn_letter_draws;
begin
  select * into x from fn_letter_draws where id = p_draw and org_id = org for update;
  if x.id is null or x.paid_on is null then raise exception 'Record not found'; end if;
  if x.journal_id is not null then perform acc__reverse(x.journal_id, x.paid_on, 'akreditif ödemesi geri alındı'); end if;
  update fn_letter_draws set paid_on = null, cash_account_id = null, payment_id = null, journal_id = null where id = x.id;
  if x.payment_id is not null then
    delete from fin_payments where id = x.payment_id;
    update invoices set status = 'approved', paid_date = null where id = x.invoice_id and status = 'paid';
  end if;
end $$;
create or replace function public.fn_draw_drop(p_draw uuid) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := fn__may('financing.letters.change');
begin
  delete from fn_letter_draws where id = p_draw and org_id = org and paid_on is null;
  if not found then raise exception 'It is paid already.'; end if;
end $$;
-- For the page of the order: whoever sees the order sees until when the goods have to leave. Amounts only for those who see prices.
create or replace function public.fn_letter_of(p_po uuid) returns table(id uuid, number text, bank text, status text, currency text, amount numeric, used numeric, ship_by date, valid_until date, present_days int, may_open boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.number, b.name, c.status, c.currency, case when can_see_price() then c.amount end, case when can_see_price() then coalesce((select sum(d.amount) from fn_letter_draws d where d.letter_id = c.id), 0) end, c.ship_by, c.valid_until, c.present_days, has_perm(c.org_id, 'financing.records.view')
    from fn_letters c join fn_banks b on b.id = c.bank_id where c.po_id = p_po and c.org_id = current_org() and c.status in ('asked', 'open') and is_active() and not core_is_external() order by c.ship_by, c.id
$$;
-- For the payment list: these invoices are paid by the bank against documents, not by a transfer. Without an amount.
create or replace function public.fn_letter_pays() returns table(invoice_id uuid, letter_id uuid, number text, pay_on date) language sql stable security definer set search_path = public as $$
  select d.invoice_id, c.id, c.number, d.pay_on from fn_letter_draws d join fn_letters c on c.id = d.letter_id where d.org_id = (select current_org()) and d.invoice_id is not null and d.paid_on is null and is_active() and not core_is_external() $$;

-- ───────────── Files ─────────────
-- The contract of a loan and the papers of a letter of credit: only for those who see the record.
do $do$ declare d text := pg_get_functiondef('public.core_file_perm(text)'::regprocedure); a text := $q$when 'fin_cheque' then 'maliyet.cash.change'$q$; begin
  if position(a in d) = 0 then raise exception 'patch: core_file_perm'; end if;
  if position('fn_loan' in d) = 0 then execute replace(d, a, a || $q$ when 'fn_loan' then 'financing.loans.change' when 'fn_letter' then 'financing.letters.change'$q$); end if;
end $do$;
create policy fn_file_wall on public.attachments as restrictive for all to public using (doc_type not in ('fn_loan', 'fn_letter') or exists (select 1 from public.fn_loans l where l.id = attachments.doc_id) or exists (select 1 from public.fn_letters c where c.id = attachments.doc_id));

-- ───────────── Weekly cash ─────────────
-- As in 0149, with what the banks take and give. An invoice that is paid through a letter of credit is due on the day the bank takes the money.
create or replace function public.fin_cash_items(p_to date)
returns table(item text, kind text, project_id uuid, who text, ref text, currency text, amount numeric, due_on date, usual_on date, plan_on date, moved boolean, held boolean, sure text, note text, href text)
language sql stable security definer set search_path = public as $$
  with o as materialized (select current_org() as id, (now() at time zone 'Europe/Istanbul')::date as d where has_perm(current_org(), 'maliyet.cash.view') and is_active() and not core_is_external()),
    bil as materialized (select n.* from o cross join lateral fin__billing_net(o.id) n),
    habit as materialized (select x.contract_id, round(avg(x.paid_date - x.period_end))::int as days from (select b.contract_id, b.paid_date, b.period_end, row_number() over (partition by b.contract_id order by b.period_no desc) as n from o join fin_client_billings b on b.org_id = o.id and b.paid_date is not null) x where x.n <= 6 group by 1),
    con as materialized (select k.id, k.project_id, k.number, k.currency, k.status, k.end_date, coalesce(k.client_name, p.name) as who, coalesce(h.days, k.payment_days) as days, k.payment_days from o join fin_prime_contracts k on k.org_id = o.id left join acc_parties p on p.id = k.party_id left join habit h on h.contract_id = k.id),
    slow as materialized (select s.party_id, greatest(round(avg(r.received_on - s.due_date))::int, 0) as days from o join acc_receipts r on r.org_id = o.id and r.status = 'posted' and r.received_on > o.d - 400 join acc_sales_invoices s on s.id = r.sales_invoice_id and s.billing_id is null and s.due_date is not null group by 1),
    sub as materialized (select coalesce(round(avg(f.paid_on - h.period_end))::int, 30) as days from o join fin_payments f on f.org_id = o.id and f.paid_on > o.d - 400 join hakedis h on h.id = f.hakedis_id),
    pay as materialized (select r.id, r.period, round((r.totals->>'payout')::numeric, 2) as net, r.status, r.paid_on, coalesce((select s.pay_day from pr_settings s where s.org_id = o.id), 5) as pay_day from o join pr_runs r on r.org_id = o.id and r.totals ? 'payout'),
    ord as materialized (select p.id, p.number, p.project_id, p.currency, p.vendor_id, coalesce((select sum(i.net_amount) from invoices i where i.po_id = p.id and i.status <> 'cancelled'), 0) as done,
        1 + coalesce((select sum(l.qty * l.unit_price * l.vat_pct) / nullif(sum(l.qty * l.unit_price), 0) from po_lines l where l.po_id = p.id and not l.deleted), 0) / 100 as vat from o join po p on p.org_id = o.id and p.status = 'approved' and p.po_type is distinct from 'SC' and not coalesce(p.is_blanket, false)),
    deal as materialized (select e.id, e.currency, e.person, b.name || ' · ' || concat_ws('-', nullif(u.block, ''), u.code) as code, null::uuid as project_id, coalesce((select sum(r.amount) from re_receipts r where r.deal_id = e.id and r.cancelled_on is null), 0) as got from o join re_deals e on e.org_id = o.id and e.status = 'active' join re_units u on u.id = e.unit_id join re_buildings b on b.id = u.building_id),
    x as (
      -- going out
      select 'invoice:' || i.id as item, 'suppliers' as kind, i.project_id, v.name as who, i.invoice_no as ref, i.currency, -(i.net_amount + i.vat_amount - coalesce(f.paid, 0)) as amount, coalesce(w.pay_on, i.due_date, i.invoice_date + 30) as due_on, coalesce(w.pay_on, i.due_date, i.invoice_date + 30) as usual_on, case when i.status = 'approved' then 'known' else 'likely' end as sure, '/app/cost/invoices/' || i.id as href
        from o join invoices i on i.org_id = o.id and i.status in ('received', 'matched', 'approved') left join vendors v on v.id = i.vendor_id left join lateral (select sum(y.amount) as paid from fin_payments y where y.invoice_id = i.id) f on true
          left join lateral (select max(y.pay_on) as pay_on from fn_letter_draws y where y.invoice_id = i.id and y.paid_on is null) w on true
      union all select 'hakedis:' || h.id, 'subcontractors', k.project_id, v.name, k.number || ' #' || h.period_no, k.currency, -(y.payable - coalesce(f.paid, 0)), h.period_end, h.period_end + sub.days, case when h.status = 'approved' then 'known' else 'likely' end, '/app/cost/progress-payments/' || h.id
        from o join hakedis h on h.org_id = o.id and h.status in ('waiting', 'approved') join v_hakedis_payable y on y.id = h.id join po k on k.id = h.po_id left join vendors v on v.id = k.vendor_id cross join sub left join lateral (select sum(z.amount) as paid from fin_payments z where z.hakedis_id = h.id) f on true
      union all select 'plan:' || y.id, 'orders', q.project_id, v.name, q.number, q.currency, -round(least(y.amount, y.upto - q.done) * q.vat, 2), y.due_date, y.due_date, 'estimate', '/app/orders/' || q.id
        from ord q join lateral (select z.id, z.amount, z.due_date, sum(z.amount) over (order by z.due_date, z.id) as upto from po_payment_plan z where z.po_id = q.id and z.due_date is not null) y on y.upto > q.done + 0.005 left join vendors v on v.id = q.vendor_id
      union all select 'expense:' || c.id, 'expenses', c.project_id, nullif(btrim(concat_ws(' ', a.first_name, a.last_name)), ''), c.description, c.currency, -c.amount, coalesce(c.decided_at::date, c.spent_on) + 7, coalesce(c.decided_at::date, c.spent_on) + 7, 'known', '/app/cost/expenses' from o join exp_claims c on c.org_id = o.id and c.status = 'approved' left join profiles a on a.id = c.requested_by
      union all select 'payroll:' || p.period, 'payroll', null, null, p.period, 'TRY', -p.net, w.due, w.due, case when p.status = 'approved' then 'known' else 'likely' end, '/app/payroll/' || p.id from o cross join pay p cross join lateral (select ((p.period || '-01')::date + interval '1 month')::date + p.pay_day - 1 as due) w where p.paid_on is null and p.net > 0 and w.due > o.d - 40
      union all select 'payroll:' || to_char(m, 'YYYY-MM'), 'payroll', null, null, to_char(m, 'YYYY-MM'), 'TRY', -l.net, w.due, w.due, 'estimate', '/app/payroll' from o cross join (select * from pay order by period desc limit 1) l cross join generate_series((l.period || '-01')::date + interval '1 month', p_to, interval '1 month') m
          cross join lateral (select (m + interval '1 month')::date + l.pay_day - 1 as due) w where l.net > 0 and w.due >= o.d
      union all select 'tax:' || t.rule_id || ':' || t.period, 'taxes', null, t.name, t.period, 'TRY', -t.amount, t.due_on, t.due_on, case when t.guess then 'estimate' else 'known' end, '/app/accounting/taxes' from o cross join lateral acc_tax_due(o.d - 60, p_to) t where t.pays and t.paid_on is null and t.amount > 0
      -- cheques, both ways: what a customer gave reaches the account a day after its date
      union all select 'cheque:' || c.id, case c.side when 'in' then 'cheques_in' else 'cheques_out' end, c.project_id, coalesce(p.name, v.name), c.number, c.currency, case c.side when 'in' then c.amount else -c.amount end, c.due_on, c.due_on + case c.side when 'in' then 1 else 0 end, 'known', '/app/cost/cheques?id=' || c.id
        from o join fin_cheques c on c.org_id = o.id and c.status in ('portfolio', 'bank', 'given') left join acc_parties p on p.id = c.party_id left join vendors v on v.id = c.vendor_id
      -- the banks: instalments, documents of letters of credit without an invoice, the commission of our guarantee letters, and a loan whose money is still to come
      union all select 'loan:' || d.id, 'loans', l.project_id, b.name, l.title || ' #' || d.no, l.currency, -(d.principal + d.interest + d.tax + d.fee), d.due_on, d.due_on, case when l.floating then 'likely' else 'known' end, '/app/financing/loans?id=' || l.id
        from o join fn_loans l on l.org_id = o.id and l.status = 'active' join fn_dues d on d.loan_id = l.id and d.paid_on is null and d.invoice_id is null join fn_banks b on b.id = l.bank_id
      union all select 'loanin:' || l.id, 'loan_in', l.project_id, b.name, l.title, l.currency, l.amount - l.fee, l.start_on, l.start_on, 'likely', '/app/financing/loans?id=' || l.id
        from o join fn_loans l on l.org_id = o.id and l.status = 'active' and l.kind = 'loan' and l.money_on is null join fn_banks b on b.id = l.bank_id
      union all select 'draw:' || d.id, 'letters', c.project_id, coalesce(v.name, b.name), c.number, c.currency, -d.amount, d.pay_on, d.pay_on, 'known', '/app/financing/letters?id=' || c.id
        from o join fn_letters c on c.org_id = o.id join fn_letter_draws d on d.letter_id = c.id and d.paid_on is null and d.invoice_id is null join fn_banks b on b.id = c.bank_id left join vendors v on v.id = c.vendor_id
      union all select 'bond:' || g.id || ':' || q.d::date, 'bank_costs', g.project_id, g.issuer_bank, g.bond_no, g.currency, -round(g.amount * g.commission_pct / 100 * g.commission_every / 12, 2), q.d::date, q.d::date, 'known', '/app/cost/bonds?id=' || g.id
        from o join fin_bonds g on g.org_id = o.id and g.direction = 'given' and g.status = 'active' and g.commission_pct > 0 and g.issue_date is not null
          cross join lateral generate_series(g.issue_date::timestamp, least(coalesce(g.expiry_date, p_to), p_to)::timestamp, make_interval(months => g.commission_every)) q(d) where q.d::date >= o.d
      -- own lines
      union all select 'line:' || l.id || ':' || g::date, case when l.amount > 0 then 'other_in' else 'other_out' end, l.project_id, null, l.name, l.currency, l.amount, g::date, g::date, l.sure, null from o join fin_cash_lines l on l.org_id = o.id
          cross join lateral generate_series(l.first_on::timestamp, case l.every when 'once' then l.first_on else least(coalesce(l.until, p_to), p_to) end, case l.every when 'week' then interval '1 week' when 'quarter' then interval '3 months' else interval '1 month' end) g where g::date >= o.d
      -- coming in
      union all select 'sale:' || s.id, case when q.id is not null then 'property' else 'clients' end, s.project_id, coalesce(k.who, p.name), coalesce(s.number, s.description), s.currency, s.receivable - coalesce(r.got, 0), coalesce(s.due_date, s.invoice_date + 30), case when b.id is not null then b.period_end + k.days else coalesce(s.due_date, s.invoice_date + 30) + coalesce(w.days, 0) end, 'known', '/app/accounting/sales/' || s.id
        from o join acc_sales_invoices s on s.org_id = o.id and s.status = 'issued' left join acc_parties p on p.id = s.party_id left join fin_client_billings b on b.id = s.billing_id left join con k on k.id = b.contract_id left join slow w on w.party_id = s.party_id left join lateral (select y.id from re_dues y where y.invoice_id = s.id limit 1) q on true
          left join lateral (select sum(y.amount) as got from acc_receipts y where y.sales_invoice_id = s.id and y.status = 'posted') r on true
      union all select 'billing:' || b.billing_id, 'clients', b.project_id, k.who, k.number || ' #' || b.period_no, b.currency, b.net, b.period_end + k.payment_days, b.period_end + k.days, case when b.status = 'certified' then 'known' else 'likely' end, '/app/cost/client-payments?p=' || b.project_id
        from bil b join con k on k.id = b.contract_id where b.status in ('submitted', 'certified') and not exists (select 1 from acc_sales_invoices s where s.billing_id = b.billing_id and s.status <> 'cancelled')
      union all select 'next:' || k.id || ':' || to_char(m, 'YYYY-MM'), 'next_billings', k.project_id, k.who, to_char(m, 'YYYY-MM'), k.currency, a.net, (m + interval '1 month')::date - 1 + k.payment_days, (m + interval '1 month')::date - 1 + k.days, 'estimate', '/app/cost/client-payments?p=' || k.project_id
        from con k join lateral (select round(avg(z.net), 2) as net, max(z.period_end) as last from (select b.net, b.period_end from bil b where b.contract_id = k.id and b.status not in ('draft', 'rejected') order by b.period_no desc limit 3) z) a on a.net > 0
          cross join lateral generate_series(date_trunc('month', a.last) + interval '1 month', p_to, interval '1 month') m where k.status = 'active' and (k.end_date is null or m <= k.end_date)
      union all select 'due:' || y.id, 'property', e.project_id, e.person, e.code, e.currency, least(y.amount, y.upto - e.got), y.due_on, y.due_on, 'known', '/app/property/money'
        from deal e join lateral (select z.id, z.amount, z.due_on, z.invoice_id, sum(z.amount) over (order by z.due_on, z.id) as upto from re_dues z where z.deal_id = e.id) y on y.upto > e.got + 0.005 and y.invoice_id is null)
  select x.item, x.kind, x.project_id, x.who, x.ref, x.currency, round(x.amount, 2), x.due_on, x.usual_on, greatest(coalesce(m.plan_on, case when x.usual_on >= o.d then x.usual_on when x.amount > 0 then o.d + 7 when x.kind = 'orders' then o.d + 14 else o.d end), o.d), m.plan_on is not null, coalesce(m.hold, false), x.sure, m.note, x.href
    from o cross join x left join fin_cash_dates m on m.org_id = o.id and m.item = x.item
   where abs(x.amount) >= 0.005 and (coalesce(m.hold, false) or coalesce(m.plan_on, x.usual_on) <= p_to)
$$;

-- ───────────── Did the forecast hold? ─────────────
-- Once a week the forecast is put aside as it stood; a page compares it later with what the bank accounts really did.
create table public.fin_cash_shots (
  org_id   uuid not null default public.current_org() references public.organizations(id),
  taken_on date not null,
  currency text not null,
  opening  numeric(18,2) not null,
  weeks    jsonb not null,                                                                           -- [{ week, by: { kind: amount } }], thirteen of them
  primary key (org_id, taken_on, currency)
);
select public.core_setup_table('fin_cash_shots', 'maliyet.cash.view', null);
-- The same weeks as src/lib/cash-weeks.ts: after the fourth one an ordinary week of purchases is assumed.
create or replace function public.fin_cash_keep() returns int language plpgsql security definer set search_path = public as $$
declare b jsonb := fin_cash_base(); d date; m date; n int;
begin
  if b is null then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  d := (b->>'today')::date; m := d - (extract(isodow from d)::int - 1);
  with i as materialized (select x.currency, (x.plan_on - m) / 7 as w, x.kind, sum(x.amount) as amount from fin_cash_items(m + 90) x where not x.held and x.plan_on between m and m + 90 group by 1, 2, 3),
    c as (select a->>'currency' as currency, sum((a->>'opening')::numeric) as opening from jsonb_array_elements(b->'accounts') a group by 1 union all select distinct i.currency, 0 from i where not exists (select 1 from jsonb_array_elements(b->'accounts') a where a->>'currency' = i.currency)),
    u as (select c.currency, w, -(coalesce((b->'usual'->>c.currency)::numeric, 0) + coalesce((select sum(i.amount) from i where i.currency = c.currency and i.w = g.w and i.kind in ('suppliers', 'subcontractors', 'orders')), 0)) as amount from c cross join generate_series(4, 12) g(w)),
    l as (select currency, w, kind, amount from i union all select currency, w, 'usual', amount from u where amount < -0.5)
  insert into fin_cash_shots(org_id, taken_on, currency, opening, weeks)
    select current_org(), d, c.currency, c.opening, (select jsonb_agg(jsonb_build_object('week', m + g.w * 7, 'by', coalesce((select jsonb_object_agg(l.kind, round(l.amount, 2)) from l where l.currency = c.currency and l.w = g.w), '{}')) order by g.w) from generate_series(0, 12) g(w)) from c
  on conflict (org_id, taken_on, currency) do update set opening = excluded.opening, weeks = excluded.weeks;
  get diagnostics n = row_count;
  return n;
end $$;
-- What really moved in the bank and cash accounts, week by week and by the record behind it. An entry typed by hand (or from a bank statement) is told by the account on its other side.
-- Moving money between two own accounts of the same currency is no movement; buying and selling currency is named `exchange`.
create or replace function public.fin_cash_happened(p_from date) returns table(currency text, week date, kind text, amount numeric)
language sql stable security definer set search_path = public as $$
  with o as materialized (select current_org() as id, core_today() as d where has_perm(current_org(), 'maliyet.cash.view') and is_active() and not core_is_external()),
    v as (select j.id, j.entry_date, j.source_table, j.source_id, c.currency, sum(case when c.currency = 'TRY' then l.debit - l.credit when l.currency = c.currency then sign(l.debit - l.credit) * l.amount_fc else 0 end) as v
      from o join acc_cash_accounts c on c.org_id = o.id and c.kind in ('bank', 'cash') join acc_journal_lines l on l.account_id = c.account_id join acc_journals j on j.id = l.journal_id and j.status = 'posted' and j.entry_date between p_from and o.d group by 1, 2, 3, 4, 5),
    j as materialized (select v.*, count(*) over (partition by v.id) > 1 as swap from v where abs(v.v) > 0.005)
  select j.currency, j.entry_date - (extract(isodow from j.entry_date)::int - 1), case j.source_table
      when 'fin_payments' then case when f.hakedis_id is not null then 'subcontractors' else 'suppliers' end when 'acc_receipts' then case when r.receipt_id is not null then 'property' else 'clients' end when 'fin_prime_contracts' then 'clients' when 'pr_runs' then 'payroll'
      when 'acc_tax_items' then 'taxes' when 'exp_claims' then 'expenses' when 'fn_loans' then 'loan_in' when 'fn_dues' then 'loans' when 'fn_letter_draws' then 'letters' when 'fin_cheque_moves' then case when j.v > 0 then 'cheques_in' else 'cheques_out' end
      else case when j.swap then 'exchange' when m.code in ('300', '303', '309', '400', '409') then case when j.v > 0 then 'loan_in' else 'loans' end when m.code in ('780', '660', '661') then 'bank_costs' when m.code = '335' then 'payroll' when m.code in ('360', '361', '368') then 'taxes'
        when m.code in ('320', '321') then 'suppliers' when m.code in ('120', '121') then 'clients' when j.v > 0 then 'other_in' else 'other_out' end end, round(sum(j.v), 2)
    from j left join fin_payments f on j.source_table = 'fin_payments' and f.id = j.source_id left join lateral (select x.receipt_id from re_receipts x where j.source_table = 'acc_receipts' and x.receipt_id = j.source_id limit 1) r on true
      left join lateral (select left(a.code, 3) as code from acc_journal_lines y join acc_accounts a on a.id = y.account_id where j.source_table is null and y.journal_id = j.id and a.code !~ '^10' order by abs(y.debit - y.credit) desc, a.code limit 1) m on true group by 1, 2, 3
$$;
-- Every Monday, seen with the eyes of somebody of that company who may see the forecast.
create or replace function public.fin_cash_keep_all() returns int language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select o.id, w.user_id from organizations o cross join lateral (select m.user_id from org_members m join profiles p on p.id = m.user_id and p.status = 'active' where m.org_id = o.id and m.status = 'active' and (_decide(m.user_id, o.id, 'maliyet.cash.view', null, null)).allowed order by m.created_at, m.id limit 1) w loop
    perform set_config('request.jwt.claims', json_build_object('sub', r.user_id, 'role', 'authenticated')::text, true), set_config('request.jwt.claim.sub', r.user_id::text, true);
    if fin_cash_base() is not null then n := n + fin_cash_keep(); end if;
  end loop;
  perform set_config('request.jwt.claims', '', true), set_config('request.jwt.claim.sub', '', true);
  return n;
end $$;
do $$ begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'fin-cash-keep';
    perform cron.schedule('fin-cash-keep', '20 3 * * 1', 'select public.fin_cash_keep_all()');
  end if;
end $$;
revoke all on function public.fin_cash_keep(), public.fin_cash_happened(date), public.fin_cash_keep_all() from public, anon, authenticated;
grant execute on function public.fin_cash_keep(), public.fin_cash_happened(date) to authenticated;

-- ───────────── Reminders ─────────────
-- To the person who entered the loan or the letter; the last day of shipment also to the buyer of the order.
create or replace function public.fn_remind() returns int language plpgsql security definer set search_path = public as $$
declare r record; today date := core_today(); n int := 0; k int;
begin
  for r in
    select l.org_id, l.created_by as who, 'An instalment is due: ' || l.title || ' · ' || to_char(d.due_on, 'DD.MM.YYYY') as title, '/app/financing/loans?id=' || l.id as link, 'fndue:' || d.id as rec
      from fn_dues d join fn_loans l on l.id = d.loan_id and l.status = 'active' and l.money_on is not null where d.paid_on is null and d.invoice_id is null and d.due_on between today and today + 3
    union all select b.org_id, m.updated_by, 'A limit ends soon: ' || b.name || ' · ' || to_char(m.valid_until, 'DD.MM.YYYY'), '/app/financing?bank=' || b.id, 'fnlimit:' || m.id || ':' || m.valid_until
      from fn_limits m join fn_banks b on b.id = m.bank_id and b.is_active where m.valid_until between today and today + 45
    union all select distinct c.org_id, w.who, 'Last day of shipment of a letter of credit: ' || coalesce(o.number, c.number, '') || ' · ' || to_char(c.ship_by, 'DD.MM.YYYY'), case when o.id is null or w.who = c.created_by then '/app/financing/letters?id=' || c.id else '/app/orders/' || o.id end, 'fnship:' || c.id || ':' || c.ship_by
      from fn_letters c left join po o on o.id = c.po_id cross join lateral (values (c.created_by), (o.created_by)) w(who) where c.status = 'open' and c.ship_by between today and today + 21 and not exists (select 1 from fn_letter_draws d where d.letter_id = c.id) loop
    continue when r.who is null or not exists (select 1 from org_modules m where m.org_id = r.org_id and m.module = 'financing' and m.enabled) or not exists (select 1 from org_members m where m.org_id = r.org_id and m.user_id = r.who and m.status = 'active');
    insert into notifications(user_id, event, title, link, critical, dedupe_key, created_by) values (r.who, 'due', r.title, r.link, false, r.rec || ':' || r.who, null) on conflict (dedupe_key) do nothing;
    get diagnostics k = row_count; n := n + k;
  end loop;
  return n;
end $$;
do $$ begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'fn-remind';
    perform cron.schedule('fn-remind', '52 5 * * *', 'select public.fn_remind()');
  end if;
end $$;

-- The accounts of the postings; they can be changed under Posting rules.
insert into public.acc_posting_rules(org_id, rule_key, account_id, name_tr)
  select a.org_id, 'loan_cost', a.id, 'Kredi ve leasing · faiz, vergi, masraf' from public.acc_accounts a where a.code = '780' on conflict do nothing;

revoke all on function public.fn__may(text), public.fn__plan(public.fn_loans, jsonb, numeric, int), public.fn__till(uuid, text, text), public.fn__account(uuid, text), public.fn_remind() from public, anon, authenticated;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('fn_use', 'fn_back', 'fn_tills', 'fn_loan_save', 'fn_loan_note', 'fn_choose', 'fn_loan_money', 'fn_loan_money_undo', 'fn_replan', 'fn_loan_drop', 'fn_due_pay', 'fn_due_undo',
      'fn_due_invoice', 'fn_draw_save', 'fn_draw_pay', 'fn_draw_undo', 'fn_draw_drop', 'fn_letter_of', 'fn_letter_pays') loop
    execute format('revoke all on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

insert into ops.schema_versions(version) values ('0162_financing') on conflict do nothing;
