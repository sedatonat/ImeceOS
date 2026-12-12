-- 0055 · E-documents (e-invoice, e-archive, e-despatch), payroll and SGK files.
-- E-belge (e-fatura, e-arşiv, e-irsaliye) sağlayıcıdan bağımsız; bordro parametreleri tarihli; SGK dosyası üretilir.
--
-- Principles (docs/FELSEFE.md madde 9): the law is a replaceable part.
--   * The e-document provider is chosen per organisation; secrets never sit in the database,
--     only the prefix of server environment variables (EDOC_...) that hold them.
--   * Payroll parameters carry a start date and a named responsible person; built-in rows are examples to verify.
--   * Pay data (wage, TCKN, IBAN) has its own permission that no standard profile carries.

insert into public.modules(code, name_en, name_tr, is_core) values
  ('edoc', 'E-documents', 'E-belge', false), ('payroll', 'Payroll', 'Bordro', false)
on conflict (code) do nothing;
insert into public.org_modules(org_id, module)
  select o.id, m from public.organizations o cross join (values ('edoc'), ('payroll')) v(m)
on conflict do nothing;

-- Action names avoid create/change/delete/decide: the standard profile picks those up automatically.
insert into public.permissions(key, module, name_en, name_tr)
  select k, split_part(k, '.', 1), en, tr from (values
    ('edoc.documents.view',    'E-documents: see',                         'E-belge: gör'),
    ('edoc.documents.prepare', 'E-documents: prepare drafts',              'E-belge: taslak hazırla'),
    ('edoc.documents.send',    'E-documents: send and cancel',             'E-belge: gönder, iptal et'),
    ('edoc.inbox.answer',      'Incoming e-invoice: accept or reject',     'Gelen e-fatura: kabul / red'),
    ('edoc.settings.manage',   'E-document provider settings',             'E-belge sağlayıcı ayarı'),
    ('payroll.runs.view',      'Payroll: see periods and slips',           'Bordro: dönem ve döküm gör'),
    ('payroll.runs.calculate', 'Payroll: open and calculate a period',     'Bordro: dönem aç, hesapla'),
    ('payroll.runs.approve',   'Payroll: approve a period',                'Bordro: dönemi onayla'),
    ('payroll.params.manage',  'Payroll parameters and settings: change',  'Bordro parametreleri ve ayarı: değiştir'),
    ('payroll.pay.view',       'Pay card: see wage, ID number and IBAN',   'Ücret kartı: ücret, TCKN, IBAN gör'),
    ('payroll.pay.manage',     'Pay card: change',                         'Ücret kartı: değiştir')) v(k, en, tr)
on conflict (key) do nothing;

-- Profiles: organisation admin and finance approver handle e-documents; "Bordro" profile handles payroll.
-- The organisation admin does not see pay data until the "Bordro" profile is given (like personnel files).
create or replace function public.core_edoc_payroll_profiles(p_org uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  insert into profile_permissions(org_id, profile_id, permission)
    select p_org, p.id, k.key from access_profiles p cross join permissions k
    where p.org_id = p_org and k.module = 'edoc'
      and ((p.is_system and p.code = 'org_admin') or p.code = 'finance_approver')
  on conflict do nothing;
  insert into access_profiles(org_id, code, name) values (p_org, 'payroll_staff', 'Bordro')
    on conflict (org_id, code) do nothing returning id into v;
  if v is not null then
    insert into profile_permissions(org_id, profile_id, permission)
      select p_org, v, key from permissions where module = 'payroll' or key = 'hr.employees.view'
    on conflict do nothing;
  end if;
end $$;
revoke all on function public.core_edoc_payroll_profiles(uuid) from public, anon, authenticated;

create or replace function public.core_new_org_edoc_payroll() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform core_edoc_payroll_profiles(new.id); return null; end $$;
-- Deferred: the administrator and finance profiles are created after the organisation row.
create constraint trigger organizations_edoc_payroll after insert on public.organizations
  deferrable initially deferred for each row execute function public.core_new_org_edoc_payroll();
select public.core_edoc_payroll_profiles(id) from public.organizations;

-- ═════════════════════════════ E-belge ═════════════════════════════

create table public.edoc_settings (
  org_id          uuid primary key default public.current_org() references public.organizations(id),
  provider        text not null default 'mock' check (provider ~ '^[a-z][a-z0-9_]{1,30}$'),
  test_mode       boolean not null default true,
  -- Only a NAME prefix: the server reads <prefix>_USERNAME, _PASSWORD, _URL, _ORG_ID from its environment.
  env_prefix      text check (env_prefix ~ '^EDOC_[A-Z0-9_]{2,40}$'),
  sender_vkn      text check (sender_vkn ~ '^[0-9]{10,11}$'),
  sender_name     text,
  tax_office      text,
  street          text,
  district        text,
  city            text,
  invoice_prefix  text not null default 'IME' check (invoice_prefix ~ '^[A-Z0-9]{3}$'),
  archive_prefix  text not null default 'IMA' check (archive_prefix ~ '^[A-Z0-9]{3}$'),
  despatch_prefix text not null default 'IMI' check (despatch_prefix ~ '^[A-Z0-9]{3}$'),
  responsible     text,
  updated_by      uuid default auth.uid(),
  updated_at      timestamptz not null default now(),
  check (provider = 'mock' or env_prefix is not null)
);

create table public.edoc_counters (
  org_id uuid not null references public.organizations(id) on delete cascade,
  prefix text not null,
  year   int not null,
  n      bigint not null default 0,
  primary key (org_id, prefix, year)
);

create table public.edoc_documents (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null default public.current_org() references public.organizations(id),
  kind           text not null check (kind in ('efatura','earsiv','eirsaliye')),
  scenario       text not null default 'TEMEL' check (scenario in ('TEMEL','TICARI')),
  type_code      text not null default 'SATIS' check (type_code in ('SATIS','TEVKIFAT','ISTISNA','IADE','SEVK')),
  status         text not null default 'draft' check (status in ('draft','queued','sent','accepted','rejected','cancelled')),
  ettn           uuid not null default gen_random_uuid(),
  number         text check (number ~ '^[A-Z0-9]{3}[0-9]{13}$'),
  issue_date     date not null default current_date,
  currency       text not null default 'TRY' check (currency ~ '^[A-Z]{3}$'),
  fx_rate        numeric(18,6) check (fx_rate > 0),
  receiver_vkn   text not null check (receiver_vkn ~ '^[0-9]{10,11}$'),
  receiver_name  text not null check (btrim(receiver_name) <> ''),
  line_total     numeric(18,2),
  tax_total      numeric(18,2),
  withheld_total numeric(18,2),
  payable_amount numeric(18,2),
  data           jsonb not null default '{}'::jsonb,   -- the source-independent invoice / despatch object
  xml            text,
  source_type    text not null default 'manual' check (source_type in ('client_billing','sales_invoice','shipment','manual')),
  source_id      uuid,
  provider       text,
  provider_ref   text,
  answer_note    text,
  created_by     uuid not null default auth.uid(),
  created_at     timestamptz not null default now(),
  queued_at      timestamptz,
  sent_at        timestamptz,
  answered_at    timestamptz,
  unique (org_id, ettn), unique (org_id, number), unique (org_id, id),
  check ((kind = 'eirsaliye') = (type_code = 'SEVK')),
  check (status = 'draft' or (number is not null and xml is not null))
);
-- One live e-document per source record (a rejected or cancelled one may be issued again).
create unique index edoc_documents_one_per_source on public.edoc_documents(org_id, kind, source_type, source_id)
  where source_id is not null and status not in ('rejected','cancelled');

create table public.edoc_inbox (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null default public.current_org() references public.organizations(id),
  kind           text not null default 'efatura' check (kind in ('efatura','eirsaliye')),
  scenario       text not null default 'TEMEL' check (scenario in ('TEMEL','TICARI')),
  ettn           uuid not null,
  number         text,
  sender_vkn     text not null,
  sender_name    text not null,
  issue_date     date not null,
  currency       text not null default 'TRY',
  payable_amount numeric(18,2),
  xml            text,
  status         text not null default 'received' check (status in ('received','accepted','rejected')),
  answer_note    text,
  answered_by    uuid,
  answered_at    timestamptz,
  provider_ref   text,
  received_at    timestamptz not null default now(),
  unique (org_id, ettn), unique (org_id, id)
);

create table public.edoc_outbox (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references public.organizations(id),
  document_id     uuid,
  inbox_id        uuid,
  op              text not null check (op in ('send','status','cancel','answer')),
  idempotency_key text not null check (btrim(idempotency_key) <> ''),
  payload         jsonb not null default '{}'::jsonb,
  state           text not null default 'pending' check (state in ('pending','working','done','dead')),
  attempts        int not null default 0 check (attempts >= 0),
  next_at         timestamptz not null default now(),
  locked_at       timestamptz,
  last_error      text,
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now(),
  done_at         timestamptz,
  unique (org_id, idempotency_key),
  check ((document_id is null) <> (inbox_id is null)),
  foreign key (org_id, document_id) references public.edoc_documents(org_id, id) on delete cascade,
  foreign key (org_id, inbox_id) references public.edoc_inbox(org_id, id) on delete cascade
);
create index edoc_outbox_due on public.edoc_outbox(next_at) where state in ('pending','working');

create table public.edoc_events (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id),
  document_id uuid,
  inbox_id    uuid,
  kind        text not null,
  detail      text,
  actor       uuid default auth.uid(),
  created_at  timestamptz not null default now()
);
create index edoc_events_doc on public.edoc_events(document_id, created_at);

-- ═════════════════════════════ Bordro ═════════════════════════════

-- Dated parameters. org_id null = built-in example row everyone reads; an organisation's own row with the
-- same start date replaces it for that organisation.
create table public.pr_params (
  id                      uuid primary key default gen_random_uuid(),
  org_id                  uuid references public.organizations(id),
  valid_from              date not null,
  min_wage_gross          numeric(14,2) not null check (min_wage_gross > 0),
  sgk_floor               numeric(14,2) not null check (sgk_floor > 0),
  sgk_ceiling             numeric(14,2) not null,
  sgk_employee_rate       numeric(7,5) not null default 0.14   check (sgk_employee_rate between 0 and 1),
  unemp_employee_rate     numeric(7,5) not null default 0.01   check (unemp_employee_rate between 0 and 1),
  sgk_employer_rate       numeric(7,5) not null default 0.2075 check (sgk_employer_rate between 0 and 1),
  employer_incentive_rate numeric(7,5) not null default 0.05   check (employer_incentive_rate between 0 and 1),
  unemp_employer_rate     numeric(7,5) not null default 0.02   check (unemp_employer_rate between 0 and 1),
  stamp_rate              numeric(8,6) not null default 0.00759 check (stamp_rate between 0 and 1),
  tax_brackets            jsonb not null check (jsonb_typeof(tax_brackets) = 'array' and jsonb_array_length(tax_brackets) > 0),
  mw_tax_exempt           boolean not null default true,
  mw_stamp_exempt         boolean not null default true,
  severance_ceiling       numeric(14,2) not null check (severance_ceiling > 0),
  note                    text,
  responsible             text,
  verified_by             uuid,
  verified_at             timestamptz,
  created_by              uuid default auth.uid(),
  created_at              timestamptz not null default now(),
  check (sgk_ceiling >= sgk_floor),
  check (employer_incentive_rate <= sgk_employer_rate)
);
create unique index pr_params_org_from on public.pr_params(org_id, valid_from) nulls not distinct;

create table public.pr_settings (
  org_id           uuid primary key default public.current_org() references public.organizations(id),
  employer_name    text,
  sgk_workplace_no text check (sgk_workplace_no ~ '^[0-9]{20,30}$'),
  tax_no           text check (tax_no ~ '^[0-9]{10,11}$'),
  monthly_hours    numeric(6,2) not null default 225 check (monthly_hours > 0),
  overtime_factor  numeric(4,2) not null default 1.5 check (overtime_factor >= 1),
  updated_at       timestamptz not null default now()
);

create table public.hr_employee_pay (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null default public.current_org() references public.organizations(id),
  employee_id     uuid not null,
  valid_from      date not null,
  wage_kind       text not null default 'gross' check (wage_kind in ('gross','net')),
  wage            numeric(14,2) not null check (wage > 0),
  tckn            text check (tckn ~ '^[1-9][0-9]{10}$'),
  sgk_no          text,
  occupation_code text check (occupation_code ~ '^[0-9]{4}\.[0-9]{2}$'),
  iban            text check (iban ~ '^TR[0-9]{24}$'),
  sgk_doc_type    text not null default '01' check (sgk_doc_type ~ '^[0-9]{2}$'),
  note            text,
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now(),
  unique (org_id, employee_id, valid_from),
  foreign key (org_id, employee_id) references public.hr_employees(org_id, id) on delete cascade
);

create table public.pr_runs (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null default public.current_org() references public.organizations(id),
  period        text not null check (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  status        text not null default 'draft' check (status in ('draft','calculated','approved')),
  params_id     uuid references public.pr_params(id),
  totals        jsonb not null default '{}'::jsonb,
  note          text,
  created_by    uuid not null default auth.uid(),
  created_at    timestamptz not null default now(),
  calculated_by uuid,
  calculated_at timestamptz,
  approved_by   uuid,
  approved_at   timestamptz,
  unique (org_id, period), unique (org_id, id)
);

create table public.pr_lines (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null default public.current_org() references public.organizations(id),
  run_id           uuid not null,
  employee_id      uuid not null,
  days             int not null default 30 check (days between 0 and 31),
  gross            numeric(14,2) not null default 0,
  overtime_hours   numeric(8,2) not null default 0,
  overtime_pay     numeric(14,2) not null default 0,
  additions        numeric(14,2) not null default 0,
  total_gross      numeric(14,2) not null default 0,
  sgk_base         numeric(14,2) not null default 0,
  sgk_employee     numeric(14,2) not null default 0,
  unemp_employee   numeric(14,2) not null default 0,
  tax_base         numeric(14,2) not null default 0,
  cum_tax_base     numeric(16,2) not null default 0,
  cum_mw_base      numeric(16,2) not null default 0,
  income_tax       numeric(14,2) not null default 0,
  income_tax_exempt numeric(14,2) not null default 0,
  stamp_tax        numeric(14,2) not null default 0,
  stamp_exempt     numeric(14,2) not null default 0,
  net_pay          numeric(14,2) not null default 0,
  deductions       numeric(14,2) not null default 0,
  advances         numeric(14,2) not null default 0,
  payout           numeric(14,2) not null default 0,
  sgk_employer     numeric(14,2) not null default 0,
  unemp_employer   numeric(14,2) not null default 0,
  employer_cost    numeric(14,2) not null default 0,
  missing_days_reason text,
  detail           jsonb not null default '{}'::jsonb,
  unique (run_id, employee_id),
  foreign key (org_id, run_id) references public.pr_runs(org_id, id) on delete cascade,
  foreign key (org_id, employee_id) references public.hr_employees(org_id, id)
);

-- ═════════════════════════════ Duvar ve kurallar ═════════════════════════════

do $$ declare t text; begin
  foreach t in array array['edoc_settings','edoc_counters','edoc_documents','edoc_inbox','edoc_outbox','edoc_events',
                           'pr_settings','hr_employee_pay','pr_runs','pr_lines'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    if t not in ('edoc_settings','pr_settings','edoc_counters') then
      execute format('create index %I on public.%I(org_id)', t || '_org', t);
    end if;
    execute format('create policy org_wall on public.%I as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()))', t);
  end loop;
end $$;
-- Shared list: built-in rows (org_id null) are read by everyone, an organisation's rows only by itself.
alter table public.pr_params enable row level security;
revoke all on public.pr_params from anon;
create policy org_wall on public.pr_params as restrictive for select to public
  using (org_id is null or org_id = (select public.current_org()));
create policy org_wall_write on public.pr_params as restrictive for insert to public with check (org_id = (select public.current_org()));
create policy org_wall_upd on public.pr_params as restrictive for update to public
  using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));
create policy org_wall_del on public.pr_params as restrictive for delete to public using (org_id = (select public.current_org()));

-- The append-only and machine-written tables: no user writes at all.
revoke insert, update, delete on public.edoc_events, public.edoc_outbox, public.edoc_counters from authenticated;

create policy read on public.edoc_settings for select to authenticated
  using (public.has_perm(org_id, 'edoc.documents.view') or public.has_perm(org_id, 'edoc.settings.manage'));
create policy add on public.edoc_settings for insert to authenticated with check (public.has_perm(org_id, 'edoc.settings.manage'));
create policy change on public.edoc_settings for update to authenticated
  using (public.has_perm(org_id, 'edoc.settings.manage')) with check (public.has_perm(org_id, 'edoc.settings.manage'));

create policy read on public.edoc_documents for select to authenticated using (public.has_perm(org_id, 'edoc.documents.view'));
create policy add on public.edoc_documents for insert to authenticated
  with check (status = 'draft' and number is null and created_by = auth.uid() and public.has_perm(org_id, 'edoc.documents.prepare'));
create policy change on public.edoc_documents for update to authenticated
  using (status = 'draft' and public.has_perm(org_id, 'edoc.documents.prepare'))
  with check (public.has_perm(org_id, 'edoc.documents.prepare'));
create policy remove on public.edoc_documents for delete to authenticated
  using (status = 'draft' and number is null and public.has_perm(org_id, 'edoc.documents.prepare'));

create policy read on public.edoc_inbox for select to authenticated using (public.has_perm(org_id, 'edoc.documents.view'));
create policy read on public.edoc_outbox for select to authenticated using (public.has_perm(org_id, 'edoc.documents.view'));
create policy read on public.edoc_events for select to authenticated using (public.has_perm(org_id, 'edoc.documents.view'));

-- Payroll parameters are not personal: every member reads them; only the payroll owner writes.
create policy read on public.pr_params for select to authenticated using (true);
create policy add on public.pr_params for insert to authenticated with check (public.has_perm(org_id, 'payroll.params.manage'));
create policy change on public.pr_params for update to authenticated
  using (public.has_perm(org_id, 'payroll.params.manage')) with check (public.has_perm(org_id, 'payroll.params.manage'));
create policy remove on public.pr_params for delete to authenticated using (public.has_perm(org_id, 'payroll.params.manage'));

create policy read on public.pr_settings for select to authenticated using (public.has_perm(org_id, 'payroll.runs.view'));
create policy add on public.pr_settings for insert to authenticated with check (public.has_perm(org_id, 'payroll.params.manage'));
create policy change on public.pr_settings for update to authenticated
  using (public.has_perm(org_id, 'payroll.params.manage')) with check (public.has_perm(org_id, 'payroll.params.manage'));

create policy read on public.hr_employee_pay for select to authenticated using (public.has_perm(org_id, 'payroll.pay.view'));
create policy add on public.hr_employee_pay for insert to authenticated
  with check (public.has_perm(org_id, 'payroll.pay.manage') and public.has_perm(org_id, 'payroll.pay.view'));
create policy change on public.hr_employee_pay for update to authenticated
  using (public.has_perm(org_id, 'payroll.pay.manage') and public.has_perm(org_id, 'payroll.pay.view'))
  with check (public.has_perm(org_id, 'payroll.pay.manage'));
create policy remove on public.hr_employee_pay for delete to authenticated
  using (public.has_perm(org_id, 'payroll.pay.manage') and public.has_perm(org_id, 'payroll.pay.view'));

create policy read on public.pr_runs for select to authenticated using (public.has_perm(org_id, 'payroll.runs.view'));
create policy add on public.pr_runs for insert to authenticated
  with check (status = 'draft' and created_by = auth.uid() and public.has_perm(org_id, 'payroll.runs.calculate'));
create policy change on public.pr_runs for update to authenticated
  using (public.has_perm(org_id, 'payroll.runs.calculate') or public.has_perm(org_id, 'payroll.runs.approve'))
  with check (public.has_perm(org_id, 'payroll.runs.calculate') or public.has_perm(org_id, 'payroll.runs.approve'));
create policy remove on public.pr_runs for delete to authenticated
  using (status <> 'approved' and public.has_perm(org_id, 'payroll.runs.calculate'));

create policy read on public.pr_lines for select to authenticated using (public.has_perm(org_id, 'payroll.runs.view'));
create policy add on public.pr_lines for insert to authenticated with check (public.has_perm(org_id, 'payroll.runs.calculate'));
create policy change on public.pr_lines for update to authenticated
  using (public.has_perm(org_id, 'payroll.runs.calculate')) with check (public.has_perm(org_id, 'payroll.runs.calculate'));
create policy remove on public.pr_lines for delete to authenticated using (public.has_perm(org_id, 'payroll.runs.calculate'));

-- ═════════════════════════════ Korumalar ═════════════════════════════

-- E-document life: draft → queued → sent → accepted / rejected → (cancelled). Once it leaves draft, its content is frozen.
-- Users only edit drafts; the rest moves through edoc_request (user) or the queue worker (service role).
create or replace function public.edoc_doc_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  frozen text[] := array['status','provider','provider_ref','answer_note','queued_at','sent_at','answered_at'];
  ok boolean;
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' or old.number is not null then
      raise exception 'Numara almış ya da gönderilmiş e-belge silinemez.' using errcode = '42501';
    end if;
    return old;
  end if;
  if new.org_id <> old.org_id or new.ettn <> old.ettn or new.kind <> old.kind or new.created_by <> old.created_by then
    raise exception 'E-belgenin türü, ETTN''si ve sahibi değişmez.' using errcode = '42501';
  end if;
  if old.number is not null and new.number is distinct from old.number then
    raise exception 'E-belge numarası verildikten sonra değişmez.' using errcode = '42501';
  end if;
  if old.status <> 'draft' and (to_jsonb(new) - frozen) <> (to_jsonb(old) - frozen) then
    raise exception 'Gönderime çıkmış e-belgenin içeriği değiştirilemez.' using errcode = '42501';
  end if;
  if new.status = old.status then
    return new;
  end if;
  ok := (old.status, new.status) in (('draft','queued'), ('queued','sent'), ('queued','rejected'), ('sent','accepted'),
                                     ('sent','rejected'), ('sent','cancelled'), ('accepted','cancelled'));
  if not ok then
    raise exception 'E-belge % durumundan % durumuna geçemez.', old.status, new.status using errcode = '42501';
  end if;
  -- A signed-in user may only queue, and only through edoc_request.
  if auth.uid() is not null and current_setting('role') = 'authenticated'
     and not (old.status = 'draft' and new.status = 'queued' and coalesce(current_setting('edoc.via', true), '') = 'request') then
    raise exception 'E-belge durumu yalnız gönderim kuyruğu ile değişir.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger edoc_doc_guard before update or delete on public.edoc_documents for each row execute function public.edoc_doc_guard();
create trigger zz_log_status after insert or update on public.edoc_documents for each row execute function public.core_log_status();

-- GİB number: 3-character prefix + year + 9-digit sequence, gap-free per prefix and year.
create or replace function public.edoc_reserve_number(p_doc uuid) returns text
language plpgsql security definer set search_path = public as $$
declare d edoc_documents%rowtype; s edoc_settings%rowtype; v_prefix text; v_year int; v_n bigint;
begin
  select * into d from edoc_documents where id = p_doc and org_id = current_org() for update;
  if not found or not has_perm(d.org_id, 'edoc.documents.prepare') then raise exception 'not allowed' using errcode = '42501'; end if;
  if d.number is not null then return d.number; end if;
  if d.status <> 'draft' then raise exception 'Yalnız taslak numara alır.'; end if;
  select * into s from edoc_settings where org_id = d.org_id;
  v_prefix := case d.kind when 'efatura' then coalesce(s.invoice_prefix, 'IME') when 'earsiv' then coalesce(s.archive_prefix, 'IMA')
                          else coalesce(s.despatch_prefix, 'IMI') end;
  v_year := extract(year from d.issue_date)::int;
  insert into edoc_counters(org_id, prefix, year, n) values (d.org_id, v_prefix, v_year, 1)
    on conflict (org_id, prefix, year) do update set n = edoc_counters.n + 1
    returning n into v_n;
  if v_n > 999999999 then raise exception 'Numara aralığı doldu.'; end if;
  update edoc_documents set number = v_prefix || v_year::text || lpad(v_n::text, 9, '0') where id = d.id;
  insert into edoc_events(org_id, document_id, kind, detail) values (d.org_id, d.id, 'number', v_prefix || v_year::text || lpad(v_n::text, 9, '0'));
  return v_prefix || v_year::text || lpad(v_n::text, 9, '0');
end $$;

-- A person asks the queue to send, cancel or refresh. The queue key makes a double click harmless.
create or replace function public.edoc_request(p_doc uuid, p_op text, p_reason text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare d edoc_documents%rowtype; v_key text; v_id uuid;
begin
  select * into d from edoc_documents where id = p_doc and org_id = current_org() for update;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_op = 'send' then
    if not has_perm(d.org_id, 'edoc.documents.send') then raise exception 'not allowed' using errcode = '42501'; end if;
    if d.status = 'queued' then
      -- Already queued: a given-up attempt is started again, a live one is left alone.
      update edoc_outbox set state = 'pending', attempts = 0, next_at = now(), last_error = null, locked_at = null
        where org_id = d.org_id and idempotency_key = d.id || ':send' and state = 'dead';
      select id into v_id from edoc_outbox where org_id = d.org_id and idempotency_key = d.id || ':send';
      return v_id;
    end if;
    if d.status <> 'draft' or d.number is null or d.xml is null then raise exception 'Önce numara ve XML hazırlanmalı.'; end if;
    perform set_config('edoc.via', 'request', true);
    update edoc_documents set status = 'queued', queued_at = now() where id = d.id;
    perform set_config('edoc.via', '', true);
    v_key := d.id || ':send';
  elsif p_op = 'cancel' then
    if not has_perm(d.org_id, 'edoc.documents.send') then raise exception 'not allowed' using errcode = '42501'; end if;
    if d.status not in ('sent','accepted') then raise exception 'Yalnız gönderilmiş e-belge iptal edilir.'; end if;
    if btrim(coalesce(p_reason, '')) = '' then raise exception 'İptal gerekçesi yazılmalı.'; end if;
    v_key := d.id || ':cancel';
  elsif p_op = 'status' then
    if not has_perm(d.org_id, 'edoc.documents.view') then raise exception 'not allowed' using errcode = '42501'; end if;
    if d.status not in ('queued','sent') then raise exception 'Bu belgenin durumu artık değişmez.'; end if;
    v_key := d.id || ':status:' || to_char(now(), 'YYYYMMDDHH24MI');
  else
    raise exception 'unknown operation';
  end if;
  insert into edoc_outbox(org_id, document_id, op, idempotency_key, payload)
    values (d.org_id, d.id, p_op, v_key, case when p_reason is null then '{}'::jsonb else jsonb_build_object('reason', p_reason) end)
    on conflict (org_id, idempotency_key) do nothing returning id into v_id;
  if v_id is null then select id into v_id from edoc_outbox where org_id = d.org_id and idempotency_key = v_key; end if;
  insert into edoc_events(org_id, document_id, kind, detail) values (d.org_id, d.id, 'request', p_op || coalesce(': ' || p_reason, ''));
  return v_id;
end $$;

-- Commercial (TICARI) invoices are answered within 8 days; basic (TEMEL) ones are not answered in the system.
create or replace function public.edoc_answer(p_inbox uuid, p_accept boolean, p_note text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare i edoc_inbox%rowtype; v_id uuid;
begin
  select * into i from edoc_inbox where id = p_inbox and org_id = current_org() for update;
  if not found or not has_perm(i.org_id, 'edoc.inbox.answer') then raise exception 'not allowed' using errcode = '42501'; end if;
  if i.scenario <> 'TICARI' or i.kind <> 'efatura' then raise exception 'Temel faturaya sistem üzerinden yanıt verilmez.'; end if;
  if i.status <> 'received' then raise exception 'Bu faturaya zaten yanıt verildi.'; end if;
  if i.issue_date < current_date - 8 then raise exception 'Ticari faturaya yanıt süresi (8 gün) geçti.'; end if;
  if not p_accept and btrim(coalesce(p_note, '')) = '' then raise exception 'Red gerekçesi yazılmalı.'; end if;
  insert into edoc_outbox(org_id, inbox_id, op, idempotency_key, payload)
    values (i.org_id, i.id, 'answer', i.id || ':answer', jsonb_build_object('accept', p_accept, 'note', p_note))
    on conflict (org_id, idempotency_key) do nothing returning id into v_id;
  insert into edoc_events(org_id, inbox_id, kind, detail) values (i.org_id, i.id, 'answer', case when p_accept then 'kabul' else 'red: ' || p_note end);
  return v_id;
end $$;

revoke all on function public.edoc_reserve_number(uuid), public.edoc_request(uuid, text, text), public.edoc_answer(uuid, boolean, text) from public, anon;
grant execute on function public.edoc_reserve_number(uuid), public.edoc_request(uuid, text, text), public.edoc_answer(uuid, boolean, text) to authenticated;

-- Payroll run: draft ⇄ calculated → approved. Approved is final; the approver is not the person who calculated.
create or replace function public.pr_run_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'approved' then raise exception 'Onaylı bordro silinemez.' using errcode = '42501'; end if;
    return old;
  end if;
  if old.status = 'approved' then raise exception 'Onaylı bordro değiştirilemez.' using errcode = '42501'; end if;
  if new.period <> old.period or new.created_by <> old.created_by then raise exception 'Dönem değiştirilemez.' using errcode = '42501'; end if;
  if auth.uid() is null or current_setting('role') <> 'authenticated' then return new; end if;
  if new.status = 'approved' then
    if old.status <> 'calculated' then raise exception 'Önce dönem hesaplanmalı.' using errcode = '42501'; end if;
    if not has_perm(old.org_id, 'payroll.runs.approve') then raise exception 'not allowed' using errcode = '42501'; end if;
    if old.calculated_by = auth.uid() then raise exception 'Bordroyu hesaplayan kişi onaylayamaz.' using errcode = '42501'; end if;
    if (to_jsonb(new) - array['status','approved_by','approved_at','note']) <> (to_jsonb(old) - array['status','approved_by','approved_at','note']) then
      raise exception 'Onay sırasında hesap değiştirilemez.' using errcode = '42501';
    end if;
    new.approved_by := auth.uid(); new.approved_at := now();
  else
    if not has_perm(old.org_id, 'payroll.runs.calculate') then raise exception 'not allowed' using errcode = '42501'; end if;
    new.approved_by := null; new.approved_at := null;
    if new.status = 'calculated' then
      if not exists (select 1 from pr_lines where run_id = new.id) then raise exception 'Hesaplanacak personel yok.'; end if;
      new.calculated_by := auth.uid(); new.calculated_at := now();
    else
      new.calculated_by := null; new.calculated_at := null;
    end if;
  end if;
  return new;
end $$;
create trigger pr_run_guard before update or delete on public.pr_runs for each row execute function public.pr_run_guard();
create trigger zz_log_status after insert or update on public.pr_runs for each row execute function public.core_log_status();

-- Lines are written only while their period is a draft.
create or replace function public.pr_line_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_status text;
begin
  select status into v_status from pr_runs where id = coalesce(new.run_id, old.run_id);
  if v_status is null then return coalesce(new, old); end if;   -- the run itself is being deleted
  if v_status = 'approved' or (tg_op <> 'DELETE' and v_status <> 'draft') then
    raise exception 'Bordro satırı yalnız taslak dönemde yazılır.' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.run_id <> old.run_id then raise exception 'Satır başka döneme taşınamaz.'; end if;
  return coalesce(new, old);
end $$;
create trigger pr_line_guard before insert or update or delete on public.pr_lines for each row execute function public.pr_line_guard();

-- Built-in parameters cannot be changed from the screen; an organisation saves its own dated copy.
create or replace function public.pr_params_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and current_setting('role') = 'authenticated' then
    if tg_op <> 'INSERT' and old.org_id is null then raise exception 'Hazır parametre satırı değiştirilemez; kuruluşunuz için kopyalayın.' using errcode = '42501'; end if;
    if tg_op <> 'DELETE' then
      if new.org_id is null then raise exception 'Parametre kuruluşa bağlı olmalı.' using errcode = '42501'; end if;
      if btrim(coalesce(new.responsible, '')) = '' then raise exception 'Parametreden sorumlu kişinin adı yazılmalı.'; end if;
      if exists (select 1 from pr_runs r where r.params_id = coalesce(old.id, new.id) and r.status = 'approved') and tg_op = 'UPDATE' then
        raise exception 'Onaylı bordroda kullanılmış parametre değiştirilemez; yeni tarihli satır ekleyin.' using errcode = '42501';
      end if;
    elsif exists (select 1 from pr_runs r where r.params_id = old.id) then
      raise exception 'Bordroda kullanılmış parametre silinemez.' using errcode = '42501';
    end if;
  end if;
  return coalesce(new, old);
end $$;
create trigger pr_params_guard before insert or update or delete on public.pr_params for each row execute function public.pr_params_guard();

-- ═════════════════════════════ Örnek parametreler ═════════════════════════════
-- ÖRNEK DEĞERLER. Bordro sorumlusu resmî kaynaktan (Resmî Gazete, GİB, SGK genelgeleri) doğrulamalı ve
-- kuruluşu için kendi satırını kaydetmeli. 2025 değerleri yürürlükteki değerlerdir; 2026 satırı yayımlanan
-- duyurulara göre girilmiştir, prim tavanı katsayısı ve işveren teşvik puanı ayrıca doğrulanmalıdır.
insert into public.pr_params(org_id, valid_from, min_wage_gross, sgk_floor, sgk_ceiling, sgk_employee_rate, unemp_employee_rate,
  sgk_employer_rate, employer_incentive_rate, unemp_employer_rate, stamp_rate, tax_brackets, severance_ceiling, note, responsible, created_by)
values
  (null, '2025-01-01', 26005.50, 26005.50, 195041.40, 0.14, 0.01, 0.2075, 0.05, 0.02, 0.00759,
   '[{"upto":158000,"rate":0.15},{"upto":330000,"rate":0.20},{"upto":1200000,"rate":0.27},{"upto":4300000,"rate":0.35},{"upto":null,"rate":0.40}]',
   46655.43, 'Örnek: 2025 ilk yarı. Sorumlu kişi doğrulamalı.', 'Doğrulanmadı', null),
  (null, '2025-07-01', 26005.50, 26005.50, 195041.40, 0.14, 0.01, 0.2075, 0.05, 0.02, 0.00759,
   '[{"upto":158000,"rate":0.15},{"upto":330000,"rate":0.20},{"upto":1200000,"rate":0.27},{"upto":4300000,"rate":0.35},{"upto":null,"rate":0.40}]',
   53919.68, 'Örnek: 2025 ikinci yarı (kıdem tavanı değişti). Sorumlu kişi doğrulamalı.', 'Doğrulanmadı', null),
  (null, '2026-01-01', 33030.00, 33030.00, 247725.00, 0.14, 0.01, 0.2075, 0.05, 0.02, 0.00759,
   '[{"upto":190000,"rate":0.15},{"upto":400000,"rate":0.20},{"upto":1500000,"rate":0.27},{"upto":5300000,"rate":0.35},{"upto":null,"rate":0.40}]',
   64948.77, 'Örnek: 2026. Asgari ücret, GV dilimleri, SGK tavanı (7,5 kat varsayıldı), işveren teşviki (5 puan varsayıldı) ve kıdem tavanı doğrulanmalı.', 'Doğrulanmadı', null);
