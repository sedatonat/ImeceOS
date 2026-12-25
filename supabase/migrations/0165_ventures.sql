-- Joint ventures: who has put in how much against his share, cash calls with a day for each partner, and the decisions that need every partner's yes.
-- A venture seldom fails on the site. It fails when one partner stops paying, when the machines of another were never accepted as money, or when nobody may sign alone.
-- One more gap is closed here: damages that an insurer would pay for, but only when he is told in time and gets his papers.

-- ───────────── Module, permissions, department profile ─────────────
insert into public.modules(code, name_en, name_tr, is_core) values ('ventures', 'Joint ventures', 'Ortak girişim', false) on conflict do nothing;
insert into public.org_modules(org_id, module) select id, 'ventures' from public.organizations on conflict do nothing;
insert into public.permissions(key, module, name_en, name_tr) values
  ('ventures.records.view', 'ventures', 'Joint ventures: see partners, accounts and decisions', 'Ortak girişim: ortakları, hesapları ve kararları gör'),
  ('ventures.accounts.change', 'ventures', 'Joint ventures: enter partners, cash calls and payments', 'Ortak girişim: ortak, nakit çağrısı ve ödeme gir'),
  ('ventures.decisions.change', 'ventures', 'Joint ventures: ask for decisions, enter the answers', 'Ortak girişim: karar iste, cevapları gir'),
  ('contracts.damages.create', 'contracts', 'Insurance damages: report a damage', 'Sigorta hasarları: hasar bildir'),
  ('contracts.damages.change', 'contracts', 'Insurance damages: follow up and close', 'Sigorta hasarları: takip et ve kapat')
on conflict do nothing;
do $do$ declare d text := pg_get_functiondef('public.core_module_profiles(uuid)'::regprocedure); a text := $a$perform core_module_profile(p_org, 'land', 'land_staff', 'Arazi ve komşular', array['land.complaints.create']);$a$; b text := $a$'completions.permits.change', 'logistics.stays.change') and a.code = 'standard'$a$; c text := $a$or k.key in ('property.deals.view', 'property.money.change') and a.code = 'accountant'$a$; begin
  if position('ventures_staff' in d) = 0 then
    if position(a in d) = 0 or position(b in d) = 0 or position(c in d) = 0 then raise exception 'patch: core_module_profiles'; end if;
    execute replace(replace(replace(d, a, a || $b$
  perform core_module_profile(p_org, 'ventures', 'ventures_staff', 'Ortak girişim', '{}');$b$), b, $b$'completions.permits.change', 'logistics.stays.change', 'contracts.damages.create') and a.code = 'standard'$b$), c, c || $b$ or k.key in ('ventures.records.view', 'ventures.accounts.change') and a.code = 'accountant' or k.key = 'contracts.damages.change' and a.code = 'financing_staff'$b$);
  end if;
end $do$;
select public.core_module_profiles(id) from public.organizations;
insert into public.profile_permissions(org_id, profile_id, permission)
  select a.org_id, a.id, k from public.access_profiles a, unnest(array['contracts.damages.create', 'contracts.damages.change']) k where a.is_system and a.code = 'org_admin' or a.code in ('contracts_staff', 'financing_staff') on conflict do nothing;

create or replace function public.core_may(p_key text) returns uuid language plpgsql stable security definer set search_path = public as $$
declare o uuid := current_org();
begin
  if not is_active() or core_is_external() or not has_perm(o, p_key) then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  return o;
end $$;

-- ───────────── Partners ─────────────
-- One venture for a project. The books are the records of the project itself; here stands only what lies between the partners.
create table public.jv_ventures (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  project_id uuid not null unique references public.projects(id) on delete cascade,
  name       text not null check (btrim(name) <> '' and length(name) <= 160),
  form       text not null default 'joint' check (form in ('joint', 'consortium')),                  -- joint: every partner answers for everything; consortium: each for its own part
  currency   text not null check (length(currency) = 3),
  signed_on  date,
  call_days  int not null default 15 check (call_days between 0 and 180),                            -- a cash call is paid within
  late_pct   numeric(6,3) check (late_pct >= 0 and late_pct <= 200),                                 -- interest a year on what is paid late
  both_over  numeric(18,2) check (both_over >= 0),                                                   -- above this amount every partner has to agree
  both_for   text check (length(both_for) <= 1000),                                                  -- what else needs everybody
  quiet_days int check (quiet_days between 1 and 180),                                               -- no answer within these days counts as a yes; empty: it never does
  split_rule text check (length(split_rule) <= 1000),                                                -- who decides when the partners disagree
  owner_id   uuid references auth.users(id) on delete set null,                                      -- who looks after it with us
  closed_on  date,
  note       text check (length(note) <= 1000),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz
);
create table public.jv_partners (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  venture_id uuid not null references public.jv_ventures(id) on delete cascade,
  sort       int not null default 0,
  name       text not null check (btrim(name) <> '' and length(name) <= 160),
  share      numeric(6,3) not null check (share > 0 and share <= 100),
  ours       boolean not null default false,
  lead       boolean not null default false,                                                         -- keeps the account and speaks to the client
  does       text check (length(does) <= 300),                                                       -- its part of the work
  person     text check (length(person) <= 160),                                                     -- who may sign
  contact    text check (length(contact) <= 200)
);
create unique index jv_partners_ours on public.jv_partners(venture_id) where ours;
create unique index jv_partners_lead on public.jv_partners(venture_id) where lead;
create unique index jv_partners_name on public.jv_partners(venture_id, lower(name));

-- ───────────── Cash calls and the account of each partner ─────────────
create table public.jv_calls (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  venture_id uuid not null references public.jv_ventures(id) on delete cascade,
  number     text not null,
  asked_on   date not null,
  due_on     date not null,
  amount     numeric(18,2) not null check (amount > 0),
  why        text not null check (btrim(why) <> '' and length(why) <= 500),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  unique (org_id, number),
  check (due_on >= asked_on)
);
-- What each partner owes of a call. It stays as it was asked for, also when the shares change later.
create table public.jv_call_parts (
  call_id    uuid not null references public.jv_calls(id) on delete cascade,
  partner_id uuid not null references public.jv_partners(id),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  amount     numeric(18,2) not null check (amount >= 0),
  primary key (call_id, partner_id)
);
create table public.jv_moves (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  venture_id uuid not null references public.jv_ventures(id) on delete cascade,
  partner_id uuid not null references public.jv_partners(id),
  on_day     date not null,
  kind       text not null check (kind in ('cash', 'machine', 'people', 'material', 'bank', 'office', 'out')),  -- out: the partner took money out; bank: guarantee letters and their commission; office: head office of the leading partner
  amount     numeric(18,2) not null check (amount > 0),
  call_id    uuid references public.jv_calls(id),
  what       text check (length(what) <= 500),
  agreed_on  date,                                                                                   -- the other partners accepted it at this amount; money needs no acceptance
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  check (call_id is null or kind = 'cash'),
  check (agreed_on is null or kind not in ('cash', 'out'))
);
create index jv_moves_day on public.jv_moves(venture_id, on_day);

-- ───────────── Decisions that need every partner ─────────────
create table public.jv_matters (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  venture_id uuid not null references public.jv_ventures(id) on delete cascade,
  number     text not null,
  title      text not null check (btrim(title) <> '' and length(title) <= 200),
  why        text check (length(why) <= 2000),
  amount     numeric(18,2) check (amount > 0),
  asked_on   date not null,
  needed_on  date,                                                                                   -- after this day it costs us something
  state      text not null default 'open' check (state in ('open', 'agreed', 'refused', 'dropped')),
  settled_on date,
  result     text check (length(result) <= 1000),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  unique (org_id, number),
  check ((state = 'open') = (settled_on is null))
);
create table public.jv_votes (
  matter_id  uuid not null references public.jv_matters(id) on delete cascade,
  partner_id uuid not null references public.jv_partners(id),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  vote       text not null check (vote in ('yes', 'no')),
  on_day     date not null,
  silent     boolean not null default false,                                                         -- nobody answered in time, and the agreement says that this is a yes
  person     text check (length(person) <= 160),
  note       text check (length(note) <= 1000),
  by_user    uuid default auth.uid() references auth.users(id) on delete set null,
  at         timestamptz not null default clock_timestamp(),
  primary key (matter_id, partner_id)
);
select public.core_setup_table('jv_ventures', 'ventures.records.view', null), public.core_setup_table('jv_partners', 'ventures.records.view', null), public.core_setup_table('jv_calls', 'ventures.records.view', null),
       public.core_setup_table('jv_call_parts', 'ventures.records.view', null), public.core_setup_table('jv_moves', 'ventures.records.view', null), public.core_setup_table('jv_matters', 'ventures.records.view', null),
       public.core_setup_table('jv_votes', 'ventures.records.view', null);

-- p: { id, project_id, name, form, currency, signed_on, call_days, late_pct, both_over, both_for, quiet_days, split_rule, owner_id, note, partners: [{ id, name, share, ours, lead, does, person, contact }] }
create or replace function public.jv_save(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare org uuid := core_may('ventures.accounts.change'); v uuid := nullif(p->>'id', '')::uuid; x jv_ventures; pr uuid := nullif(p->>'project_id', '')::uuid; ps jsonb := coalesce(p->'partners', '[]'); cur text := upper(btrim(coalesce(p->>'currency', ''))); o uuid := nullif(p->>'owner_id', '')::uuid; keep uuid[]; r record; gone text;
begin
  if coalesce(btrim(p->>'name'), '') = '' then raise exception 'Enter the name of the venture.'; end if;
  if cur !~ '^[A-Z]{3}$' then raise exception 'Choose the currency.'; end if;
  if jsonb_array_length(ps) < 2 then raise exception 'A venture has at least two partners.'; end if;
  if exists (select 1 from jsonb_array_elements(ps) e where coalesce(btrim(e->>'name'), '') = '') then raise exception 'Enter the name of every partner.'; end if;
  if (select count(distinct lower(btrim(e->>'name'))) from jsonb_array_elements(ps) e) <> jsonb_array_length(ps) then raise exception 'Two partners have the same name.'; end if;
  if exists (select 1 from jsonb_array_elements(ps) e where coalesce(nullif(e->>'share', '')::numeric, 0) <= 0) then raise exception 'Enter the share of every partner.'; end if;
  if abs((select sum((e->>'share')::numeric) from jsonb_array_elements(ps) e) - 100) > 0.011 then raise exception 'The shares make % percent together, not 100.', (select trim_scale(sum((e->>'share')::numeric)) from jsonb_array_elements(ps) e); end if;
  if (select count(*) from jsonb_array_elements(ps) e where (e->>'ours')::boolean) <> 1 then raise exception 'Tick which of the partners we are.'; end if;
  if (select count(*) from jsonb_array_elements(ps) e where (e->>'lead')::boolean) <> 1 then raise exception 'Tick which partner leads.'; end if;
  if o is not null and not exists (select 1 from org_members m where m.org_id = org and m.user_id = o) then raise exception 'Record not found'; end if;
  if v is not null then
    select * into x from jv_ventures where id = v and org_id = org for update;
    if x.id is null then raise exception 'Record not found'; end if;
    if x.currency <> cur and (exists (select 1 from jv_moves m where m.venture_id = v) or exists (select 1 from jv_calls c where c.venture_id = v)) then raise exception 'The account is kept in %, so the currency stays.', x.currency; end if;
  else
    if not exists (select 1 from projects y where y.id = pr and y.org_id = org) then raise exception 'Choose the project.'; end if;
    if exists (select 1 from jv_ventures y where y.project_id = pr) then raise exception 'This project has its venture already.'; end if;
    insert into jv_ventures(org_id, project_id, name, currency) values (org, pr, btrim(p->>'name'), cur) returning id into v;
  end if;
  update jv_ventures set name = btrim(p->>'name'), form = coalesce(nullif(p->>'form', ''), 'joint'), currency = cur, signed_on = nullif(p->>'signed_on', '')::date, call_days = coalesce(nullif(p->>'call_days', '')::int, 15), late_pct = nullif(p->>'late_pct', '')::numeric, both_over = nullif(p->>'both_over', '')::numeric,
    both_for = nullif(btrim(p->>'both_for'), ''), quiet_days = nullif(p->>'quiet_days', '')::int, split_rule = nullif(btrim(p->>'split_rule'), ''), owner_id = o, note = nullif(btrim(p->>'note'), ''), updated_by = auth.uid(), updated_at = now() where id = v;
  keep := array(select (e->>'id')::uuid from jsonb_array_elements(ps) e where coalesce(e->>'id', '') <> '');
  if exists (select 1 from unnest(keep) q where not exists (select 1 from jv_partners y where y.id = q and y.venture_id = v)) then raise exception 'Record not found'; end if;
  select y.name into gone from jv_partners y where y.venture_id = v and y.id <> all(keep) and (exists (select 1 from jv_moves m where m.partner_id = y.id) or exists (select 1 from jv_call_parts c where c.partner_id = y.id) or exists (select 1 from jv_votes t where t.partner_id = y.id)) limit 1;
  if gone is not null then raise exception '% has entries in the account, so it stays a partner.', gone; end if;
  delete from jv_partners y where y.venture_id = v and y.id <> all(keep);
  update jv_partners set ours = false, lead = false, name = id::text where venture_id = v; -- so that the marks and the names may change places
  for r in select e.value as e, e.ordinality::int as n from jsonb_array_elements(ps) with ordinality e loop
    if coalesce(r.e->>'id', '') <> '' then
      update jv_partners set sort = r.n, name = btrim(r.e->>'name'), share = (r.e->>'share')::numeric, ours = coalesce((r.e->>'ours')::boolean, false), lead = coalesce((r.e->>'lead')::boolean, false), does = nullif(btrim(r.e->>'does'), ''), person = nullif(btrim(r.e->>'person'), ''), contact = nullif(btrim(r.e->>'contact'), '') where id = (r.e->>'id')::uuid;
    else
      insert into jv_partners(org_id, venture_id, sort, name, share, ours, lead, does, person, contact) values (org, v, r.n, btrim(r.e->>'name'), (r.e->>'share')::numeric, coalesce((r.e->>'ours')::boolean, false), coalesce((r.e->>'lead')::boolean, false), nullif(btrim(r.e->>'does'), ''), nullif(btrim(r.e->>'person'), ''), nullif(btrim(r.e->>'contact'), ''));
    end if;
  end loop;
  return v;
end $$;
create or replace function public.jv_drop(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := core_may('ventures.accounts.change');
begin
  if exists (select 1 from jv_moves m where m.venture_id = p_id and m.org_id = org) or exists (select 1 from jv_calls c where c.venture_id = p_id and c.org_id = org) or exists (select 1 from jv_matters t where t.venture_id = p_id and t.org_id = org) then raise exception 'This venture has a history, so it stays.'; end if;
  delete from jv_ventures where id = p_id and org_id = org;
  if not found then raise exception 'Record not found'; end if;
end $$;
-- The work is over and the account is settled. An empty day opens it again.
create or replace function public.jv_close(p_id uuid, p_on date) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := core_may('ventures.accounts.change');
begin
  if p_on > core_today() then raise exception 'This day has not come yet.'; end if;
  if p_on is not null and exists (select 1 from jv_matters t where t.venture_id = p_id and t.state = 'open') then raise exception 'A decision of the partners is still open.'; end if;
  update jv_ventures set closed_on = p_on, updated_by = auth.uid(), updated_at = now() where id = p_id and org_id = org;
  if not found then raise exception 'Record not found'; end if;
end $$;
-- p: { id, venture_id, asked_on, due_on, amount, why }. Every partner owes his share; the cents that are left over go to the largest one.
create or replace function public.jv_call_save(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare org uuid := core_may('ventures.accounts.change'); c jv_calls; x jv_ventures; v uuid := nullif(p->>'id', '')::uuid; a numeric := round(nullif(p->>'amount', '')::numeric, 2); d date := coalesce(nullif(p->>'asked_on', '')::date, core_today()); u date; paid boolean := false;
begin
  if v is not null then
    select * into c from jv_calls where id = v and org_id = org for update;
    if c.id is null then raise exception 'Record not found'; end if;
    paid := exists (select 1 from jv_moves m where m.call_id = v);
  end if;
  select * into x from jv_ventures where id = coalesce(c.venture_id, nullif(p->>'venture_id', '')::uuid) and org_id = org;
  if x.id is null then raise exception 'Choose the venture.'; end if;
  if coalesce(a, 0) <= 0 then raise exception 'Enter how much is needed.'; end if;
  if coalesce(btrim(p->>'why'), '') = '' then raise exception 'Write what the money is for.'; end if;
  if d > core_today() then raise exception 'This day has not come yet.'; end if;
  u := coalesce(nullif(p->>'due_on', '')::date, d + x.call_days);
  if u < d then raise exception 'It cannot be due before it was asked for.'; end if;
  if paid and a <> c.amount then raise exception 'A partner has paid already, so the amount stays. Make a new call for the rest.'; end if;
  if v is null then
    if x.closed_on is not null then raise exception 'This venture is closed.'; end if;
    insert into jv_calls(org_id, venture_id, number, asked_on, due_on, amount, why) select org, x.id, 'NC-' || y.job_no || '-' || lpad(next_doc_no(org, 'jv-NC-' || y.id)::text, 3, '0'), d, u, a, btrim(p->>'why') from projects y where y.id = x.project_id returning id into v;
  else update jv_calls set asked_on = d, due_on = u, amount = a, why = btrim(p->>'why'), updated_by = auth.uid(), updated_at = now() where id = v; end if;
  if not paid then
    delete from jv_call_parts where call_id = v;
    insert into jv_call_parts(org_id, call_id, partner_id, amount) select org, v, y.id, round(a * y.share / 100, 2) from jv_partners y where y.venture_id = x.id;
    update jv_call_parts q set amount = q.amount + a - (select sum(z.amount) from jv_call_parts z where z.call_id = v) where q.call_id = v and q.partner_id = (select y.id from jv_partners y where y.venture_id = x.id order by y.share desc, y.sort limit 1);
  end if;
  return v;
end $$;
create or replace function public.jv_call_drop(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := core_may('ventures.accounts.change');
begin
  if exists (select 1 from jv_moves m where m.call_id = p_id and m.org_id = org) then raise exception 'A partner has paid already, so the call stays.'; end if;
  delete from jv_calls where id = p_id and org_id = org;
  if not found then raise exception 'Record not found'; end if;
end $$;
-- p: { id, venture_id, partner_id, on, kind, amount, call_id, what }
create or replace function public.jv_move_save(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare org uuid := core_may('ventures.accounts.change'); m jv_moves; v uuid := nullif(p->>'id', '')::uuid; w uuid := nullif(p->>'venture_id', '')::uuid; q uuid := nullif(p->>'partner_id', '')::uuid; c uuid := nullif(p->>'call_id', '')::uuid; k text := nullif(p->>'kind', ''); d date := coalesce(nullif(p->>'on', '')::date, core_today()); a numeric := round(nullif(p->>'amount', '')::numeric, 2); lft numeric;
begin
  if v is not null then
    select * into m from jv_moves where id = v and org_id = org for update;
    if m.id is null then raise exception 'Record not found'; end if;
    if m.agreed_on is not null then raise exception 'The partners have accepted this entry. Take the acceptance back first.'; end if;
    w := m.venture_id; q := m.partner_id; c := m.call_id; k := m.kind;
  end if;
  if not exists (select 1 from jv_partners y where y.id = q and y.venture_id = w and y.org_id = org) then raise exception 'Choose the partner.'; end if;
  if k is null then raise exception 'Choose what it was.'; end if;
  if d > core_today() then raise exception 'This day has not come yet.'; end if;
  if k not in ('cash', 'out') and coalesce(btrim(p->>'what'), '') = '' then raise exception 'Write what the partner gave.'; end if;
  if c is not null then
    select t.amount - coalesce((select sum(z.amount) from jv_moves z where z.call_id = c and z.partner_id = q and z.id is distinct from v), 0) into lft from jv_call_parts t join jv_calls y on y.id = t.call_id and y.venture_id = w where t.call_id = c and t.partner_id = q;
    if lft is null then raise exception 'Record not found'; end if;
    a := coalesce(a, lft); -- no amount: everything that is open
    if a > lft + 0.005 then raise exception 'Only % of this call is open. Enter the rest as money without a call.', trim(to_char(lft, 'FM999G999G999G990D00')); end if;
  end if;
  if coalesce(a, 0) <= 0 then raise exception 'Enter the amount.'; end if;
  if v is null then insert into jv_moves(org_id, venture_id, partner_id, on_day, kind, amount, call_id, what) values (org, w, q, d, k, a, c, nullif(btrim(p->>'what'), '')) returning id into v;
  else update jv_moves set on_day = d, amount = a, what = nullif(btrim(p->>'what'), ''), updated_by = auth.uid(), updated_at = now() where id = v; end if;
  return v;
end $$;
-- Machines, people and letters of a partner count as money once the others have accepted the amount. An empty day takes the acceptance back.
create or replace function public.jv_move_agree(p_id uuid, p_on date default null, p_amount numeric default null) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := core_may('ventures.accounts.change'); m jv_moves;
begin
  select * into m from jv_moves where id = p_id and org_id = org for update;
  if m.id is null then raise exception 'Record not found'; end if;
  if m.kind in ('cash', 'out') then raise exception 'Money needs no acceptance.'; end if;
  if p_on > core_today() then raise exception 'This day has not come yet.'; end if;
  if p_on < m.on_day then raise exception 'This day is before the entry.'; end if;
  if p_amount is not null and p_amount <= 0 then raise exception 'Enter the amount.'; end if;
  update jv_moves set agreed_on = p_on, amount = case when p_on is not null then coalesce(round(p_amount, 2), amount) else amount end, updated_by = auth.uid(), updated_at = now() where id = m.id;
end $$;
create or replace function public.jv_move_drop(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := core_may('ventures.accounts.change');
begin
  if exists (select 1 from jv_moves m where m.id = p_id and m.org_id = org and m.agreed_on is not null) then raise exception 'The partners have accepted this entry. Take the acceptance back first.'; end if;
  delete from jv_moves where id = p_id and org_id = org;
  if not found then raise exception 'Record not found'; end if;
end $$;
-- p: { id, venture_id, title, why, amount, asked_on, needed_on }
create or replace function public.jv_matter_save(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare org uuid := core_may('ventures.decisions.change'); t jv_matters; x jv_ventures; v uuid := nullif(p->>'id', '')::uuid; d date := coalesce(nullif(p->>'asked_on', '')::date, core_today()); n date := nullif(p->>'needed_on', '')::date;
begin
  if v is not null then
    select * into t from jv_matters where id = v and org_id = org for update;
    if t.id is null then raise exception 'Record not found'; end if;
    if t.state <> 'open' then raise exception 'This matter is settled.'; end if;
  end if;
  select * into x from jv_ventures where id = coalesce(t.venture_id, nullif(p->>'venture_id', '')::uuid) and org_id = org;
  if x.id is null then raise exception 'Choose the venture.'; end if;
  if coalesce(btrim(p->>'title'), '') = '' then raise exception 'Write what has to be decided.'; end if;
  if d > core_today() then raise exception 'This day has not come yet.'; end if;
  if n < d then raise exception 'It cannot be needed before it was asked for.'; end if;
  if v is not null and (t.title, t.amount, t.asked_on) is distinct from (btrim(p->>'title'), nullif(p->>'amount', '')::numeric, d) and exists (select 1 from jv_votes o where o.matter_id = v) then raise exception 'A partner has answered already, so the question stays.'; end if;
  if v is null then insert into jv_matters(org_id, venture_id, number, title, asked_on) select org, x.id, 'OK-' || y.job_no || '-' || lpad(next_doc_no(org, 'jv-OK-' || y.id)::text, 3, '0'), btrim(p->>'title'), d from projects y where y.id = x.project_id returning id into v; end if;
  update jv_matters set title = btrim(p->>'title'), why = nullif(btrim(p->>'why'), ''), amount = nullif(p->>'amount', '')::numeric, asked_on = d, needed_on = n, updated_by = auth.uid(), updated_at = now() where id = v;
  return v;
end $$;
create or replace function public.jv_matter_drop(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := core_may('ventures.decisions.change');
begin
  if exists (select 1 from jv_votes o where o.matter_id = p_id and o.org_id = org) then raise exception 'A partner has answered already, so the question stays.'; end if;
  delete from jv_matters where id = p_id and org_id = org and state = 'open';
  if not found then raise exception 'Record not found'; end if;
end $$;
create or replace function public.jv__settle(p_matter uuid) returns void language sql security definer set search_path = public as $$
  update jv_matters t set state = 'agreed', settled_on = (select max(o.on_day) from jv_votes o where o.matter_id = t.id), updated_by = auth.uid(), updated_at = now()
   where t.id = p_matter and t.state = 'open' and not exists (select 1 from jv_partners y where y.venture_id = t.venture_id and not exists (select 1 from jv_votes o where o.matter_id = t.id and o.partner_id = y.id and o.vote = 'yes'))
$$;
-- The answer of one partner: yes, no, or empty to take it back. When everybody has said yes the matter is settled by itself.
create or replace function public.jv_vote(p_matter uuid, p_partner uuid, p_vote text, p_on date default null, p_person text default null, p_note text default null) returns text language plpgsql security definer set search_path = public as $$
declare org uuid := core_may('ventures.decisions.change'); t jv_matters; d date := coalesce(p_on, core_today());
begin
  select * into t from jv_matters where id = p_matter and org_id = org for update;
  if t.id is null or not exists (select 1 from jv_partners y where y.id = p_partner and y.venture_id = t.venture_id) then raise exception 'Record not found'; end if;
  if t.state <> 'open' then raise exception 'This matter is settled.'; end if;
  if d > core_today() then raise exception 'This day has not come yet.'; end if;
  if d < t.asked_on then raise exception 'This day is before the question.'; end if;
  if p_vote = 'no' and coalesce(btrim(p_note), '') = '' then raise exception 'Write why the partner says no.'; end if;
  delete from jv_votes where matter_id = t.id and partner_id = p_partner;
  if coalesce(p_vote, '') <> '' then insert into jv_votes(org_id, matter_id, partner_id, vote, on_day, person, note) values (org, t.id, p_partner, p_vote, d, nullif(btrim(p_person), ''), nullif(btrim(p_note), '')); end if;
  perform jv__settle(t.id);
  return (select state from jv_matters where id = t.id);
end $$;
-- The agreement may say that silence is a yes. It is written down on the day on which somebody notes it, with the day it became one.
create or replace function public.jv_silence(p_matter uuid) returns int language plpgsql security definer set search_path = public as $$
declare org uuid := core_may('ventures.decisions.change'); t jv_matters; q int; n int;
begin
  select * into t from jv_matters where id = p_matter and org_id = org for update;
  if t.id is null then raise exception 'Record not found'; end if;
  if t.state <> 'open' then raise exception 'This matter is settled.'; end if;
  select quiet_days into q from jv_ventures where id = t.venture_id;
  if q is null then raise exception 'The agreement does not say that silence is a yes.'; end if;
  if t.asked_on + q >= core_today() then raise exception 'The partners may still answer until %.', to_char(t.asked_on + q, 'DD.MM.YYYY'); end if;
  insert into jv_votes(org_id, matter_id, partner_id, vote, on_day, silent) select org, t.id, y.id, 'yes', t.asked_on + q, true from jv_partners y where y.venture_id = t.venture_id and not exists (select 1 from jv_votes o where o.matter_id = t.id and o.partner_id = y.id);
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Every partner has answered.'; end if;
  perform jv__settle(t.id);
  return n;
end $$;
-- p_state: refused | dropped | agreed (by the rule for a disagreement) | open (once more)
create or replace function public.jv_matter_end(p_matter uuid, p_state text, p_on date default null, p_result text default null) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := core_may('ventures.decisions.change'); t jv_matters; d date := coalesce(p_on, core_today());
begin
  select * into t from jv_matters where id = p_matter and org_id = org for update;
  if t.id is null then raise exception 'Record not found'; end if;
  if p_state not in ('refused', 'dropped', 'agreed', 'open') then raise exception 'unknown value'; end if;
  if (p_state = 'open') = (t.state = 'open') then raise exception '%', case when t.state = 'open' then 'This matter is open.' else 'This matter is settled.' end; end if;
  if p_state <> 'open' and coalesce(btrim(p_result), '') = '' then raise exception 'Write how it was settled.'; end if;
  if d > core_today() then raise exception 'This day has not come yet.'; end if;
  if d < t.asked_on then raise exception 'This day is before the question.'; end if;
  update jv_matters set state = p_state, settled_on = case when p_state <> 'open' then d end, result = case when p_state <> 'open' then btrim(p_result) end, updated_by = auth.uid(), updated_at = now() where id = t.id;
end $$;

-- ───────────── Insurance damages ─────────────
-- What a policy promises: for which damages, how soon the insurer has to be told and how much we carry ourselves. The policy itself is one of the papers that expire (0140).
create table public.ct_policies (
  paper_id     uuid primary key references public.ct_papers(id) on delete cascade,
  org_id       uuid not null default public.current_org() references public.organizations(id),
  covers       text[] not null default '{}' check (covers <@ array['works', 'machine', 'cargo', 'theft', 'fire', 'water', 'third', 'person', 'other']),
  tell_days    int not null default 5 check (tell_days between 1 and 90),                            -- days after the damage
  excess       numeric(18,2) check (excess >= 0),                                                    -- of every damage we carry this much, in the currency of the policy
  excess_pct   numeric(6,3) check (excess_pct >= 0 and excess_pct <= 100),                           -- or this share of it, whichever is more
  lapse_months int not null default 24 check (lapse_months between 1 and 240),                       -- after that the claim is lost
  tell_who     text check (length(tell_who) <= 300),
  updated_by   uuid references auth.users(id) on delete set null,
  updated_at   timestamptz
);
create table public.ct_damages (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  project_id uuid not null references public.projects(id) on delete cascade,
  number     text not null,
  kind       text not null check (kind in ('works', 'machine', 'cargo', 'theft', 'fire', 'water', 'third', 'person', 'other')),
  on_day     date not null,
  place      text check (length(place) <= 200),
  what       text not null check (btrim(what) <> '' and length(what) <= 2000),
  guess      numeric(18,2) check (guess > 0),
  currency   text not null check (length(currency) = 3),
  source     text check (length(source) <= 80),                                                      -- the record it came from: 'hse:<id>' or 'ship:<id>'
  paper_id   uuid references public.ct_papers(id) on delete set null,
  tell_by    date not null,
  told_on    date,
  file_no    text check (length(file_no) <= 80),                                                     -- the number the insurer gave it
  expert     text check (length(expert) <= 160),
  expert_on  date,
  claimed    numeric(18,2),
  offered    numeric(18,2),
  paid       numeric(18,2) not null default 0,
  lapses_on  date not null,
  state      text not null default 'new' check (state in ('new', 'told', 'claimed', 'offered', 'refused', 'paid', 'dropped')),  -- refused: the insurer said no, and we have not decided yet
  closed_on  date,
  owner_id   uuid references auth.users(id) on delete set null,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  unique (org_id, number),
  unique (org_id, source),
  check ((state in ('paid', 'dropped')) = (closed_on is not null))
);
create index ct_damages_open on public.ct_damages(org_id, tell_by) where closed_on is null;
-- What the insurer asks for. The list starts from the kind of damage and can be changed.
create table public.ct_damage_papers (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  damage_id  uuid not null references public.ct_damages(id) on delete cascade,
  sort       int not null default 0,
  what       text not null check (btrim(what) <> '' and length(what) <= 200),
  got_on     date
);
create table public.ct_damage_steps (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  damage_id  uuid not null references public.ct_damages(id) on delete cascade,
  kind       text not null check (kind in ('told', 'expert', 'claimed', 'offered', 'advance', 'paid', 'refused', 'dropped', 'open', 'note')),
  on_day     date not null,
  amount     numeric(18,2),
  note       text check (length(note) <= 1000),
  by_user    uuid default auth.uid() references auth.users(id) on delete set null,
  at         timestamptz not null default clock_timestamp()
);
-- Records that looked like a damage for the insurer and were none.
create table public.ct_damage_skips (
  org_id     uuid not null default public.current_org() references public.organizations(id),
  source     text not null check (length(source) <= 80),
  reason     text not null check (btrim(reason) <> '' and length(reason) <= 300),
  by_user    uuid default auth.uid() references auth.users(id) on delete set null,
  at         timestamptz not null default now(),
  primary key (org_id, source)
);
select public.core_setup_table('ct_policies', null, null), public.core_setup_table('ct_damages', null, null), public.core_setup_table('ct_damage_papers', null, null), public.core_setup_table('ct_damage_steps', null, null), public.core_setup_table('ct_damage_skips', null, null);

-- A renewed policy keeps what the old one promised.
create or replace function public.ct_policy_follow() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into ct_policies(paper_id, org_id, covers, tell_days, excess, excess_pct, lapse_months, tell_who) select new.id, new.org_id, o.covers, o.tell_days, o.excess, o.excess_pct, o.lapse_months, o.tell_who from ct_policies o where o.paper_id = new.renewed_from on conflict do nothing;
  return null;
end $$;
create trigger zz_policy_follow after insert on public.ct_papers for each row when (new.renewed_from is not null) execute function public.ct_policy_follow();
-- p: { paper_id, covers: [], tell_days, excess, excess_pct, lapse_months, tell_who }
create or replace function public.ct_policy_save(p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := core_may('contracts.papers.manage'); x ct_papers; c text[] := array(select jsonb_array_elements_text(coalesce(p->'covers', '[]')));
begin
  select * into x from ct_papers where id = nullif(p->>'paper_id', '')::uuid and org_id = org;
  if x.id is null or x.kind <> 'insurance' then raise exception 'Record not found'; end if;
  if cardinality(c) = 0 then raise exception 'Tick what the policy pays for.'; end if;
  if nullif(p->>'excess', '') is not null and x.currency is null then raise exception 'Enter the currency of the policy first.'; end if;
  insert into ct_policies(paper_id, org_id, covers) values (x.id, org, c) on conflict (paper_id) do nothing;
  update ct_policies set covers = c, tell_days = coalesce(nullif(p->>'tell_days', '')::int, 5), excess = nullif(p->>'excess', '')::numeric, excess_pct = nullif(p->>'excess_pct', '')::numeric, lapse_months = coalesce(nullif(p->>'lapse_months', '')::int, 24), tell_who = nullif(btrim(p->>'tell_who'), ''), updated_by = auth.uid(), updated_at = now() where paper_id = x.id;
end $$;
-- The policy that was in force on the day: that of the project before that of the whole company.
create or replace function public.ct__policy(p_org uuid, p_project uuid, p_kind text, p_day date) returns uuid language sql stable security definer set search_path = public as $$
  select x.id from ct_papers x join ct_policies y on y.paper_id = x.id
   where x.org_id = p_org and x.kind = 'insurance' and x.status <> 'cancelled' and p_kind = any(y.covers) and (x.project_id is null or x.project_id = p_project)
     and coalesce(x.issued_on, '-infinity'::date) <= p_day and coalesce(x.expires_on, 'infinity'::date) >= p_day
   order by (x.project_id is null), x.expires_on nulls last, x.id limit 1
$$;
-- p: { project_id, kind, on, place, what, guess, currency, source, papers: [] }. Anybody on site may report. The policy, the last day to tell the insurer and the person in charge follow from it.
create or replace function public.ct_damage_report(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare org uuid := core_may('contracts.damages.create'); pr uuid := nullif(p->>'project_id', '')::uuid; d date := coalesce(nullif(p->>'on', '')::date, core_today()); k text := nullif(p->>'kind', ''); src text := nullif(p->>'source', ''); pol uuid; y ct_policies; o uuid; v uuid; nr text; r record;
begin
  if not exists (select 1 from projects z where z.id = pr and z.org_id = org) then raise exception 'Choose the project.'; end if;
  if k is null then raise exception 'Choose what was damaged.'; end if;
  if coalesce(btrim(p->>'what'), '') = '' then raise exception 'Write what happened.'; end if;
  if d > core_today() then raise exception 'This day has not come yet.'; end if;
  if src is not null and exists (select 1 from ct_damages z where z.org_id = org and z.source = src) then raise exception 'There is a file for this already.'; end if;
  pol := ct__policy(org, pr, k, d);
  select * into y from ct_policies where paper_id = pol;
  select x.owner_id into o from ct_papers x where x.id = pol;
  insert into ct_damages(org_id, project_id, number, kind, on_day, place, what, guess, currency, source, paper_id, tell_by, lapses_on, owner_id)
    select org, pr, 'HS-' || z.job_no || '-' || lpad(next_doc_no(org, 'ct-HS-' || z.id)::text, 3, '0'), k, d, nullif(btrim(p->>'place'), ''), btrim(p->>'what'), nullif(p->>'guess', '')::numeric, coalesce(nullif(p->>'currency', ''), 'TRY'), src, pol,
           d + coalesce(y.tell_days, 5), (d + make_interval(months => coalesce(y.lapse_months, 24)))::date, o from projects z where z.id = pr returning id, number into v, nr;
  for r in select e.value as w, e.ordinality::int as n from jsonb_array_elements_text(coalesce(p->'papers', '[]')) with ordinality e loop insert into ct_damage_papers(org_id, damage_id, sort, what) values (org, v, r.n, btrim(r.w)); end loop;
  delete from ct_damage_skips where org_id = org and source = src;
  if o is not null and o is distinct from auth.uid() then
    insert into notifications(user_id, event, title, link, critical, dedupe_key) values (o, 'due', 'A damage was reported: ' || nr || ' · the insurer has to know by ' || to_char(d + coalesce(y.tell_days, 5), 'DD.MM.YYYY'), '/app/contracts/damages?id=' || v, false, 'ctdamage:' || v || ':' || o) on conflict (dedupe_key) do nothing;
  end if;
  return v;
end $$;
-- p: { id, kind, on, place, what, guess, currency, paper_id, tell_by, file_no, owner_id }. Another policy or another day moves the last day to tell the insurer, unless it was changed by hand.
-- Whoever is in charge of a file carries it on, also without the general permission: the machine department its breakdowns, customs its cargo.
create or replace function public.ct__damage_may(p_id uuid) returns uuid language plpgsql stable security definer set search_path = public as $$
begin
  return core_may(case when exists (select 1 from ct_damages d where d.id = p_id and d.org_id = current_org() and d.owner_id = auth.uid()) then 'contracts.damages.create' else 'contracts.damages.change' end);
end $$;
create or replace function public.ct_damage_save(p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := ct__damage_may(nullif(p->>'id', '')::uuid); x ct_damages; d date := nullif(p->>'on', '')::date; pol uuid := nullif(p->>'paper_id', '')::uuid; o uuid := nullif(p->>'owner_id', '')::uuid; y ct_policies; t date := nullif(p->>'tell_by', '')::date;
begin
  select * into x from ct_damages where id = nullif(p->>'id', '')::uuid and org_id = org for update;
  if x.id is null then raise exception 'Record not found'; end if;
  if x.closed_on is not null then raise exception 'This file is closed.'; end if;
  if coalesce(btrim(p->>'what'), '') = '' then raise exception 'Write what happened.'; end if;
  d := coalesce(d, x.on_day);
  if d > core_today() then raise exception 'This day has not come yet.'; end if;
  if x.told_on < d then raise exception 'The insurer was told on %, so the damage cannot be later.', to_char(x.told_on, 'DD.MM.YYYY'); end if;
  if pol is not null and not exists (select 1 from ct_papers z where z.id = pol and z.org_id = org and z.kind = 'insurance') or o is not null and not exists (select 1 from org_members m where m.org_id = org and m.user_id = o) then raise exception 'Record not found'; end if;
  select * into y from ct_policies where paper_id = pol;
  if t is null or t = x.tell_by and (pol is distinct from x.paper_id or d <> x.on_day) then t := d + coalesce(y.tell_days, 5); end if;
  if t < d then raise exception 'The insurer cannot be told before the damage.'; end if;
  update ct_damages set kind = coalesce(nullif(p->>'kind', ''), kind), on_day = d, place = nullif(btrim(p->>'place'), ''), what = btrim(p->>'what'), guess = nullif(p->>'guess', '')::numeric, currency = coalesce(nullif(p->>'currency', ''), currency), paper_id = pol, tell_by = t,
    file_no = nullif(btrim(p->>'file_no'), ''), lapses_on = (d + make_interval(months => coalesce(y.lapse_months, 24)))::date, owner_id = o, updated_by = auth.uid(), updated_at = now() where id = x.id;
end $$;
-- p: { kind: told | expert | claimed | offered | advance | paid | refused | dropped | open | note, on, amount, file_no, expert, note }
create or replace function public.ct_damage_step(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := ct__damage_may(p_id); x ct_damages; k text := p->>'kind'; d date := coalesce(nullif(p->>'on', '')::date, core_today()); a numeric := round(nullif(p->>'amount', '')::numeric, 2); w text := nullif(btrim(p->>'note'), '');
begin
  select * into x from ct_damages where id = p_id and org_id = org for update;
  if x.id is null then raise exception 'Record not found'; end if;
  if x.closed_on is not null and k not in ('open', 'note') then raise exception 'This file is closed.'; end if;
  if d > core_today() then raise exception 'This day has not come yet.'; end if;
  if d < x.on_day then raise exception 'This day is before the damage.'; end if;
  if k = 'told' and x.told_on is not null then raise exception 'The insurer was told on %.', to_char(x.told_on, 'DD.MM.YYYY'); end if;
  if k in ('expert', 'claimed', 'offered', 'advance', 'paid', 'refused') and x.told_on is null then raise exception 'Enter first when the insurer was told.'; end if;
  if k in ('claimed', 'offered', 'advance') and coalesce(a, 0) <= 0 or k = 'paid' and coalesce(a, 0) <= 0 and x.paid = 0 then raise exception 'Enter the amount.'; end if;
  if k = 'expert' and coalesce(btrim(p->>'expert'), '') = '' then raise exception 'Enter the name of the expert.'; end if;
  if k in ('refused', 'dropped', 'note') and w is null then raise exception '%', case k when 'refused' then 'Write why the insurer refuses.' when 'dropped' then 'Write why we ask for nothing.' else 'Write what happened.' end; end if;
  if k = 'open' and x.closed_on is null and x.state <> 'refused' then raise exception 'This file is open.'; end if;
  insert into ct_damage_steps(org_id, damage_id, kind, on_day, amount, note) values (org, x.id, k, d, case when k in ('claimed', 'offered', 'advance', 'paid') then a end, case when k = 'expert' then concat_ws(' · ', btrim(p->>'expert'), w) else w end);
  update ct_damages set
    told_on = case when k = 'told' then d else told_on end, file_no = coalesce(nullif(btrim(p->>'file_no'), ''), file_no),
    expert = case when k = 'expert' then btrim(p->>'expert') else expert end, expert_on = case when k = 'expert' then d else expert_on end,
    claimed = case when k = 'claimed' then a else claimed end, offered = case when k = 'offered' then a else offered end, paid = paid + case when k in ('advance', 'paid') then coalesce(a, 0) else 0 end,
    state = case k when 'told' then 'told' when 'claimed' then 'claimed' when 'offered' then 'offered' when 'paid' then 'paid' when 'refused' then 'refused' when 'dropped' then 'dropped'
                   when 'open' then case when offered is not null then 'offered' when claimed is not null then 'claimed' when told_on is not null then 'told' else 'new' end else state end,
    closed_on = case when k in ('paid', 'dropped') then d when k = 'open' then null else closed_on end, updated_by = auth.uid(), updated_at = now() where id = x.id;
end $$;
-- One line of the list: there (with the day), missing again (empty day), or a new line.
-- The last entry was wrong (an amount, a kind, a day): it goes, and the file stands where it stood before.
create or replace function public.ct_damage_undo(p_id uuid) returns text language plpgsql security definer set search_path = public as $$
declare org uuid := ct__damage_may(p_id); x ct_damages; s ct_damage_steps; l ct_damage_steps; told date; claim numeric; offer numeric;
begin
  select * into x from ct_damages where id = p_id and org_id = org for update;
  if x.id is null then raise exception 'Record not found'; end if;
  select * into s from ct_damage_steps where damage_id = x.id order by at desc, id desc limit 1;
  if s.id is null then raise exception 'There is nothing to take back.'; end if;
  delete from ct_damage_steps where id = s.id;
  if s.kind = 'note' then return s.kind; end if;
  select z.on_day into told from ct_damage_steps z where z.damage_id = x.id and z.kind = 'told' order by z.at desc limit 1;
  select z.amount into claim from ct_damage_steps z where z.damage_id = x.id and z.kind = 'claimed' order by z.at desc limit 1;
  select z.amount into offer from ct_damage_steps z where z.damage_id = x.id and z.kind = 'offered' order by z.at desc limit 1;
  select * into l from ct_damage_steps z where z.damage_id = x.id and z.kind in ('told', 'claimed', 'offered', 'paid', 'refused', 'dropped', 'open') order by z.at desc, z.id desc limit 1;
  update ct_damages set told_on = told, claimed = claim, offered = offer, paid = coalesce((select sum(z.amount) from ct_damage_steps z where z.damage_id = x.id and z.kind in ('advance', 'paid')), 0),
    expert = case when s.kind = 'expert' then null else expert end, expert_on = case when s.kind = 'expert' then null else expert_on end,
    state = case when l.id is null then 'new' when l.kind = 'open' then case when offer is not null then 'offered' when claim is not null then 'claimed' when told is not null then 'told' else 'new' end else l.kind end,
    closed_on = case when l.kind in ('paid', 'dropped') then l.on_day end, updated_by = auth.uid(), updated_at = now() where id = x.id;
  return s.kind;
end $$;
create or replace function public.ct_damage_paper(p_id uuid, p_on date default null) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := ct__damage_may((select y.damage_id from ct_damage_papers y where y.id = p_id));
begin
  if p_on > core_today() then raise exception 'This day has not come yet.'; end if;
  if exists (select 1 from ct_damage_papers y join ct_damages d on d.id = y.damage_id where y.id = p_id and y.org_id = org and d.closed_on is not null) then raise exception 'This file is closed.'; end if;
  update ct_damage_papers set got_on = p_on where id = p_id and org_id = org;
  if not found then raise exception 'Record not found'; end if;
end $$;
create or replace function public.ct_damage_paper_add(p_damage uuid, p_what text) returns uuid language plpgsql security definer set search_path = public as $$
declare org uuid := ct__damage_may(p_damage); x ct_damages; v uuid;
begin
  select * into x from ct_damages where id = p_damage and org_id = org;
  if x.id is null then raise exception 'Record not found'; end if;
  if x.closed_on is not null then raise exception 'This file is closed.'; end if;
  if coalesce(btrim(p_what), '') = '' then raise exception 'Write which paper.'; end if;
  insert into ct_damage_papers(org_id, damage_id, sort, what) select org, p_damage, coalesce(max(y.sort), 0) + 1, btrim(p_what) from ct_damage_papers y where y.damage_id = p_damage returning id into v;
  return v;
end $$;
create or replace function public.ct_damage_paper_drop(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := ct__damage_may((select y.damage_id from ct_damage_papers y where y.id = p_id));
begin
  if exists (select 1 from ct_damage_papers y join ct_damages d on d.id = y.damage_id where y.id = p_id and y.org_id = org and d.closed_on is not null) then raise exception 'This file is closed.'; end if;
  delete from ct_damage_papers where id = p_id and org_id = org;
  if not found then raise exception 'Record not found'; end if;
end $$;
create or replace function public.ct_damage_drop(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := core_may('contracts.damages.change');
begin
  if exists (select 1 from ct_damage_steps s where s.damage_id = p_id and s.org_id = org) then raise exception 'This file has a history, so it stays.'; end if;
  delete from ct_damages where id = p_id and org_id = org;
  if not found then raise exception 'Record not found'; end if;
end $$;
-- Property damages and serious accidents of the safety register, and goods that arrived damaged: the insurer may have to know, and nobody has opened a file.
create or replace function public.ct_damage_hints(p_days int default 60) returns table(source text, kind text, project_id uuid, on_day date, title text, place text, amount numeric, currency text) language sql stable security definer set search_path = public as $$
  with o as materialized (select current_org() as id, core_today() as d where has_perm(current_org(), 'contracts.damages.change') and is_active() and not core_is_external()),
    x as (select 'hse:' || e.id as source, case when e.event_type = 'property' then 'works' else 'person' end as kind, e.project_id, e.event_date as on_day, e.number || ' · ' || e.description as title, e.location as place, null::numeric as amount, null::text as currency
            from o join hse_events e on e.org_id = o.id and e.event_type in ('property', 'lti', 'fatality') and e.event_date between o.d - p_days and o.d and e.project_id is not null
          union all select 'ship:' || s.id, 'cargo', s.project_id, s.created_at::date, s.title, null, nullif(s.cost_impact, 0), s.currency from o join lg_shipment_exceptions s on s.org_id = o.id and s.exc_type = 'damage' and s.created_at >= o.d - p_days and s.project_id is not null)
  select x.* from o cross join x where not exists (select 1 from ct_damages d where d.org_id = o.id and d.source = x.source) and not exists (select 1 from ct_damage_skips k where k.org_id = o.id and k.source = x.source) order by x.on_day desc, x.source
$$;
create or replace function public.ct_damage_skip(p_source text, p_reason text) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := core_may('contracts.damages.change');
begin
  if p_source !~ '^(hse|ship):[0-9a-f-]{36}$' then raise exception 'Record not found'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Write why it is nothing for the insurer.'; end if;
  insert into ct_damage_skips(org_id, source, reason) values (org, p_source, btrim(p_reason)) on conflict (org_id, source) do update set reason = excluded.reason, by_user = auth.uid(), at = now();
end $$;

-- ───────────── Weekly cash ─────────────
-- What the partners still have to pay in comes to the project when we keep the account; our own part goes out when another partner keeps it. A partner who always pays late is expected late.
do $do$ declare d text := pg_get_functiondef('public.fin_cash_items(date)'::regprocedure); a text := $a$union all select 'line:' || l.id$a$; begin
  if position('partners_in' in d) = 0 then
    if position(a in d) = 0 then raise exception 'patch: fin_cash_items'; end if;
    execute replace(d, a, $b$union all select 'partner:' || c.id || ':' || y.id, case when l.ours then 'partners_in' else 'partners_out' end, v.project_id, case when l.ours then y.name else l.name end, c.number, v.currency, case when l.ours then z.open else -z.open end, c.due_on, c.due_on + case when l.ours then h.days else 0 end, 'known', '/app/ventures/calls?id=' || c.id
        from o join jv_ventures v on v.org_id = o.id and v.closed_on is null join jv_partners l on l.venture_id = v.id and l.lead join jv_calls c on c.venture_id = v.id join jv_call_parts q on q.call_id = c.id join jv_partners y on y.id = q.partner_id and y.ours <> l.ours
          cross join lateral (select q.amount - coalesce((select sum(m.amount) from jv_moves m where m.call_id = c.id and m.partner_id = y.id), 0) as open) z
          cross join lateral (select coalesce(round(avg(greatest(m.on_day - k.due_on, 0)))::int, 0) as days from jv_moves m join jv_calls k on k.id = m.call_id where m.partner_id = y.id) h where z.open > 0.005
      $b$ || a);
  end if;
end $do$;

-- ───────────── Files ─────────────
do $do$ declare d text := pg_get_functiondef('public.core_file_perm(text)'::regprocedure); a text := $q$when 'lg_stay' then 'logistics.stays.change'$q$; begin
  if position(a in d) = 0 then raise exception 'patch: core_file_perm'; end if;
  if position('jv_venture' in d) = 0 then execute replace(d, a, a || $q$ when 'jv_venture' then 'ventures.accounts.change' when 'jv_matter' then 'ventures.decisions.change' when 'ct_damage' then 'contracts.damages.create'$q$); end if;
end $do$;
create policy jv_file_wall on public.attachments as restrictive for all to public using (doc_type not in ('jv_venture', 'jv_matter') or (select public.has_perm(public.current_org(), 'ventures.records.view')));

-- ───────────── Reminders ─────────────
-- Once a day, only to the person who looks after it: a partner who has not paid, an answer that is missing, our own silence that is about to count as a yes, an insurer who has not been told, a claim that lapses.
create or replace function public.jv_remind() returns int language plpgsql security definer set search_path = public as $$
declare r record; today date := core_today(); n int := 0; k int;
begin
  for r in
    select v.org_id, coalesce(v.owner_id, v.created_by) as who, 'ventures' as module, case when y.ours then 'Our part of a cash call falls due: ' else 'A partner has not paid its part: ' end || c.number || ' · ' || to_char(c.due_on, 'DD.MM.YYYY') as title, '/app/ventures/calls?id=' || c.id as link, 'jvcall:' || c.id || ':' || y.id || ':' || case when c.due_on >= today then 0 else 1 + (today - c.due_on - 1) / 14 end as rec
      from jv_ventures v join jv_calls c on c.venture_id = v.id join jv_call_parts q on q.call_id = c.id join jv_partners y on y.id = q.partner_id
     where v.closed_on is null and q.amount - coalesce((select sum(m.amount) from jv_moves m where m.call_id = c.id and m.partner_id = y.id), 0) > 0.005 and c.due_on < today + case when y.ours then 4 else 0 end
    union all select v.org_id, coalesce(v.owner_id, v.created_by), 'ventures', 'A decision of the partners is still missing: ' || t.number || ' · ' || to_char(t.needed_on, 'DD.MM.YYYY'), '/app/ventures/decisions?id=' || t.id, 'jvmatter:' || t.id || ':' || t.needed_on
      from jv_matters t join jv_ventures v on v.id = t.venture_id where t.state = 'open' and t.needed_on between today - 1 and today + 3
    union all select v.org_id, coalesce(v.owner_id, v.created_by), 'ventures', 'Our silence soon counts as a yes: ' || t.number || ' · ' || to_char(t.asked_on + v.quiet_days, 'DD.MM.YYYY'), '/app/ventures/decisions?id=' || t.id, 'jvsilence:' || t.id
      from jv_matters t join jv_ventures v on v.id = t.venture_id join jv_partners y on y.venture_id = v.id and y.ours where t.state = 'open' and t.asked_on + v.quiet_days between today and today + 3 and not exists (select 1 from jv_votes o where o.matter_id = t.id and o.partner_id = y.id)
    union all select d.org_id, coalesce(d.owner_id, d.created_by), 'contracts', 'The insurer has not been told yet: ' || d.number || ' · ' || to_char(d.tell_by, 'DD.MM.YYYY'), '/app/contracts/damages?id=' || d.id, 'ctdamage:tell:' || d.id || ':' || d.tell_by || ':' || (d.tell_by < today)
      from ct_damages d where d.state = 'new' and d.tell_by <= today + 2 and d.tell_by > today - 7
    union all select d.org_id, coalesce(d.owner_id, d.created_by), 'contracts', 'A claim against the insurer lapses: ' || d.number || ' · ' || to_char(d.lapses_on, 'DD.MM.YYYY'), '/app/contracts/damages?id=' || d.id, 'ctdamage:lapse:' || d.id || ':' || d.lapses_on || ':' || case when d.lapses_on - today > 30 then 90 else 30 end
      from ct_damages d where d.closed_on is null and d.lapses_on between today and today + 90 loop
    continue when r.who is null or not exists (select 1 from org_modules m where m.org_id = r.org_id and m.module = r.module and m.enabled) or not exists (select 1 from org_members m where m.org_id = r.org_id and m.user_id = r.who and m.status = 'active');
    insert into notifications(user_id, event, title, link, critical, dedupe_key, created_by) values (r.who, 'due', r.title, r.link, false, r.rec || ':' || r.who, null) on conflict (dedupe_key) do nothing;
    get diagnostics k = row_count; n := n + k;
  end loop;
  return n;
end $$;
do $$ begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'jv-remind';
    perform cron.schedule('jv-remind', '58 5 * * *', 'select public.jv_remind()');
  end if;
end $$;

revoke all on function public.core_may(text), public.jv__settle(uuid), public.jv_remind(), public.ct__policy(uuid, uuid, text, date), public.ct__damage_may(uuid), public.ct_policy_follow() from public, anon, authenticated;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('jv_save', 'jv_close', 'jv_drop', 'jv_call_save', 'jv_call_drop', 'jv_move_save', 'jv_move_agree', 'jv_move_drop', 'jv_matter_save', 'jv_vote', 'jv_silence', 'jv_matter_end', 'jv_matter_drop',
      'ct_policy_save', 'ct_damage_report', 'ct_damage_save', 'ct_damage_step', 'ct_damage_undo', 'ct_damage_paper', 'ct_damage_paper_add', 'ct_damage_paper_drop', 'ct_damage_drop', 'ct_damage_hints', 'ct_damage_skip') loop
    execute format('revoke all on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

select public.core_tune_rules('attachments'); -- the new wall in the quick form
insert into ops.schema_versions(version) values ('0165_ventures') on conflict do nothing;
