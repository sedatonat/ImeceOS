-- The money desk: which week runs short, cheques and notes, changes nobody has billed, the tax calendar and the desk for incoming invoices.
-- Nothing is entered twice: the weeks read invoices, progress payments, orders, payroll, taxes and cheques where they already are. People add only what no record knows
-- (an own line, another day for a payment, today's balance at the bank). An approved payroll and a paid tax now reach the books by themselves.

-- ───────────── Permissions ─────────────
insert into public.permissions(key, module, name_en, name_tr) values
  ('maliyet.cash.view', 'maliyet', 'Weekly cash, cheques and notes: see', 'Haftalık nakit, çek ve senet: gör'),
  ('maliyet.cash.change', 'maliyet', 'Weekly cash, cheques and notes: enter, move dates', 'Haftalık nakit, çek ve senet: gir, tarih değiştir'),
  ('acc.taxes.manage', 'acc', 'Tax calendar: amounts, filed and paid', 'Vergi takvimi: tutar, beyan ve ödeme')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select a.org_id, a.id, k.key from public.access_profiles a join public.permissions k on k.key in ('maliyet.cash.view', 'maliyet.cash.change', 'acc.taxes.manage')
   where a.is_system and a.code = 'org_admin' on conflict do nothing;

-- ───────────── A day that falls on a weekend or a public holiday moves to the next working day ─────────────
create or replace function public.core_next_workday(p_org uuid, p_day date) returns date language sql stable security definer set search_path = public as $$
  select g.d::date from generate_series(p_day, p_day + 20, interval '1 day') g(d)
   where extract(isodow from g.d) < 6 and not exists (select 1 from hr_holidays h where h.org_id = p_org and h.day = g.d::date and not h.half_day) order by 1 limit 1
$$;

-- ───────────── Cheques and notes ─────────────
-- A cheque in hand is not money yet: it stands on its own account (101, 103, 121, 321) until the bank pays. The invoice is closed the day the cheque changes hands, as in the books.
alter table public.acc_cash_accounts drop constraint acc_cash_accounts_kind_check;
alter table public.acc_cash_accounts add constraint acc_cash_accounts_kind_check check (kind in ('cash', 'bank', 'cheque_in', 'cheque_out', 'note_in', 'note_out'));
create or replace function public.acc_cash_fill() returns trigger language plpgsql security definer set search_path = public as $$
declare v_parent text := case new.kind when 'cash' then '100' when 'cheque_in' then '101' when 'cheque_out' then '103' when 'note_in' then '121' when 'note_out' then '321' else '102' end; i int := 1; v_code text;
begin
  if new.account_id is null then
    loop
      v_code := v_parent || '.' || lpad(i::text, 2, '0');
      exit when not exists (select 1 from acc_accounts where org_id = new.org_id and code = v_code);
      i := i + 1;
    end loop;
    insert into acc_accounts(org_id, code, name, party_mode) values (new.org_id, v_code, new.name, case when new.kind in ('cash', 'bank') then 'none' else 'optional' end) returning id into new.account_id;
  elsif not exists (select 1 from acc_accounts where id = new.account_id and org_id = new.org_id) then
    raise exception 'reference to another organisation';
  elsif not exists (select 1 from acc_accounts where id = new.account_id and left(code, 3) = any (case when new.kind in ('cash', 'bank') then array['100', '101', '102', '108'] else array[v_parent] end)) then
    raise exception 'A bank / cash account must be under 100, 101, 102 or 108';
  end if;
  if new.is_default then update acc_cash_accounts set is_default = false where org_id = new.org_id and is_default and id <> new.id; end if;
  return new;
end $$;

create table public.fin_cheques (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  side       text not null check (side in ('in', 'out')),                                            -- in = taken from a customer, out = given to a supplier
  kind       text not null default 'cheque' check (kind in ('cheque', 'note')),
  number     text not null check (btrim(number) <> '' and length(number) <= 60),
  bank       text check (length(bank) <= 120),
  drawer     text check (length(drawer) <= 200),                                                     -- in: who wrote it, when that is not the customer
  party_id   uuid references public.acc_parties(id),
  vendor_id  uuid references public.vendors(id),
  project_id uuid references public.projects(id),
  currency   text not null default 'TRY' check (currency ~ '^[A-Z]{3}$'),
  amount     numeric(18,2) not null check (amount > 0),
  entered_on date not null,                                                                          -- the day it changed hands
  due_on     date not null,                                                                          -- the date written on it
  same_place boolean not null default true,                                                          -- payable in the city where it was written: 10 days to present it, otherwise a month
  status     text not null check (status in ('portfolio', 'bank', 'endorsed', 'collected', 'bounced', 'returned', 'given', 'paid', 'cancelled')),
  cash_account_id uuid references public.acc_cash_accounts(id),                                      -- the bank account that pays it or takes the money
  endorsed_to uuid references public.vendors(id),
  note       text check (length(note) <= 500),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (due_on >= entered_on - 366 and due_on <= entered_on + 3660),
  check (case side when 'in' then party_id is not null and status in ('portfolio', 'bank', 'endorsed', 'collected', 'bounced', 'returned') else vendor_id is not null and status in ('given', 'paid', 'cancelled') end)
);
create unique index fin_cheques_number on public.fin_cheques(org_id, side, kind, upper(btrim(number)), upper(coalesce(btrim(bank), ''))) where status not in ('returned', 'cancelled');
create index fin_cheques_due on public.fin_cheques(org_id, due_on) where status in ('portfolio', 'bank', 'given');
create table public.fin_cheque_moves (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  cheque_id   uuid not null references public.fin_cheques(id) on delete cascade,
  on_date     date not null,
  from_status text,
  to_status   text not null,
  cash_account_id uuid references public.acc_cash_accounts(id),
  vendor_id   uuid references public.vendors(id),
  note        text check (length(note) <= 500),
  undone_at   timestamptz,
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default clock_timestamp()
);
-- Written only by the functions below: every step has its journal entry.
select public.core_setup_table(t, 'maliyet.cash.view', null) from unnest(array['fin_cheques', 'fin_cheque_moves']) t;
alter table public.fin_payments add column cheque_id uuid references public.fin_cheques(id);
alter table public.acc_receipts add column cheque_id uuid references public.fin_cheques(id);
create index fin_payments_cheque on public.fin_payments(cheque_id) where cheque_id is not null;
create index acc_receipts_cheque on public.acc_receipts(cheque_id) where cheque_id is not null;

-- A cheque account is no till: the tenant's money goes to a bank account or to the cash box.
create or replace function public.re_cash() returns table(id uuid, name text, currency text) language sql stable security definer set search_path = public as $$
  select c.id, c.name, c.currency from acc_cash_accounts c where c.org_id = current_org() and c.kind in ('bank', 'cash') and has_perm(current_org(), 'property.money.change') order by c.name $$;
create or replace function public.fin__cheque_account(p_org uuid, p_side text, p_kind text, p_currency text) returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid; k text := p_kind || '_' || p_side;
begin
  select id into v from acc_cash_accounts where org_id = p_org and kind = k and currency = p_currency order by created_at limit 1;
  if v is null and exists (select 1 from acc_accounts where org_id = p_org and code = case k when 'cheque_in' then '101' when 'cheque_out' then '103' when 'note_in' then '121' else '321' end) then
    insert into acc_cash_accounts(org_id, kind, name, currency) values (p_org, k, case k when 'cheque_in' then 'Alınan çekler' when 'cheque_out' then 'Verilen çekler' when 'note_in' then 'Alacak senetleri' else 'Borç senetleri' end || ' ' || p_currency, p_currency) returning id into v;
  end if;
  return v;
end $$;
create or replace function public.fin__cheque_right(p_key text default null) returns uuid language plpgsql stable security definer set search_path = public as $$
declare o uuid := current_org();
begin
  if not is_active() or core_is_external() or not has_perm(o, 'maliyet.cash.change') or (p_key is not null and not has_perm(o, p_key)) then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  return o;
end $$;
-- What a cheque pays: [{ kind: invoice|hakedis, id, amount }]. Returns what is left of it.
create or replace function public.fin__cheque_pays(c public.fin_cheques, p_pays jsonb, p_vendor uuid, p_on date, p_cash uuid) returns numeric language plpgsql security definer set search_path = public as $$
declare x record; rest numeric := c.amount; v uuid; cur text; txt text := case c.kind when 'note' then 'Senet ' else 'Çek ' end || c.number || ' · vade ' || to_char(c.due_on, 'DD.MM.YYYY');
begin
  for x in select e->>'kind' as kind, (e->>'id')::uuid as id, round((e->>'amount')::numeric, 2) as amount from jsonb_array_elements(coalesce(p_pays, '[]')) e where (e->>'amount')::numeric > 0 loop
    if not has_perm(c.org_id, case x.kind when 'hakedis' then 'maliyet.hakedis.decide' else 'maliyet.invoices.decide' end) then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
    if x.kind = 'hakedis' then select o.vendor_id, o.currency into v, cur from hakedis h join po o on o.id = h.po_id where h.id = x.id and h.org_id = c.org_id;
    else select i.vendor_id, i.currency into v, cur from invoices i where i.id = x.id and i.org_id = c.org_id; end if;
    if v is distinct from p_vendor then raise exception 'The invoice belongs to another supplier'; end if;
    if cur <> c.currency then raise exception 'The cheque and the invoice are in different currencies'; end if;
    if x.amount > rest + 0.005 then raise exception 'The chosen invoices add up to more than the cheque'; end if;
    insert into fin_payments(org_id, invoice_id, hakedis_id, paid_on, amount, note, cash_account_id, cheque_id) values (c.org_id, case when x.kind <> 'hakedis' then x.id end, case when x.kind = 'hakedis' then x.id end, p_on, x.amount, txt, p_cash, c.id);
    rest := rest - x.amount;
  end loop;
  return greatest(round(rest, 2), 0);
end $$;
-- The payments made with a cheque are taken back: what they paid is open again.
create or replace function public.fin__cheque_unpay(p_cheque uuid) returns void language plpgsql security definer set search_path = public as $$
declare x record;
begin
  for x in select id, invoice_id, hakedis_id from fin_payments where cheque_id = p_cheque loop
    delete from fin_payments where id = x.id;
    update invoices set status = 'approved', paid_date = null where id = x.invoice_id and status = 'paid';
    update hakedis set status = 'approved' where id = x.hakedis_id and status = 'paid';
  end loop;
end $$;

-- p: { kind, number, bank, drawer, party, project, currency, amount, on, due, same_place, note }; p_pays: [{ id, amount }] open sales invoices of the customer.
create or replace function public.fin_cheque_take(p jsonb, p_pays jsonb default '[]') returns uuid language plpgsql security definer set search_path = public as $$
declare org uuid := fin__cheque_right('acc.receipt.post'); c fin_cheques; x record; cash uuid; rest numeric; txt text;
begin
  if nullif(btrim(p->>'number'), '') is null or nullif(p->>'party', '') is null or nullif(p->>'due', '') is null or coalesce((p->>'amount')::numeric, 0) <= 0 then raise exception 'Enter the number, the customer, the amount and the due date.'; end if;
  insert into fin_cheques(org_id, side, kind, number, bank, drawer, party_id, project_id, currency, amount, entered_on, due_on, same_place, status, note)
    values (org, 'in', coalesce(nullif(p->>'kind', ''), 'cheque'), btrim(p->>'number'), nullif(btrim(p->>'bank'), ''), nullif(btrim(p->>'drawer'), ''), (p->>'party')::uuid, nullif(p->>'project', '')::uuid, coalesce(nullif(p->>'currency', ''), 'TRY'), round((p->>'amount')::numeric, 2),
      coalesce(nullif(p->>'on', '')::date, (now() at time zone 'Europe/Istanbul')::date), (p->>'due')::date, coalesce((p->>'same_place')::boolean, true), 'portfolio', nullif(btrim(p->>'note'), '')) returning * into c;
  cash := fin__cheque_account(org, 'in', c.kind, c.currency); rest := c.amount; txt := case c.kind when 'note' then 'Senet ' else 'Çek ' end || c.number || ' · vade ' || to_char(c.due_on, 'DD.MM.YYYY');
  if cash is null then raise exception 'Open the chart of accounts in Accounting first.'; end if;
  for x in select (e->>'id')::uuid as id, round((e->>'amount')::numeric, 2) as amount from jsonb_array_elements(coalesce(p_pays, '[]')) e where (e->>'amount')::numeric > 0 loop
    if x.amount > rest + 0.005 then raise exception 'The chosen invoices add up to more than the cheque'; end if;
    insert into acc_receipts(org_id, kind, party_id, sales_invoice_id, cash_account_id, received_on, amount, currency, note, cheque_id) values (org, 'invoice', c.party_id, x.id, cash, c.entered_on, x.amount, c.currency, txt, c.id);
    rest := rest - x.amount;
  end loop;
  if rest > 0.005 then insert into acc_receipts(org_id, kind, party_id, cash_account_id, received_on, amount, currency, note, cheque_id) values (org, 'on_account', c.party_id, cash, c.entered_on, round(rest, 2), c.currency, txt, c.id); end if;
  insert into fin_cheque_moves(org_id, cheque_id, on_date, to_status) values (org, c.id, c.entered_on, 'portfolio');
  return c.id;
end $$;
-- p: { kind, number, account (our bank account), vendor, project, currency, amount, on, due, same_place, note }; p_pays as above.
create or replace function public.fin_cheque_give(p jsonb, p_pays jsonb default '[]') returns uuid language plpgsql security definer set search_path = public as $$
declare org uuid := fin__cheque_right(); c fin_cheques; b acc_cash_accounts; cash uuid; rest numeric; mv uuid; r numeric;
begin
  if nullif(btrim(p->>'number'), '') is null or nullif(p->>'vendor', '') is null or nullif(p->>'due', '') is null or coalesce((p->>'amount')::numeric, 0) <= 0 then raise exception 'Enter the number, the supplier, the amount and the due date.'; end if;
  select * into b from acc_cash_accounts where id = nullif(p->>'account', '')::uuid and org_id = org and kind = 'bank';
  if b.id is null then raise exception 'Choose the bank account that will pay.'; end if;
  insert into fin_cheques(org_id, side, kind, number, bank, vendor_id, project_id, currency, amount, entered_on, due_on, same_place, status, cash_account_id, note)
    values (org, 'out', coalesce(nullif(p->>'kind', ''), 'cheque'), btrim(p->>'number'), coalesce(b.bank_name, b.name), (p->>'vendor')::uuid, nullif(p->>'project', '')::uuid, b.currency, round((p->>'amount')::numeric, 2),
      coalesce(nullif(p->>'on', '')::date, (now() at time zone 'Europe/Istanbul')::date), (p->>'due')::date, coalesce((p->>'same_place')::boolean, true), 'given', b.id, nullif(btrim(p->>'note'), '')) returning * into c;
  cash := fin__cheque_account(org, 'out', c.kind, c.currency);
  rest := fin__cheque_pays(c, p_pays, c.vendor_id, c.entered_on, cash);
  insert into fin_cheque_moves(org_id, cheque_id, on_date, to_status, vendor_id) values (org, c.id, c.entered_on, 'given', c.vendor_id) returning id into mv;
  if rest > 0.005 then
    if not has_perm(org, 'maliyet.invoices.decide') then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
    if cash is not null then
      r := acc_fx_rate(org, c.currency, c.entered_on);
      perform acc__auto(org, c.entered_on, 'Verilen ' || case c.kind when 'note' then 'senet ' else 'çek ' end || c.number || ' · hesaba mahsuben', 'fin_cheque_moves', mv, jsonb_build_array(
        jsonb_build_object('account', acc__rule(org, 'payable'), 'amount', round(rest * r, 2), 'party', acc__party_for_vendor(c.vendor_id), 'project', c.project_id, 'text', c.number, 'currency', c.currency, 'rate', r, 'fc', rest),
        jsonb_build_object('account', acc__cash_gl(org, cash), 'amount', -round(rest * r, 2), 'text', c.number, 'currency', c.currency, 'rate', r, 'fc', rest)));
    end if;
  end if;
  return c.id;
end $$;

-- The next step of a cheque. p: { on, account, vendor, pays, note }.
create or replace function public.fin_cheque_move(p_id uuid, p_to text, p jsonb default '{}') returns void language plpgsql security definer set search_path = public as $$
declare org uuid := fin__cheque_right(); c fin_cheques; d date := coalesce(nullif(p->>'on', '')::date, (now() at time zone 'Europe/Istanbul')::date); own uuid; b acc_cash_accounts; mv uuid; r0 numeric; r1 numeric; rest numeric; diff numeric; lines jsonb := '[]'; firm uuid; txt text; r record;
begin
  select * into c from fin_cheques where id = p_id and org_id = org for update;
  if c.id is null then raise exception 'Record not found'; end if;
  if not (case c.side when 'in' then (c.status, p_to) in (('portfolio', 'bank'), ('portfolio', 'collected'), ('bank', 'collected'), ('portfolio', 'endorsed'), ('portfolio', 'bounced'), ('bank', 'bounced'), ('endorsed', 'bounced'), ('portfolio', 'returned'), ('bank', 'returned'))
     else (c.status, p_to) in (('given', 'paid'), ('given', 'cancelled')) end) then raise exception 'This step does not follow the present state of the cheque.'; end if;
  if d < c.entered_on then raise exception 'The day is before the cheque was entered.'; end if;
  if d > (now() at time zone 'Europe/Istanbul')::date then raise exception 'This day has not come yet.'; end if;
  own := fin__cheque_account(org, c.side, c.kind, c.currency); txt := case c.kind when 'note' then 'Senet ' else 'Çek ' end || c.number;
  if p_to in ('bank', 'collected', 'paid') then
    select * into b from acc_cash_accounts where id = coalesce(nullif(p->>'account', '')::uuid, c.cash_account_id) and org_id = org and kind in ('bank', 'cash') and currency = c.currency;
    if b.id is null and p_to <> 'bank' then raise exception 'Choose the bank account in the currency of the cheque.'; end if;
  elsif p_to = 'endorsed' then
    firm := nullif(p->>'vendor', '')::uuid;
    if firm is null or not exists (select 1 from vendors v where v.id = firm and v.org_id = org) then raise exception 'Choose the supplier who takes the cheque.'; end if;
  elsif nullif(btrim(p->>'note'), '') is null then raise exception 'Write the reason.'; end if;
  insert into fin_cheque_moves(org_id, cheque_id, on_date, from_status, to_status, cash_account_id, vendor_id, note) values (org, c.id, d, c.status, p_to, b.id, firm, nullif(btrim(p->>'note'), '')) returning id into mv;
  r0 := acc_fx_rate(org, c.currency, c.entered_on); r1 := acc_fx_rate(org, c.currency, d); diff := round(c.amount * r1, 2) - round(c.amount * r0, 2);
  if p_to in ('collected', 'paid') and own is not null then
    lines := jsonb_build_array(jsonb_build_object('account', acc__cash_gl(org, b.id), 'amount', round(c.amount * r1, 2) * case c.side when 'in' then 1 else -1 end, 'text', txt, 'currency', c.currency, 'rate', r1, 'fc', c.amount),
      jsonb_build_object('account', acc__cash_gl(org, own), 'amount', round(c.amount * r0, 2) * case c.side when 'in' then -1 else 1 end, 'text', txt, 'currency', c.currency, 'rate', r0, 'fc', c.amount));
    diff := diff * case c.side when 'in' then -1 else 1 end;
  elsif p_to = 'endorsed' then
    rest := fin__cheque_pays(c, p->'pays', firm, d, own);
    if rest > 0.005 and not has_perm(org, 'maliyet.invoices.decide') then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
    if rest > 0.005 then lines := lines || jsonb_build_object('account', acc__rule(org, 'payable'), 'amount', round(rest * r1, 2), 'party', acc__party_for_vendor(firm), 'project', c.project_id, 'text', txt, 'currency', c.currency, 'rate', r1, 'fc', rest)
        || jsonb_build_object('account', acc__cash_gl(org, own), 'amount', -round(rest * r1, 2), 'text', txt, 'currency', c.currency, 'rate', r1, 'fc', rest); end if;
    if diff <> 0 then lines := lines || jsonb_build_object('account', acc__cash_gl(org, own), 'amount', diff, 'text', 'Kur farkı · ' || txt); end if;
    diff := -diff;
  elsif p_to in ('bounced', 'returned', 'cancelled') then
    if c.status in ('endorsed', 'given') then
      perform fin__cheque_unpay(c.id);
      for r in select id from fin_cheque_moves where cheque_id = c.id and undone_at is null and to_status in ('endorsed', 'given') loop perform acc__unpost('fin_cheque_moves', r.id, txt || ' geri alındı'); end loop;
    end if;
    update acc_receipts set status = 'cancelled', cancel_reason = txt || case p_to when 'bounced' then ' karşılıksız çıktı: ' else ' iade edildi: ' end || btrim(p->>'note') where cheque_id = c.id and status = 'posted';
    diff := 0;
  else diff := 0; end if;
  if diff <> 0 then lines := lines || jsonb_build_object('account', acc__rule(org, case when diff > 0 then 'fx_loss' else 'fx_gain' end), 'amount', diff, 'text', 'Kur farkı · ' || txt); end if;
  if jsonb_array_length(lines) > 0 then perform acc__auto(org, d, txt || case p_to when 'collected' then ' tahsil edildi' when 'paid' then ' ödendi' else ' ciro edildi' end, 'fin_cheque_moves', mv, lines); end if;
  update fin_cheques set status = p_to, cash_account_id = coalesce(b.id, cash_account_id), endorsed_to = coalesce(firm, endorsed_to) where id = c.id;
end $$;
-- Only the last step, and only one that took nothing back. A cheque entered by mistake is returned or cancelled instead, so that its history stays.
create or replace function public.fin_cheque_undo(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := fin__cheque_right(); c fin_cheques; m fin_cheque_moves;
begin
  select * into c from fin_cheques where id = p_id and org_id = org for update;
  select * into m from fin_cheque_moves where cheque_id = c.id and undone_at is null order by created_at desc, id limit 1;
  if m.id is null or m.from_status is null or m.to_status not in ('bank', 'collected', 'paid', 'endorsed') then raise exception 'This step cannot be undone. Enter the cheque again.'; end if;
  if m.to_status = 'endorsed' then perform fin__cheque_unpay(c.id); end if;
  perform acc__unpost('fin_cheque_moves', m.id, 'adım geri alındı');
  update fin_cheque_moves set undone_at = now() where id = m.id;
  update fin_cheques set status = m.from_status, endorsed_to = case when m.to_status = 'endorsed' then null else endorsed_to end where id = c.id;
end $$;
-- What is written on it can be corrected; the amount and the owner cannot, because they are in the books.
create or replace function public.fin_cheque_edit(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := fin__cheque_right(); begin
  update fin_cheques set number = coalesce(nullif(btrim(p->>'number'), ''), number), bank = coalesce(nullif(btrim(p->>'bank'), ''), bank), due_on = coalesce(nullif(p->>'due', '')::date, due_on), same_place = coalesce((p->>'same_place')::boolean, same_place), note = nullif(btrim(p->>'note'), '')
   where id = p_id and org_id = org and status in ('portfolio', 'bank', 'given');
  if not found then raise exception 'Record not found'; end if;
end $$;
-- With names, so that a person without the accounting books sees who it is. show_by: last day to present a cheque, or to protest a note.
create or replace function public.fin_cheque_list() returns table(id uuid, side text, kind text, number text, bank text, drawer text, party_id uuid, vendor_id uuid, who text, project_id uuid, currency text, amount numeric, entered_on date, due_on date, show_by date, status text, cash_account_id uuid, account text, endorsed_to text, note text, papers text[], same_place boolean)
language sql stable security definer set search_path = public as $$
  with o as materialized (select current_org() as id, has_perm(current_org(), 'maliyet.cash.view') and is_active() and not core_is_external() as ok)
  select c.id, c.side, c.kind, c.number, c.bank, c.drawer, c.party_id, c.vendor_id, coalesce(p.name, v.name), c.project_id, c.currency, c.amount, c.entered_on, c.due_on,
      case c.kind when 'note' then core_next_workday(c.org_id, core_next_workday(c.org_id, core_next_workday(c.org_id, c.due_on) + 1) + 1) else core_next_workday(c.org_id, case when c.same_place then c.due_on + 10 else (c.due_on + interval '1 month')::date end) end,
      c.status, c.cash_account_id, a.name, e.name, c.note,
      case c.side when 'in' then (select array_agg(coalesce(s.number, s.description) order by s.invoice_date) from acc_receipts r join acc_sales_invoices s on s.id = r.sales_invoice_id where r.cheque_id = c.id)
        else (select array_agg(coalesce(i.invoice_no, k.number || ' #' || h.period_no) order by f.created_at) from fin_payments f left join invoices i on i.id = f.invoice_id left join hakedis h on h.id = f.hakedis_id left join po k on k.id = h.po_id where f.cheque_id = c.id) end, c.same_place
    from o join fin_cheques c on o.ok and c.org_id = o.id left join acc_parties p on p.id = c.party_id left join vendors v on v.id = c.vendor_id left join vendors e on e.id = c.endorsed_to left join acc_cash_accounts a on a.id = c.cash_account_id
   order by c.due_on, c.number
$$;

-- ───────────── An approved payroll goes to the books by itself ─────────────
-- Only from the month the company chooses, so that months already booked by hand are not booked twice. The cost lands on the project where the person works.
alter table public.pr_settings
  add column books_from text check (books_from ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  add column pay_day int not null default 5 check (pay_day between 1 and 28);                         -- wages of a month are paid on this day of the next one
alter table public.pr_runs add column paid_on date, add column paid_from uuid references public.acc_cash_accounts(id), add column paid_journal uuid references public.acc_journals(id) on delete set null;
create index pr_runs_paid_from on public.pr_runs(paid_from) where paid_from is not null;
create index pr_runs_paid_journal on public.pr_runs(paid_journal) where paid_journal is not null;
insert into public.acc_posting_rules(org_id, rule_key, account_id, name_tr)
  select a.org_id, r.k, a.id, r.n from (values ('payroll_cost', '720', 'Bordro · işçilik gideri'), ('payroll_net', '335', 'Bordro · personele net borç'), ('payroll_tax', '360', 'Bordro · gelir ve damga vergisi'), ('payroll_sgk', '361', 'Bordro · SGK ve işsizlik'),
      ('payroll_cut', '196', 'Bordro · avans ve kesinti'), ('vat_carried', '190', 'KDV mahsubu · devreden KDV'), ('vat_payable', '360', 'KDV mahsubu · ödenecek KDV')) r(k, c, n)
  join public.acc_accounts a on a.code = r.c on conflict do nothing;
create or replace function public.acc__post_payroll(p_run uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare r pr_runs; f text; d date; lines jsonb; cost numeric; net numeric; tax numeric; sgk numeric; cut numeric; txt text;
begin
  select * into r from pr_runs where id = p_run;
  select s.books_from into f from pr_settings s where s.org_id = r.org_id;
  if r.status is distinct from 'approved' or f is null or r.period < f then return null; end if;
  txt := 'Bordro ' || to_char((r.period || '-01')::date, 'MM.YYYY'); d := ((r.period || '-01')::date + interval '1 month')::date - 1;
  if acc_period_closed(r.org_id, d) then d := (now() at time zone 'Europe/Istanbul')::date; end if;
  net := round(coalesce((r.totals->>'payout')::numeric, 0), 2); tax := round(coalesce((r.totals->>'income_tax')::numeric, 0) + coalesce((r.totals->>'stamp_tax')::numeric, 0), 2);
  sgk := round(coalesce((r.totals->>'sgk_employee')::numeric, 0) + coalesce((r.totals->>'sgk_employer')::numeric, 0) + coalesce((r.totals->>'unemp_employee')::numeric, 0) + coalesce((r.totals->>'unemp_employer')::numeric, 0), 2);
  select coalesce(jsonb_agg(jsonb_build_object('account', acc__rule_or(r.org_id, 'payroll_cost', '720'), 'project', x.project_id, 'amount', x.cost, 'text', txt)), '[]'), sum(x.cost) into lines, cost
    from (select e.project_id, round(sum(l.employer_cost), 2) as cost from pr_lines l join hr_employees e on e.id = l.employee_id where l.run_id = r.id group by 1) x;
  if cost is null then return null; end if;
  cut := cost - net - tax - sgk;
  lines := lines || jsonb_build_array(jsonb_build_object('account', acc__rule_or(r.org_id, 'payroll_net', '335'), 'amount', -net, 'text', txt || ' · net'), jsonb_build_object('account', acc__rule_or(r.org_id, 'payroll_tax', '360'), 'amount', -tax, 'text', txt || ' · gelir ve damga vergisi'),
    jsonb_build_object('account', acc__rule_or(r.org_id, 'payroll_sgk', '361'), 'amount', -sgk, 'text', txt || ' · SGK ve işsizlik'), jsonb_build_object('account', acc__rule_or(r.org_id, 'payroll_cut', '196'), 'amount', -cut, 'text', txt || ' · avans ve kesinti'));
  return acc__auto(r.org_id, d, txt || ' tahakkuku', 'pr_runs', r.id, lines);
end $$;
create or replace function public.pr_run_books() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'approved' and old.status <> 'approved' then perform acc__post_payroll(new.id); end if;
  return null;
end $$;
create trigger zz_books after update of status on public.pr_runs for each row execute function public.pr_run_books();
do $do$ declare d text := pg_get_functiondef('public.pr_run_guard()'::regprocedure); a text := $q$if old.status = 'approved' then raise exception$q$; begin
  if position(a in d) = 0 then raise exception 'patch: pr_run_guard'; end if;
  -- the only thing that still happens to an approved payroll is that it is paid
  execute replace(d, a, $q$if old.status = 'approved' and (to_jsonb(new) - array['paid_on', 'paid_from', 'paid_journal']) = (to_jsonb(old) - array['paid_on', 'paid_from', 'paid_journal'])
     and (auth.uid() is null or pg_trigger_depth() > 1 or coalesce(current_setting('ime.pay', true), '') = old.id::text) then return new; end if;
  if old.status = 'approved' then raise exception$q$);
end $do$;
-- p_on empty: the payment is taken back.
create or replace function public.pr_run_pay(p_run uuid, p_on date, p_account uuid default null) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := current_org(); r pr_runs; net numeric; txt text; j uuid;
begin
  if core_is_external() or not is_active() or not (has_perm(org, 'payroll.runs.approve') or has_perm(org, 'maliyet.cash.change')) then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  select * into r from pr_runs where id = p_run and org_id = org for update;
  if r.id is null then raise exception 'Record not found'; end if;
  if r.status <> 'approved' then raise exception 'Only an approved payroll is paid.'; end if;
  if p_on > (now() at time zone 'Europe/Istanbul')::date then raise exception 'This day has not come yet.'; end if;
  perform set_config('ime.pay', r.id::text, true);
  if r.paid_journal is not null then perform acc__reverse(r.paid_journal, r.paid_on, 'bordro ödemesi geri alındı'); end if;
  net := round((r.totals->>'payout')::numeric, 2); txt := 'Bordro ' || to_char((r.period || '-01')::date, 'MM.YYYY') || ' ödemesi';
  -- the payment is booked only when the payroll itself is in the books
  if p_on is not null and exists (select 1 from acc_journals x where x.source_table = 'pr_runs' and x.source_id = r.id and x.kind = 'auto' and x.reversed_by is null) then
    j := acc__auto(org, p_on, txt, 'pr_payments', gen_random_uuid(), jsonb_build_array(jsonb_build_object('account', acc__rule_or(org, 'payroll_net', '335'), 'amount', net, 'text', txt), jsonb_build_object('account', acc__cash_gl(org, p_account), 'amount', -net, 'text', txt)));
  end if;
  update pr_runs set paid_on = p_on, paid_from = case when p_on is not null then p_account end, paid_journal = j where id = r.id;
  perform set_config('ime.pay', '', true);
end $$;

-- ───────────── Tax calendar ─────────────
-- The dates are set by law and change, so each company keeps its own list and can correct it on the screen. Amounts come from the books and from payroll; the accountant writes the declared one.
create table public.acc_tax_rules (
  id        uuid primary key default gen_random_uuid(),
  org_id    uuid not null default public.current_org() references public.organizations(id),
  code      text,                                                                                   -- of the standard list, empty for an own line
  name      text not null check (btrim(name) <> '' and length(name) <= 160),
  name_en   text check (length(name_en) <= 160),
  freq      text not null check (freq in ('month', 'quarter', 'year')),
  after     int not null default 1 check (after between 0 and 12),                                  -- how many months after the end of the period
  due_month int check (due_month between 1 and 12),                                                 -- yearly: the month it is due
  day       int not null default 0 check (day between 0 and 31),                                    -- 0 = the last day of the month
  prior     boolean not null default false,                                                         -- yearly: it is for the year before
  source    text not null default 'manual' check (source in ('vat', 'payroll_tax', 'sgk', 'manual')),
  pays      boolean not null default true,                                                          -- false: something to send, nothing to pay
  account   text not null default '360' check (account ~ '^[0-9]{3}(\.[0-9A-Za-z]+)*$'),            -- the account the payment closes
  since     date not null default (now() at time zone 'Europe/Istanbul')::date,                     -- nothing that fell due before this day is asked for
  active    boolean not null default true,
  sort      int not null default 100,
  created_at timestamptz not null default now(),
  unique (org_id, code),
  check ((freq = 'year') = (due_month is not null))
);
create table public.acc_tax_items (
  id        uuid primary key default gen_random_uuid(),
  org_id    uuid not null default public.current_org() references public.organizations(id),
  rule_id   uuid not null references public.acc_tax_rules(id),
  period    text not null check (length(period) between 4 and 10),                                   -- 2026-11, 2026-Q3 or 2026
  amount    numeric(18,2) check (amount >= 0),
  due_on    date,                                                                                    -- only when the tax office moved the day
  filed_on  date,
  paid_on   date,
  cash_account_id uuid references public.acc_cash_accounts(id),
  note      text check (length(note) <= 500),
  filed_journal uuid references public.acc_journals(id) on delete set null,
  paid_journal  uuid references public.acc_journals(id) on delete set null,
  updated_by uuid,
  updated_at timestamptz,
  unique (rule_id, period)
);
create or replace function public.acc_tax_seen() returns boolean language sql stable security definer set search_path = public as $$
  select is_active() and not core_is_external() and (has_perm(current_org(), 'acc.books.view') or has_perm(current_org(), 'acc.taxes.manage') or has_perm(current_org(), 'maliyet.cash.view'))
$$;
select public.core_setup_table('acc_tax_rules', '(select public.acc_tax_seen())', 'acc.taxes.manage'), public.core_setup_table('acc_tax_items', '(select public.acc_tax_seen())', null);

create or replace function public.acc_tax_due(p_from date, p_to date) returns table(rule_id uuid, code text, name text, name_en text, freq text, period text, ends date, due_on date, moved boolean, source text, pays boolean, amount numeric, guess boolean, filed_on date, paid_on date, cash_account_id uuid, note text, booked boolean)
language sql stable security definer set search_path = public as $$
  with o as materialized (select current_org() as id, (now() at time zone 'Europe/Istanbul')::date as today where acc_tax_seen()),
    r as (select t.* from o join acc_tax_rules t on t.org_id = o.id and t.active),
    p as (
      select r.id, to_char(m, 'YYYY-MM') as period, (m + interval '1 month')::date - 1 as ends, (m + make_interval(months => r.after))::date as mon from r cross join generate_series(date_trunc('month', p_from) - make_interval(months => r.after), date_trunc('month', p_to), interval '1 month') m where r.freq = 'month'
      union all select r.id, to_char(m, 'YYYY') || '-Q' || to_char(m, 'Q'), (m + interval '3 months')::date - 1, (m + make_interval(months => 2 + r.after))::date from r cross join generate_series(date_trunc('quarter', p_from) - interval '15 months', date_trunc('quarter', p_to), interval '3 months') m where r.freq = 'quarter'
      union all select r.id, (y - r.prior::int)::text, make_date(y - r.prior::int, 12, 31), make_date(y, r.due_month, 1) from r cross join generate_series(extract(year from p_from)::int, extract(year from p_to)::int) y where r.freq = 'year'),
    d as (select p.id, p.period, p.ends, core_next_workday(o.id, case when r.day = 0 then (p.mon + interval '1 month')::date - 1 else least(p.mon + r.day - 1, (p.mon + interval '1 month')::date - 1) end) as law from o cross join p join r on r.id = p.id),
    -- VAT of a month from the books, before its own closing entry
    v as materialized (select to_char(j.entry_date, 'YYYY-MM') as period, sum(l.credit - l.debit) as net from o join acc_journals j on j.org_id = o.id and j.status = 'posted' and j.source_table is distinct from 'acc_tax_items' and j.entry_date >= date_trunc('month', least(p_from, o.today)) - interval '6 months'
        join acc_journal_lines l on l.journal_id = j.id join acc_accounts a on a.id = l.account_id and left(a.code, 3) in ('191', '391') where exists (select 1 from r where r.source = 'vat') group by 1),
    c as materialized (select coalesce(sum(l.debit - l.credit), 0) as carried from o join acc_accounts a on a.org_id = o.id and left(a.code, 3) = '190' join acc_journal_lines l on l.account_id = a.id join acc_journals j on j.id = l.journal_id and j.status = 'posted'),
    w as materialized (select x.period, coalesce((x.totals->>'income_tax')::numeric, 0) + coalesce((x.totals->>'stamp_tax')::numeric, 0) as tax,
          coalesce((x.totals->>'sgk_employee')::numeric, 0) + coalesce((x.totals->>'sgk_employer')::numeric, 0) + coalesce((x.totals->>'unemp_employee')::numeric, 0) + coalesce((x.totals->>'unemp_employer')::numeric, 0) as sgk from o join pr_runs x on x.org_id = o.id and x.totals ? 'payout'),
    f as (select d.*, i.id as item, i.amount as typed, i.due_on as own, i.filed_on, i.paid_on, i.cash_account_id, i.note, i.filed_journal is not null or i.paid_journal is not null as booked from d left join acc_tax_items i on i.rule_id = d.id and i.period = d.period),
    -- a month that is not over yet, or has no payroll, is expected to be like the ones before
    g as (select f.*, r.source, case r.source
          when 'vat' then case when f.ends < o.today then greatest(coalesce((select v.net from v where v.period = f.period), 0) - c.carried, 0)
            else (select round(avg(greatest(coalesce(z.amount, q.net), 0)), 2) from generate_series(1, 3) n cross join lateral (select to_char(date_trunc('month', o.today) - make_interval(months => n), 'YYYY-MM') as period) k left join v q on q.period = k.period left join acc_tax_items z on z.rule_id = f.id and z.period = k.period) end
          when 'payroll_tax' then coalesce((select w.tax from w where w.period = f.period), (select w.tax from w where w.period < f.period order by w.period desc limit 1))
          when 'sgk' then coalesce((select w.sgk from w where w.period = f.period), (select w.sgk from w where w.period < f.period order by w.period desc limit 1)) end as found
        from f join r on r.id = f.id cross join o cross join c)
  select r.id, r.code, r.name, r.name_en, r.freq, g.period, g.ends, coalesce(g.own, g.law), g.own is not null, r.source, r.pays, coalesce(g.typed, round(g.found, 2)), g.typed is null, g.filed_on, g.paid_on, g.cash_account_id, g.note, coalesce(g.booked, false)
    from g join r on r.id = g.id where coalesce(g.own, g.law) between p_from and p_to and (coalesce(g.own, g.law) >= r.since or g.item is not null) order by 8, r.sort, r.name
$$;

-- p: { amount, filed, paid, account, due, note, book }. Everything is written again as given; an empty day takes that step back. book = false leaves the books alone.
create or replace function public.acc_tax_save(p_rule uuid, p_period text, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := current_org(); r acc_tax_rules; i acc_tax_items; n acc_tax_items; a date; z date; today date := (now() at time zone 'Europe/Istanbul')::date; lines jsonb; net numeric; carried numeric; book boolean := coalesce((p->>'book')::boolean, true); txt text;
begin
  if core_is_external() or not is_active() or not has_perm(org, 'acc.taxes.manage') then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  select * into r from acc_tax_rules where id = p_rule and org_id = org;
  if r.id is null then raise exception 'Record not found'; end if;
  insert into acc_tax_items(org_id, rule_id, period) values (org, r.id, p_period) on conflict (rule_id, period) do nothing;
  select * into i from acc_tax_items where rule_id = r.id and period = p_period for update;
  n := i; n.amount := nullif(p->>'amount', '')::numeric; n.filed_on := nullif(p->>'filed', '')::date; n.paid_on := nullif(p->>'paid', '')::date; n.cash_account_id := nullif(p->>'account', '')::uuid; n.due_on := nullif(p->>'due', '')::date; n.note := nullif(btrim(p->>'note'), '');
  if greatest(n.filed_on, n.paid_on) > today then raise exception 'This day has not come yet.'; end if;
  if n.paid_on is not null and r.pays and n.amount is null then raise exception 'Write the amount that was paid.'; end if;
  if r.freq = 'month' then a := (p_period || '-01')::date; z := (a + interval '1 month')::date - 1; else z := today; end if;
  txt := r.name || ' ' || p_period;
  -- filed: VAT of the month is closed, 391 against 191, and the difference becomes the debt or is carried forward
  if i.filed_journal is not null and (n.filed_on is null or not book) then perform acc__reverse(i.filed_journal, (select entry_date from acc_journals where id = i.filed_journal), txt || ' geri alındı'); n.filed_journal := null; end if;
  if book and r.source = 'vat' and n.filed_on is not null and n.filed_journal is null and z < today and not acc_period_closed(org, z) then
    select jsonb_agg(jsonb_build_object('account', x.id, 'amount', x.net, 'text', txt)), sum(x.net) into lines, net from (select c.id, sum(l.credit - l.debit) as net from acc_accounts c join acc_journal_lines l on l.account_id = c.id join acc_journals j on j.id = l.journal_id and j.status = 'posted' and j.entry_date between a and z
        where c.org_id = org and left(c.code, 3) in ('191', '391') group by c.id having sum(l.credit - l.debit) <> 0) x;
    if lines is not null then
      select coalesce(sum(l.debit - l.credit), 0) into carried from acc_accounts c join acc_journal_lines l on l.account_id = c.id join acc_journals j on j.id = l.journal_id and j.status = 'posted' and j.entry_date <= z where c.org_id = org and left(c.code, 3) = '190';
      net := net - carried;                                                                          -- what is left to pay; below zero it is carried to the next month
      lines := lines || jsonb_build_array(jsonb_build_object('account', acc__rule_or(org, 'vat_carried', '190'), 'amount', greatest(-net, 0) - carried, 'text', txt || ' · devreden'), jsonb_build_object('account', acc__rule_or(org, 'vat_payable', '360'), 'amount', -greatest(net, 0), 'text', txt || ' · ödenecek'));
      n.filed_journal := acc__auto(org, z, txt || ' mahsubu', 'acc_tax_items', gen_random_uuid(), lines);
      n.amount := coalesce(n.amount, greatest(net, 0));
    end if;
  end if;
  -- paid: the debt is closed from the bank
  if i.paid_journal is not null and (n.paid_on is null or not book or (n.paid_on, n.amount, n.cash_account_id) is distinct from (i.paid_on, i.amount, i.cash_account_id)) then
    perform acc__reverse(i.paid_journal, (select entry_date from acc_journals where id = i.paid_journal), txt || ' ödemesi geri alındı'); n.paid_journal := null; end if;
  if book and r.pays and n.paid_on is not null and n.paid_journal is null and n.amount > 0 then
    n.paid_journal := acc__auto(org, n.paid_on, txt || ' ödemesi', 'acc_tax_items', gen_random_uuid(), jsonb_build_array(jsonb_build_object('account', acc__rule_or(org, 'tax_' || r.account, r.account), 'amount', n.amount, 'text', txt), jsonb_build_object('account', acc__cash_gl(org, n.cash_account_id), 'amount', -n.amount, 'text', txt)));
  end if;
  update acc_tax_items x set amount = n.amount, due_on = n.due_on, filed_on = n.filed_on, paid_on = n.paid_on, cash_account_id = n.cash_account_id, note = n.note, filed_journal = n.filed_journal, paid_journal = n.paid_journal, updated_by = auth.uid(), updated_at = now() where x.id = i.id;
end $$;

-- ───────────── Weekly cash ─────────────
create table public.fin_cash_floors (
  org_id   uuid not null default public.current_org() references public.organizations(id),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  amount   numeric(18,2) not null check (amount >= 0),                                               -- the least the company wants to keep
  primary key (org_id, currency)
);
create table public.fin_cash_counts (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  cash_account_id uuid not null references public.acc_cash_accounts(id),
  on_date    date not null default (now() at time zone 'Europe/Istanbul')::date,
  amount     numeric(18,2) not null,                                                                 -- the balance the bank shows at the end of that day
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (cash_account_id, on_date)
);
create table public.fin_cash_lines (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  name       text not null check (btrim(name) <> '' and length(name) <= 200),
  project_id uuid references public.projects(id),
  currency   text not null default 'TRY' check (currency ~ '^[A-Z]{3}$'),
  amount     numeric(18,2) not null check (amount <> 0),                                             -- above zero comes in, below goes out
  first_on   date not null,
  every      text not null default 'once' check (every in ('once', 'week', 'month', 'quarter')),
  until      date,
  sure       text not null default 'known' check (sure in ('known', 'likely', 'estimate')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (until is null or until >= first_on)
);
-- Another day, or a hold, for one line of the forecast. The record itself (invoice, tax, order) is not touched.
create table public.fin_cash_dates (
  org_id     uuid not null default public.current_org() references public.organizations(id),
  item       text not null check (length(item) between 3 and 120),
  plan_on    date,
  hold       boolean not null default false,
  note       text check (length(note) <= 300),
  updated_by uuid,
  updated_at timestamptz,
  primary key (org_id, item),
  check (plan_on is not null or hold)
);
select public.core_setup_table(t, 'maliyet.cash.view', 'maliyet.cash.change') from unnest(array['fin_cash_floors', 'fin_cash_counts', 'fin_cash_lines', 'fin_cash_dates']) t;

-- What each billing to a client leaves to be paid, by the same arithmetic as its invoice.
create or replace function public.fin__billing_net(p_org uuid) returns table(billing_id uuid, contract_id uuid, project_id uuid, period_no int, period_end date, status text, currency text, net numeric)
language sql stable security definer set search_path = public as $$
  with t as (select b.id, coalesce(sum(s.amount * l.cum_pct / 100), 0) as cum from fin_client_billings b left join fin_client_billing_lines l on l.billing_id = b.id left join fin_prime_sov s on s.id = l.sov_id where b.org_id = p_org group by b.id),
    x as (select b.*, k.project_id, k.currency, k.withholding_enabled, k.withholding_pct, k.vat_wh_enabled, k.vat_wh_num, k.vat_wh_den, t.cum - coalesce(lag(t.cum) over (partition by b.contract_id order by b.period_no), 0) + coalesce(b.escalation_amount, 0) as base
      from fin_client_billings b join t on t.id = b.id join fin_prime_contracts k on k.id = b.contract_id)
  select x.id, x.contract_id, x.project_id, x.period_no, x.period_end, x.status, x.currency, round(coalesce(x.certified_amount, x.base + v.vat - case when x.vat_wh_enabled and x.vat_wh_den > 0 then v.vat * x.vat_wh_num / x.vat_wh_den else 0 end - x.base * x.retention_pct / 100
      - case when x.withholding_enabled then x.base * x.withholding_pct / 100 else 0 end - x.advance_recovery - x.other_deductions), 2)
    from x cross join lateral (select (x.base - x.advance_recovery) * x.vat_pct / 100 as vat) v
$$;

-- Every sum that is expected to come in or go out up to a day. usual_on: when this client really pays, by its last payments; plan_on: the day used in the weeks.
create or replace function public.fin_cash_items(p_to date) returns table(item text, kind text, project_id uuid, who text, ref text, currency text, amount numeric, due_on date, usual_on date, plan_on date, moved boolean, held boolean, sure text, note text, href text)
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
      select 'invoice:' || i.id as item, 'suppliers' as kind, i.project_id, v.name as who, i.invoice_no as ref, i.currency, -(i.net_amount + i.vat_amount - coalesce(f.paid, 0)) as amount, coalesce(i.due_date, i.invoice_date + 30) as due_on, coalesce(i.due_date, i.invoice_date + 30) as usual_on, case when i.status = 'approved' then 'known' else 'likely' end as sure, '/app/cost/invoices/' || i.id as href
        from o join invoices i on i.org_id = o.id and i.status in ('received', 'matched', 'approved') left join vendors v on v.id = i.vendor_id left join lateral (select sum(y.amount) as paid from fin_payments y where y.invoice_id = i.id) f on true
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
-- Where the weeks start: the balance the bank showed last, with what the books recorded after it; without one, the books. usual: what suppliers and subcontractors were paid in an average week.
create or replace function public.fin_cash_base() returns jsonb language sql stable security definer set search_path = public as $$
  with o as materialized (select current_org() as id, (now() at time zone 'Europe/Istanbul')::date as d where has_perm(current_org(), 'maliyet.cash.view') and is_active() and not core_is_external()),
    a as (select c.id, c.name, c.kind, c.currency, n.on_date, n.amount as counted, coalesce(sum(l.v), 0) as books, coalesce(sum(l.v) filter (where l.day > n.on_date), 0) as since
      from o join acc_cash_accounts c on c.org_id = o.id and c.is_active and c.kind in ('bank', 'cash') left join lateral (select y.on_date, y.amount from fin_cash_counts y where y.cash_account_id = c.id and y.on_date <= o.d order by y.on_date desc limit 1) n on true
        left join lateral (select j.entry_date as day, case when c.currency = 'TRY' then y.debit - y.credit when y.currency = c.currency then sign(y.debit - y.credit) * y.amount_fc else 0 end as v from acc_journal_lines y join acc_journals j on j.id = y.journal_id and j.status = 'posted' and j.entry_date <= o.d where y.account_id = c.account_id) l on true
      group by 1, 2, 3, 4, 5, 6),
    u as (select coalesce(i.currency, k.currency) as currency, round(sum(f.amount) / 13, 2) as amount from o join fin_payments f on f.org_id = o.id and f.paid_on > o.d - 91 and f.paid_on <= o.d left join invoices i on i.id = f.invoice_id left join hakedis h on h.id = f.hakedis_id left join po k on k.id = h.po_id group by 1)
  select jsonb_build_object('today', o.d,
    'accounts', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'kind', a.kind, 'currency', a.currency, 'books', round(a.books, 2), 'counted', a.counted, 'on', a.on_date, 'since', round(a.since, 2), 'opening', round(coalesce(a.counted + a.since, a.books), 2)) order by a.currency, a.name) from a), '[]'),
    'floors', coalesce((select jsonb_object_agg(f.currency, f.amount) from fin_cash_floors f where f.org_id = o.id), '{}'), 'usual', coalesce((select jsonb_object_agg(u.currency, u.amount) from u), '{}')) from o
$$;
-- p_on and p_hold empty: back to its own day.
create or replace function public.fin_cash_move(p_item text, p_on date, p_hold boolean default false, p_note text default null) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := fin__cheque_right();
begin
  if p_on is null and not coalesce(p_hold, false) then delete from fin_cash_dates where org_id = org and item = p_item; return; end if;
  if p_on < (now() at time zone 'Europe/Istanbul')::date then raise exception 'Choose today or a later day.'; end if;
  insert into fin_cash_dates(org_id, item, plan_on, hold, note) values (org, p_item, p_on, coalesce(p_hold, false), nullif(btrim(p_note), ''))
    on conflict (org_id, item) do update set plan_on = excluded.plan_on, hold = excluded.hold, note = excluded.note;
end $$;

-- ───────────── Changes that are not billed ─────────────
-- billing: the client agreed, the amount is not (fully) in a progress payment yet. agree: we already owe a subcontractor for it, the client has not agreed.
create or replace function public.fin_unbilled() returns table(kind text, id uuid, event_id uuid, project_id uuid, contract_id uuid, number text, title text, who text, currency text, amount numeric, done numeric, since date, state text)
language sql stable security invoker set search_path = public as $$
  with last as (select distinct on (b.contract_id) b.contract_id, b.id from fin_client_billings b where b.status not in ('draft', 'rejected') order by b.contract_id, b.period_no desc),
    a as (select c.id, c.event_id, c.project_id, c.contract_id, c.number, c.title, c.approved_at::date as since, k.client_name, k.currency, count(s.id) as lines, coalesce(sum(s.amount), 0) as planned, coalesce((select sum(l.revenue_amount) from fin_prime_co_lines l where l.co_id = c.id), 0) as agreed,
          coalesce(sum(s.amount * (select l.cum_pct from last t join fin_client_billing_lines l on l.billing_id = t.id where t.contract_id = c.contract_id and l.sov_id = s.id) / 100), 0) as done
        from fin_prime_cos c join fin_prime_contracts k on k.id = c.contract_id left join fin_prime_sov s on s.co_id = c.id where c.status = 'approved' group by c.id, k.id),
    e as (select v.id, v.project_id, v.number, v.title, k.id as contract_id, k.client_name, k.currency, p.status as asked, p.submitted_at::date as asked_on, m.first, m.amount
        from fin_change_events v join lateral (select x.* from fin_prime_contracts x where x.project_id = v.project_id and x.status <> 'draft' order by x.created_at limit 1) k on true
          join lateral (select min(y.approved_at)::date as first, sum(l.amount * rp_fx(o.currency, y.approved_at::date) / nullif(rp_fx(k.currency, y.approved_at::date), 0)) as amount from fin_commitment_cos y join fin_commitment_co_lines l on l.co_id = y.id join po o on o.id = y.po_id where y.event_id = v.id and y.status = 'approved') m on m.amount > 0
          left join lateral (select x.status, x.submitted_at from fin_prime_cos x where x.event_id = v.id order by array_position(array['approved', 'submitted', 'draft', 'rejected'], x.status), x.created_at desc limit 1) p on true
       where v.scope <> 'in' and p.status is distinct from 'approved')
  select 'billing', a.id, a.event_id, a.project_id, a.contract_id, a.number, a.title, a.client_name, a.currency, round(greatest(a.planned, a.agreed), 2), round(a.done, 2), a.since, case when a.lines = 0 then 'no_line' when a.done < 0.005 then 'not_billed' else 'partly' end
    from a where greatest(a.planned, a.agreed) > 0 and greatest(a.planned, a.agreed) - a.done > greatest(a.planned, a.agreed) * 0.001
  union all select 'agree', e.id, e.id, e.project_id, e.contract_id, e.number, e.title, e.client_name, e.currency, round(e.amount, 2), 0, coalesce(e.asked_on, e.first), coalesce(e.asked, 'none') from e
$$;

-- ───────────── Desk for incoming invoices ─────────────
-- An e-invoice that arrived is compared with the order and with what came to site, while there are still days to object. Accepting it opens the invoice record, so nobody types it again.
alter table public.edoc_inbox
  add column vendor_id uuid references public.vendors(id),
  add column po_id uuid references public.po(id),
  add column invoice_id uuid references public.invoices(id) on delete set null,
  add column order_ref text check (length(order_ref) <= 120),                                        -- our order number, as the supplier wrote it
  add column net_amount numeric(18,2),
  add column vat_amount numeric(18,2),
  add column by_letter boolean not null default false;                                               -- objected to outside the e-invoice system (notary, registered e-mail)
create index edoc_inbox_vendor on public.edoc_inbox(vendor_id) where vendor_id is not null;
create index edoc_inbox_po on public.edoc_inbox(po_id) where po_id is not null;
create index edoc_inbox_invoice on public.edoc_inbox(invoice_id) where invoice_id is not null;
create or replace function public.edoc_desk() returns table(id uuid, number text, scenario text, sender_vkn text, sender_name text, issue_date date, received_on date, object_by date, currency text, payable numeric, net numeric, vat numeric, order_ref text, status text, answer_note text, by_letter boolean, answered_on date, invoice_id uuid,
    vendor_id uuid, vendor text, po_id uuid, twin uuid, twin_no text, orders jsonb, open boolean, has_xml boolean)
language sql stable security definer set search_path = public as $$
  with o as materialized (select current_org() as id, fin_object_days(current_org()) as days, (now() at time zone 'Europe/Istanbul')::date as d where has_perm(current_org(), 'edoc.documents.view') and is_active() and not core_is_external()),
    i as materialized (select x.*, (x.received_at at time zone 'Europe/Istanbul')::date as came, coalesce(x.vendor_id, (select v.id from vendors v where v.org_id = o.id and regexp_replace(v.tax_no, '\s', '', 'g') = x.sender_vkn order by v.created_at limit 1)) as firm,
        coalesce(x.net_amount, round(x.payable_amount / 1.2, 2)) as net0, x.invoice_id is null and (x.status = 'received' or x.status = 'accepted' and x.received_at > now() - interval '120 days') as todo
      from o join edoc_inbox x on x.org_id = o.id and x.kind = 'efatura' where x.received_at > now() - interval '120 days' or x.status = 'received'),
    k as (select i.id, p.id as po, p.number, p.title, p.project_id, upper(btrim(p.number)) = upper(btrim(i.order_ref)) as named, i.net0,
        coalesce((select sum(m.qty * n.unit_price) from inventory_items n join stock_moves m on m.inventory_item_id = n.id join stock_docs s on s.id = m.doc_id and s.doc_type in ('receipt', 'project_in', 'vendor_return') and stock_doc_final(s.doc_type, s.status) where n.po_id = p.id), 0) as got,
        coalesce((select sum(v.net_amount) from invoices v where v.po_id = p.id and v.status <> 'cancelled'), 0) as billed
      from i join po p on p.org_id = i.org_id and p.vendor_id = i.firm and p.status in ('approved', 'closed') and p.currency = i.currency and p.po_type is distinct from 'SC' where i.todo),
    r as (select k.*, row_number() over (partition by k.id order by coalesce(k.named, false) desc, abs(k.got - k.billed - k.net0), k.number) as n from k where coalesce(k.named, false) or k.got - k.billed > 0.5)
  select i.id, i.number, i.scenario, i.sender_vkn, i.sender_name, i.issue_date, i.came, i.came + o.days, i.currency, i.payable_amount, i.net_amount, i.vat_amount, i.order_ref, i.status, i.answer_note, i.by_letter, (i.answered_at at time zone 'Europe/Istanbul')::date, i.invoice_id, i.firm, v.name, i.po_id, t.id, t.invoice_no,
      coalesce((select jsonb_agg(jsonb_build_object('id', r.po, 'number', r.number, 'title', r.title, 'project', r.project_id, 'named', coalesce(r.named, false), 'received', round(r.got, 2), 'invoiced', round(r.billed, 2)) order by r.n) from r where r.id = i.id and r.n <= 5), '[]'), i.todo, i.xml is not null
    from o cross join i left join vendors v on v.id = i.firm
      left join lateral (select x.id, x.invoice_no from invoices x where x.org_id = o.id and x.vendor_id = i.firm and x.id is distinct from i.invoice_id and x.status <> 'cancelled' and upper(regexp_replace(x.invoice_no, '\s', '', 'g')) = upper(regexp_replace(i.number, '\s', '', 'g')) limit 1) t on i.todo
   order by i.todo desc, i.came, i.number
$$;
-- Without a connection to a provider: the file saved from the tax office portal is read by the application and put on the desk. Empty answer: it was there already.
create or replace function public.edoc_add(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare org uuid := current_org(); v uuid;
begin
  if core_is_external() or not is_active() or not has_perm(org, 'edoc.inbox.answer') then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  if coalesce(p->>'ettn', '') !~* '^[0-9a-f-]{36}$' or nullif(btrim(p->>'number'), '') is null or nullif(btrim(p->>'vkn'), '') is null or nullif(p->>'issue', '') is null then raise exception 'This file is not an e-invoice.'; end if;
  if nullif(p->>'to', '') is not null and exists (select 1 from edoc_settings s where s.org_id = org and nullif(btrim(s.sender_vkn), '') <> p->>'to') then raise exception 'This invoice is written to another company.'; end if;
  insert into edoc_inbox(org_id, kind, scenario, ettn, number, sender_vkn, sender_name, issue_date, currency, payable_amount, net_amount, vat_amount, order_ref, xml, received_at)
    values (org, case p->>'kind' when 'eirsaliye' then 'eirsaliye' else 'efatura' end, case p->>'scenario' when 'TICARI' then 'TICARI' else 'TEMEL' end, (p->>'ettn')::uuid, btrim(p->>'number'), btrim(p->>'vkn'), left(coalesce(nullif(btrim(p->>'name'), ''), p->>'vkn'), 200),
      (p->>'issue')::date, coalesce(nullif(p->>'currency', ''), 'TRY'), nullif(p->>'payable', '')::numeric, nullif(p->>'net', '')::numeric, nullif(p->>'vat', '')::numeric, left(nullif(btrim(p->>'order_ref'), ''), 120), p->>'xml',
      least(greatest(coalesce(nullif(p->>'received', '')::date, (p->>'issue')::date), (p->>'issue')::date), (now() at time zone 'Europe/Istanbul')::date) + time '09:00' at time zone 'Europe/Istanbul')
    on conflict (org_id, ettn) do nothing returning id into v;
  return v;
end $$;
-- p: { vendor, po, project, net, vat, due, note }. The invoice starts as "received" and goes through matching and approval like any other.
create or replace function public.edoc_take(p_inbox uuid, p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare i edoc_inbox; org uuid := current_org(); firm uuid := nullif(p->>'vendor', '')::uuid; o po; v uuid; net numeric; vat numeric;
begin
  if core_is_external() or not is_active() or not has_perm(org, 'edoc.inbox.answer') or not has_perm(org, 'maliyet.invoices.create') then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  select * into i from edoc_inbox where id = p_inbox and org_id = org for update;
  if i.id is null or i.kind <> 'efatura' then raise exception 'Record not found'; end if;
  if i.invoice_id is not null then raise exception 'This invoice is already recorded.'; end if;
  if i.status = 'rejected' then raise exception 'This invoice was objected to.'; end if;
  if nullif(p->>'po', '') is not null then
    select * into o from po where id = (p->>'po')::uuid and org_id = org;
    if o.id is null then raise exception 'Record not found'; end if;
    if firm is not null and o.vendor_id is distinct from firm then raise exception 'The order belongs to another supplier'; end if;
    if o.currency <> i.currency then raise exception 'The invoice and the order are in different currencies.'; end if;
    firm := o.vendor_id;
  end if;
  if firm is null or not exists (select 1 from vendors where id = firm and org_id = org) then raise exception 'Choose the supplier.'; end if;
  net := coalesce(nullif(p->>'net', '')::numeric, i.net_amount); vat := coalesce(nullif(p->>'vat', '')::numeric, i.vat_amount, i.payable_amount - net);
  if net is null or net < 0 or vat < 0 then raise exception 'Enter the net amount and the VAT.'; end if;
  if exists (select 1 from invoices x where x.org_id = org and x.vendor_id = firm and x.status <> 'cancelled' and upper(regexp_replace(x.invoice_no, '\s', '', 'g')) = upper(regexp_replace(i.number, '\s', '', 'g'))) then raise exception 'This invoice number is already recorded for the firm'; end if;
  insert into invoices(org_id, project_id, vendor_id, po_id, invoice_no, invoice_date, due_date, currency, net_amount, vat_amount, status, received_at, notes)
    values (org, coalesce(o.project_id, nullif(p->>'project', '')::uuid), firm, o.id, i.number, i.issue_date, nullif(p->>'due', '')::date, i.currency, net, vat, 'received', i.received_at, nullif(btrim(p->>'note'), '')) returning id into v;
  -- the tax number of the sender is kept on the supplier card, so that the next one is recognised
  update vendors set tax_no = i.sender_vkn where id = firm and nullif(btrim(tax_no), '') is null;
  if i.status = 'received' and i.scenario = 'TICARI' and (i.received_at at time zone 'Europe/Istanbul')::date >= (now() at time zone 'Europe/Istanbul')::date - fin_object_days(org) then perform edoc_answer(i.id, true); end if;
  update edoc_inbox set invoice_id = v, vendor_id = firm, po_id = o.id, net_amount = net, vat_amount = vat, status = 'accepted', answered_by = auth.uid(), answered_at = now() where id = i.id;
  return v;
end $$;
-- A commercial invoice is refused through the e-invoice system, a basic one by letter; both leave the reason here.
create or replace function public.edoc_object(p_inbox uuid, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare i edoc_inbox; org uuid := current_org(); letter boolean;
begin
  if core_is_external() or not is_active() or not has_perm(org, 'edoc.inbox.answer') then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  if nullif(btrim(p_note), '') is null then raise exception 'Write the reason.'; end if;
  select * into i from edoc_inbox where id = p_inbox and org_id = org for update;
  if i.id is null or i.kind <> 'efatura' then raise exception 'Record not found'; end if;
  if i.invoice_id is not null or i.status = 'rejected' then raise exception 'This invoice has already been answered.'; end if;
  letter := i.scenario <> 'TICARI' or i.status <> 'received' or (i.received_at at time zone 'Europe/Istanbul')::date < (now() at time zone 'Europe/Istanbul')::date - fin_object_days(org);
  if not letter then perform edoc_answer(i.id, false, p_note);
  else insert into edoc_events(org_id, inbox_id, kind, detail) values (org, i.id, 'answer', 'itiraz yazısı: ' || btrim(p_note)); end if;
  update edoc_inbox set status = 'rejected', answer_note = left(btrim(p_note), 1000), by_letter = letter, answered_by = auth.uid(), answered_at = now() where id = i.id;
end $$;
-- The days to object run from the day the invoice arrived, not from its own date.
do $do$ declare d text := pg_get_functiondef('public.edoc_answer(uuid, boolean, text)'::regprocedure); a text := 'if i.issue_date < current_date - 8 then'; begin
  if position(a in d) = 0 then raise exception 'patch: edoc_answer'; end if;
  execute replace(d, a, $q$if (i.received_at at time zone 'Europe/Istanbul')::date < (now() at time zone 'Europe/Istanbul')::date - fin_object_days(i.org_id) then$q$);
end $do$;

-- ───────────── Files: a photo of the cheque, the receipt of a tax ─────────────
do $do$ declare d text := pg_get_functiondef('public.core_file_perm(text)'::regprocedure); a text := $q$when 'pr_site' then 'payroll.declarations.change'$q$; begin
  if position(a in d) = 0 then raise exception 'patch: core_file_perm'; end if;
  execute replace(d, a, a || $q$ when 'fin_cheque' then 'maliyet.cash.change' when 'acc_tax' then 'acc.taxes.manage'$q$);
end $do$;
create policy fin_file_wall on public.attachments as restrictive for all to public using (case doc_type when 'fin_cheque' then (select public.has_perm(public.current_org(), 'maliyet.cash.view')) when 'acc_tax' then (select public.acc_tax_seen()) else true end)
  with check (case doc_type when 'fin_cheque' then (select public.has_perm(public.current_org(), 'maliyet.cash.view')) when 'acc_tax' then (select public.acc_tax_seen()) else true end);

-- ───────────── What a company starts with ─────────────
create or replace function public.fin_defaults(p_org uuid) returns void language sql security definer set search_path = public as $$
  insert into profile_permissions(org_id, profile_id, permission)
    select a.org_id, a.id, v.p from access_profiles a join (values ('accountant', 'maliyet.cash.view'), ('accountant', 'maliyet.cash.change'), ('finance_approver', 'maliyet.cash.view'), ('finance_approver', 'maliyet.cash.change'), ('accountant', 'acc.taxes.manage'), ('finance_approver', 'acc.taxes.manage'),
      ('accountant', 'edoc.documents.view'), ('accountant', 'edoc.inbox.answer')) v(code, p) on v.code = a.code where a.org_id = p_org on conflict do nothing;
  -- Tax calendar of Türkiye as it stands at the end of 2026; each line can be changed or switched off on the screen
  insert into acc_tax_rules(org_id, code, name, name_en, freq, after, due_month, day, prior, source, pays, account, sort) select p_org, v.* from (values
    ('vat', 'KDV beyannamesi (KDV 1)', 'VAT return', 'month', 1, null::int, 28, false, 'vat', true, '360', 10),
    ('vat_held', 'Tevkifatlı KDV beyannamesi (KDV 2)', 'Withheld VAT return', 'month', 1, null, 25, false, 'manual', true, '360', 20),
    ('payroll_tax', 'Muhtasar ve prim hizmet beyannamesi', 'Withholding tax and premium return', 'month', 1, null, 26, false, 'payroll_tax', true, '360', 30),
    ('sgk', 'SGK primleri', 'Social security premiums', 'month', 1, null, 0, false, 'sgk', true, '361', 40),
    ('stamp', 'Damga vergisi beyannamesi', 'Stamp duty return', 'month', 1, null, 26, false, 'manual', true, '360', 50),
    ('e_ledger', 'e-Defter beratı', 'e-Ledger certificate', 'month', 4, null, 14, false, 'manual', false, '360', 60),
    ('advance_tax', 'Kurum geçici vergisi', 'Provisional corporate tax', 'quarter', 2, null, 17, false, 'manual', true, '193', 70),
    ('corporate_tax', 'Kurumlar vergisi', 'Corporate tax', 'year', 0, 4, 30, true, 'manual', true, '360', 80),
    ('vehicle_1', 'Motorlu taşıtlar vergisi, 1. taksit', 'Motor vehicle tax, 1st instalment', 'year', 0, 1, 0, false, 'manual', true, '360', 90),
    ('vehicle_2', 'Motorlu taşıtlar vergisi, 2. taksit', 'Motor vehicle tax, 2nd instalment', 'year', 0, 7, 0, false, 'manual', true, '360', 91),
    ('property_1', 'Emlak vergisi, 1. taksit', 'Property tax, 1st instalment', 'year', 0, 5, 0, false, 'manual', true, '360', 100),
    ('property_2', 'Emlak vergisi, 2. taksit', 'Property tax, 2nd instalment', 'year', 0, 11, 0, false, 'manual', true, '360', 101)) v(code, name, name_en, freq, after, due_month, day, prior, source, pays, account, sort)
   where not exists (select 1 from acc_tax_rules t where t.org_id = p_org);
$$;
do $do$ declare d text := pg_get_functiondef('public.core_module_profiles(uuid)'::regprocedure); begin
  if position('perform pr_defaults(p_org);' in d) = 0 then raise exception 'patch: core_module_profiles'; end if;
  execute replace(d, 'perform pr_defaults(p_org);', 'perform pr_defaults(p_org); perform fin_defaults(p_org);');
end $do$;
select public.fin_defaults(id) from public.organizations;

revoke all on function public.fin__cheque_account(uuid, text, text, text), public.fin__cheque_right(text), public.fin__cheque_pays(public.fin_cheques, jsonb, uuid, date, uuid), public.fin__cheque_unpay(uuid), public.acc__post_payroll(uuid), public.pr_run_books(), public.fin__billing_net(uuid), public.fin_defaults(uuid), public.core_next_workday(uuid, date) from public, anon, authenticated;
revoke all on function public.fin_cheque_take(jsonb, jsonb), public.fin_cheque_give(jsonb, jsonb), public.fin_cheque_move(uuid, text, jsonb), public.fin_cheque_undo(uuid), public.fin_cheque_edit(uuid, jsonb), public.fin_cheque_list(), public.pr_run_pay(uuid, date, uuid), public.acc_tax_seen(), public.acc_tax_due(date, date), public.acc_tax_save(uuid, text, jsonb),
  public.fin_cash_items(date), public.fin_cash_base(), public.fin_cash_move(text, date, boolean, text), public.fin_unbilled(), public.edoc_desk(), public.edoc_add(jsonb), public.edoc_take(uuid, jsonb), public.edoc_object(uuid, text) from public, anon;
grant execute on function public.fin_cheque_take(jsonb, jsonb), public.fin_cheque_give(jsonb, jsonb), public.fin_cheque_move(uuid, text, jsonb), public.fin_cheque_undo(uuid), public.fin_cheque_edit(uuid, jsonb), public.fin_cheque_list(), public.pr_run_pay(uuid, date, uuid), public.acc_tax_seen(), public.acc_tax_due(date, date), public.acc_tax_save(uuid, text, jsonb),
  public.fin_cash_items(date), public.fin_cash_base(), public.fin_cash_move(text, date, boolean, text), public.fin_unbilled(), public.edoc_desk(), public.edoc_add(jsonb), public.edoc_take(uuid, jsonb), public.edoc_object(uuid, text) to authenticated;

insert into ops.schema_versions(version) values ('0149_cash_desk') on conflict do nothing;
