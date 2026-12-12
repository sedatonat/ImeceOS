-- 0054 · Accounting core: Turkish uniform chart of accounts (Tekdüzen), fiscal periods, journal with
-- debit = credit enforced by the database, automatic entries from purchase invoices, subcontractor
-- progress payments, payments, sales invoices and collections; party cards, bank / cash accounts,
-- ledger, trial balance, ageing, balance sheet, income statement.
-- Muhasebe çekirdeği: sade çift taraflı defter. Yetki, dönem kilidi ve borç = alacak veritabanında.
--
-- Sales invoice decision / Satış faturası kararı:
--   A separate table (acc_sales_invoices) instead of a "direction" column on invoices.
--   invoices is a purchase document through and through: PO link, three-way match, unique (vendor_id,
--   invoice_no), the approval guard of 0043 with its frozen columns, v_payables / fin_payments and the
--   cost report all assume "a vendor billed us". A direction column would have to be excluded in every
--   one of those places, and other people change them in parallel. A sales invoice also carries what a
--   purchase invoice never has (retention, income-tax withholding, VAT withholding, advance recovery,
--   link to the client progress billing). So: own table, own guard, own posting, nothing old changes.
--
-- Rules:
--   * A posted journal is balanced (constraint trigger), has two lines or more, and never changes:
--     mistakes are corrected with a reversal entry (acc_reverse_journal).
--   * Nothing is written into a closed period: journals, invoices, progress payments, payments,
--     collections, sales invoices, client billings, direct costs and expense claims (acc_period_guard).
--     Only a holder of acc.period.reopen reopens a closed period, with a reason.
--   * Automatic entries point to their source (source_table, source_id); one source → one automatic entry.
--   * Which account an automatic entry uses comes from acc_posting_rules; the organisation may change it.
--   * The new rights do not end in create/change/delete/decide, so the standard profile does not get them;
--     they go to the new "Muhasebe" profile and to the organisation administrator.

-- ───────────── Module and named rights ─────────────
insert into public.modules(code, name_en, name_tr, is_core) values ('acc', 'Accounting', 'Muhasebe', false) on conflict (code) do nothing;
insert into public.org_modules(org_id, module) select id, 'acc' from public.organizations on conflict do nothing;

insert into public.permissions(key, module, name_en, name_tr) values
  ('acc.books.view',         'acc', 'Accounting: see journals, ledgers and reports', 'Muhasebe: fiş, defter ve raporları gör'),
  ('acc.journal.post',       'acc', 'Journal: write, post and reverse',              'Yevmiye fişi: yaz, kesinleştir, ters kayıt'),
  ('acc.setup.manage',       'acc', 'Chart of accounts, posting rules, bank and cash accounts', 'Hesap planı, kayıt kuralları, banka ve kasa'),
  ('acc.party.manage',       'acc', 'Party cards: add and change',                   'Cari kart: ekle ve değiştir'),
  ('acc.sales_invoice.post', 'acc', 'Sales invoice: issue and cancel',               'Satış faturası: kes ve iptal et'),
  ('acc.receipt.post',       'acc', 'Collection: record and cancel',                 'Tahsilat: kaydet ve iptal et'),
  ('acc.period.close',       'acc', 'Fiscal year and period: open and close',        'Mali yıl ve dönem: aç, kapat'),
  ('acc.period.reopen',      'acc', 'Closed period: reopen',                         'Kapalı dönemi yeniden aç')
on conflict (key) do nothing;

-- ───────────── Tables ─────────────
create table public.acc_counters (
  org_id uuid not null references public.organizations(id),
  prefix text not null,
  year   int  not null,
  n      int  not null default 0,
  primary key (org_id, prefix, year)
);

create table public.acc_fiscal_years (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  year       int  not null check (year between 1990 and 2200),
  start_date date not null,
  end_date   date not null,
  status     text not null default 'open' check (status in ('open','closed')),
  closed_by  uuid, closed_at timestamptz,
  reopened_by uuid, reopened_at timestamptz, reopen_reason text,
  created_at timestamptz not null default now(),
  unique (org_id, year), unique (org_id, id),
  check (end_date > start_date)
);

create table public.acc_periods (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null default public.current_org() references public.organizations(id),
  fiscal_year_id uuid not null,
  period_no      int  not null check (period_no between 1 and 12),
  start_date     date not null,
  end_date       date not null,
  status         text not null default 'open' check (status in ('open','closed')),
  closed_by      uuid, closed_at timestamptz,
  reopened_by    uuid, reopened_at timestamptz, reopen_reason text,
  unique (org_id, start_date), unique (fiscal_year_id, period_no), unique (org_id, id),
  foreign key (org_id, fiscal_year_id) references public.acc_fiscal_years(org_id, id) on delete cascade
);

create table public.acc_accounts (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  code        text not null check (code ~ '^[1-9][0-9]{2}(\.[0-9A-Za-z]{1,10}){0,3}$'),
  name        text not null check (btrim(name) <> ''),
  kind        text check (kind in ('asset','liability','equity','income','expense','cost','memo')),
  parent_id   uuid,
  is_postable boolean not null default true,
  party_mode  text not null default 'none' check (party_mode in ('none','optional','required')),  -- yardımcı hesap (cari) izni
  allow_sub   boolean not null default true,      -- alt hesap açılabilir
  is_active   boolean not null default true,
  is_system   boolean not null default false,     -- standart Tekdüzen hesabı
  note        text,
  created_at  timestamptz not null default now(),
  unique (org_id, code), unique (org_id, id),
  foreign key (org_id, parent_id) references public.acc_accounts(org_id, id)
);

create table public.acc_parties (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org() references public.organizations(id),
  code         text not null,
  name         text not null check (btrim(name) <> ''),
  kind         text not null default 'customer' check (kind in ('customer','supplier','subcontractor','employee','other')),
  tax_no       text,
  tax_office   text,
  address      text,
  email        text,
  phone        text,
  iban         text,
  payment_days int check (payment_days is null or payment_days >= 0),
  vendor_id    uuid references public.vendors(id),
  employee_id  uuid references public.hr_employees(id),
  is_active    boolean not null default true,
  note         text,
  created_at   timestamptz not null default now(),
  unique (org_id, code), unique (org_id, vendor_id), unique (org_id, employee_id), unique (org_id, id)
);

create table public.acc_posting_rules (
  org_id     uuid not null default public.current_org() references public.organizations(id),
  rule_key   text not null,
  account_id uuid not null,
  name_tr    text not null,
  primary key (org_id, rule_key),
  foreign key (org_id, account_id) references public.acc_accounts(org_id, id)
);

create table public.acc_cash_accounts (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  kind       text not null default 'bank' check (kind in ('cash','bank')),
  name       text not null check (btrim(name) <> ''),
  bank_name  text,
  branch     text,
  iban       text,
  currency   text not null default 'TRY',
  account_id uuid,
  is_default boolean not null default false,
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  unique (org_id, account_id), unique (org_id, id),
  foreign key (org_id, account_id) references public.acc_accounts(org_id, id)
);
create unique index acc_cash_accounts_default on public.acc_cash_accounts(org_id) where is_default;

create table public.acc_journals (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  number      text,
  entry_date  date not null default current_date,
  period_id   uuid,
  description text not null check (btrim(description) <> ''),
  kind        text not null default 'manual' check (kind in ('manual','auto','reversal','opening')),
  status      text not null default 'draft' check (status in ('draft','posted')),
  source_table text,
  source_id   uuid,
  reversal_of uuid,
  reversed_by uuid,
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  posted_by   uuid,
  posted_at   timestamptz,
  unique (org_id, number), unique (org_id, id),
  check ((source_table is null) = (source_id is null)),
  foreign key (org_id, period_id) references public.acc_periods(org_id, id),
  foreign key (org_id, reversal_of) references public.acc_journals(org_id, id),
  foreign key (org_id, reversed_by) references public.acc_journals(org_id, id)
);
-- One source, one automatic entry.
create unique index acc_journals_one_auto on public.acc_journals(source_table, source_id) where kind = 'auto';
create unique index acc_journals_one_reversal on public.acc_journals(reversal_of) where reversal_of is not null;
create index acc_journals_date on public.acc_journals(org_id, entry_date);

create table public.acc_journal_lines (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  journal_id  uuid not null,
  line_no     int  not null default 0,
  account_id  uuid not null,
  party_id    uuid,
  project_id  uuid references public.projects(id),
  wps_code    text,                                   -- maliyet merkezi
  description text,
  debit       numeric(18,2) not null default 0 check (debit >= 0),
  credit      numeric(18,2) not null default 0 check (credit >= 0),
  currency    text not null default 'TRY',
  fx_rate     numeric(18,6) not null default 1 check (fx_rate > 0),
  amount_fc   numeric(18,2),
  check ((debit > 0) <> (credit > 0)),
  foreign key (org_id, journal_id) references public.acc_journals(org_id, id) on delete cascade,
  foreign key (org_id, account_id) references public.acc_accounts(org_id, id),
  foreign key (org_id, party_id) references public.acc_parties(org_id, id)
);
create index acc_journal_lines_journal on public.acc_journal_lines(journal_id);
create index acc_journal_lines_account on public.acc_journal_lines(account_id);
create index acc_journal_lines_party on public.acc_journal_lines(party_id) where party_id is not null;

create table public.acc_sales_invoices (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null default public.current_org() references public.organizations(id),
  number           text,
  party_id         uuid not null,
  project_id       uuid references public.projects(id),
  billing_id       uuid references public.fin_client_billings(id),
  invoice_date     date not null default current_date,
  due_date         date,
  currency         text not null default 'TRY',
  description      text not null check (btrim(description) <> ''),
  net_amount       numeric(18,2) not null check (net_amount >= 0),
  vat_pct          numeric(5,2)  not null default 20,
  vat_amount       numeric(18,2) not null default 0,
  vat_withheld     numeric(18,2) not null default 0 check (vat_withheld >= 0),   -- KDV tevkifatı
  withholding      numeric(18,2) not null default 0 check (withholding >= 0),    -- stopaj
  retention        numeric(18,2) not null default 0 check (retention >= 0),      -- teminat kesintisi
  advance_recovery numeric(18,2) not null default 0 check (advance_recovery >= 0),
  other_deductions numeric(18,2) not null default 0,
  receivable       numeric(18,2) generated always as
                     (net_amount + vat_amount - vat_withheld - withholding - retention - advance_recovery - other_deductions) stored,
  status           text not null default 'draft' check (status in ('draft','issued','paid','cancelled')),
  created_by       uuid default auth.uid(),
  created_at       timestamptz not null default now(),
  issued_by        uuid, issued_at timestamptz,
  cancelled_by     uuid, cancelled_at timestamptz, cancel_reason text,
  unique (org_id, number), unique (org_id, id),
  check (due_date is null or due_date >= invoice_date),
  foreign key (org_id, party_id) references public.acc_parties(org_id, id)
);
create unique index acc_sales_invoices_billing on public.acc_sales_invoices(billing_id) where billing_id is not null and status <> 'cancelled';

create table public.acc_receipts (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null default public.current_org() references public.organizations(id),
  number           text,
  kind             text not null default 'invoice' check (kind in ('invoice','advance','on_account')),
  party_id         uuid not null,
  sales_invoice_id uuid,
  cash_account_id  uuid not null,
  received_on      date not null default current_date,
  amount           numeric(18,2) not null check (amount > 0),
  currency         text not null default 'TRY',
  note             text,
  status           text not null default 'posted' check (status in ('posted','cancelled')),
  created_by       uuid default auth.uid(),
  created_at       timestamptz not null default now(),
  cancelled_by     uuid, cancelled_at timestamptz, cancel_reason text,
  unique (org_id, number),
  check ((kind = 'invoice') = (sales_invoice_id is not null)),
  foreign key (org_id, party_id) references public.acc_parties(org_id, id),
  foreign key (org_id, sales_invoice_id) references public.acc_sales_invoices(org_id, id),
  foreign key (org_id, cash_account_id) references public.acc_cash_accounts(org_id, id)
);
create index acc_receipts_invoice on public.acc_receipts(sales_invoice_id) where sales_invoice_id is not null;

-- Links into existing tables (old columns stay).
alter table public.fin_payments add column cash_account_id uuid references public.acc_cash_accounts(id);
alter table public.fin_prime_contracts add column party_id uuid references public.acc_parties(id);

-- ───────────── Wall: same pattern as 0040 / 0045 / 0050 ─────────────
do $$ declare t text; begin
  foreach t in array array['acc_counters','acc_fiscal_years','acc_periods','acc_accounts','acc_parties','acc_posting_rules',
                           'acc_cash_accounts','acc_journals','acc_journal_lines','acc_sales_invoices','acc_receipts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create index %I on public.%I(org_id)', t || '_org', t);
    execute format('create policy org_wall on public.%I as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()))', t);
    execute format('create policy ext_wall on public.%I as restrictive for all to public using (not (select public.core_is_external())) with check (not (select public.core_is_external()))', t);
  end loop;
end $$;
-- Counters are written only by the numbering function; readable (inside the wall) only to whoever reads the books.
revoke all on public.acc_counters from authenticated;
grant select on public.acc_counters to authenticated;
create policy read on public.acc_counters for select to authenticated using (has_perm(org_id, 'acc.books.view'));

-- Fill org_id from the referenced record and refuse references into another organisation.
create trigger aa_fill_org before insert or update on public.acc_parties for each row execute function public.core_fill_wall('org_id', 'vendor_id:vendors:id', 'employee_id:hr_employees:id');
create trigger aa_fill_org before insert or update on public.acc_journal_lines for each row execute function public.core_fill_wall('org_id', 'journal_id:acc_journals:id', 'project_id:projects:id');
create trigger aa_fill_org before insert or update on public.acc_sales_invoices for each row execute function public.core_fill_wall('org_id', 'project_id:projects:id', 'billing_id:fin_client_billings:id', 'party_id:acc_parties:id');
create trigger aa_fill_org before insert or update on public.acc_receipts for each row execute function public.core_fill_wall('org_id', 'party_id:acc_parties:id', 'sales_invoice_id:acc_sales_invoices:id', 'cash_account_id:acc_cash_accounts:id');

-- Who sees and writes what.

create policy read on public.acc_fiscal_years for select to authenticated using (has_perm(org_id, 'acc.books.view') or has_perm(org_id, 'acc.period.close'));
create policy change on public.acc_fiscal_years for update to authenticated
  using (has_perm(org_id, 'acc.period.close') or has_perm(org_id, 'acc.period.reopen'))
  with check (has_perm(org_id, 'acc.period.close') or has_perm(org_id, 'acc.period.reopen'));
create policy read on public.acc_periods for select to authenticated using (has_perm(org_id, 'acc.books.view') or has_perm(org_id, 'acc.period.close'));
create policy change on public.acc_periods for update to authenticated
  using (has_perm(org_id, 'acc.period.close') or has_perm(org_id, 'acc.period.reopen'))
  with check (has_perm(org_id, 'acc.period.close') or has_perm(org_id, 'acc.period.reopen'));

create policy read on public.acc_accounts for select to authenticated using (has_perm(org_id, 'acc.books.view') or has_perm(org_id, 'acc.setup.manage'));
create policy add on public.acc_accounts for insert to authenticated with check (has_perm(org_id, 'acc.setup.manage') and not is_system);
create policy change on public.acc_accounts for update to authenticated using (has_perm(org_id, 'acc.setup.manage')) with check (has_perm(org_id, 'acc.setup.manage'));
create policy remove on public.acc_accounts for delete to authenticated using (has_perm(org_id, 'acc.setup.manage') and not is_system);

create policy read on public.acc_parties for select to authenticated using (has_perm(org_id, 'acc.books.view') or has_perm(org_id, 'acc.party.manage'));
create policy add on public.acc_parties for insert to authenticated with check (has_perm(org_id, 'acc.party.manage'));
create policy change on public.acc_parties for update to authenticated using (has_perm(org_id, 'acc.party.manage')) with check (has_perm(org_id, 'acc.party.manage'));

create policy read on public.acc_posting_rules for select to authenticated using (has_perm(org_id, 'acc.books.view') or has_perm(org_id, 'acc.setup.manage'));
create policy change on public.acc_posting_rules for update to authenticated using (has_perm(org_id, 'acc.setup.manage')) with check (has_perm(org_id, 'acc.setup.manage'));

-- Whoever records payments picks the bank account they pay from.
create policy read on public.acc_cash_accounts for select to authenticated
  using (has_perm(org_id, 'acc.books.view') or has_perm(org_id, 'acc.receipt.post')
         or has_perm(org_id, 'maliyet.invoices.decide') or has_perm(org_id, 'maliyet.hakedis.decide'));
create policy add on public.acc_cash_accounts for insert to authenticated with check (has_perm(org_id, 'acc.setup.manage'));
create policy change on public.acc_cash_accounts for update to authenticated using (has_perm(org_id, 'acc.setup.manage')) with check (has_perm(org_id, 'acc.setup.manage'));

create policy read on public.acc_journals for select to authenticated using (has_perm(org_id, 'acc.books.view'));
create policy add on public.acc_journals for insert to authenticated
  with check (has_perm(org_id, 'acc.journal.post') and kind in ('manual','opening') and status = 'draft' and source_table is null and reversal_of is null);
create policy change on public.acc_journals for update to authenticated using (has_perm(org_id, 'acc.journal.post')) with check (has_perm(org_id, 'acc.journal.post'));
create policy remove on public.acc_journals for delete to authenticated using (has_perm(org_id, 'acc.journal.post') and status = 'draft');

create policy read on public.acc_journal_lines for select to authenticated using (has_perm(org_id, 'acc.books.view'));
create policy add on public.acc_journal_lines for insert to authenticated with check (has_perm(org_id, 'acc.journal.post'));
create policy change on public.acc_journal_lines for update to authenticated using (has_perm(org_id, 'acc.journal.post')) with check (has_perm(org_id, 'acc.journal.post'));
create policy remove on public.acc_journal_lines for delete to authenticated using (has_perm(org_id, 'acc.journal.post'));

create policy read on public.acc_sales_invoices for select to authenticated using (has_perm(org_id, 'acc.books.view') or has_perm(org_id, 'acc.sales_invoice.post'));
create policy add on public.acc_sales_invoices for insert to authenticated with check (has_perm(org_id, 'acc.sales_invoice.post') and status in ('draft','issued'));
create policy change on public.acc_sales_invoices for update to authenticated using (has_perm(org_id, 'acc.sales_invoice.post')) with check (has_perm(org_id, 'acc.sales_invoice.post'));
create policy remove on public.acc_sales_invoices for delete to authenticated using (has_perm(org_id, 'acc.sales_invoice.post') and status = 'draft');

create policy read on public.acc_receipts for select to authenticated using (has_perm(org_id, 'acc.books.view') or has_perm(org_id, 'acc.receipt.post'));
create policy add on public.acc_receipts for insert to authenticated with check (has_perm(org_id, 'acc.receipt.post') and status = 'posted');
create policy change on public.acc_receipts for update to authenticated using (has_perm(org_id, 'acc.receipt.post')) with check (has_perm(org_id, 'acc.receipt.post'));

-- ───────────── Small helpers ─────────────
create or replace function public.acc__next(p_org uuid, p_prefix text, p_year int, p_width int default 5) returns text
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  insert into acc_counters(org_id, prefix, year, n) values (p_org, p_prefix, coalesce(p_year, 0), 1)
  on conflict (org_id, prefix, year) do update set n = acc_counters.n + 1 returning n into v;
  return p_prefix || '-' || case when p_year is null then '' else p_year::text || '-' end || lpad(v::text, p_width, '0');
end $$;

-- Tekdüzen kind from the account code.
create or replace function public.acc_kind_of(p_code text) returns text
language sql immutable as $$
  select case left(p_code, 1) when '1' then 'asset' when '2' then 'asset' when '3' then 'liability' when '4' then 'liability'
    when '5' then 'equity' when '7' then 'cost' when '8' then 'memo' when '9' then 'memo'
    else case when left(p_code, 2) in ('60','64','67') then 'income' else 'expense' end end;
$$;

-- Names of Tekdüzen classes (1 digit) and groups (2 digits) used by the reports.
create or replace function public.acc_group_name(p_code text) returns text
language sql immutable as $$
  select case p_code
    when '1' then 'Dönen varlıklar' when '2' then 'Duran varlıklar' when '3' then 'Kısa vadeli yabancı kaynaklar'
    when '4' then 'Uzun vadeli yabancı kaynaklar' when '5' then 'Özkaynaklar' when '6' then 'Gelir tablosu hesapları'
    when '7' then 'Maliyet hesapları' when '8' then 'Serbest' when '9' then 'Nazım hesaplar'
    when '10' then 'Hazır değerler' when '11' then 'Menkul kıymetler' when '12' then 'Ticari alacaklar' when '13' then 'Diğer alacaklar'
    when '15' then 'Stoklar' when '17' then 'Yıllara yaygın inşaat ve onarım maliyetleri' when '18' then 'Gelecek aylara ait giderler ve gelir tahakkukları'
    when '19' then 'Diğer dönen varlıklar' when '22' then 'Ticari alacaklar (uzun vadeli)' when '23' then 'Diğer alacaklar (uzun vadeli)'
    when '24' then 'Mali duran varlıklar' when '25' then 'Maddi duran varlıklar' when '26' then 'Maddi olmayan duran varlıklar'
    when '27' then 'Özel tükenmeye tabi varlıklar' when '28' then 'Gelecek yıllara ait giderler ve gelir tahakkukları' when '29' then 'Diğer duran varlıklar'
    when '30' then 'Mali borçlar' when '32' then 'Ticari borçlar' when '33' then 'Diğer borçlar' when '34' then 'Alınan avanslar'
    when '35' then 'Yıllara yaygın inşaat ve onarım hakedişleri' when '36' then 'Ödenecek vergi ve diğer yükümlülükler'
    when '37' then 'Borç ve gider karşılıkları' when '38' then 'Gelecek aylara ait gelirler ve gider tahakkukları' when '39' then 'Diğer kısa vadeli yabancı kaynaklar'
    when '40' then 'Mali borçlar (uzun vadeli)' when '42' then 'Ticari borçlar (uzun vadeli)' when '43' then 'Diğer borçlar (uzun vadeli)'
    when '44' then 'Alınan avanslar (uzun vadeli)' when '47' then 'Borç ve gider karşılıkları (uzun vadeli)' when '48' then 'Gelecek yıllara ait gelirler ve gider tahakkukları'
    when '49' then 'Diğer uzun vadeli yabancı kaynaklar' when '50' then 'Ödenmiş sermaye' when '52' then 'Sermaye yedekleri' when '54' then 'Kâr yedekleri'
    when '57' then 'Geçmiş yıllar kârları' when '58' then 'Geçmiş yıllar zararları (-)' when '59' then 'Dönem net kârı (zararı)'
    when '60' then 'Brüt satışlar' when '61' then 'Satış indirimleri (-)' when '62' then 'Satışların maliyeti (-)' when '63' then 'Faaliyet giderleri (-)'
    when '64' then 'Diğer faaliyetlerden olağan gelir ve kârlar' when '65' then 'Diğer faaliyetlerden olağan gider ve zararlar (-)'
    when '66' then 'Finansman giderleri (-)' when '67' then 'Olağandışı gelir ve kârlar' when '68' then 'Olağandışı gider ve zararlar (-)'
    when '69' then 'Dönem net kârı veya zararı'
    when '71' then 'Direkt ilk madde ve malzeme giderleri' when '72' then 'Direkt işçilik giderleri' when '73' then 'Genel üretim giderleri'
    when '74' then 'Hizmet üretim maliyeti' when '75' then 'Araştırma ve geliştirme giderleri' when '76' then 'Pazarlama satış ve dağıtım giderleri'
    when '77' then 'Genel yönetim giderleri' when '78' then 'Finansman giderleri' else p_code end;
$$;

-- Exchange rate to TRY on a date: own rate first, then the shared list; nearest earlier date wins.
create or replace function public.acc_fx_rate(p_org uuid, p_cur text, p_date date) returns numeric
language plpgsql stable security definer set search_path = public as $$
declare v numeric;
begin
  if p_cur is null or p_cur = 'TRY' then return 1; end if;
  select rate_try into v from exchange_rates
   where currency = p_cur and (org_id = p_org or org_id is null) and rate_try > 0
   order by (rate_date <= p_date) desc, abs(rate_date - p_date), (org_id is not null) desc limit 1;
  if v is null then raise exception 'Kur yok: % için kur girin (Tanımlar → Döviz kurları).', p_cur; end if;
  return v;
end $$;

-- ───────────── Fiscal years and periods ─────────────
create or replace function public.acc__ensure_year(p_org uuid, p_year int) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; i int;
begin
  select id into v from acc_fiscal_years where org_id = p_org and year = p_year;
  if v is not null then return v; end if;
  insert into acc_fiscal_years(org_id, year, start_date, end_date) values (p_org, p_year, make_date(p_year, 1, 1), make_date(p_year, 12, 31))
  on conflict (org_id, year) do nothing returning id into v;
  if v is null then select id into v from acc_fiscal_years where org_id = p_org and year = p_year; return v; end if;
  for i in 1 .. 12 loop
    insert into acc_periods(org_id, fiscal_year_id, period_no, start_date, end_date)
    values (p_org, v, i, make_date(p_year, i, 1), (make_date(p_year, i, 1) + interval '1 month - 1 day')::date);
  end loop;
  return v;
end $$;

-- Opening a year from the screen needs the right.
create or replace function public.acc_open_year(p_year int) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_org uuid := current_org();
begin
  if not has_perm(v_org, 'acc.period.close') then raise exception 'Yetkiniz yok: mali yıl aç' using errcode = '42501'; end if;
  return acc__ensure_year(v_org, p_year);
end $$;

create or replace function public.acc_period_closed(p_org uuid, p_date date) returns boolean
language sql stable security definer set search_path = public as $$
  select p_date is not null and (
    exists (select 1 from acc_periods where org_id = p_org and p_date between start_date and end_date and status = 'closed')
    or exists (select 1 from acc_fiscal_years where org_id = p_org and p_date between start_date and end_date and status = 'closed'));
$$;

-- Close: holder of acc.period.close. Reopen: only acc.period.reopen, with a reason. Dates never move.
create or replace function public.acc_period_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (to_jsonb(new) - array['status','closed_by','closed_at','reopened_by','reopened_at','reopen_reason'])
     <> (to_jsonb(old) - array['status','closed_by','closed_at','reopened_by','reopened_at','reopen_reason']) then
    raise exception 'Dönemin tarihleri değiştirilemez';
  end if;
  if old.status = 'open' and new.status = 'closed' then
    if auth.uid() is not null and not has_perm(new.org_id, 'acc.period.close') then raise exception 'Yetkiniz yok: dönem kapat' using errcode = '42501'; end if;
    new.closed_by := auth.uid(); new.closed_at := now();
  elsif old.status = 'closed' and new.status = 'open' then
    if auth.uid() is not null and not has_perm(new.org_id, 'acc.period.reopen') then
      raise exception 'Yetkiniz yok: kapalı dönemi yalnız "dönemi yeniden aç" yetkisi olan açar' using errcode = '42501';
    end if;
    if btrim(coalesce(new.reopen_reason, '')) = '' then raise exception 'Kapalı dönemi açmak için gerekçe yazın'; end if;
    if tg_table_name = 'acc_periods' then
      if exists (select 1 from acc_fiscal_years y where y.id = (to_jsonb(new)->>'fiscal_year_id')::uuid and y.status = 'closed') then
        raise exception 'Önce mali yılı yeniden açın';
      end if;
    end if;
    new.reopened_by := auth.uid(); new.reopened_at := now();
  elsif old.status is distinct from new.status then
    raise exception 'Geçersiz dönem durumu';
  end if;
  return new;
end $$;
create trigger acc_period_change before update on public.acc_periods for each row execute function public.acc_period_change();
create trigger acc_period_change before update on public.acc_fiscal_years for each row execute function public.acc_period_change();

-- Closing a year closes all of its months.
create or replace function public.acc_year_closes_periods() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'closed' and old.status = 'open' then
    update acc_periods set status = 'closed' where fiscal_year_id = new.id and status = 'open';
  end if;
  return null;
end $$;
create trigger acc_year_closes after update of status on public.acc_fiscal_years for each row execute function public.acc_year_closes_periods();

-- Period lock on every money table. Argument 1: the date column. Further arguments: columns that may still
-- change on a record of a closed period (e.g. "paid" status of an old invoice paid today).
create or replace function public.acc_period_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_org uuid := coalesce((n->>'org_id')::uuid, (o->>'org_id')::uuid);
  d_old date := (o->>tg_argv[0])::date;
  d_new date := (n->>tg_argv[0])::date;
  k text;
begin
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then return old; end if;  -- cascades of a deleted parent
  if tg_op = 'INSERT' and acc_period_closed(v_org, d_new) then
    raise exception 'Dönem kapalı: % tarihine kayıt girilemez.', to_char(d_new, 'DD.MM.YYYY');
  elsif tg_op = 'DELETE' and acc_period_closed(v_org, d_old) then
    raise exception 'Dönem kapalı: % tarihli kayıt silinemez.', to_char(d_old, 'DD.MM.YYYY');
  elsif tg_op = 'UPDATE' and (acc_period_closed(v_org, d_old) or acc_period_closed(v_org, d_new)) then
    for k in select jsonb_object_keys(n) loop
      if o->k is distinct from n->k and not (k = any(tg_argv[1:])) then
        raise exception 'Dönem kapalı: % tarihli kaydın "%" alanı değiştirilemez.', to_char(coalesce(d_old, d_new), 'DD.MM.YYYY'), k;
      end if;
    end loop;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

create trigger acc_period_lock before insert or update or delete on public.invoices for each row execute function public.acc_period_guard('invoice_date', 'status', 'paid_date', 'notes');
create trigger acc_period_lock before insert or update or delete on public.hakedis for each row execute function public.acc_period_guard('period_end', 'status', 'notes');
create trigger acc_period_lock before insert or update or delete on public.fin_payments for each row execute function public.acc_period_guard('paid_on');
create trigger acc_period_lock before insert or update or delete on public.fin_client_billings for each row execute function public.acc_period_guard('period_end',
  'status', 'certified_amount', 'certified_by', 'certified_at', 'due_date', 'paid_date', 'paid_amount', 'notes');
create trigger acc_period_lock before insert or update or delete on public.fin_direct_costs for each row execute function public.acc_period_guard('cost_date');
create trigger acc_period_lock before insert or update or delete on public.exp_claims for each row execute function public.acc_period_guard('spent_on', 'status', 'decided_by', 'decided_at', 'paid_at');
create trigger acc_period_lock before insert or update or delete on public.acc_sales_invoices for each row execute function public.acc_period_guard('invoice_date', 'status', 'cancelled_by', 'cancelled_at', 'cancel_reason');
create trigger acc_period_lock before insert or update or delete on public.acc_receipts for each row execute function public.acc_period_guard('received_on', 'status', 'cancelled_by', 'cancelled_at', 'cancel_reason');

-- ───────────── Chart of accounts ─────────────
create or replace function public.acc_account_fill() returns trigger
language plpgsql security definer set search_path = public as $$
declare p acc_accounts%rowtype;
begin
  if tg_op = 'UPDATE' and new.code <> old.code and exists (select 1 from acc_journal_lines where account_id = old.id) then
    raise exception 'Hareket görmüş hesabın kodu değiştirilemez';
  end if;
  if tg_op = 'UPDATE' and auth.uid() is not null and (new.is_system <> old.is_system or (old.is_system and new.code <> old.code)) then
    raise exception 'Standart hesabın kodu değiştirilemez; adını değiştirebilir ya da pasif yapabilirsiniz';
  end if;
  if position('.' in new.code) > 0 then
    select * into p from acc_accounts where org_id = new.org_id and code = regexp_replace(new.code, '\.[^.]+$', '');
    if not found then raise exception 'Üst hesap yok: önce % hesabını açın', regexp_replace(new.code, '\.[^.]+$', ''); end if;
    if not p.allow_sub then raise exception '% hesabına alt hesap açılamaz', p.code; end if;
    new.parent_id := p.id;
    new.kind := coalesce(new.kind, p.kind);
    if tg_op = 'INSERT' then new.party_mode := case when new.party_mode = 'none' then p.party_mode else new.party_mode end; end if;
  else
    new.parent_id := null;
  end if;
  new.kind := coalesce(new.kind, acc_kind_of(new.code));
  return new;
end $$;
create trigger acc_account_fill before insert or update on public.acc_accounts for each row execute function public.acc_account_fill();

-- The ~70 most used Tekdüzen accounts. Party mode: required = cari zorunlu, optional = cari seçilebilir.
create or replace function public.acc__seed_chart(p_org uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into acc_accounts(org_id, code, name, party_mode, is_system)
  select p_org, c, n, m, true from (values
    ('100','Kasa','none'), ('101','Alınan çekler','optional'), ('102','Bankalar','none'), ('103','Verilen çekler ve ödeme emirleri (-)','optional'),
    ('108','Diğer hazır değerler','none'),
    ('120','Alıcılar','required'), ('121','Alacak senetleri','required'), ('126','Verilen depozito ve teminatlar','optional'),
    ('127','Diğer ticari alacaklar','optional'), ('128','Şüpheli ticari alacaklar','required'),
    ('131','Ortaklardan alacaklar','optional'), ('135','Personelden alacaklar','optional'), ('136','Diğer çeşitli alacaklar','optional'),
    ('150','İlk madde ve malzeme','none'), ('153','Ticari mallar','none'), ('159','Verilen sipariş avansları','required'),
    ('170','Yıllara yaygın inşaat ve onarım maliyetleri','none'),
    ('180','Gelecek aylara ait giderler','none'), ('181','Gelir tahakkukları','none'),
    ('190','Devreden KDV','none'), ('191','İndirilecek KDV','none'), ('193','Peşin ödenen vergiler ve fonlar','optional'),
    ('195','İş avansları','optional'), ('196','Personel avansları','optional'),
    ('226','Verilen depozito ve teminatlar (uzun vadeli)','optional'),
    ('252','Binalar','none'), ('253','Tesis, makine ve cihazlar','none'), ('254','Taşıtlar','none'), ('255','Demirbaşlar','none'),
    ('257','Birikmiş amortismanlar (-)','none'), ('258','Yapılmakta olan yatırımlar','none'), ('260','Haklar','none'),
    ('300','Banka kredileri','none'), ('309','Diğer mali borçlar','optional'),
    ('320','Satıcılar','required'), ('321','Borç senetleri','required'), ('326','Alınan depozito ve teminatlar','optional'),
    ('329','Diğer ticari borçlar','optional'), ('331','Ortaklara borçlar','optional'), ('335','Personele borçlar','optional'),
    ('336','Diğer çeşitli borçlar','optional'), ('340','Alınan sipariş avansları','required'),
    ('350','Yıllara yaygın inşaat ve onarım hakedişleri','optional'),
    ('360','Ödenecek vergi ve fonlar','none'), ('361','Ödenecek sosyal güvenlik kesintileri','none'),
    ('370','Dönem kârı vergi ve diğer yasal yükümlülük karşılıkları','none'), ('371','Dönem kârının peşin ödenen vergi ve diğer yükümlülükleri (-)','none'),
    ('380','Gelecek aylara ait gelirler','none'), ('381','Gider tahakkukları','none'),
    ('391','Hesaplanan KDV','none'), ('392','Diğer KDV','none'),
    ('400','Banka kredileri (uzun vadeli)','none'), ('426','Alınan depozito ve teminatlar (uzun vadeli)','optional'),
    ('500','Sermaye','optional'), ('501','Ödenmemiş sermaye (-)','optional'), ('540','Yasal yedekler','none'),
    ('570','Geçmiş yıllar kârları','none'), ('580','Geçmiş yıllar zararları (-)','none'),
    ('590','Dönem net kârı','none'), ('591','Dönem net zararı (-)','none'),
    ('600','Yurt içi satışlar','optional'), ('601','Yurt dışı satışlar','optional'), ('602','Diğer gelirler','optional'),
    ('610','Satıştan iadeler (-)','optional'), ('611','Satış iskontoları (-)','optional'),
    ('620','Satılan mamuller maliyeti (-)','none'), ('621','Satılan ticari mallar maliyeti (-)','none'), ('622','Satılan hizmet maliyeti (-)','none'),
    ('631','Pazarlama satış ve dağıtım giderleri (-)','none'), ('632','Genel yönetim giderleri (-)','none'),
    ('642','Faiz gelirleri','none'), ('646','Kambiyo kârları','none'), ('649','Diğer olağan gelir ve kârlar','optional'),
    ('653','Komisyon giderleri (-)','none'), ('656','Kambiyo zararları (-)','none'), ('659','Diğer olağan gider ve zararlar (-)','optional'),
    ('660','Kısa vadeli borçlanma giderleri (-)','none'), ('679','Diğer olağandışı gelir ve kârlar','optional'),
    ('689','Diğer olağandışı gider ve zararlar (-)','optional'), ('690','Dönem kârı veya zararı','none'),
    ('710','Direkt ilk madde ve malzeme giderleri','none'), ('720','Direkt işçilik giderleri','none'), ('730','Genel üretim giderleri','none'),
    ('740','Hizmet üretim maliyeti','none'), ('760','Pazarlama satış ve dağıtım giderleri','none'),
    ('770','Genel yönetim giderleri','none'), ('780','Finansman giderleri','none')
  ) v(c, n, m)
  on conflict (org_id, code) do nothing;

  insert into acc_posting_rules(org_id, rule_key, account_id, name_tr)
  select p_org, r.k, a.id, r.n from (values
    ('purchase_expense',       '740', 'Alış faturası · gider / maliyet'),
    ('purchase_vat',           '191', 'Alış faturası · indirilecek KDV'),
    ('payable',                '320', 'Satıcı borcu (fatura, hakediş, ödeme)'),
    ('subcontract_expense',    '740', 'Taşeron hakedişi · maliyet'),
    ('subcontract_retention',  '326', 'Taşeron hakedişi · teminat kesintisi'),
    ('subcontract_advance',    '159', 'Taşeron hakedişi · avans mahsubu'),
    ('subcontract_other',      '740', 'Taşeron hakedişi · diğer kesinti (maliyetten düşer)'),
    ('sales_revenue',          '600', 'Satış faturası · satış geliri'),
    ('sales_vat',              '391', 'Satış faturası · hesaplanan KDV'),
    ('receivable',             '120', 'Alıcı alacağı (satış, tahsilat)'),
    ('sales_retention',        '126', 'Satış faturası · işverenin teminat kesintisi'),
    ('sales_withholding',      '193', 'Satış faturası · stopaj (peşin ödenen vergi)'),
    ('sales_advance',          '340', 'Satış faturası · avans mahsubu / alınan avans'),
    ('sales_other',            '659', 'Satış faturası · diğer kesinti'),
    ('cash_default',           '102', 'Banka hesabı seçilmemiş ödeme / tahsilat'),
    ('fx_gain',                '646', 'Kur farkı kârı'),
    ('fx_loss',                '656', 'Kur farkı zararı')
  ) r(k, c, n) join acc_accounts a on a.org_id = p_org and a.code = r.c
  on conflict (org_id, rule_key) do nothing;

  perform acc__ensure_year(p_org, extract(year from current_date)::int);
end $$;

-- Re-adds missing standard accounts and rules (an organisation that deleted or never had them).
create or replace function public.acc_install_chart() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_perm(current_org(), 'acc.setup.manage') then raise exception 'Yetkiniz yok: hesap planı' using errcode = '42501'; end if;
  perform acc__seed_chart(current_org());
end $$;

-- "Muhasebe" profile and the administrator get every accounting right.
create or replace function public.acc__profiles(p_org uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  insert into access_profiles(org_id, code, name) values (p_org, 'accountant', 'Muhasebe') on conflict (org_id, code) do nothing returning id into v;
  if v is not null then
    insert into profile_permissions(org_id, profile_id, permission) select p_org, v, key from permissions where module = 'acc';
  end if;
  insert into profile_permissions(org_id, profile_id, permission)
    select p_org, p.id, k.key from access_profiles p cross join permissions k
    where p.org_id = p_org and p.is_system and p.code = 'org_admin' and k.module = 'acc'
  on conflict do nothing;
end $$;

create or replace function public.acc__new_org() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform acc__profiles(new.id);
  perform acc__seed_chart(new.id);
  return null;
end $$;
-- Deferred: the administrator profile is created after the organisation row (same as 0043).
create constraint trigger organizations_accounting after insert on public.organizations
  deferrable initially deferred for each row execute function public.acc__new_org();
select public.acc__profiles(id), public.acc__seed_chart(id) from public.organizations;

-- ───────────── Party cards ─────────────
create or replace function public.acc_party_fill() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.code is null or btrim(new.code) = '' then new.code := acc__next(new.org_id, 'CR', null); end if;
  return new;
end $$;
create trigger acc_party_fill before insert on public.acc_parties for each row execute function public.acc_party_fill();

-- Party of a vendor: found or opened on first use.
create or replace function public.acc__party_for_vendor(p_vendor uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; r vendors%rowtype;
begin
  select * into r from vendors where id = p_vendor;
  if not found then return null; end if;
  select id into v from acc_parties where org_id = r.org_id and vendor_id = p_vendor;
  if v is null then
    insert into acc_parties(org_id, name, kind, tax_no, email, phone, iban, vendor_id)
    values (r.org_id, r.name, case when r.vendor_type = 'subcontractor' then 'subcontractor' else 'supplier' end, r.tax_no, r.email, r.phone, r.bank_iban, p_vendor)
    on conflict (org_id, vendor_id) do nothing returning id into v;
    if v is null then select id into v from acc_parties where org_id = r.org_id and vendor_id = p_vendor; end if;
  end if;
  return v;
end $$;

-- A contract's client party must be in the same organisation.
create or replace function public.acc_contract_party_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.party_id is not null and not exists (select 1 from acc_parties where id = new.party_id and org_id = new.org_id) then
    raise exception 'reference to another organisation';
  end if;
  return new;
end $$;
create trigger acc_party_check before insert or update of party_id on public.fin_prime_contracts for each row execute function public.acc_contract_party_check();

-- ───────────── Bank and cash accounts: each one is a sub-account of 100 or 102 ─────────────
create or replace function public.acc_cash_fill() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_parent text := case new.kind when 'cash' then '100' else '102' end; i int := 1; v_code text;
begin
  if new.account_id is null then
    loop
      v_code := v_parent || '.' || lpad(i::text, 2, '0');
      exit when not exists (select 1 from acc_accounts where org_id = new.org_id and code = v_code);
      i := i + 1;
    end loop;
    insert into acc_accounts(org_id, code, name) values (new.org_id, v_code, new.name) returning id into new.account_id;
  elsif not exists (select 1 from acc_accounts where id = new.account_id and org_id = new.org_id) then
    raise exception 'reference to another organisation';
  elsif not exists (select 1 from acc_accounts where id = new.account_id and left(code, 3) in ('100','101','102','108')) then
    raise exception 'Banka / kasa hesabı 100, 101, 102 ya da 108 altında olmalı';
  end if;
  if new.is_default then update acc_cash_accounts set is_default = false where org_id = new.org_id and is_default and id <> new.id; end if;
  return new;
end $$;
create trigger acc_cash_fill before insert or update of account_id, is_default on public.acc_cash_accounts for each row execute function public.acc_cash_fill();

create or replace function public.acc__rule(p_org uuid, p_key text) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v uuid;
begin
  select account_id into v from acc_posting_rules where org_id = p_org and rule_key = p_key;
  if v is null then raise exception 'Kayıt kuralı eksik: % (Muhasebe → Hesap planı → Kayıt kuralları)', p_key; end if;
  return v;
end $$;

-- Ledger account of a bank / cash account, or the default one, or the rule.
create or replace function public.acc__cash_gl(p_org uuid, p_cash uuid) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v uuid;
begin
  if p_cash is not null then
    select account_id into v from acc_cash_accounts where id = p_cash and org_id = p_org;
    if v is null then raise exception 'reference to another organisation'; end if;
    return v;
  end if;
  select account_id into v from acc_cash_accounts where org_id = p_org and is_default and is_active;
  return coalesce(v, acc__rule(p_org, 'cash_default'));
end $$;

-- ───────────── Journal rules ─────────────
create or replace function public.acc_journal_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'posted' then raise exception 'Kesinleşmiş fiş silinemez; ters kayıtla düzeltin'; end if;
    if acc_period_closed(old.org_id, old.entry_date) then raise exception 'Dönem kapalı: fiş silinemez'; end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and old.status = 'posted' then
    -- The only change a posted entry takes: the link to its reversal, set once.
    if (to_jsonb(new) - 'reversed_by') <> (to_jsonb(old) - 'reversed_by') or old.reversed_by is not null
       or not exists (select 1 from acc_journals r where r.id = new.reversed_by and r.reversal_of = old.id and r.status = 'posted') then
      raise exception 'Kesinleşmiş fiş değiştirilemez; ters kayıtla düzeltin';
    end if;
    return new;
  end if;
  if tg_op = 'INSERT' and new.status <> 'draft' then raise exception 'Fiş taslak açılır, satırlar girilir, sonra kesinleştirilir'; end if;
  if tg_op = 'UPDATE' and (new.number is distinct from old.number or new.kind <> old.kind or new.source_id is distinct from old.source_id
                           or new.reversal_of is distinct from old.reversal_of or new.org_id <> old.org_id) then
    raise exception 'Fiş numarası, türü ve kaynağı değiştirilemez';
  end if;
  if acc_period_closed(new.org_id, new.entry_date) or (tg_op = 'UPDATE' and acc_period_closed(old.org_id, old.entry_date)) then
    raise exception 'Dönem kapalı: % tarihine fiş yazılamaz', to_char(new.entry_date, 'DD.MM.YYYY');
  end if;
  perform acc__ensure_year(new.org_id, extract(year from new.entry_date)::int);
  select id into new.period_id from acc_periods where org_id = new.org_id and new.entry_date between start_date and end_date;
  if new.number is null then new.number := acc__next(new.org_id, 'YF', extract(year from new.entry_date)::int, 6); end if;
  if tg_op = 'UPDATE' and new.status = 'posted' then
    if auth.uid() is not null and new.kind in ('manual','opening') and not has_perm(new.org_id, 'acc.journal.post') then
      raise exception 'Yetkiniz yok: fiş kesinleştir' using errcode = '42501';
    end if;
    new.posted_by := auth.uid(); new.posted_at := now();
  end if;
  return new;
end $$;
create trigger acc_journal_guard before insert or update or delete on public.acc_journals for each row execute function public.acc_journal_guard();

-- Debit = credit for every posted entry (constraint trigger: checked when the entry is posted).
create or replace function public.acc_journal_balanced() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int; d numeric; c numeric;
begin
  if new.status <> 'posted' then return null; end if;
  select count(*), coalesce(sum(debit), 0), coalesce(sum(credit), 0) into n, d, c from acc_journal_lines where journal_id = new.id;
  if n < 2 or d = 0 then raise exception 'Fiş boş: en az iki satır ve tutar gerekir'; end if;
  if d <> c then raise exception 'Fiş dengesiz: borç % ≠ alacak %', to_char(d, 'FM999G999G999G990D00'), to_char(c, 'FM999G999G999G990D00'); end if;
  return null;
end $$;
create constraint trigger acc_journal_balanced after insert or update on public.acc_journals
  deferrable initially immediate for each row execute function public.acc_journal_balanced();

create or replace function public.acc_line_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare j acc_journals%rowtype; a acc_accounts%rowtype;
begin
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then return old; end if;   -- draft entry deleted with its lines
  select * into j from acc_journals where id = case when tg_op = 'DELETE' then old.journal_id else new.journal_id end;
  if j.status = 'posted' then raise exception 'Kesinleşmiş fişin satırı değiştirilemez; ters kayıtla düzeltin'; end if;
  if acc_period_closed(j.org_id, j.entry_date) then raise exception 'Dönem kapalı: fiş satırı yazılamaz'; end if;
  if auth.uid() is not null and j.kind in ('manual','opening') and not has_perm(j.org_id, 'acc.journal.post') then
    raise exception 'Yetkiniz yok: fiş satırı' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if tg_op = 'UPDATE' and new.journal_id <> old.journal_id then raise exception 'Satır başka fişe taşınamaz'; end if;
  select * into a from acc_accounts where id = new.account_id and org_id = new.org_id;
  if not found then raise exception 'reference to another organisation'; end if;
  if not a.is_active then raise exception 'Hesap pasif: %', a.code; end if;
  if not a.is_postable then raise exception 'Bu hesaba kayıt yapılmaz (grup hesabı): %', a.code; end if;
  if a.party_mode = 'required' and new.party_id is null then raise exception '% % hesabında cari zorunlu', a.code, a.name; end if;
  if a.party_mode = 'none' and new.party_id is not null then
    if j.kind in ('manual','opening') then raise exception '% % hesabı cari kabul etmez', a.code, a.name; end if;
    new.party_id := null;
  end if;
  if new.currency = 'TRY' then new.fx_rate := 1; new.amount_fc := null; end if;
  if new.line_no = 0 then
    select coalesce(max(line_no), 0) + 1 into new.line_no from acc_journal_lines where journal_id = new.journal_id;
  end if;
  return new;
end $$;
create trigger acc_line_guard before insert or update or delete on public.acc_journal_lines for each row execute function public.acc_line_guard();

-- Writes one automatic entry. p_lines: [{account, amount (+ debit / - credit, TRY), party, project, wps, text, currency, rate, fc}].
-- Returns the existing entry when the source already has one (never twice). Module off → nothing.
create or replace function public.acc__auto(p_org uuid, p_date date, p_desc text, p_table text, p_id uuid, p_lines jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; l jsonb; amt numeric;
begin
  select id into v from acc_journals where source_table = p_table and source_id = p_id and kind = 'auto';
  if v is not null then return v; end if;
  if not exists (select 1 from org_modules where org_id = p_org and module = 'acc' and enabled) then return null; end if;
  -- A zero document (e.g. an invoice approved before its amounts were filled) leaves no entry.
  if not exists (select 1 from jsonb_array_elements(p_lines) e where round(coalesce((e->>'amount')::numeric, 0), 2) <> 0) then return null; end if;
  insert into acc_journals(org_id, entry_date, description, kind, source_table, source_id)
  values (p_org, p_date, left(p_desc, 300), 'auto', p_table, p_id) returning id into v;
  for l in select * from jsonb_array_elements(p_lines) loop
    amt := round(coalesce((l->>'amount')::numeric, 0), 2);
    continue when amt = 0;
    insert into acc_journal_lines(org_id, journal_id, account_id, party_id, project_id, wps_code, description, debit, credit, currency, fx_rate, amount_fc)
    values (p_org, v, (l->>'account')::uuid, (l->>'party')::uuid, (l->>'project')::uuid, nullif(l->>'wps', ''), l->>'text',
            greatest(amt, 0), greatest(-amt, 0), coalesce(l->>'currency', 'TRY'), coalesce((l->>'rate')::numeric, 1),
            abs(round((l->>'fc')::numeric, 2)));
  end loop;
  update acc_journals set status = 'posted' where id = v;
  return v;
end $$;

-- Reversal: same lines, sides swapped, on a date in an open period.
create or replace function public.acc__reverse(p_id uuid, p_date date, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare j acc_journals%rowtype; v uuid;
begin
  select * into j from acc_journals where id = p_id for update;
  if not found then raise exception 'Fiş yok'; end if;
  if j.status <> 'posted' then raise exception 'Yalnız kesinleşmiş fiş ters kayıtla düzeltilir; taslağı düzenleyin ya da silin'; end if;
  if j.reversed_by is not null or j.kind = 'reversal' then raise exception 'Bu fiş zaten ters kayıtla kapatılmış'; end if;
  insert into acc_journals(org_id, entry_date, description, kind, source_table, source_id, reversal_of)
  values (j.org_id, coalesce(p_date, current_date), left('Ters kayıt: ' || j.number || ' · ' || coalesce(nullif(btrim(p_note), ''), j.description), 300),
          'reversal', j.source_table, j.source_id, j.id) returning id into v;
  insert into acc_journal_lines(org_id, journal_id, line_no, account_id, party_id, project_id, wps_code, description, debit, credit, currency, fx_rate, amount_fc)
  select org_id, v, line_no, account_id, party_id, project_id, wps_code, description, credit, debit, currency, fx_rate, amount_fc
  from acc_journal_lines where journal_id = p_id;
  update acc_journals set status = 'posted' where id = v;
  update acc_journals set reversed_by = v where id = p_id;
  return v;
end $$;

create or replace function public.acc_reverse_journal(p_id uuid, p_date date default current_date, p_note text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_org uuid; v_kind text;
begin
  select org_id, kind into v_org, v_kind from acc_journals where id = p_id and org_id = current_org();
  if v_org is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if not has_perm(v_org, 'acc.journal.post') then raise exception 'Yetkiniz yok: ters kayıt' using errcode = '42501'; end if;
  return acc__reverse(p_id, p_date, p_note);
end $$;

-- ───────────── Automatic entries ─────────────
-- Purchase invoice approved: Dr expense (per WPS) + Dr 191 / Cr 320 party.
create or replace function public.acc__post_invoice(p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  i invoices%rowtype; v_rate numeric; v_party uuid; v_lines jsonb := '[]'; g record;
  v_total numeric; v_left numeric; v_share numeric; v_sum numeric := 0; n int; k int := 0; v_name text;
begin
  select * into i from invoices where id = p_id;
  if not found or i.status not in ('approved','paid') then return null; end if;
  v_rate := acc_fx_rate(i.org_id, i.currency, i.invoice_date);
  v_party := acc__party_for_vendor(i.vendor_id);
  select name into v_name from vendors where id = i.vendor_id;
  select coalesce(sum(il.qty * il.unit_price), 0), count(distinct coalesce(il.wps_code, pl.wps_code, '')) into v_total, n
    from invoice_lines il left join po_lines pl on pl.id = il.po_line_id where il.invoice_id = p_id;
  v_left := i.net_amount;
  if v_total = 0 then
    v_lines := v_lines || jsonb_build_object('account', acc__rule(i.org_id, 'purchase_expense'), 'amount', round(i.net_amount * v_rate, 2),
      'project', i.project_id, 'text', 'Fatura ' || i.invoice_no, 'currency', i.currency, 'rate', v_rate, 'fc', i.net_amount);
    v_sum := round(i.net_amount * v_rate, 2);
  else
    for g in select coalesce(il.wps_code, pl.wps_code, '') wps, sum(il.qty * il.unit_price) amt
               from invoice_lines il left join po_lines pl on pl.id = il.po_line_id where il.invoice_id = p_id group by 1 order by 2 desc loop
      k := k + 1;
      v_share := case when k = n then v_left else round(i.net_amount * g.amt / v_total, 2) end;
      v_left := v_left - v_share;
      v_lines := v_lines || jsonb_build_object('account', acc__rule(i.org_id, 'purchase_expense'), 'amount', round(v_share * v_rate, 2),
        'project', i.project_id, 'wps', g.wps, 'text', 'Fatura ' || i.invoice_no, 'currency', i.currency, 'rate', v_rate, 'fc', v_share);
      v_sum := v_sum + round(v_share * v_rate, 2);
    end loop;
  end if;
  v_lines := v_lines || jsonb_build_object('account', acc__rule(i.org_id, 'purchase_vat'), 'amount', round(i.vat_amount * v_rate, 2),
    'text', 'KDV · fatura ' || i.invoice_no, 'currency', i.currency, 'rate', v_rate, 'fc', i.vat_amount);
  v_sum := v_sum + round(i.vat_amount * v_rate, 2);
  v_lines := v_lines || jsonb_build_object('account', acc__rule(i.org_id, 'payable'), 'amount', -v_sum, 'party', v_party, 'project', i.project_id,
    'text', 'Fatura ' || i.invoice_no, 'currency', i.currency, 'rate', v_rate, 'fc', i.net_amount + i.vat_amount);
  return acc__auto(i.org_id, i.invoice_date, 'Alış faturası ' || i.invoice_no || ' · ' || coalesce(v_name, ''), 'invoices', p_id, v_lines);
end $$;

-- Subcontractor progress payment approved: Dr cost (per WPS) + Dr 191 / Cr 326 retention, Cr 159 advance, Cr other, Cr 320 rest.
-- Same arithmetic as v_hakedis_payable (cumulative minus the previous cumulative).
create or replace function public.acc__post_hakedis(p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  h hakedis%rowtype; o po%rowtype; prev hakedis%rowtype; v_rate numeric; v_party uuid; v_lines jsonb := '[]'; g record;
  g_n numeric; g_p numeric := 0; e_n numeric; e_p numeric := 0; v_vat numeric; v_ret numeric; v_sum numeric := 0; v_txt text; x numeric;
begin
  select * into h from hakedis where id = p_id;
  if not found or h.status not in ('approved','paid') then return null; end if;
  select * into o from po where id = h.po_id;
  select * into prev from hakedis where po_id = h.po_id and period_no < h.period_no order by period_no desc limit 1;
  select coalesce(sum(cum_qty * unit_price), 0) into g_n from v_hakedis_lines where hakedis_id = h.id;
  select coalesce(sum(price_escalation), 0) into e_n from hakedis where po_id = h.po_id and period_no <= h.period_no;
  if prev.id is not null then
    select coalesce(sum(cum_qty * unit_price), 0) into g_p from v_hakedis_lines where hakedis_id = prev.id;
    select coalesce(sum(price_escalation), 0) into e_p from hakedis where po_id = h.po_id and period_no <= prev.period_no;
  end if;
  v_vat := (g_n + e_n) * h.vat_pct / 100 - case when prev.id is null then 0 else (g_p + e_p) * prev.vat_pct / 100 end;
  v_ret := g_n * h.retention_pct / 100 - case when prev.id is null then 0 else g_p * prev.retention_pct / 100 end;
  v_rate := acc_fx_rate(h.org_id, o.currency, h.period_end);
  v_party := acc__party_for_vendor(o.vendor_id);
  v_txt := o.number || ' hakediş #' || h.period_no;
  for g in select wps_code wps, sum((cum_qty - prev_qty) * unit_price) amt from v_hakedis_lines where hakedis_id = h.id group by 1 order by 1 loop
    x := round(g.amt * v_rate, 2);
    v_lines := v_lines || jsonb_build_object('account', acc__rule(h.org_id, 'subcontract_expense'), 'amount', x, 'project', o.project_id, 'wps', g.wps,
      'text', v_txt, 'currency', o.currency, 'rate', v_rate, 'fc', g.amt);
    v_sum := v_sum + x;
  end loop;
  x := round(h.price_escalation * v_rate, 2);
  v_lines := v_lines || jsonb_build_object('account', acc__rule(h.org_id, 'subcontract_expense'), 'amount', x, 'project', o.project_id,
    'text', 'Fiyat farkı · ' || v_txt, 'currency', o.currency, 'rate', v_rate, 'fc', h.price_escalation);
  v_sum := v_sum + x;
  x := round(v_vat * v_rate, 2);
  v_lines := v_lines || jsonb_build_object('account', acc__rule(h.org_id, 'purchase_vat'), 'amount', x, 'text', 'KDV · ' || v_txt, 'currency', o.currency, 'rate', v_rate, 'fc', v_vat);
  v_sum := v_sum + x;
  x := round(v_ret * v_rate, 2);
  v_lines := v_lines || jsonb_build_object('account', acc__rule(h.org_id, 'subcontract_retention'), 'amount', -x, 'party', v_party, 'project', o.project_id,
    'text', 'Teminat · ' || v_txt, 'currency', o.currency, 'rate', v_rate, 'fc', v_ret);
  v_sum := v_sum - x;
  x := round(h.advance_deduction * v_rate, 2);
  v_lines := v_lines || jsonb_build_object('account', acc__rule(h.org_id, 'subcontract_advance'), 'amount', -x, 'party', v_party, 'project', o.project_id,
    'text', 'Avans mahsubu · ' || v_txt, 'currency', o.currency, 'rate', v_rate, 'fc', h.advance_deduction);
  v_sum := v_sum - x;
  x := round(h.other_deductions * v_rate, 2);
  v_lines := v_lines || jsonb_build_object('account', acc__rule(h.org_id, 'subcontract_other'), 'amount', -x, 'project', o.project_id,
    'text', coalesce('Kesinti: ' || nullif(btrim(h.deduction_note), ''), 'Diğer kesinti') || ' · ' || v_txt, 'currency', o.currency, 'rate', v_rate, 'fc', h.other_deductions);
  v_sum := v_sum - x;
  v_lines := v_lines || jsonb_build_object('account', acc__rule(h.org_id, 'payable'), 'amount', -v_sum, 'party', v_party, 'project', o.project_id,
    'text', v_txt, 'currency', o.currency, 'rate', v_rate, 'fc', round(v_sum / v_rate, 2));
  return acc__auto(h.org_id, h.period_end, 'Taşeron hakedişi ' || v_txt, 'hakedis', p_id, v_lines);
end $$;

-- Payment: Dr 320 party (at the rate of the document) / Cr bank (at the rate of the day); difference to exchange gain / loss.
create or replace function public.acc__post_payment(p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  p fin_payments%rowtype; v_cur text; v_vendor uuid; v_project uuid; v_doc date; v_ref text;
  r_doc numeric; r_pay numeric; dr numeric; cr numeric; v_party uuid; v_lines jsonb;
begin
  select * into p from fin_payments where id = p_id;
  if not found then return null; end if;
  if p.invoice_id is not null then
    select currency, vendor_id, project_id, invoice_date, 'fatura ' || invoice_no into v_cur, v_vendor, v_project, v_doc, v_ref from invoices where id = p.invoice_id;
  else
    select o.currency, o.vendor_id, o.project_id, h.period_end, o.number || ' hakediş #' || h.period_no into v_cur, v_vendor, v_project, v_doc, v_ref
      from hakedis h join po o on o.id = h.po_id where h.id = p.hakedis_id;
  end if;
  r_doc := acc_fx_rate(p.org_id, v_cur, v_doc);
  r_pay := acc_fx_rate(p.org_id, v_cur, p.paid_on);
  dr := round(p.amount * r_doc, 2); cr := round(p.amount * r_pay, 2);
  v_party := acc__party_for_vendor(v_vendor);
  v_lines := jsonb_build_array(
    jsonb_build_object('account', acc__rule(p.org_id, 'payable'), 'amount', dr, 'party', v_party, 'project', v_project, 'text', 'Ödeme · ' || v_ref, 'currency', v_cur, 'rate', r_doc, 'fc', p.amount),
    jsonb_build_object('account', acc__cash_gl(p.org_id, p.cash_account_id), 'amount', -cr, 'text', 'Ödeme · ' || v_ref, 'currency', v_cur, 'rate', r_pay, 'fc', p.amount));
  if cr > dr then v_lines := v_lines || jsonb_build_object('account', acc__rule(p.org_id, 'fx_loss'), 'amount', cr - dr, 'text', 'Kur farkı · ' || v_ref);
  elsif dr > cr then v_lines := v_lines || jsonb_build_object('account', acc__rule(p.org_id, 'fx_gain'), 'amount', cr - dr, 'text', 'Kur farkı · ' || v_ref); end if;
  return acc__auto(p.org_id, p.paid_on, 'Ödeme · ' || v_ref || coalesce(' · ' || p.note, ''), 'fin_payments', p_id, v_lines);
end $$;

-- Sales invoice issued: Dr 120 / 126 / 193 / 340 / other · Cr 600 / 391 (VAT net of withholding).
create or replace function public.acc__post_sales(p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare s acc_sales_invoices%rowtype; r numeric; v_lines jsonb := '[]'; v_sum numeric := 0; x numeric; t text;
begin
  select * into s from acc_sales_invoices where id = p_id;
  if not found or s.status not in ('issued','paid') then return null; end if;
  r := acc_fx_rate(s.org_id, s.currency, s.invoice_date);
  t := 'Satış faturası ' || s.number;
  x := round(s.net_amount * r, 2); v_sum := v_sum - x;
  v_lines := v_lines || jsonb_build_object('account', acc__rule(s.org_id, 'sales_revenue'), 'amount', -x, 'party', s.party_id, 'project', s.project_id, 'text', t, 'currency', s.currency, 'rate', r, 'fc', s.net_amount);
  x := round((s.vat_amount - s.vat_withheld) * r, 2); v_sum := v_sum - x;
  v_lines := v_lines || jsonb_build_object('account', acc__rule(s.org_id, 'sales_vat'), 'amount', -x, 'text', 'KDV · ' || t, 'currency', s.currency, 'rate', r, 'fc', s.vat_amount - s.vat_withheld);
  x := round(s.retention * r, 2); v_sum := v_sum + x;
  v_lines := v_lines || jsonb_build_object('account', acc__rule(s.org_id, 'sales_retention'), 'amount', x, 'party', s.party_id, 'project', s.project_id, 'text', 'Teminat · ' || t, 'currency', s.currency, 'rate', r, 'fc', s.retention);
  x := round(s.withholding * r, 2); v_sum := v_sum + x;
  v_lines := v_lines || jsonb_build_object('account', acc__rule(s.org_id, 'sales_withholding'), 'amount', x, 'party', s.party_id, 'text', 'Stopaj · ' || t, 'currency', s.currency, 'rate', r, 'fc', s.withholding);
  x := round(s.advance_recovery * r, 2); v_sum := v_sum + x;
  v_lines := v_lines || jsonb_build_object('account', acc__rule(s.org_id, 'sales_advance'), 'amount', x, 'party', s.party_id, 'project', s.project_id, 'text', 'Avans mahsubu · ' || t, 'currency', s.currency, 'rate', r, 'fc', s.advance_recovery);
  x := round(s.other_deductions * r, 2); v_sum := v_sum + x;
  v_lines := v_lines || jsonb_build_object('account', acc__rule(s.org_id, 'sales_other'), 'amount', x, 'party', s.party_id, 'project', s.project_id, 'text', 'Kesinti · ' || t, 'currency', s.currency, 'rate', r, 'fc', s.other_deductions);
  v_lines := v_lines || jsonb_build_object('account', acc__rule(s.org_id, 'receivable'), 'amount', -v_sum, 'party', s.party_id, 'project', s.project_id, 'text', t, 'currency', s.currency, 'rate', r, 'fc', s.receivable);
  return acc__auto(s.org_id, s.invoice_date, t || ' · ' || s.description, 'acc_sales_invoices', p_id, v_lines);
end $$;

-- Collection: Dr bank / Cr 120 (invoice, on account) or 340 (advance).
create or replace function public.acc__post_receipt(p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare c acc_receipts%rowtype; r_doc numeric; r_pay numeric; dr numeric; cr numeric; v_lines jsonb; v_doc date; v_project uuid; t text;
begin
  select * into c from acc_receipts where id = p_id;
  if not found or c.status <> 'posted' then return null; end if;
  select invoice_date, project_id into v_doc, v_project from acc_sales_invoices where id = c.sales_invoice_id;
  r_doc := acc_fx_rate(c.org_id, c.currency, coalesce(v_doc, c.received_on));
  r_pay := acc_fx_rate(c.org_id, c.currency, c.received_on);
  dr := round(c.amount * r_pay, 2); cr := round(c.amount * r_doc, 2);
  t := 'Tahsilat ' || c.number;
  v_lines := jsonb_build_array(
    jsonb_build_object('account', acc__cash_gl(c.org_id, c.cash_account_id), 'amount', dr, 'text', t, 'currency', c.currency, 'rate', r_pay, 'fc', c.amount),
    jsonb_build_object('account', acc__rule(c.org_id, case when c.kind = 'advance' then 'sales_advance' else 'receivable' end), 'amount', -cr,
      'party', c.party_id, 'project', v_project, 'text', t, 'currency', c.currency, 'rate', r_doc, 'fc', c.amount));
  if dr > cr then v_lines := v_lines || jsonb_build_object('account', acc__rule(c.org_id, 'fx_gain'), 'amount', cr - dr, 'text', 'Kur farkı · ' || t);
  elsif cr > dr then v_lines := v_lines || jsonb_build_object('account', acc__rule(c.org_id, 'fx_loss'), 'amount', cr - dr, 'text', 'Kur farkı · ' || t); end if;
  return acc__auto(c.org_id, c.received_on, t || coalesce(' · ' || c.note, ''), 'acc_receipts', p_id, v_lines);
end $$;

-- Reverse the automatic entry of a source (cancelled document, deleted payment), dated today.
create or replace function public.acc__unpost(p_table text, p_id uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  select id into v from acc_journals where source_table = p_table and source_id = p_id and kind = 'auto' and reversed_by is null;
  if v is not null then perform acc__reverse(v, current_date, p_note); end if;
end $$;

create or replace function public.acc_on_source() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'fin_payments' then
    if tg_op = 'INSERT' then
      if new.cash_account_id is not null and not exists (select 1 from acc_cash_accounts where id = new.cash_account_id and org_id = new.org_id) then
        raise exception 'reference to another organisation';
      end if;
      perform acc__post_payment(new.id);
    elsif tg_op = 'DELETE' then perform acc__unpost('fin_payments', old.id, 'ödeme silindi');
    end if;
  elsif new.status in ('approved','paid') and (tg_op = 'INSERT' or old.status not in ('approved','paid')) then
    if tg_table_name = 'invoices' then perform acc__post_invoice(new.id); else perform acc__post_hakedis(new.id); end if;
  end if;
  return null;
end $$;
create trigger zz_acc_post after insert or update of status on public.invoices for each row execute function public.acc_on_source();
create trigger zz_acc_post after insert or update of status on public.hakedis for each row execute function public.acc_on_source();
create trigger zz_acc_post after insert or delete on public.fin_payments for each row execute function public.acc_on_source();

-- ───────────── Sales invoices ─────────────
create or replace function public.acc_sales_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_paid numeric; v_recv numeric; v_old numeric;
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then raise exception 'Kesilmiş satış faturası silinemez; iptal edin'; end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    if new.status not in ('draft','issued') then raise exception 'Satış faturası taslak ya da kesilmiş açılır'; end if;
    if new.number is null then new.number := acc__next(new.org_id, 'SF', extract(year from new.invoice_date)::int); end if;
  elsif old.status = 'draft' then
    if new.number is distinct from old.number then raise exception 'Fatura numarası değiştirilemez'; end if;
    if new.status not in ('draft','issued') then raise exception 'Taslak fatura önce kesilir'; end if;
  else
    -- Issued: content is frozen. Status follows collections, or the invoice is cancelled.
    if (to_jsonb(new) - array['status','cancelled_by','cancelled_at','cancel_reason','receivable'])
       <> (to_jsonb(old) - array['status','cancelled_by','cancelled_at','cancel_reason','receivable']) then
      raise exception 'Kesilmiş satış faturası değiştirilemez; iptal edip yenisini kesin';
    end if;
    -- Generated columns are not computed yet in a BEFORE trigger: compute the receivable here.
    v_old := old.net_amount + old.vat_amount - old.vat_withheld - old.withholding - old.retention - old.advance_recovery - old.other_deductions;
    select coalesce(sum(amount), 0) into v_paid from acc_receipts where sales_invoice_id = old.id and status = 'posted';
    if old.status = new.status then return new; end if;
    if old.status = 'issued' and new.status = 'paid' and v_paid >= v_old - 0.005 then return new; end if;
    if old.status = 'paid' and new.status = 'issued' and v_paid < v_old - 0.005 then return new; end if;
    if old.status = 'issued' and new.status = 'cancelled' then
      if v_paid > 0 then raise exception 'Tahsilatı olan fatura iptal edilemez; önce tahsilatı iptal edin'; end if;
      if btrim(coalesce(new.cancel_reason, '')) = '' then raise exception 'İptal gerekçesi yazın'; end if;
      new.cancelled_by := auth.uid(); new.cancelled_at := now();
      return new;
    end if;
    raise exception 'Bu satış faturasında bu işlem yapılamaz';
  end if;
  if new.status = 'issued' then
    v_recv := new.net_amount + new.vat_amount - new.vat_withheld - new.withholding - new.retention - new.advance_recovery - new.other_deductions;
    if v_recv < 0 then raise exception 'Kesintiler fatura tutarını aşıyor'; end if;
    if new.net_amount <= 0 then raise exception 'Fatura tutarı sıfır olamaz'; end if;
    new.issued_by := auth.uid(); new.issued_at := now();
  end if;
  return new;
end $$;
create trigger acc_sales_guard before insert or update or delete on public.acc_sales_invoices for each row execute function public.acc_sales_guard();

create or replace function public.acc_sales_post() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'issued' and (tg_op = 'INSERT' or old.status = 'draft') then perform acc__post_sales(new.id);
  elsif tg_op = 'UPDATE' and new.status = 'cancelled' and old.status <> 'cancelled' then
    perform acc__unpost('acc_sales_invoices', new.id, 'fatura iptal: ' || new.cancel_reason);
  end if;
  return null;
end $$;
create trigger zz_acc_post after insert or update of status on public.acc_sales_invoices for each row execute function public.acc_sales_post();

-- Client progress billing (certified) → sales invoice. Same arithmetic as billingCalc in src/lib/finance.ts.
-- When the client certified a different amount, the difference goes to "other deductions".
create or replace function public.acc_invoice_from_billing(p_billing uuid, p_date date default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  b fin_client_billings%rowtype; k fin_prime_contracts%rowtype; v_party uuid; v uuid;
  cum numeric; prv numeric; base numeric; ret numeric; wh numeric; vat numeric; vwh numeric; pay numeric; other numeric;
begin
  select * into b from fin_client_billings where id = p_billing and org_id = current_org();
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  if not has_perm(b.org_id, 'acc.sales_invoice.post') then raise exception 'Yetkiniz yok: satış faturası' using errcode = '42501'; end if;
  if b.status not in ('certified','paid') then raise exception 'Satış faturası işverenin onayladığı hakedişten kesilir'; end if;
  select id into v from acc_sales_invoices where billing_id = b.id and status <> 'cancelled';
  if v is not null then return v; end if;
  select * into k from fin_prime_contracts where id = b.contract_id;
  v_party := k.party_id;
  if v_party is null then
    if btrim(coalesce(k.client_name, '')) = '' then raise exception 'Sözleşmede işveren (cari) seçilmemiş'; end if;
    select id into v_party from acc_parties where org_id = b.org_id and lower(name) = lower(btrim(k.client_name)) limit 1;
    if v_party is null then
      insert into acc_parties(org_id, name, kind) values (b.org_id, btrim(k.client_name), 'customer') returning id into v_party;
    end if;
    update fin_prime_contracts set party_id = v_party where id = k.id;
  end if;
  select coalesce(sum(s.amount * l.cum_pct / 100), 0),
         coalesce(sum(s.amount * coalesce((select pl.cum_pct from fin_client_billing_lines pl join fin_client_billings pb on pb.id = pl.billing_id
                                           where pb.contract_id = b.contract_id and pb.period_no = b.period_no - 1 and pl.sov_id = l.sov_id), 0) / 100), 0)
    into cum, prv
    from fin_client_billing_lines l join fin_prime_sov s on s.id = l.sov_id where l.billing_id = b.id;
  base := round(cum - prv + coalesce(b.escalation_amount, 0), 2);
  ret  := round(base * b.retention_pct / 100, 2);
  wh   := round(case when k.withholding_enabled then base * k.withholding_pct / 100 else 0 end, 2);
  vat  := round((base - b.advance_recovery) * b.vat_pct / 100, 2);
  vwh  := round(case when k.vat_wh_enabled and k.vat_wh_den > 0 then vat * k.vat_wh_num / k.vat_wh_den else 0 end, 2);
  pay  := base + vat - vwh - ret - wh - b.advance_recovery - b.other_deductions;
  other := b.other_deductions + case when b.certified_amount is not null then pay - b.certified_amount else 0 end;
  insert into acc_sales_invoices(org_id, party_id, project_id, billing_id, invoice_date, due_date, currency, description,
    net_amount, vat_pct, vat_amount, vat_withheld, withholding, retention, advance_recovery, other_deductions, status)
  values (b.org_id, v_party, k.project_id, b.id, coalesce(p_date, b.certified_at::date, current_date),
    greatest(b.due_date, coalesce(p_date, b.certified_at::date, current_date)), k.currency,
    k.number || ' · ' || k.title || ' · IPA-' || lpad(b.period_no::text, 2, '0'),
    base, b.vat_pct, vat, vwh, wh, ret, b.advance_recovery, round(other, 2), 'issued')
  returning id into v;
  return v;
end $$;

-- ───────────── Collections ─────────────
create or replace function public.acc_receipt_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare s acc_sales_invoices%rowtype; v_paid numeric;
begin
  if tg_op = 'DELETE' then raise exception 'Tahsilat silinmez; iptal edin'; end if;
  if tg_op = 'INSERT' then
    if new.status <> 'posted' then raise exception 'Tahsilat kayıtlı açılır'; end if;
    if new.sales_invoice_id is not null then
      select * into s from acc_sales_invoices where id = new.sales_invoice_id for update;
      if s.status <> 'issued' then raise exception 'Yalnız kesilmiş ve kapanmamış faturaya tahsilat girilir'; end if;
      if s.party_id <> new.party_id then raise exception 'Tahsilatın carisi faturanın carisi olmalı'; end if;
      if s.currency <> new.currency then raise exception 'Tahsilat faturanın para biriminde girilir (%)', s.currency; end if;
      select coalesce(sum(amount), 0) into v_paid from acc_receipts where sales_invoice_id = s.id and status = 'posted';
      if new.amount > s.receivable - v_paid + 0.005 then raise exception 'Tahsilat açık tutarı aşıyor (açık %)', s.receivable - v_paid; end if;
    end if;
    if new.number is null then new.number := acc__next(new.org_id, 'TH', extract(year from new.received_on)::int); end if;
    return new;
  end if;
  if (to_jsonb(new) - array['status','cancelled_by','cancelled_at','cancel_reason']) <> (to_jsonb(old) - array['status','cancelled_by','cancelled_at','cancel_reason'])
     or not (old.status = 'posted' and new.status = 'cancelled') then
    raise exception 'Tahsilat değiştirilemez; iptal edip yeniden girin';
  end if;
  if btrim(coalesce(new.cancel_reason, '')) = '' then raise exception 'İptal gerekçesi yazın'; end if;
  new.cancelled_by := auth.uid(); new.cancelled_at := now();
  return new;
end $$;
create trigger acc_receipt_guard before insert or update or delete on public.acc_receipts for each row execute function public.acc_receipt_guard();

create or replace function public.acc_receipt_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare s acc_sales_invoices%rowtype; v_paid numeric;
begin
  if tg_op = 'INSERT' then perform acc__post_receipt(new.id);
  else perform acc__unpost('acc_receipts', new.id, 'tahsilat iptal: ' || new.cancel_reason); end if;
  if new.sales_invoice_id is not null then
    select * into s from acc_sales_invoices where id = new.sales_invoice_id;
    select coalesce(sum(amount), 0) into v_paid from acc_receipts where sales_invoice_id = s.id and status = 'posted';
    if s.status = 'issued' and v_paid >= s.receivable - 0.005 then
      update acc_sales_invoices set status = 'paid' where id = s.id;
      -- The client billing it came from is collected too.
      if s.billing_id is not null then
        update fin_client_billings set status = 'paid', paid_date = new.received_on, paid_amount = v_paid where id = s.billing_id and status = 'certified';
      end if;
    elsif s.status = 'paid' and v_paid < s.receivable - 0.005 then
      update acc_sales_invoices set status = 'issued' where id = s.id;
    end if;
  end if;
  return null;
end $$;
create trigger zz_acc_post after insert or update of status on public.acc_receipts for each row execute function public.acc_receipt_after();

-- Approved records of before this module (or of a time the module was off) get their entries. Closed periods are skipped.
create or replace function public.acc_post_missing() returns table(source text, posted int, skipped int)
language plpgsql security definer set search_path = public as $$
declare v_org uuid := current_org(); r record; ok int; bad int;
begin
  if not has_perm(v_org, 'acc.setup.manage') then raise exception 'Yetkiniz yok: eksik fişler' using errcode = '42501'; end if;
  for source in select unnest(array['invoices','hakedis','fin_payments','acc_sales_invoices','acc_receipts']) loop
    ok := 0; bad := 0;
    for r in execute format($q$select t.id from public.%I t where t.org_id = $1
               and not exists (select 1 from acc_journals j where j.source_table = %L and j.source_id = t.id and j.kind = 'auto') %s$q$,
             source, source, case source when 'invoices' then $c$and t.status in ('approved','paid')$c$
                                         when 'hakedis' then $c$and t.status in ('approved','paid')$c$
                                         when 'acc_sales_invoices' then $c$and t.status in ('issued','paid')$c$
                                         when 'acc_receipts' then $c$and t.status = 'posted'$c$ else '' end) using v_org loop
      begin
        case source
          when 'invoices' then perform acc__post_invoice(r.id);
          when 'hakedis' then perform acc__post_hakedis(r.id);
          when 'fin_payments' then perform acc__post_payment(r.id);
          when 'acc_sales_invoices' then perform acc__post_sales(r.id);
          else perform acc__post_receipt(r.id);
        end case;
        ok := ok + 1;
      exception when others then bad := bad + 1;
      end;
    end loop;
    posted := ok; skipped := bad;
    return next;
  end loop;
end $$;

-- ───────────── Reports (row rules of the reader apply) ─────────────
create view public.v_acc_lines with (security_invoker = true) as
select l.id, l.org_id, l.journal_id, j.number, j.entry_date, j.description as journal_text, j.kind, j.source_table, j.source_id,
       l.line_no, l.account_id, a.code as account_code, a.name as account_name, l.party_id, p.code as party_code, p.name as party_name,
       l.project_id, l.wps_code, l.description, l.debit, l.credit, l.currency, l.fx_rate, l.amount_fc
from public.acc_journal_lines l
join public.acc_journals j on j.id = l.journal_id and j.status = 'posted'
join public.acc_accounts a on a.id = l.account_id
left join public.acc_parties p on p.id = l.party_id;

create view public.v_acc_cash_balances with (security_invoker = true) as
select c.id, c.org_id, c.kind, c.name, c.bank_name, c.branch, c.iban, c.currency, c.is_default, c.is_active, a.code as account_code,
       coalesce(sum(l.debit - l.credit), 0) as balance,
       coalesce(sum(case when l.currency = c.currency and c.currency <> 'TRY' then sign(l.debit - l.credit) * l.amount_fc end), 0) as balance_fc
from public.acc_cash_accounts c
join public.acc_accounts a on a.id = c.account_id
left join public.acc_journal_lines l on l.account_id = c.account_id
  and exists (select 1 from public.acc_journals j where j.id = l.journal_id and j.status = 'posted')
group by c.id, a.code;

create view public.v_acc_party_balances with (security_invoker = true) as
select p.id, p.org_id, p.code, p.name, p.kind, p.tax_no, p.is_active, p.vendor_id,
       coalesce(sum(l.debit), 0) as debit, coalesce(sum(l.credit), 0) as credit, coalesce(sum(l.debit - l.credit), 0) as balance
from public.acc_parties p left join public.v_acc_lines l on l.party_id = p.id
group by p.id;

-- Open items with age: receivables from sales invoices, payables from approved invoices and progress payments.
create view public.v_acc_aging with (security_invoker = true) as
with items as (
  select 'receivable'::text as side, s.party_id, p.name as party_name, 'sales_invoice'::text as doc_type, s.id as doc_id, s.number as ref,
         s.invoice_date as doc_date, coalesce(s.due_date, s.invoice_date) as due_date, s.currency,
         s.receivable - coalesce((select sum(r.amount) from public.acc_receipts r where r.sales_invoice_id = s.id and r.status = 'posted'), 0) as open_amount
  from public.acc_sales_invoices s join public.acc_parties p on p.id = s.party_id where s.status = 'issued'
  union all
  select 'payable', p.id, coalesce(p.name, v.name), x.kind, x.id, x.ref, x.due_date, coalesce(x.due_date, current_date), x.currency, x.open_amount
  from public.v_payables x left join public.vendors v on v.id = x.vendor_id left join public.acc_parties p on p.vendor_id = x.vendor_id
  where x.open_amount > 0.005
)
select items.*, current_date - due_date as days_overdue,
       case when current_date - due_date <= 0 then 'not_due' when current_date - due_date <= 30 then '0-30'
            when current_date - due_date <= 60 then '31-60' when current_date - due_date <= 90 then '61-90' else '90+' end as bucket
from items where open_amount > 0.005;

-- Trial balance. Level 1 = main account (3 digits, sub-accounts summed), level 2 = every account.
-- Opening = everything posted before p_from (no year-end closing entries yet). Totals of the four columns always tie.
create or replace function public.acc_trial_balance(p_from date, p_to date, p_level int default 1)
returns table(code text, name text, open_debit numeric, open_credit numeric, debit numeric, credit numeric, close_debit numeric, close_credit numeric)
language sql stable as $$
  with l as (
    select case when p_level = 1 then left(a.code, 3) else a.code end as code,
           sum(case when j.entry_date < p_from then jl.debit - jl.credit else 0 end) as o,
           sum(case when j.entry_date >= p_from then jl.debit else 0 end) as d,
           sum(case when j.entry_date >= p_from then jl.credit else 0 end) as c
    from public.acc_journal_lines jl
    join public.acc_journals j on j.id = jl.journal_id and j.status = 'posted' and j.entry_date <= p_to
    join public.acc_accounts a on a.id = jl.account_id
    where jl.org_id = public.current_org()
    group by 1)
  select l.code, coalesce(a.name, public.acc_group_name(left(l.code, 2))),
         greatest(l.o, 0), greatest(-l.o, 0), l.d, l.c, greatest(l.o + l.d - l.c, 0), greatest(-(l.o + l.d - l.c), 0)
  from l left join public.acc_accounts a on a.org_id = public.current_org() and a.code = l.code
  order by l.code;
$$;

-- Ledger of one account (with its sub-accounts) or one party, with opening and running balance.
create or replace function public.acc_ledger(p_account text, p_party uuid, p_from date, p_to date)
returns table(entry_date date, journal_id uuid, number text, account_code text, party_name text, description text, debit numeric, credit numeric, balance numeric)
language sql stable as $$
  with base as (
    select * from public.v_acc_lines v
    where v.org_id = public.current_org() and v.entry_date <= p_to
      and (p_account is null or v.account_code = p_account or v.account_code like p_account || '.%')
      and (p_party is null or v.party_id = p_party)),
  opening as (select coalesce(sum(debit - credit), 0) as o from base where entry_date < p_from)
  select p_from, null::uuid, null::text, null::text, null::text, 'Devir'::text,
         greatest((select o from opening), 0), greatest(-(select o from opening), 0), (select o from opening)
  union all
  select * from (
    select b.entry_date, b.journal_id, b.number, b.account_code, b.party_name, coalesce(b.description, b.journal_text), b.debit, b.credit,
           (select o from opening) + sum(b.debit - b.credit) over (order by b.entry_date, b.number, b.line_no rows unbounded preceding)
    from base b where b.entry_date >= p_from order by b.entry_date, b.number, b.line_no) x;
$$;

-- Balance sheet at a date, by Tekdüzen group. Unclosed results of classes 6 and 7 are shown as profit / loss.
create or replace function public.acc_balance_sheet(p_date date)
returns table(side text, class text, grp text, grp_name text, amount numeric)
language sql stable as $$
  with b as (
    select left(v.account_code, 1) as cls, left(v.account_code, 2) as grp, sum(v.debit - v.credit) as net
    from public.v_acc_lines v where v.org_id = public.current_org() and v.entry_date <= p_date group by 1, 2)
  select case when cls in ('1','2') then 'assets' else 'liabilities' end, cls, grp, public.acc_group_name(grp),
         case when cls in ('1','2') then net else -net end
  from b where cls in ('1','2','3','4','5') and net <> 0
  union all
  select 'liabilities', '5', '59', 'Dönem kârı / zararı (kapanış yapılmamış)', -sum(net) from b where cls in ('6','7') having sum(net) <> 0
  order by 1, 3;
$$;

-- Income statement for a date range: classes 6 and 7 by group; amount = credit - debit (income +, expense -).
create or replace function public.acc_income_statement(p_from date, p_to date)
returns table(grp text, grp_name text, amount numeric)
language sql stable as $$
  select left(v.account_code, 2), public.acc_group_name(left(v.account_code, 2)), sum(v.credit - v.debit)
  from public.v_acc_lines v
  where v.org_id = public.current_org() and v.entry_date between p_from and p_to and left(v.account_code, 1) in ('6','7')
  group by 1 order by 1;
$$;

grant select on public.v_acc_lines, public.v_acc_cash_balances, public.v_acc_party_balances, public.v_acc_aging to authenticated;

-- ───────────── Function rights ─────────────
revoke all on function public.acc__next(uuid, text, int, int), public.acc__ensure_year(uuid, int), public.acc__seed_chart(uuid),
  public.acc__profiles(uuid), public.acc__party_for_vendor(uuid), public.acc__rule(uuid, text), public.acc__cash_gl(uuid, uuid),
  public.acc__auto(uuid, date, text, text, uuid, jsonb), public.acc__reverse(uuid, date, text), public.acc__post_invoice(uuid),
  public.acc__post_hakedis(uuid), public.acc__post_payment(uuid), public.acc__post_sales(uuid), public.acc__post_receipt(uuid),
  public.acc__unpost(text, uuid, text), public.acc_fx_rate(uuid, text, date), public.acc_period_closed(uuid, date)
  from public, anon, authenticated;
revoke all on function public.acc_open_year(int), public.acc_install_chart(), public.acc_reverse_journal(uuid, date, text),
  public.acc_invoice_from_billing(uuid, date), public.acc_post_missing(),
  public.acc_trial_balance(date, date, int), public.acc_ledger(text, uuid, date, date), public.acc_balance_sheet(date),
  public.acc_income_statement(date, date) from public, anon;
grant execute on function public.acc_open_year(int), public.acc_install_chart(), public.acc_reverse_journal(uuid, date, text),
  public.acc_invoice_from_billing(uuid, date), public.acc_post_missing(),
  public.acc_trial_balance(date, date, int), public.acc_ledger(text, uuid, date, date), public.acc_balance_sheet(date),
  public.acc_income_statement(date, date) to authenticated;
