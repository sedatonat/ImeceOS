-- Four gaps around money. The bank's own list against our books, line by line. Clients who are late: who called, what was promised, what comes next.
-- The last account with a subcontractor, before the last money leaves. And what a won job really costs, item by item, against the price we bid.

-- ───────────── Permissions ─────────────
insert into public.permissions(key, module, name_en, name_tr) values
  ('acc.statements.change', 'acc', 'Bank statements: load, match and book', 'Banka ekstresi: yükle, eşleştir ve fişini yaz'),
  ('acc.chases.change', 'acc', 'Late clients: enter calls, promises and letters', 'Alacak takibi: görüşme, ödeme sözü ve yazı gir'),
  ('maliyet.finals.agree', 'maliyet', 'Final account of a subcontractor: agree and close', 'Taşeron kesin hesabı: anlaş ve kapat')
on conflict do nothing;
do $do$ declare d text := pg_get_functiondef('public.core_module_profiles(uuid)'::regprocedure); a text := $a$or k.key in ('ventures.records.view', 'ventures.accounts.change') and a.code = 'accountant'$a$; begin
  if position('acc.statements.change' in d) = 0 then
    if position(a in d) = 0 then raise exception 'patch: core_module_profiles'; end if;
    execute replace(d, a, a || $b$ or k.key in ('acc.statements.change', 'acc.chases.change') and a.code = 'accountant' or k.key = 'maliyet.finals.agree' and a.code = 'finance_approver'$b$);
  end if;
end $do$;
select public.core_module_profiles(id) from public.organizations;
insert into public.profile_permissions(org_id, profile_id, permission)
  select a.org_id, a.id, k from public.access_profiles a, unnest(array['acc.statements.change', 'acc.chases.change', 'maliyet.finals.agree']) k
   where a.is_system and (a.code = 'org_admin' or a.code = 'accountant' and k like 'acc.%' or a.code = 'finance_approver' and k = 'maliyet.finals.agree') on conflict do nothing;

-- Words without capitals and without the special letters of Turkish and German, so that "DİCLE" in a bank's text finds "Dicle".
create or replace function public.core_plain(p text) returns text language sql immutable parallel safe set search_path = public as $$
  select btrim(regexp_replace(translate(lower(replace(replace(coalesce(p, ''), 'İ', 'i'), 'I', 'i')), 'çğıöşüâîûäéèß', 'cgiosuaiuaees'), '[^a-z0-9]+', ' ', 'g'))
$$;

-- ───────────── 1. The statement of the bank ─────────────
create table public.acc_statements (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null default public.current_org() references public.organizations(id),
  cash_account_id uuid not null references public.acc_cash_accounts(id) on delete cascade,
  from_on         date not null,
  to_on           date not null,
  opening         numeric(18,2) not null,
  closing         numeric(18,2) not null,
  file_name       text check (length(file_name) <= 200),
  file_hash       text check (length(file_hash) <= 80),                                              -- the same file is never taken twice
  created_by      uuid default auth.uid() references auth.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  undone_on       date,
  undone_by       uuid references auth.users(id) on delete set null,
  undo_reason     text check (length(undo_reason) <= 300),
  check (to_on >= from_on)
);
create unique index acc_statements_file on public.acc_statements(cash_account_id, file_hash) where undone_on is null and file_hash is not null;
create index acc_statements_days on public.acc_statements(cash_account_id, to_on) where undone_on is null;
create table public.acc_statement_lines (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null default public.current_org() references public.organizations(id),
  statement_id    uuid not null references public.acc_statements(id) on delete cascade,
  cash_account_id uuid not null references public.acc_cash_accounts(id) on delete cascade,
  sort            int not null,
  on_day          date not null,
  text            text not null check (length(text) <= 500),
  ref             text check (length(ref) <= 80),
  amount          numeric(18,2) not null check (amount <> 0),                                        -- in the currency of the account; plus is money that came in
  note            text check (length(note) <= 300),                                                  -- why it is still open, whom we asked
  noted_by        uuid references auth.users(id) on delete set null,
  noted_on        date
);
create index acc_statement_lines_day on public.acc_statement_lines(cash_account_id, on_day);
-- One line of the bank may be several lines of our books (one transfer for three bills); a line of our books stands at the bank only once.
create table public.acc_statement_links (
  journal_line_id uuid primary key references public.acc_journal_lines(id) on delete cascade,
  org_id          uuid not null default public.current_org() references public.organizations(id),
  line_id         uuid not null references public.acc_statement_lines(id) on delete cascade,
  how             text not null check (how in ('auto', 'hand', 'booked')),
  linked_by       uuid default auth.uid() references auth.users(id) on delete set null,
  linked_at       timestamptz not null default now()
);
-- What the bank writes every month the same way: its charges, its interest.
create table public.acc_statement_rules (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null default public.current_org() references public.organizations(id),
  words           text not null check (length(btrim(words)) between 3 and 80),
  side            text check (side in ('in', 'out')),                                                -- empty: both
  account_id      uuid not null references public.acc_accounts(id) on delete cascade,
  party_id        uuid references public.acc_parties(id) on delete set null,
  says            text check (length(says) <= 160),                                                  -- what is written in our books
  created_by      uuid default auth.uid() references auth.users(id) on delete set null,
  created_at      timestamptz not null default now()
);
create unique index acc_statement_rules_words on public.acc_statement_rules(org_id, public.core_plain(words), coalesce(side, ''));
select public.core_setup_table('acc_statements', 'acc.books.view', null), public.core_setup_table('acc_statement_lines', 'acc.books.view', null), public.core_setup_table('acc_statement_links', 'acc.books.view', null),
       public.core_setup_table('acc_statement_rules', 'acc.books.view', 'acc.statements.change');

-- What our books say on the bank accounts, in the currency of the account. A revaluation at the end of a month is no movement at the bank.
create or replace function public.acc__bank_lines(p_org uuid, p_account uuid, p_from date, p_to date)
returns table(id uuid, journal_id uuid, number text, on_day date, text text, amount numeric, source_table text, source_id uuid, twin uuid, party text) language sql stable security definer set search_path = public as $$
  select l.id, j.id, j.number, j.entry_date, coalesce(nullif(btrim(l.description), ''), j.description),
         case when c.currency = 'TRY' then l.debit - l.credit else sign(l.debit - l.credit) * l.amount_fc end, j.source_table, j.source_id, coalesce(j.reversed_by, j.reversal_of),
         (select string_agg(distinct p.name, ', ') from acc_journal_lines o join acc_parties p on p.id = o.party_id where o.journal_id = j.id)
    from acc_cash_accounts c join acc_journal_lines l on l.account_id = c.account_id join acc_journals j on j.id = l.journal_id and j.status = 'posted'
   where c.org_id = p_org and c.id = p_account and j.entry_date between p_from and p_to
     and case when c.currency = 'TRY' then l.debit - l.credit else sign(l.debit - l.credit) * l.amount_fc end <> 0
$$;
-- Lines of our books that the bank does not show yet. An entry and its reversal cancel each other unless the bank shows one of them.
create or replace function public.acc_statement_open(p_account uuid, p_from date default null)
returns table(id uuid, journal_id uuid, number text, on_day date, text text, amount numeric, source_table text, source_id uuid, party text) language sql stable security definer set search_path = public as $$
  with o as materialized (select current_org() as id where has_perm(current_org(), 'acc.books.view') and is_active() and not core_is_external()),
    d as materialized (select min(s.from_on) as a, max(s.to_on) as b from o join acc_statements s on s.org_id = o.id and s.cash_account_id = p_account and s.undone_on is null),
    x as materialized (select b.* from o cross join d cross join lateral acc__bank_lines(o.id, p_account, coalesce(p_from, d.a), d.b) b),
    k as materialized (select y.journal_line_id as id, l.journal_id from acc_statement_links y join acc_journal_lines l on l.id = y.journal_line_id where y.journal_line_id in (select x.id from x))
  select x.id, x.journal_id, x.number, x.on_day, x.text, x.amount, x.source_table, x.source_id, x.party from x
   where not exists (select 1 from k where k.id = x.id)
     and not (x.twin is not null and not exists (select 1 from acc_statement_links y join acc_journal_lines l on l.id = y.journal_line_id where l.journal_id = x.twin))
$$;
-- Lines of the bank that stand nowhere in our books.
create or replace function public.acc_statement_left() returns setof public.acc_statement_lines language sql stable security invoker set search_path = public as $$
  select l.* from acc_statement_lines l where not exists (select 1 from acc_statement_links k where k.line_id = l.id) order by l.on_day, l.sort, l.id
$$;
-- Every bank account in one line: what the bank says, what we say on the same day, and the open lines of both sides. What they do not explain comes from the time before the first statement.
create or replace function public.acc_statement_accounts()
returns table(id uuid, name text, currency text, first_on date, to_on date, closing numeric, books numeric, bank_n int, bank_in numeric, bank_out numeric, bank_oldest date, book_n int, book_in numeric, book_out numeric, breaks int)
language sql stable security definer set search_path = public as $$
  with o as materialized (select current_org() as id where has_perm(current_org(), 'acc.books.view') and is_active() and not core_is_external()),
    a as materialized (select c.id, c.name, c.currency, c.account_id, c.org_id from o join acc_cash_accounts c on c.org_id = o.id and c.kind = 'bank' and c.is_active),
    s as materialized (select s.*, lag(s.closing) over (partition by s.cash_account_id order by s.from_on) as was from a join acc_statements s on s.cash_account_id = a.id and s.undone_on is null),
    e as materialized (select s.cash_account_id as id, min(s.from_on) as a, max(s.to_on) as b, (array_agg(s.closing order by s.to_on desc))[1] as closing, count(*) filter (where s.was is not null and s.was <> s.opening)::int as breaks from s group by 1),
    g as materialized (select a.id, coalesce(sum(case when a.currency = 'TRY' then l.debit - l.credit else sign(l.debit - l.credit) * coalesce(l.amount_fc, 0) end), 0) as books
        from a join e on e.id = a.id join acc_journal_lines l on l.account_id = a.account_id join acc_journals j on j.id = l.journal_id and j.status = 'posted' and j.entry_date <= e.b group by 1),
    b as (select n.cash_account_id as id, count(*)::int as n, coalesce(sum(n.amount) filter (where n.amount > 0), 0) as i, coalesce(sum(n.amount) filter (where n.amount < 0), 0) as u, min(n.on_day) as first from a join acc_statement_lines n on n.cash_account_id = a.id
        where not exists (select 1 from acc_statement_links k where k.line_id = n.id) group by 1),
    w as (select a.id, count(q.id)::int as n, coalesce(sum(q.amount) filter (where q.amount > 0), 0) as i, coalesce(sum(q.amount) filter (where q.amount < 0), 0) as u from a join e on e.id = a.id cross join lateral acc_statement_open(a.id) q group by 1)
  select a.id, a.name, a.currency, e.a, e.b, e.closing, case when e.id is not null then coalesce(g.books, 0) end, coalesce(b.n, 0), coalesce(b.i, 0), coalesce(b.u, 0), b.first, coalesce(w.n, 0), coalesce(w.i, 0), coalesce(w.u, 0), coalesce(e.breaks, 0)
    from a left join e on e.id = a.id left join g on g.id = a.id left join b on b.id = a.id left join w on w.id = a.id order by a.name
$$;

-- Looks for the one entry that can only be this line: the same amount within ten days. Between two equal entries it never guesses, unless the bank's text names one of them.
create or replace function public.acc__statement_try(p_account uuid) returns int language plpgsql security definer set search_path = public as $$
declare c acc_cash_accounts; r record; hit uuid; n int; done int := 0;
begin
  select * into c from acc_cash_accounts where id = p_account;
  if to_regclass('pg_temp.acc_try') is null then create temp table acc_try(id uuid primary key, number text, on_day date, amount numeric, party text) on commit drop; end if;
  truncate acc_try;
  insert into acc_try select b.id, b.number, b.on_day, b.amount, b.party from acc__bank_lines(c.org_id, c.id, (select min(from_on) - 10 from acc_statements where cash_account_id = c.id and undone_on is null), (select max(to_on) from acc_statements where cash_account_id = c.id and undone_on is null)) b
    where not exists (select 1 from acc_statement_links k where k.journal_line_id = b.id) and (b.twin is null or exists (select 1 from acc_statement_links k join acc_journal_lines l on l.id = k.journal_line_id where l.journal_id = b.twin));
  for r in select l.*, public.core_plain(l.text || ' ' || coalesce(l.ref, '')) as plain from acc_statement_lines l where l.cash_account_id = c.id and not exists (select 1 from acc_statement_links k where k.line_id = l.id) order by l.on_day, l.sort loop
    select count(*), (array_agg(t.id))[1] into n, hit from acc_try t where t.amount = r.amount and t.on_day between r.on_day - 10 and r.on_day + 3;
    if n > 1 or n = 1 and exists (select 1 from acc_statement_lines l where l.cash_account_id = c.id and l.id <> r.id and l.amount = r.amount and l.on_day between r.on_day - 10 and r.on_day + 10 and not exists (select 1 from acc_statement_links k where k.line_id = l.id)) then
      select count(*), (array_agg(t.id))[1] into n, hit from acc_try t where t.amount = r.amount and t.on_day between r.on_day - 10 and r.on_day + 3
        and (position(public.core_plain(t.number) in r.plain) > 0 or length(split_part(public.core_plain(t.party), ' ', 1)) > 2 and position(split_part(public.core_plain(t.party), ' ', 1) in r.plain) > 0);
    end if;
    if n = 1 then
      insert into acc_statement_links(journal_line_id, org_id, line_id, how, linked_by) values (hit, c.org_id, r.id, 'auto', auth.uid());
      delete from acc_try where id = hit; done := done + 1;
    end if;
  end loop;
  return done;
end $$;

-- A statement comes in whole or not at all: the first balance plus every line has to be the last balance.
create or replace function public.acc_statement_add(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('acc.statements.change'); c acc_cash_accounts; a date := (p->>'from')::date; b date := (p->>'to')::date; v uuid; n int; s numeric; x acc_statements; opening numeric := round((p->>'opening')::numeric, 2); closing numeric := round((p->>'closing')::numeric, 2);
begin
  select * into c from acc_cash_accounts where id = (p->>'account')::uuid and org_id = o and kind = 'bank';
  if c.id is null then raise exception 'Choose the bank account'; end if;
  n := coalesce(jsonb_array_length(p->'lines'), 0);
  if n = 0 or n > 5000 then raise exception 'A statement holds between 1 and 5,000 lines'; end if;
  if a is null or b is null or b < a then raise exception 'Enter the first and the last day of the statement'; end if;
  if b > core_today() then raise exception 'The statement ends after today'; end if;
  if opening is null or closing is null then raise exception 'Enter the balance at the start and at the end'; end if;
  select sum(round((l->>'amount')::numeric, 2)) into s from jsonb_array_elements(p->'lines') l;
  if abs(opening + s - closing) > 0.005 then raise exception 'The lines do not lead from the first balance to the last one: % is missing', to_char(closing - opening - s, 'FM999999999999990.00'); end if;
  if exists (select 1 from jsonb_array_elements(p->'lines') l where (l->>'on')::date not between a and b) then raise exception 'A line lies outside the days of the statement'; end if;
  select * into x from acc_statements where cash_account_id = c.id and undone_on is null and file_hash = p->>'hash';
  if x.id is not null then raise exception 'This file was already loaded on %', to_char(x.created_at at time zone 'Europe/Istanbul', 'DD.MM.YYYY'); end if;
  select * into x from acc_statements where cash_account_id = c.id and undone_on is null and from_on <= b and to_on >= a order by from_on limit 1;
  if x.id is not null then raise exception 'The days % to % are already loaded for this account', to_char(x.from_on, 'DD.MM.YYYY'), to_char(x.to_on, 'DD.MM.YYYY'); end if;
  insert into acc_statements(org_id, cash_account_id, from_on, to_on, opening, closing, file_name, file_hash) values (o, c.id, a, b, opening, closing, left(p->>'file', 200), nullif(p->>'hash', '')) returning id into v;
  insert into acc_statement_lines(org_id, statement_id, cash_account_id, sort, on_day, text, ref, amount)
    select o, v, c.id, i, (l->>'on')::date, left(coalesce(nullif(btrim(l->>'text'), ''), '—'), 500), nullif(left(btrim(l->>'ref'), 80), ''), round((l->>'amount')::numeric, 2) from jsonb_array_elements(p->'lines') with ordinality t(l, i) where round((l->>'amount')::numeric, 2) <> 0;
  return jsonb_build_object('id', v, 'lines', n, 'matched', acc__statement_try(c.id));
end $$;
create or replace function public.acc_statement_again(p_account uuid) returns int language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from acc_cash_accounts where id = p_account and org_id = core_may('acc.statements.change')) then raise exception 'Record not found'; end if;
  return acc__statement_try(p_account);
end $$;
create or replace function public.acc_statement_link(p_line uuid, p_entries uuid[]) returns void language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('acc.statements.change'); l acc_statement_lines; s numeric; n int;
begin
  select * into l from acc_statement_lines where id = p_line and org_id = o for update;
  if l.id is null then raise exception 'Record not found'; end if;
  if exists (select 1 from acc_statement_links where line_id = l.id) then raise exception 'This line is already matched'; end if;
  if coalesce(cardinality(p_entries), 0) = 0 then raise exception 'Choose at least one entry of our books'; end if;
  if exists (select 1 from acc_statement_links where journal_line_id = any(p_entries)) then raise exception 'One of the entries is already matched with another line'; end if;
  select count(*), sum(b.amount) into n, s from acc__bank_lines(o, l.cash_account_id, l.on_day - 400, l.on_day + 400) b where b.id = any(p_entries);
  if n <> cardinality(p_entries) then raise exception 'One of the entries does not belong to this bank account'; end if;
  if abs(s - l.amount) > 0.005 then raise exception 'The chosen entries make %, the bank says %', to_char(s, 'FM999999999999990.00'), to_char(l.amount, 'FM999999999999990.00'); end if;
  insert into acc_statement_links(journal_line_id, org_id, line_id, how) select e, o, l.id, 'hand' from unnest(p_entries) e;
end $$;
-- The bank knows something our books do not: the voucher is written from the line itself, and what it was called is kept as a rule when asked.
create or replace function public.acc_statement_book(p_line uuid, p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('acc.statements.change'); l acc_statement_lines; c acc_cash_accounts; a acc_accounts; rate numeric; v uuid; t text; w text := nullif(btrim(p->>'words'), ''); d date;
begin
  if not has_perm(o, 'acc.journal.post') then raise exception 'You are not authorised: post journal voucher' using errcode = '42501'; end if;
  select * into l from acc_statement_lines where id = p_line and org_id = o for update;
  if l.id is null then raise exception 'Record not found'; end if;
  if exists (select 1 from acc_statement_links where line_id = l.id) then raise exception 'This line is already matched'; end if;
  d := coalesce((p->>'on')::date, l.on_day); -- another day when the month of the bank's day is closed
  select * into c from acc_cash_accounts where id = l.cash_account_id;
  select * into a from acc_accounts where org_id = o and (id::text = p->>'account' or code = p->>'account') and is_postable and is_active;
  if a.id is null then raise exception 'Choose the account of the other side'; end if;
  if a.id = c.account_id then raise exception 'The other side cannot be the same bank account'; end if;
  if a.party_mode = 'required' and nullif(p->>'party', '') is null then raise exception 'Account % needs a party', a.code; end if;
  if d < l.on_day or d > core_today() then raise exception 'The day of the entry lies between the day at the bank and today'; end if;
  t := left(coalesce(nullif(btrim(p->>'text'), ''), l.text), 300);
  rate := case when c.currency = 'TRY' then 1 else acc_fx_rate(o, c.currency, l.on_day) end;
  if rate is null then raise exception 'No exchange rate for % on this day', c.currency; end if;
  v := acc__auto(o, d, t, 'acc_statement_lines', gen_random_uuid(), jsonb_build_array(
    jsonb_build_object('account', c.account_id, 'amount', round(l.amount * rate, 2), 'text', t, 'currency', c.currency, 'rate', rate, 'fc', case when c.currency <> 'TRY' then l.amount end),
    jsonb_build_object('account', a.id, 'amount', -round(l.amount * rate, 2), 'text', t, 'party', nullif(p->>'party', ''), 'project', nullif(p->>'project', ''), 'currency', c.currency, 'rate', rate, 'fc', case when c.currency <> 'TRY' then l.amount end)));
  if v is null then raise exception 'The accounting module is switched off'; end if;
  insert into acc_statement_links(journal_line_id, org_id, line_id, how) select x.id, o, l.id, 'booked' from acc_journal_lines x where x.journal_id = v and x.account_id = c.account_id;
  if w is not null then
    if position(core_plain(w) in core_plain(l.text)) = 0 then raise exception 'The words of the rule do not stand in the text of the bank'; end if;
    insert into acc_statement_rules(org_id, words, side, account_id, party_id, says) values (o, left(w, 80), case when l.amount > 0 then 'in' else 'out' end, a.id, nullif(p->>'party', '')::uuid, nullif(left(btrim(p->>'text'), 160), ''))
      on conflict (org_id, public.core_plain(words), coalesce(side, '')) do update set account_id = excluded.account_id, party_id = excluded.party_id, says = excluded.says;
  end if;
  return v;
end $$;
-- Money of a client that is at the bank but not in our books: the collection is entered from the line, the invoice is closed by it.
create or replace function public.acc_statement_receive(p_line uuid, p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('acc.statements.change'); l acc_statement_lines; c acc_cash_accounts; i acc_sales_invoices; v uuid; d date; pay uuid := nullif(p->>'party', '')::uuid;
begin
  if not has_perm(o, 'acc.receipt.post') then raise exception 'You are not authorised: enter a collection' using errcode = '42501'; end if;
  select * into l from acc_statement_lines where id = p_line and org_id = o for update;
  if l.id is null then raise exception 'Record not found'; end if;
  if l.amount < 0 then raise exception 'Only money that came in can be a collection'; end if;
  if exists (select 1 from acc_statement_links where line_id = l.id) then raise exception 'This line is already matched'; end if;
  select * into c from acc_cash_accounts where id = l.cash_account_id;
  d := coalesce((p->>'on')::date, l.on_day);
  if d < l.on_day or d > core_today() then raise exception 'The day of the entry lies between the day at the bank and today'; end if;
  if nullif(p->>'invoice', '') is not null then
    select * into i from acc_sales_invoices where id = (p->>'invoice')::uuid and org_id = o;
    if i.id is null then raise exception 'Record not found'; end if;
    pay := i.party_id;
  end if;
  if pay is null then raise exception 'Choose the client'; end if;
  insert into acc_receipts(org_id, kind, party_id, sales_invoice_id, cash_account_id, received_on, amount, currency, note, created_by)
    values (o, case when i.id is not null then 'invoice' when p->>'kind' = 'advance' then 'advance' else 'on_account' end, pay, i.id, c.id, d, l.amount, c.currency, nullif(left(btrim(p->>'note'), 300), ''), auth.uid()) returning id into v;
  insert into acc_statement_links(journal_line_id, org_id, line_id, how) select x.id, o, l.id, 'booked' from acc_journals j join acc_journal_lines x on x.journal_id = j.id and x.account_id = c.account_id where j.source_table = 'acc_receipts' and j.source_id = v and j.kind = 'auto';
  return v;
end $$;
create or replace function public.acc__statement_free(p_line uuid, p_why text) returns void language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select j.id, j.source_table, j.source_id from acc_statement_links k join acc_journal_lines l on l.id = k.journal_line_id join acc_journals j on j.id = l.journal_id where k.line_id = p_line and k.how = 'booked' and j.reversed_by is null loop
    if r.source_table = 'acc_receipts' then update acc_receipts set status = 'cancelled', cancel_reason = p_why where id = r.source_id and status = 'posted';
    else perform acc__reverse(r.id, core_today(), p_why); end if;
  end loop;
  delete from acc_statement_links where line_id = p_line;
end $$;
-- Taking a match back. A voucher that was written from the line is reversed, a collection is cancelled; nothing is deleted.
create or replace function public.acc_statement_unlink(p_line uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from acc_statement_lines where id = p_line and org_id = core_may('acc.statements.change')) then raise exception 'Record not found'; end if;
  perform acc__statement_free(p_line, 'Ekstre eşleşmesi geri alındı');
end $$;
create or replace function public.acc_statement_note(p_line uuid, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('acc.statements.change'); w text := nullif(btrim(p_note), '');
begin
  if not exists (select 1 from acc_statement_lines where id = p_line and org_id = o) then raise exception 'Record not found'; end if;
  -- the same words saved again stay the note of the person who wrote them
  update acc_statement_lines set note = w, noted_by = case when w is not null then auth.uid() end, noted_on = case when w is not null then core_today() end where id = p_line and note is distinct from w;
end $$;
create or replace function public.acc_statement_undo(p_id uuid, p_reason text) returns int language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('acc.statements.change'); s acc_statements; r record; n int := 0;
begin
  select * into s from acc_statements where id = p_id and org_id = o for update;
  if s.id is null or s.undone_on is not null then raise exception 'Record not found'; end if;
  if nullif(btrim(p_reason), '') is null then raise exception 'Write why the statement is taken back'; end if;
  for r in select id from acc_statement_lines where statement_id = s.id loop perform acc__statement_free(r.id, 'Ekstre geri alındı: ' || btrim(p_reason)); n := n + 1; end loop;
  delete from acc_statement_lines where statement_id = s.id;
  update acc_statements set undone_on = core_today(), undone_by = auth.uid(), undo_reason = left(btrim(p_reason), 300) where id = s.id;
  return n;
end $$;

-- ───────────── 2. Clients who are late ─────────────
-- What the contract gives us when the client does not pay.
alter table public.ct_terms add column if not exists late_pct numeric(6,3) check (late_pct >= 0 and late_pct <= 200), add column if not exists stop_days int check (stop_days between 1 and 365);
create table public.acc_chases (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null default public.current_org() references public.organizations(id),
  party_id       uuid not null references public.acc_parties(id) on delete cascade,
  invoice_id     uuid references public.acc_sales_invoices(id) on delete cascade,                    -- empty: everything this client owes
  kind           text not null check (kind in ('mail', 'call', 'visit', 'letter', 'dispute', 'legal')), -- the last two stop the reminders until they are closed
  on_day         date not null default public.core_today(),
  person         text check (length(person) <= 120),                                                 -- whom we spoke to
  says           text check (length(says) <= 1000),
  promise_on     date,
  promise_amount numeric(18,2) check (promise_amount > 0),
  currency       text check (length(currency) = 3),
  next_on        date,
  closed_on      date,
  result         text check (length(result) <= 300),
  created_by     uuid default auth.uid() references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  check (promise_on is null or kind not in ('dispute', 'legal')),
  check (closed_on is null or kind in ('dispute', 'legal')),
  check (nullif(btrim(coalesce(says, '')), '') is not null or promise_on is not null or kind in ('mail', 'letter'))
);
create index acc_chases_day on public.acc_chases(party_id, on_day desc);
-- When we do what, counted from the day the money was due. No rows: the usual four steps.
create table public.acc_chase_steps (
  org_id uuid not null default public.current_org() references public.organizations(id) on delete cascade,
  days   int not null check (days between 0 and 365),
  kind   text not null check (kind in ('mail', 'call', 'visit', 'letter', 'legal')),
  primary key (org_id, days)
);
select public.core_setup_table('acc_chases', 'acc.books.view', null), public.core_setup_table('acc_chase_steps', 'acc.books.view', 'acc.chases.change');

-- Every client with open invoices: what is late, since when, and how he paid during the last year. Buyers and tenants are followed on the page of Property.
create or replace function public.acc_late_clients()
returns table(party_id uuid, name text, phone text, email text, currency text, open numeric, late numeric, late_n int, oldest_due date, next_due date, paid_n int, paid_late numeric, last_on date, property boolean)
language sql stable security definer set search_path = public as $$
  with o as materialized (select current_org() as id, core_today() as d where has_perm(current_org(), 'acc.books.view') and is_active() and not core_is_external()),
    s as materialized (select i.party_id, i.currency, coalesce(i.due_date, i.invoice_date + 30) as due, i.receivable - coalesce((select sum(r.amount) from acc_receipts r where r.sales_invoice_id = i.id and r.status = 'posted'), 0) as open from o join acc_sales_invoices i on i.org_id = o.id and i.status = 'issued'),
    h as materialized (select i.party_id, count(*)::int as n, avg(p.day - coalesce(i.due_date, i.invoice_date + 30)) as late, max(p.day) as last from o join acc_sales_invoices i on i.org_id = o.id and i.status = 'paid'
        join lateral (select max(r.received_on) as day from acc_receipts r where r.sales_invoice_id = i.id and r.status = 'posted') p on p.day > o.d - 365 group by 1)
  select p.id, p.name, p.phone, p.email, s.currency, sum(s.open), coalesce(sum(s.open) filter (where s.due < o.d), 0), count(*) filter (where s.due < o.d)::int, min(s.due) filter (where s.due < o.d), min(s.due) filter (where s.due >= o.d),
         coalesce(max(h.n), 0), round(max(h.late), 1), max(h.last), exists (select 1 from re_deals e where e.party_id = p.id)
    from o cross join s join acc_parties p on p.id = s.party_id left join h on h.party_id = p.id where s.open > 0.005 group by p.id, p.name, p.phone, p.email, s.currency
$$;
-- A promise moves the expected day of the invoices it covers, so the weekly cash knows it too.
create or replace function public.acc_chase_add(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('acc.chases.change'); v uuid; k text := p->>'kind'; pay acc_parties; i acc_sales_invoices; r record; left_ numeric := round((p->>'promise_amount')::numeric, 2); d date := coalesce((p->>'on')::date, core_today()); pr date := (p->>'promise_on')::date; c text := nullif(upper(p->>'currency'), ''); ids uuid[]; cur text; n int; all_ numeric;
begin
  select * into pay from acc_parties where id = (p->>'party')::uuid and org_id = o;
  if pay.id is null then raise exception 'Record not found'; end if;
  if nullif(p->>'invoice', '') is not null then
    select * into i from acc_sales_invoices where id = (p->>'invoice')::uuid and party_id = pay.id and status = 'issued';
    if i.id is null then raise exception 'This invoice is no longer open'; end if;
  end if;
  if d > core_today() then raise exception 'The day cannot be after today'; end if;
  if pr is not null and pr < d then raise exception 'The promised day lies before the conversation'; end if;
  if k in ('dispute', 'legal') and exists (select 1 from acc_chases x where x.party_id = pay.id and x.kind = k and x.closed_on is null and x.invoice_id is not distinct from i.id) then raise exception 'This is already open for the client'; end if;
  if pr is not null then
    -- the invoices the promise speaks of: the chosen one, else what is late on this day, else what falls due until the promised day
    select array_agg(x.id order by x.due, x.id), min(x.currency), count(distinct x.currency), sum(x.open) into ids, cur, n, all_ from (
      select s.id, s.currency, coalesce(s.due_date, s.invoice_date + 30) as due, s.receivable - coalesce((select sum(y.amount) from acc_receipts y where y.sales_invoice_id = s.id and y.status = 'posted'), 0) as open, bool_or(coalesce(s.due_date, s.invoice_date + 30) < d) over () as late
        from acc_sales_invoices s where s.party_id = pay.id and s.status = 'issued' and (i.id is null or s.id = i.id) and (c is null or s.currency = c)) x where i.id is not null or x.due < case when x.late then d else pr + 1 end;
    if left_ is null and n = 1 then left_ := all_; end if; -- nothing said about the amount: all of it
    c := coalesce(c, case when n = 1 then cur end);
    if left_ is not null and c is null then raise exception 'Choose the currency of the promised amount'; end if;
  end if;
  insert into acc_chases(org_id, party_id, invoice_id, kind, on_day, person, says, promise_on, promise_amount, currency, next_on)
    values (o, pay.id, i.id, k, d, nullif(btrim(p->>'person'), ''), nullif(btrim(p->>'says'), ''), pr, left_, case when left_ is not null then c end, (p->>'next_on')::date) returning id into v;
  if pr >= core_today() then
    for r in select s.id, s.currency, s.receivable - coalesce((select sum(y.amount) from acc_receipts y where y.sales_invoice_id = s.id and y.status = 'posted'), 0) as open from unnest(ids) with ordinality t(id, n) join acc_sales_invoices s on s.id = t.id order by t.n loop
      exit when left_ <= 0.005;
      insert into fin_cash_dates(org_id, item, plan_on, hold, note) values (o, 'sale:' || r.id, pr, false, 'Söz: ' || coalesce(nullif(btrim(p->>'person'), ''), pay.name))
        on conflict (org_id, item) do update set plan_on = excluded.plan_on, hold = false, note = excluded.note;
      left_ := left_ - r.open;
    end loop;
  end if;
  return v;
end $$;
create or replace function public.acc_chase_close(p_id uuid, p_result text) returns void language plpgsql security definer set search_path = public as $$
begin
  if nullif(btrim(p_result), '') is null then raise exception 'Write how it ended'; end if;
  update acc_chases set closed_on = core_today(), result = left(btrim(p_result), 300) where id = p_id and org_id = core_may('acc.chases.change') and kind in ('dispute', 'legal') and closed_on is null;
  if not found then raise exception 'Record not found'; end if;
end $$;
create or replace function public.acc_chase_drop(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('acc.chases.change'); c acc_chases;
begin
  delete from acc_chases where id = p_id and org_id = o and (created_by = auth.uid() or is_org_admin(o)) returning * into c;
  if c.id is null then raise exception 'Only the person who wrote it can delete this entry'; end if;
  if c.promise_on is not null then
    delete from fin_cash_dates f using acc_sales_invoices s where f.org_id = o and f.item = 'sale:' || s.id and s.party_id = c.party_id and f.plan_on = c.promise_on and f.note like 'Söz: %';
  end if;
end $$;
create or replace function public.acc_chase_steps_save(p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('acc.chases.change');
begin
  if coalesce(jsonb_array_length(p), 0) not between 1 and 8 then raise exception 'Enter between one and eight steps'; end if;
  if (select count(distinct (x->>'days')::int) from jsonb_array_elements(p) x) <> jsonb_array_length(p) then raise exception 'Two steps stand on the same day'; end if;
  delete from acc_chase_steps where org_id = o;
  insert into acc_chase_steps(org_id, days, kind) select o, (x->>'days')::int, x->>'kind' from jsonb_array_elements(p) x;
end $$;

-- ───────────── 3. The final account of a subcontractor ─────────────
create table public.fin_finals (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null default public.current_org() references public.organizations(id),
  po_id         uuid not null unique references public.po(id) on delete cascade,
  opened_on     date not null default public.core_today(),
  taken_on      date,                                                                                -- the day we took the work over
  defects_until date,                                                                                -- until then a part of the retention stays with us
  keep_pct      numeric(6,3) not null default 0 check (keep_pct between 0 and 50),                   -- that part, in per cent of the work
  theirs        numeric(18,2) check (theirs >= 0),                                                   -- what the subcontractor says the whole work is worth, without VAT
  agreed        numeric(18,2) check (agreed >= 0),
  agreed_on     date,
  signed_by     text check (length(signed_by) <= 160),
  claims        uuid[] not null default '{}',                                                        -- open claims against him that the closing bill deducts
  bill_id       uuid references public.hakedis(id) on delete set null,                               -- the closing bill
  release_id    uuid references public.hakedis(id) on delete set null,                               -- the bill that gives the rest of the retention back
  release_claims uuid[] not null default '{}',                                                       -- what that second bill deducts
  closed_on     date,
  owner_id      uuid references auth.users(id) on delete set null,
  note          text check (length(note) <= 1000),
  created_by    uuid default auth.uid() references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_by    uuid references auth.users(id) on delete set null,
  updated_at    timestamptz,
  check ((agreed is null) = (agreed_on is null))
);
-- Where the two sides see it differently. Nothing of this is paid before it is decided.
create table public.fin_final_points (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  final_id   uuid not null references public.fin_finals(id) on delete cascade,
  what       text not null check (btrim(what) <> '' and length(what) <= 300),
  theirs     numeric(18,2) not null default 0,
  ours       numeric(18,2) not null default 0,
  settled    numeric(18,2),
  settled_on date,
  why        text check (length(why) <= 500),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((settled is null) = (settled_on is null))
);
create table public.fin_final_marks (
  final_id uuid not null references public.fin_finals(id) on delete cascade,
  key      text not null check (key ~ '^[a-z_]{2,20}$'),
  org_id   uuid not null default public.current_org() references public.organizations(id),
  done_on  date not null default public.core_today(),
  note     text check (length(note) <= 300),
  done_by  uuid default auth.uid() references auth.users(id) on delete set null,
  primary key (final_id, key)
);
select public.core_setup_table(t, '(select public.can_see_price())', null) from unnest(array['fin_finals', 'fin_final_points', 'fin_final_marks']) t; -- all of it is prices

-- Every subcontract with its figures: worth, done, held back, paid, and what still stands open against it. Amounts without VAT except "due" and "paid".
create or replace function public.fin_final_list(p_po uuid default null)
returns table(po_id uuid, number text, title text, status text, vendor_id uuid, vendor text, project_id uuid, currency text, value numeric, changes numeric, asked_n int, asked numeric, work numeric, extra numeric, vat_pct numeric, keep_rate numeric, kept numeric,
  advance_pct numeric, advance numeric, cut numeric, due numeric, paid numeric, bills int, waiting int, last_no int, last_on date, claims jsonb, punch int, ncr int, bonds jsonb)
language sql stable security definer set search_path = public as $$
  with o as materialized (select current_org() as id where is_active() and not core_is_external() and can_see_price()),
    p as materialized (select x.* from o join po x on x.org_id = o.id and x.po_type = 'SC' and x.status in ('approved', 'closed') and (p_po is null or x.id = p_po)),
    h as materialized (select b.*, y.payable, row_number() over (partition by b.po_id order by b.period_no desc) as back from p join hakedis b on b.po_id = p.id join v_hakedis_payable y on y.id = b.id),
    l as (select h.po_id, h.period_no, h.period_end, h.vat_pct, h.retention_pct, (select coalesce(sum(q.cum_qty * q.unit_price), 0) from v_hakedis_lines q where q.hakedis_id = h.id) as gross from h where h.back = 1),
    s as (select h.po_id, count(*)::int as n, count(*) filter (where h.status in ('draft', 'waiting'))::int as open, coalesce(sum(h.price_escalation), 0) as extra, coalesce(sum(h.advance_deduction), 0) as advance, coalesce(sum(h.other_deductions), 0) as cut, coalesce(sum(h.payable), 0) as due,
        coalesce(sum(case when h.status = 'paid' then h.payable else coalesce((select sum(f.amount) from fin_payments f where f.hakedis_id = h.id), 0) end), 0) as paid from h group by 1)
  select p.id, p.number, p.title, p.status, p.vendor_id, v.name, p.project_id, p.currency,
         (select coalesce(sum(z.qty * z.unit_price), 0) from po_lines z where z.po_id = p.id and not coalesce(z.deleted, false)),
         (select coalesce(sum(z.amount), 0) from fin_commitment_cos c join fin_commitment_co_lines z on z.co_id = c.id where c.po_id = p.id and c.status = 'approved'),
         (select count(*)::int from fin_commitment_cos c where c.po_id = p.id and c.status not in ('approved', 'rejected', 'void', 'cancelled')),
         (select coalesce(sum(coalesce(z.asked_amount, z.amount)), 0) from fin_commitment_cos c join fin_commitment_co_lines z on z.co_id = c.id where c.po_id = p.id and c.status not in ('approved', 'rejected', 'void', 'cancelled')),
         coalesce(l.gross, 0), coalesce(s.extra, 0), coalesce(l.vat_pct, 20), coalesce(p.retention_pct, 0), round(coalesce(l.gross * l.retention_pct / 100, 0), 2),
         coalesce(p.advance_pct, 0), coalesce(s.advance, 0), coalesce(s.cut, 0), coalesce(s.due, 0), coalesce(s.paid, 0), coalesce(s.n, 0), coalesce(s.open, 0), l.period_no, l.period_end,
         (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'kind', c.kind, 'amount', c.amount, 'currency', c.currency, 'status', c.status, 'notes', c.notes, 'mine', c.po_id = p.id) order by c.created_at), '[]') from vendor_claims c where c.vendor_id = p.vendor_id and c.status in ('open', 'agreed') and (c.po_id is null or c.po_id = p.id)),
         (select count(*)::int from qc_punch q where q.status not in ('CLOSED', 'VOID') and (q.po_id = p.id or q.po_id is null and q.vendor_id = p.vendor_id and q.project_id = p.project_id)),
         (select count(*)::int from ncr q where q.vendor_id = p.vendor_id and q.project_id = p.project_id and q.closed_date is null),
         (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'type', b.bond_type, 'no', b.bond_no, 'amount', b.amount, 'currency', b.currency, 'until', b.expiry_date) order by b.expiry_date), '[]') from fin_bonds b where b.po_id = p.id and b.direction = 'received' and b.status = 'active')
    from p left join vendors v on v.id = p.vendor_id left join l on l.po_id = p.id left join s on s.po_id = p.id order by p.number
$$;
-- Whoever prepares the progress payments prepares the last one too; agreeing and closing is a decision of its own.
create or replace function public.fin__final(p_id uuid, p_key text default 'maliyet.hakedis.create') returns public.fin_finals language plpgsql security definer set search_path = public as $$
declare f fin_finals;
begin
  if not can_see_price() then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  select * into f from fin_finals where id = p_id and org_id = core_may(p_key) for update;
  if f.id is null then raise exception 'Record not found'; end if;
  if f.closed_on is not null then raise exception 'This final account is closed'; end if;
  return f;
end $$;
create or replace function public.fin_final_save(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('maliyet.hakedis.create'); f fin_finals; x po;
begin
  if not can_see_price() then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  if nullif(p->>'id', '') is null then
    select * into x from po where id = (p->>'po')::uuid and org_id = o and po_type = 'SC' and status in ('approved', 'closed');
    if x.id is null then raise exception 'Choose an approved subcontract'; end if;
    -- the defects period starts as long as the one we have with our client; without such a term it is a year
    insert into fin_finals(org_id, po_id, owner_id, taken_on, defects_until) values (o, x.id, auth.uid(), (p->>'taken_on')::date, ((p->>'taken_on')::date + make_interval(months => coalesce((select max(t.defects_months) from ct_terms t where t.project_id = x.project_id and t.defects_months > 0), 12)::int))::date)
      on conflict (po_id) do nothing returning * into f;
    if f.id is null then raise exception 'The final account of this subcontract is already open'; end if;
    return f.id;
  end if;
  f := fin__final((p->>'id')::uuid);
  if f.agreed is not null and (round((p->>'theirs')::numeric, 2) is distinct from f.theirs or coalesce((p->>'keep_pct')::numeric, 0) <> f.keep_pct) then raise exception 'The amount is agreed; open it again first'; end if;
  if (p->>'defects_until')::date < (p->>'taken_on')::date then raise exception 'The defects period cannot end before the work is taken over'; end if;
  if coalesce((p->>'keep_pct')::numeric, 0) > 0 and (p->>'defects_until') is null then raise exception 'Enter until when the part of the retention stays with us'; end if;
  update fin_finals set taken_on = (p->>'taken_on')::date, defects_until = (p->>'defects_until')::date, keep_pct = coalesce((p->>'keep_pct')::numeric, 0), theirs = round((p->>'theirs')::numeric, 2), owner_id = coalesce(nullif(p->>'owner', '')::uuid, owner_id), note = nullif(btrim(p->>'note'), '') where id = f.id;
  return f.id;
end $$;
create or replace function public.fin_final_point(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare f fin_finals := fin__final((p->>'final')::uuid); v uuid := nullif(p->>'id', '')::uuid; s numeric := round((p->>'settled')::numeric, 2);
begin
  if f.agreed is not null then raise exception 'The amount is agreed; open it again first'; end if;
  if coalesce((p->>'drop')::boolean, false) then delete from fin_final_points where id = v and final_id = f.id; return v; end if;
  if v is null then
    insert into fin_final_points(org_id, final_id, what, theirs, ours, settled, settled_on, why) values (f.org_id, f.id, btrim(p->>'what'), coalesce(round((p->>'theirs')::numeric, 2), 0), coalesce(round((p->>'ours')::numeric, 2), 0), s, case when s is not null then core_today() end, nullif(btrim(p->>'why'), '')) returning id into v;
  else
    update fin_final_points set what = coalesce(nullif(btrim(p->>'what'), ''), what), theirs = coalesce(round((p->>'theirs')::numeric, 2), theirs), ours = coalesce(round((p->>'ours')::numeric, 2), ours), settled = s, settled_on = case when s is null then null when settled = s then settled_on else core_today() end, why = nullif(btrim(p->>'why'), '')
     where id = v and final_id = f.id;
    if not found then raise exception 'Record not found'; end if;
  end if;
  return v;
end $$;
create or replace function public.fin_final_mark(p_final uuid, p_key text, p_done boolean, p_note text default null) returns void language plpgsql security definer set search_path = public as $$
declare f fin_finals := fin__final(p_final);
begin
  if p_done then insert into fin_final_marks(final_id, key, org_id, note) values (f.id, p_key, f.org_id, nullif(btrim(p_note), '')) on conflict (final_id, key) do update set note = excluded.note, done_on = core_today(), done_by = auth.uid();
  else delete from fin_final_marks where final_id = f.id and key = p_key; end if;
end $$;
-- Agreeing: no bill under way, no point undecided. The amount is what both sides signed.
create or replace function public.fin_final_agree(p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare f fin_finals := fin__final((p->>'id')::uuid, 'maliyet.finals.agree');
begin
  if f.agreed is not null then raise exception 'The amount is already agreed'; end if;
  if exists (select 1 from fin_final_points where final_id = f.id and settled is null) then raise exception 'There are still points nobody has decided'; end if;
  if exists (select 1 from hakedis where po_id = f.po_id and status in ('draft', 'waiting')) then raise exception 'A progress payment is still under way; finish it first'; end if;
  if coalesce((p->>'agreed')::numeric, -1) < 0 then raise exception 'Enter the agreed amount'; end if;
  if nullif(btrim(p->>'signed_by'), '') is null then raise exception 'Enter who signed for the subcontractor'; end if;
  if (p->>'on')::date > core_today() then raise exception 'The day cannot be after today'; end if;
  update fin_finals set agreed = round((p->>'agreed')::numeric, 2), agreed_on = coalesce((p->>'on')::date, core_today()), signed_by = left(btrim(p->>'signed_by'), 160) where id = f.id;
end $$;
create or replace function public.fin_final_reopen(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare f fin_finals := fin__final(p_id, 'maliyet.finals.agree');
begin
  if f.bill_id is not null then raise exception 'The closing bill exists; delete its draft first'; end if;
  update fin_finals set agreed = null, agreed_on = null, signed_by = null, claims = '{}' where id = f.id;
end $$;
-- The last bill, as a draft: it goes the usual way of approval. It brings the account to the agreed amount, takes the chosen claims off and gives back what may be given back.
create or replace function public.fin_final_bill(p_id uuid, p_claims uuid[] default '{}') returns uuid language plpgsql security definer set search_path = public as $$
declare f fin_finals := fin__final(p_id); b hakedis; v uuid; gross numeric; extra numeric; cuts numeric; words text; cur text; first boolean := f.bill_id is null; d date;
begin
  if f.agreed is null then raise exception 'Agree on the amount first'; end if;
  if not first and not exists (select 1 from hakedis where id = f.bill_id and status in ('approved', 'paid')) then raise exception 'The closing bill is not approved yet'; end if;
  if not first and f.release_id is not null then raise exception 'The retention was already given back'; end if;
  if not first and f.keep_pct = 0 then raise exception 'Nothing is held back any more'; end if;
  if not first and f.defects_until > core_today() then raise exception 'The defects period runs until %', to_char(f.defects_until, 'DD.MM.YYYY'); end if;
  select * into b from hakedis where po_id = f.po_id order by period_no desc limit 1;
  if b.id is null then raise exception 'There is no progress payment on this subcontract'; end if;
  if b.status in ('draft', 'waiting') then raise exception 'A progress payment is still under way; finish it first'; end if;
  select currency into cur from po where id = f.po_id;
  select coalesce(sum(cum_qty * unit_price), 0) into gross from v_hakedis_lines where hakedis_id = b.id;
  select coalesce(sum(price_escalation), 0) into extra from hakedis where po_id = f.po_id;
  if cardinality(p_claims) > 0 then
    if exists (select 1 from unnest(p_claims) c where not exists (select 1 from vendor_claims x join po q on q.id = f.po_id where x.id = c and x.vendor_id = q.vendor_id and x.status in ('open', 'agreed') and x.currency = cur)) then raise exception 'A chosen claim is closed or in another currency'; end if;
    select sum(amount), string_agg(coalesce(nullif(left(notes, 60), ''), kind), '; ' order by created_at) into cuts, words from vendor_claims where id = any(p_claims);
  end if;
  d := greatest(core_today(), b.period_end + 1);
  insert into hakedis(po_id, period_no, period_start, period_end, retention_pct, vat_pct, price_escalation, other_deductions, deduction_note, notes)
    values (f.po_id, b.period_no + 1, b.period_end + 1, d, case when first then f.keep_pct else 0 end, b.vat_pct, case when first then round(f.agreed - gross - extra, 2) else 0 end, coalesce(cuts, 0), left(words, 300),
      case when first then 'Kesin hesap · ' || to_char(f.agreed_on, 'DD.MM.YYYY') else 'Teminat kesintisinin iadesi' end) returning id into v;
  insert into hakedis_lines(hakedis_id, po_line_id, cum_qty) select v, po_line_id, cum_qty from hakedis_lines where hakedis_id = b.id;
  if first then update fin_finals set bill_id = v, claims = p_claims where id = f.id; else update fin_finals set release_id = v, release_claims = p_claims where id = f.id; end if;
  return v;
end $$;
create or replace function public.fin_final_close(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare f fin_finals := fin__final(p_id, 'maliyet.finals.agree');
begin
  if f.agreed is null or not exists (select 1 from hakedis where id = f.bill_id and status = 'paid') then raise exception 'The closing bill is not paid yet'; end if;
  if f.keep_pct > 0 and not exists (select 1 from hakedis where id = f.release_id and status = 'paid') then raise exception 'A part of the retention is still held back'; end if;
  perform set_config('ime.final', 'on', true); -- whoever closes the account settles what its bills have deducted
  update vendor_claims set status = 'offset' where id = any(f.claims || f.release_claims) and status in ('open', 'agreed');
  perform set_config('ime.final', '', true);
  update fin_finals set closed_on = core_today() where id = f.id;
end $$;
do $do$ declare d text := pg_get_functiondef('public.vendor_claim_guard()'::regprocedure); a text := 'if v_closing and w3_app_user() then'; begin
  if position('ime.final' in d) = 0 then
    if position(a in d) = 0 then raise exception 'patch: vendor_claim_guard'; end if;
    execute replace(d, a, $b$if v_closing and w3_app_user() and coalesce(current_setting('ime.final', true), '') <> 'on' then$b$);
  end if;
end $do$;
-- When a closing bill is thrown away as a draft the account is simply without a bill again: the claims it would have taken are free.
create or replace function public.fin_final_free() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update fin_finals set claims = '{}' where bill_id = old.id and closed_on is null;
  update fin_finals set release_claims = '{}' where release_id = old.id and closed_on is null;
  return old;
end $$;
create trigger fin_final_free before delete on public.hakedis for each row execute function public.fin_final_free();

-- ───────────── 4. What a won job really costs ─────────────
create table public.td_actuals (
  item_id    uuid primary key references public.td_items(id) on delete cascade,
  org_id     uuid not null default public.current_org() references public.organizations(id),
  unit_cost  numeric(18,4) not null check (unit_cost >= 0),
  qty        numeric(18,3) check (qty >= 0),                                                         -- the quantity that is known today; empty: as in the bid
  source     text not null default 'typed' check (source in ('typed', 'orders', 'bills', 'site')),
  note       text check (length(note) <= 300),
  on_day     date not null default public.core_today(),
  entered_by uuid default auth.uid() references auth.users(id) on delete set null
);
select public.core_setup_table('td_actuals', '(select public.has_perm(public.current_org(), ''tender.tenders.view'')) and (select public.can_see_price())', 'tender.prices.change');
-- What the job has bought with the same words and the same unit, so that nobody has to look for it.
create or replace function public.td_bought(p_project uuid, p_words text[], p_units text[]) returns table(n int, qty numeric, unit_price numeric, currency text, unit text, first_on date, last_on date, i int) language sql stable security invoker set search_path = public as $$
  select count(*)::int, sum(l.qty), round(sum(l.qty * l.unit_price) / nullif(sum(l.qty), 0), 4), l.currency, min(l.unit), min(coalesce(o.opening_date, o.created_at::date)), max(coalesce(o.opening_date, o.created_at::date)), w.i::int
    from unnest(p_words, p_units) with ordinality w(words, unit, i) join v_po_lines l on length(btrim(w.words)) >= 2 and core_plain(l.unit) = core_plain(w.unit)
      and l.description ilike all (array(select '%' || t || '%' from regexp_split_to_table(btrim(w.words), '\s+') t)) join po o on o.id = l.po_id and o.project_id = p_project and o.status in ('approved', 'closed')
   where not coalesce(l.deleted, false) and l.unit_price > 0 and l.qty > 0 group by w.i, l.currency
$$;

-- ───────────── Promises, reminders, month end ─────────────
-- Did the promised money come, and in time (three days are allowed for the bank)? Only the newest promise for the same debt counts; an older one was replaced by it.
create or replace function public.acc__promises(p_org uuid) returns table(id uuid, party_id uuid, invoice_id uuid, created_by uuid, on_day date, promise_on date, amount numeric, currency text, came numeric, state text, latest boolean) language sql stable security definer set search_path = public as $$
  select c.id, c.party_id, c.invoice_id, c.created_by, c.on_day, c.promise_on, c.promise_amount, c.currency, r.came,
         case when not d.done then case when c.promise_on >= core_today() then 'waiting' else 'broken' end when c.promise_amount is null or r.in_time >= c.promise_amount - 0.005 or c.promise_on >= core_today() then 'kept' else 'late' end,
         row_number() over (partition by c.party_id, c.invoice_id order by c.on_day desc, c.created_at desc) = 1
    from acc_chases c cross join lateral (select coalesce(sum(x.amount), 0) as came, coalesce(sum(x.amount) filter (where x.received_on <= c.promise_on + 3), 0) as in_time from acc_receipts x join acc_sales_invoices s on s.id = x.sales_invoice_id
        where s.party_id = c.party_id and x.status = 'posted' and x.received_on >= c.on_day and (c.invoice_id is null or s.id = c.invoice_id) and (c.currency is null or s.currency = c.currency)) r
      cross join lateral (select case when c.promise_amount is not null then r.came >= c.promise_amount - 0.005
        else not exists (select 1 from acc_sales_invoices s where s.party_id = c.party_id and s.status = 'issued' and (s.id = c.invoice_id or c.invoice_id is null and coalesce(s.due_date, s.invoice_date + 30) < c.on_day)) end as done) d
   where c.org_id = p_org and c.promise_on is not null
$$;
create or replace function public.acc_promises() returns table(id uuid, party_id uuid, promise_on date, came numeric, state text, latest boolean) language sql stable security definer set search_path = public as $$
  select p.id, p.party_id, p.promise_on, p.came, p.state, p.latest from acc__promises(current_org()) p where has_perm(current_org(), 'acc.books.view') and is_active() and not core_is_external()
$$;
-- Every morning: the call that was planned for today, the promise that was broken yesterday, the retention that may soon be given back.
create or replace function public.acc_money_remind() returns int language plpgsql security definer set search_path = public as $$
declare r record; today date := core_today(); n int := 0; k int;
begin
  for r in
    select c.org_id, c.created_by as who, 'acc' as module, 'A client is to be asked again today: ' || y.name as title, '/app/accounting/follow-up?id=' || y.id as link, 'chase:next:' || c.id as rec
      from acc_chases c join acc_parties y on y.id = c.party_id where c.next_on between today - 1 and today and c.closed_on is null and exists (select 1 from acc_sales_invoices s where s.party_id = y.id and s.status = 'issued' and coalesce(s.due_date, s.invoice_date + 30) <= today)
        and not exists (select 1 from acc_chases l where l.party_id = c.party_id and l.on_day > c.on_day and l.on_day >= c.next_on)
    union all select o.id, p.created_by, 'acc', 'A promised payment did not come: ' || y.name || ' · ' || to_char(p.promise_on, 'DD.MM.YYYY'), '/app/accounting/follow-up?id=' || y.id, 'chase:broken:' || p.id
      from organizations o cross join lateral acc__promises(o.id) p join acc_parties y on y.id = p.party_id where p.state = 'broken' and p.latest and p.promise_on between today - 5 and today - 1
    union all select f.org_id, coalesce(f.owner_id, f.created_by), 'maliyet', 'The defects period of a subcontract ends: ' || x.number || ' · ' || to_char(f.defects_until, 'DD.MM.YYYY'), '/app/cost/final-accounts?id=' || x.id, 'final:defects:' || f.id || ':' || f.defects_until
      from fin_finals f join po x on x.id = f.po_id where f.closed_on is null and f.keep_pct > 0 and f.release_id is null and f.defects_until between today and today + 14 loop
    continue when r.who is null or not exists (select 1 from org_modules m where m.org_id = r.org_id and m.module = r.module and m.enabled) or not exists (select 1 from org_members m where m.org_id = r.org_id and m.user_id = r.who and m.status = 'active');
    insert into notifications(user_id, event, title, link, critical, dedupe_key, created_by) values (r.who, 'due', r.title, r.link, false, r.rec || ':' || r.who, null) on conflict (dedupe_key) do nothing;
    get diagnostics k = row_count; n := n + k;
  end loop;
  return n;
end $$;
do $$ begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'acc-money-remind';
    perform cron.schedule('acc-money-remind', '2 6 * * *', 'select public.acc_money_remind()');
  end if;
end $$;
-- Month end: a company that loads statements sees which bank is missing and what the bank knows and the books do not.
do $do$ declare d text := pg_get_functiondef('public.acc_month_end(uuid)'::regprocedure); a text := $a$    union all select 'depreciation', case when$a$; begin
  if position('bank_lines' in d) = 0 then
    if position(a in d) = 0 then raise exception 'patch: acc_month_end'; end if;
    execute replace(d, a, $b$    union all select 'statements', count(*) from acc_cash_accounts c where c.org_id = org and c.kind = 'bank' and c.is_active and exists (select 1 from acc_statements s where s.org_id = org and s.undone_on is null)
        and not exists (select 1 from acc_statements s where s.cash_account_id = c.id and s.undone_on is null and s.to_on >= least(b, core_today() - 1))
    union all select 'bank_lines', count(*) from acc_statement_lines l where l.org_id = org and l.on_day between a and b and not exists (select 1 from acc_statement_links k where k.line_id = l.id)
$b$ || a);
  end if;
end $do$;

-- The signed final account is a paper with prices.
do $do$ declare d text := pg_get_functiondef('public.core_file_perm(text)'::regprocedure); a text := $q$when 'ct_damage' then 'contracts.damages.create'$q$; begin
  if position('fin_final' in d) = 0 then
    if position(a in d) = 0 then raise exception 'patch: core_file_perm'; end if;
    execute replace(d, a, a || $q$ when 'fin_final' then 'maliyet.hakedis.create'$q$);
  end if;
end $do$;
create policy fin_final_file_wall on public.attachments as restrictive for all to public using (doc_type <> 'fin_final' or (select public.can_see_price()));

revoke all on function public.acc__bank_lines(uuid, uuid, date, date), public.acc__statement_try(uuid), public.acc__statement_free(uuid, text), public.acc__promises(uuid), public.acc_money_remind(), public.fin__final(uuid, text), public.fin_final_free() from public, anon, authenticated;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('acc_statement_open', 'acc_statement_left', 'acc_statement_accounts', 'acc_statement_add', 'acc_statement_again', 'acc_statement_link', 'acc_statement_book', 'acc_statement_receive', 'acc_statement_unlink', 'acc_statement_note', 'acc_statement_undo',
      'acc_late_clients', 'acc_promises', 'acc_chase_add', 'acc_chase_close', 'acc_chase_drop', 'acc_chase_steps_save', 'fin_final_list', 'fin_final_save', 'fin_final_point', 'fin_final_mark', 'fin_final_agree', 'fin_final_reopen', 'fin_final_bill', 'fin_final_close', 'td_bought') loop
    execute format('revoke all on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

select public.core_tune_rules('attachments');
insert into ops.schema_versions(version) values ('0166_money_gaps') on conflict do nothing;
