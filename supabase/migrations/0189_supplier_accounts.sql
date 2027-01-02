-- 0189: a firm signs in and answers an RFQ by itself (supplier portal, part 1; the auction follows in 0190).
--   A supplier account is NOT a member of the company: profiles.kind = 'supplier' and the status stays 'pending', so no row rule opens a table to it.
--   Whatever a firm reads or writes goes through the functions sp_*, which find the firm of the caller by themselves.
--   sp_accounts    people of a firm who may sign in
--   rfq_invites    how far every invited firm has come: sent, opened, signed in, answered, terms accepted, quote sent
--   rfq_envelopes  what the firm has typed. Nobody in the company can read it before it is opened: on sending, or after the closing of a sealed RFQ,
--                  and never before the technical result where a technical evaluation is required. Opened prices land in rfq_quotes as before.
--   rfq_mails      every mail to a firm and what became of it
--   Messages stay in rfq_messages: kind 'chat' (one firm), 'notice' (all firms); 'note' stays inside the company, as it always was.

-- ───────────── Permission ─────────────
insert into public.permissions(key, module, name_en, name_tr) values
  ('procurement.supplier_accounts.change', 'procurement', 'Supplier accounts: add and close', 'Firma hesapları: ekle ve kapat')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, 'procurement.supplier_accounts.change' from public.access_profiles p
  where p.code = 'standard' or (p.is_system and p.code = 'org_admin')
on conflict do nothing;

-- ───────────── New columns ─────────────
-- The records of a sample firm are made up: no mail ever goes to it.
alter table public.vendors add column if not exists sample boolean not null default false;
comment on column public.vendors.sample is 'true: its records are sample data; no e-mail is sent to this firm';
update public.vendors set sample = true where not scored and not sample;

alter table public.profiles add column if not exists kind text not null default 'staff' check (kind in ('staff', 'supplier'));
comment on column public.profiles.kind is 'supplier: signs in for a firm at /supplier and never becomes a member of the company';

alter table public.rfq add column if not exists open_to_all boolean not null default false;   -- every firm with an account sees it
alter table public.rfq add column if not exists results_sent_at timestamptz;                  -- from then on each firm sees its own result
-- An RFQ for the price of a transport belongs to a shipment, or to all shipments of a voyage.
alter table public.rfq add column if not exists voyage_id uuid references public.voyages(id) on delete set null, add column if not exists shipment_id uuid references public.shipments(id) on delete set null;
create index if not exists rfq_voyage on public.rfq(voyage_id) where voyage_id is not null;
create index if not exists rfq_shipment on public.rfq(shipment_id) where shipment_id is not null;
drop trigger if exists aa_fill_org on public.rfq;
create trigger aa_fill_org before insert or update on public.rfq for each row execute function public.core_fill_org('project_id:projects', 'mr_id:mr', 'voyage_id:voyages', 'shipment_id:shipments');
grant select (open_to_all, results_sent_at, voyage_id, shipment_id) on public.rfq to authenticated;
do $do$ declare d text := rtrim(btrim(pg_get_viewdef('public.rfq_r'::regclass)), ';'); n text; begin
  n := regexp_replace(d, '\sFROM (public\.)?rfq t$', E',\n    t.open_to_all,\n    t.results_sent_at,\n    t.voyage_id,\n    t.shipment_id\n   FROM public.rfq t');
  if n = d then raise exception '0189: rfq_r not changed'; end if;
  execute 'create or replace view public.rfq_r with (security_invoker = true) as ' || n;
end $do$;

-- Files of an RFQ that the invited firms may open.
alter table public.attachments add column if not exists for_firms boolean not null default false;

-- The number of an RFQ ends with four random signs: two on one day could get the same one, and the second was refused. Now a taken one is drawn again.
create or replace function public.rfq_new_number() returns text language plpgsql volatile security definer set search_path = public as $$
declare n text;
begin
  for i in 1..50 loop
    n := 'RFQ-' || to_char(now(), 'YYMMDD') || '-' || substr(gen_random_uuid()::text, 1, case when i < 40 then 4 else 8 end);
    exit when not exists (select 1 from rfq where number = n);
  end loop;
  return n;
end $$;
alter table public.rfq alter column number set default public.rfq_new_number();

-- ───────────── Tables ─────────────
create table public.sp_accounts (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org() references public.organizations(id),
  vendor_id    uuid not null references public.vendors(id) on delete cascade,
  email        text not null check (email = lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 200),
  name         text check (length(name) <= 120),
  phone        text check (length(phone) <= 40),
  role         text not null default 'member' check (role in ('owner', 'member')),      -- the owner looks after the people of the firm
  status       text not null default 'invited' check (status in ('invited', 'active', 'blocked')),
  user_id      uuid references auth.users(id) on delete set null,
  lang         text not null default 'tr' check (lang in ('tr', 'en')),
  mail_on      boolean not null default true,                                            -- mails about messages and new rounds; invitations always go out
  joined_at    timestamptz,
  last_seen_at timestamptz,
  created_by   uuid default auth.uid() references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  unique (org_id, email)                                                                 -- one address speaks for one firm only
);
create unique index sp_accounts_user on public.sp_accounts(user_id, org_id) where user_id is not null;

create table public.rfq_invites (
  id          uuid primary key default gen_random_uuid(),                                 -- not (rfq_id, vendor_id): the API would then see a second link from rfq_vendors to vendors
  rfq_id      uuid not null,
  vendor_id   uuid not null references public.vendors(id),
  org_id      uuid not null references public.organizations(id),
  source      text not null default 'manual' check (source in ('manual', 'list', 'candidate', 'open')),   -- open: the firm came by itself
  invited_by  uuid references auth.users(id) on delete set null,
  sent_at     timestamptz,        -- from here on the firm sees the RFQ; empty: noted as a bidder, nothing was sent
  opened_at   timestamptz,        -- the link of the mail, or the RFQ itself
  entered_at  timestamptz,        -- first time somebody of the firm signed in and opened the RFQ
  seen_at     timestamptz,        -- last sign of life
  answer      text check (answer in ('yes', 'no')),
  answered_at timestamptz,
  answered_by uuid references auth.users(id) on delete set null,
  terms_at    timestamptz,
  terms_by    uuid references auth.users(id) on delete set null,
  quoted_at   timestamptz,        -- last quote the firm sent by itself
  reminded_at timestamptz,
  reminders   int not null default 0,
  unique (rfq_id, vendor_id),
  foreign key (rfq_id, vendor_id) references public.rfq_vendors(rfq_id, vendor_id) on update cascade on delete cascade
);
create index rfq_invites_vendor on public.rfq_invites(vendor_id, rfq_id);

create table public.rfq_envelopes (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations(id),
  rfq_id     uuid not null,
  vendor_id  uuid not null references public.vendors(id),
  round      int not null check (round >= 1),
  draft      jsonb,               -- typed, not sent
  body       jsonb,               -- what was sent last: {currency, lead_days, payment_terms, delivery_terms, validity_date, lines: [{id, price, free, lead_days, note}]}
  total      numeric(18,2),
  saved_at   timestamptz not null default now(),
  saved_by   uuid references auth.users(id) on delete set null,
  sent_at    timestamptz,
  sent_by    uuid references auth.users(id) on delete set null,
  opened_at  timestamptz,         -- prices of `body` are in rfq_quotes
  past       jsonb not null default '[]',   -- earlier sent versions: [{at, total, currency}]
  unique (rfq_id, vendor_id, round),
  foreign key (rfq_id, vendor_id) references public.rfq_vendors(rfq_id, vendor_id) on update cascade on delete cascade
);

create table public.rfq_mails (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations(id),
  rfq_id       uuid not null,
  vendor_id    uuid not null references public.vendors(id),
  account_id   uuid references public.sp_accounts(id) on delete set null,
  email        text not null,
  kind         text not null check (kind in ('invite', 'reminder', 'round', 'notice', 'message', 'auction', 'result')),
  token_hash   text not null unique,
  status       text not null default 'waiting' check (status in ('waiting', 'sent', 'delivered', 'bounced', 'failed')),
  provider_id  text unique,
  error        text,
  created_by   uuid default auth.uid() references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  sent_at      timestamptz,
  delivered_at timestamptz,
  bounced_at   timestamptz,
  opened_at    timestamptz,
  foreign key (rfq_id, vendor_id) references public.rfq_vendors(rfq_id, vendor_id) on update cascade on delete cascade
);
create index rfq_mails_rfq on public.rfq_mails(rfq_id, vendor_id);

-- Who has read the talk with a firm up to when.
create table public.rfq_reads (
  rfq_id    uuid not null references public.rfq(id) on delete cascade,
  vendor_id uuid not null references public.vendors(id) on delete cascade,
  user_id   uuid not null references auth.users(id) on delete cascade,
  org_id    uuid not null references public.organizations(id),
  read_at   timestamptz not null default now(),
  primary key (rfq_id, vendor_id, user_id)
);

-- A choice that stays as it was made until the person changes it (first use: whom "Invite all firms" covers).
create table public.core_choices (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  org_id     uuid not null default public.current_org() references public.organizations(id),
  key        text not null check (key ~ '^[a-z_]+(\.[a-z_]+)*$' and length(key) <= 80),
  value      text not null check (length(value) <= 500),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  primary key (user_id, org_id, key)
);

select public.core_setup_table('sp_accounts', null, null);
select public.core_setup_table('rfq_invites', null, null);
select public.core_setup_table('rfq_mails', null, null);
select public.core_setup_table('rfq_reads', 'user_id = (select auth.uid())', null);
select public.core_setup_table('core_choices', 'user_id = (select auth.uid())', 'user_id = (select auth.uid())');
-- The envelope has no read rule at all: the company learns only through rfq_board() that one was sent.
alter table public.rfq_envelopes enable row level security;
create policy org_wall on public.rfq_envelopes as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));
revoke all on public.rfq_envelopes from anon, authenticated;
revoke insert, update, delete, truncate on public.sp_accounts, public.rfq_invites, public.rfq_mails, public.rfq_reads from anon, authenticated;
revoke select on public.rfq_mails from authenticated;
grant select (id, org_id, rfq_id, vendor_id, account_id, email, kind, status, error, created_by, created_at, sent_at, delivered_at, bounced_at, opened_at) on public.rfq_mails to authenticated;
create index rfq_envelopes_open on public.rfq_envelopes(rfq_id) where sent_at is not null and opened_at is null;

-- ───────────── Accounts ─────────────
-- The kind of an account is set by sp_claim() only, and a supplier account cannot be opened for the company by a slip on the approval page.
create or replace function public.sp_profile_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if new.kind is distinct from old.kind and coalesce(current_setting('ime.sp', true), '') <> 'claim' then raise exception 'The kind of an account is set by the system'; end if;
  if new.kind = 'supplier' and new.status = 'active' then raise exception 'This account belongs to a firm. It cannot be opened as an account of the company.'; end if;
  return new;
end $$;
create trigger sp_profile_guard before update of kind, status on public.profiles for each row execute function public.sp_profile_guard();

-- Who signs up on the supplier page is no applicant for the company (portal = 'supplier' comes with the code request).
do $do$ declare d text := pg_get_functiondef('public.handle_new_user'::regproc); n text; begin
  n := replace(replace(d, 'insert into profiles (id, email, first_name, last_name, provider, status, role, note)', 'insert into profiles (id, email, first_name, last_name, provider, status, role, note, kind)'),
    E'nullif(meta->>\'note\',\'\')\n  )', E'nullif(meta->>\'note\',\'\'),\n    case when not is_adm and meta->>\'portal\' = \'supplier\' and not exists (select 1 from user_invites i where lower(i.email) = lower(new.email) and i.status = \'PENDING\') then \'supplier\' else \'staff\' end\n  )');
  if position('portal' in n) = 0 or position('note, kind)' in n) = 0 then raise exception '0189: handle_new_user not changed'; end if;
  execute n;
end $do$;

-- Somebody may have signed up with the address of a firm and a password of their own, long before the firm came. The first proof of the address throws that password away.
create or replace function public.sp_drop_old_password() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.email_confirmed_at is null and new.email_confirmed_at is not null and to_jsonb(new) ? 'encrypted_password'
     and exists (select 1 from sp_accounts a where a.email = lower(new.email) and a.status <> 'blocked') then
    new := jsonb_populate_record(new, '{"encrypted_password": null}');
  end if;
  return new;
end $$;
create trigger sp_drop_old_password before update on auth.users for each row execute function public.sp_drop_old_password();

-- After signing in: ties the proven address to its firm. state: supplier, staff (a member of the company), none (no firm knows this address), closed.
create or replace function public.sp_claim() returns jsonb language plpgsql security definer set search_path = public as $$
declare u record; p record;
begin
  select id, lower(email) as email, email_confirmed_at into u from auth.users where id = auth.uid();
  if u.id is null then raise exception 'No session' using errcode = '42501'; end if;
  select status, kind into p from profiles where id = u.id;
  if p.status = 'active' then return jsonb_build_object('state', 'staff'); end if;
  if p.status is null or p.status <> 'pending' then return jsonb_build_object('state', 'closed'); end if;
  if u.email is not null and u.email_confirmed_at is not null then
    update sp_accounts a set user_id = u.id, status = 'active', joined_at = coalesce(a.joined_at, now())
     where a.email = u.email and a.status = 'invited' and a.user_id is null and not exists (select 1 from sp_accounts b where b.org_id = a.org_id and b.user_id = u.id);
  end if;
  if not exists (select 1 from sp_accounts where user_id = u.id and status = 'active') then
    return jsonb_build_object('state', case when exists (select 1 from sp_accounts where user_id = u.id or (email = u.email and u.email_confirmed_at is not null)) then 'closed' else 'none' end);
  end if;
  if p.kind <> 'supplier' then
    perform set_config('ime.sp', 'claim', true); update profiles set kind = 'supplier' where id = u.id; perform set_config('ime.sp', '', true);
  end if;
  update sp_accounts set last_seen_at = now() where user_id = u.id and (last_seen_at is null or last_seen_at < now() - interval '1 minute');
  return jsonb_build_object('state', 'supplier');
end $$;

-- The firm of the caller in one company. Null for everybody else, also for members of the company.
create or replace function public.sp_firm(p_org uuid) returns uuid language plpgsql stable security definer set search_path = public as $$
begin
  return (select a.vendor_id from sp_accounts a
    join profiles p on p.id = a.user_id and p.kind = 'supplier' and p.status = 'pending'
    join organizations o on o.id = a.org_id and o.status = 'active'
    join vendors v on v.id = a.vendor_id and v.status not in ('blacklist', 'disabled', 'merged')
    where a.user_id = auth.uid() and a.org_id = p_org and a.status = 'active');
end $$;

-- Who asks about an RFQ. A firm gets its own view. A member of the company who may see prices can look with the eyes of an invited firm (p_as): reading only.
create or replace function public.sp_who(p_rfq uuid, p_as uuid default null, out org uuid, out vendor uuid, out looking boolean) language plpgsql stable security definer set search_path = public as $$
declare r record;
begin
  looking := false;
  select q.org_id, q.status, q.open_to_all into r from rfq q where q.id = p_rfq;
  org := r.org_id; vendor := sp_firm(org);
  if vendor is null and p_as is not null and org = current_org() and is_active() and not core_is_external() and can_see_price() then vendor := p_as; looking := true; end if;
  if org is null or vendor is null or not (exists (select 1 from rfq_invites i where i.rfq_id = p_rfq and i.vendor_id = sp_who.vendor and i.sent_at is not null) or (r.open_to_all and r.status = 'open')) then
    raise exception 'This request for quotation was not found' using errcode = 'P0002';
  end if;
end $$;

-- For everything a firm writes: its own firm, invited, and the RFQ still open.
-- The buyer took the firm off the list ("Deactivate"). A firm that declined by itself is something else: it may change its mind.
create or replace function public.rfq_out(p_rfq uuid, p_vendor uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from rfq_vendors b join rfq_invites i on i.rfq_id = b.rfq_id and i.vendor_id = b.vendor_id where b.rfq_id = p_rfq and b.vendor_id = p_vendor and b.status = 'declined' and i.answer is distinct from 'no')
$$;
create or replace function public.sp_mine(p_rfq uuid, p_open boolean default true) returns uuid language plpgsql stable security definer set search_path = public as $$
declare w record; r record;
begin
  select * into w from sp_who(p_rfq);
  if not exists (select 1 from rfq_invites i where i.rfq_id = p_rfq and i.vendor_id = w.vendor and i.sent_at is not null) then raise exception 'This request for quotation was not found' using errcode = 'P0002'; end if;
  if p_open then
    select status into r from rfq where id = p_rfq;
    if r.status <> 'open' then raise exception 'This request for quotation is closed'; end if;
    if rfq_out(p_rfq, w.vendor) then raise exception 'The buyer has closed this request for your firm'; end if;
  end if;
  return w.vendor;
end $$;

-- For everything the company writes about an RFQ.
create or replace function public.rfq_own(p_rfq uuid, p_key text default 'procurement.rfq.change') returns public.rfq language plpgsql stable security definer set search_path = public as $$
declare r rfq;
begin
  select * into r from rfq where id = p_rfq;
  if r.id is null or not coalesce(r.org_id = current_org(), false) or not is_active() or core_is_external() then raise exception 'RFQ not found' using errcode = 'P0002'; end if;
  if not has_perm(r.org_id, p_key, null, r.project_id) then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  return r;
end $$;

create or replace function public.rfq_round_now(p_rfq uuid) returns int language sql stable security definer set search_path = public as $$
  select greatest(coalesce((select max(round_no) from rfq_rounds where rfq_id = p_rfq), 1), 1)
$$;
-- A closing day without an hour counts to its midnight, on the clock of the RFQ.
create or replace function public.rfq_day_end(p_day date, p_zone text) returns timestamptz language sql immutable set search_path = public as $$ select (p_day + 1)::timestamp at time zone coalesce(p_zone, 'Europe/Istanbul') $$;
create or replace function public.rfq_is_sealed(p_rfq uuid) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select sealed_bid and coalesce(bid_close_at, rfq_day_end(due_date, time_zone)) > now() from rfq where id = p_rfq), false)
$$;
-- The moment the quotes of a round close. A later round has its own day, or none.
create or replace function public.rfq_closes(p_rfq uuid, p_round int default null) returns timestamptz language sql stable security definer set search_path = public as $$
  select case when coalesce(p_round, rfq_round_now(p_rfq)) <= 1 then coalesce(r.bid_close_at, rfq_day_end(r.due_date, r.time_zone))
              else (select rfq_day_end(n.due_at, r.time_zone) from rfq_rounds n where n.rfq_id = r.id and n.round_no = coalesce(p_round, rfq_round_now(p_rfq))) end from rfq r where r.id = p_rfq
$$;
-- An addendum with a new closing day: until now only the day of the RFQ moved, so an RFQ with a closing hour still shut on the old day.
create or replace function public.rfq_issue_addendum(p_rfq uuid, p_title text, p_body text, p_new_due date default null) returns int language plpgsql security definer set search_path = public as $$
declare r record; v_no int; v_round int := rfq_round_now(p_rfq);
begin
  if auth.uid() is null then raise exception 'No session' using errcode = '42501'; end if;
  select id, org_id, number, status, bid_close_at, coalesce(time_zone, 'Europe/Istanbul') as zone into r from rfq where id = p_rfq;
  if r.id is null or r.org_id is distinct from current_org() then raise exception 'ADDENDUM: RFQ not found.'; end if;
  if not has_perm(r.org_id, 'procurement.rfq.qa_manage') then raise exception 'ADDENDUM: you do not have the right to issue addenda.'; end if;
  if r.status <> 'open' then raise exception 'ADDENDUM: an addendum can only be issued on an open RFQ.'; end if;
  if length(trim(coalesce(p_title, ''))) < 3 or length(trim(coalesce(p_body, ''))) < 5 then raise exception 'ADDENDUM: write a title and a description.'; end if;
  select coalesce(max(no), 0) + 1 into v_no from rfq_addenda where rfq_id = p_rfq;
  insert into rfq_addenda(rfq_id, org_id, no, title, body, new_due_date) values (p_rfq, r.org_id, v_no, trim(p_title), trim(p_body), p_new_due);
  if p_new_due is not null then
    perform set_config('ime.may', 'procurement.rfq.change', true);
    if v_round > 1 then update rfq_rounds set due_at = p_new_due where rfq_id = p_rfq and round_no = v_round; end if;
    update rfq set due_date = p_new_due, bid_close_at = case when v_round > 1 then bid_close_at else (p_new_due + (r.bid_close_at at time zone r.zone)::time) at time zone r.zone end where id = p_rfq;
    perform set_config('ime.may', '', true);
  end if;
  insert into audit_log(actor, actor_email, action, target, detail, org_id)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), 'rfq_addendum', r.number, jsonb_build_object('rfq_id', p_rfq, 'no', v_no, 'new_due_date', p_new_due), r.org_id);
  return v_no;
end $$;
-- The firm still owes the running round a price: it sent none, and the buyer typed none for it. A price carried over from the round before is none.
create or replace function public.rfq_owes(p_rfq uuid, p_vendor uuid) returns boolean language sql stable security definer set search_path = public as $$
  select not exists (select 1 from rfq_envelopes e where e.rfq_id = p_rfq and e.vendor_id = p_vendor and e.round = rfq_round_now(p_rfq) and e.sent_at is not null)
     and not exists (select 1 from rfq_quotes q where q.rfq_id = p_rfq and q.vendor_id = p_vendor and q.round = rfq_round_now(p_rfq) and q.unit_price is not null and q.carried_from_round is null)
$$;
-- "Call this firm" tasks (0096) are for firms without a quote: a firm whose quote waits in a closed envelope is not one of them.
do $do$ declare d text := pg_get_functiondef('public.rfq_create_followups(uuid, int)'::regprocedure); a text := 'and (p_rfq is null or r.id = p_rfq)'; begin
  if position(a in d) = 0 then raise exception '0189: rfq_create_followups not changed'; end if;
  execute replace(d, a, a || E'\n       and not exists (select 1 from rfq_envelopes e where e.rfq_id = r.id and e.vendor_id = rv.vendor_id and e.sent_at is not null)');
end $do$;
-- Filled by 0190: the auction that holds the prices of an RFQ, and one line about it for the lists of a firm.
create or replace function public.rfq_hold(p_rfq uuid) returns text language sql stable security definer set search_path = public as $$ select null::text $$;
create or replace function public.sp_auction_brief(p_rfq uuid, p_vendor uuid) returns jsonb language sql stable security definer set search_path = public as $$ select null::jsonb $$;

-- The buyer hears about it; who is nobody's buyer goes to the person who opened the RFQ.
create or replace function public.rfq_tell(p_rfq uuid, p_event text, p_title text, p_body text, p_tab text, p_dedupe text default null) returns void language sql security definer set search_path = public as $$
  select core_tell(r.org_id, coalesce(r.buyer, r.originator, r.created_by), p_event, p_title, left(p_body, 300), '/app/rfq/' || r.id || coalesce('?sekme=' || p_tab, ''), p_dedupe) from rfq r where r.id = p_rfq
$$;

-- Every bidder has a line here, also the ones added on the old screen (nothing was sent to those).
create or replace function public.rfq_invite_line() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into rfq_invites(rfq_id, vendor_id, org_id, invited_by) values (new.rfq_id, new.vendor_id, new.org_id, auth.uid()) on conflict do nothing;
  return null;
end $$;
create trigger zz_invite_line after insert on public.rfq_vendors for each row execute function public.rfq_invite_line();
insert into public.rfq_invites(rfq_id, vendor_id, org_id, answer) select rfq_id, vendor_id, org_id, case status when 'quoted' then 'yes' when 'declined' then 'no' end from public.rfq_vendors on conflict do nothing;

-- People of a firm that was merged into another one go with it.
create or replace function public.sp_vendor_merged() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update sp_accounts set vendor_id = new.merged_into where vendor_id = new.id;
  return null;
end $$;
create trigger sp_vendor_merged after update of merged_into on public.vendors for each row when (new.merged_into is not null and new.merged_into is distinct from old.merged_into) execute function public.sp_vendor_merged();

-- ───────────── The company invites ─────────────
-- A candidate of the directory may be asked for a price. An order still needs an approved firm.
do $do$ declare d text := pg_get_functiondef('public.vendor_usable_guard'::regproc); a text := '  v_reason := vendor_block_reason(new.vendor_id);'; begin
  if position(a in d) = 0 then raise exception '0189: vendor_usable_guard not changed'; end if;
  execute replace(d, a, E'  if tg_table_name = \'rfq_vendors\' and current_setting(\'ime.candidates\', true) = \'yes\' and exists (select 1 from vendors where id = new.vendor_id and status = \'candidate\') then return new; end if;\n' || a);
end $do$;

-- Firms that sell what is asked for: by the category of the lines, and by what was bought from them in the last three years. For a transport: firms of a transport category, and those that gave a price for one before.
create or replace function public.rfq_firm_list(p_rfq uuid) returns table(vendor_id uuid, name text, city text, standing text, lines int[], bought_on date, people int, has_mail boolean, sample boolean, invited boolean)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare r record; cats text[];
begin
  select q.id, q.org_id, q.category_code, q.voyage_id is not null or q.shipment_id is not null as freight into r from rfq q where q.id = p_rfq;
  if r.id is null or not coalesce(r.org_id = current_org(), false) or not is_active() or core_is_external() then raise exception 'RFQ not found' using errcode = 'P0002'; end if;
  select coalesce(array_agg(distinct c), '{}') into cats from (select coalesce(l.category_code, r.category_code) from rfq_lines l where l.rfq_id = p_rfq union select r.category_code) x(c) where c is not null;
  return query
  with ln as materialized (select l.item_no, l.stock_code, coalesce(l.category_code, r.category_code) as cat from rfq_lines l where l.rfq_id = p_rfq),
  past as materialized (
    select o.vendor_id as v, n.item_no, max(o.created_at)::date as day from po o join po_lines pl on pl.po_id = o.id join ln n on n.stock_code = pl.stock_code
     where o.org_id = r.org_id and o.status = 'approved' and o.created_at > now() - interval '3 years' group by 1, 2),
  hit as materialized (
    select v.id, n.item_no, null::date as day from vendors v join ln n on n.cat = any(v.category_codes) where v.org_id = r.org_id and v.category_codes && cats
    union all select p.v, p.item_no, p.day from past p
    union all select c.id, n.item_no, null from ln n cross join (
      select v.id from vendors v where v.org_id = r.org_id and exists (select 1 from unnest(v.category_codes) k(code) left join category_codes t on t.code = k.code where concat_ws(' ', k.code, t.name) ~* '(nakliy|lojisti|taşıma|freight|transport|logisti)')
      union select x.vendor_id from rfq_vendors x join rfq q on q.id = x.rfq_id where q.org_id = r.org_id and q.id <> p_rfq and x.status = 'quoted' and (q.voyage_id is not null or q.shipment_id is not null)) c where r.freight)
  select v.id, v.name, v.city, case when v.status = 'candidate' then 'candidate' else 'approved' end,
         array_agg(distinct h.item_no::int order by h.item_no::int), max(h.day), coalesce(a.n, 0)::int, coalesce(a.n, 0) > 0 or coalesce(v.email, '') like '%@%', v.sample,
         exists (select 1 from rfq_invites i where i.rfq_id = p_rfq and i.vendor_id = v.id and i.sent_at is not null)
    from hit h join vendors v on v.id = h.id left join lateral (select count(*) as n from sp_accounts s where s.vendor_id = v.id and s.status <> 'blocked') a on true
   where v.status in ('active', 'approved', 'candidate') and (v.approved_until is null or v.approved_until >= core_today())
   group by v.id, a.n order by (v.status = 'candidate'), count(distinct h.item_no) desc, max(h.day) desc nulls last, v.name, v.id;
end $$;

-- One mail per person of the firm; the plain token is given out once, here. Firms with sample records get none.
create or replace function public.rfq_mail_rows(p_rfq uuid, p_vendor uuid, p_kind text, p_only uuid default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare v record; a record; t text; m uuid; o jsonb := '[]';
begin
  select id, org_id, name, email, contact_name, sample, country into v from vendors where id = p_vendor;
  if v.sample then return o; end if;
  if lower(btrim(v.email)) ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and not exists (select 1 from sp_accounts where vendor_id = v.id and status <> 'blocked')
     and not exists (select 1 from profiles where lower(email) = lower(btrim(v.email)) and status = 'active') then
    insert into sp_accounts(org_id, vendor_id, email, name, role, lang) values (v.org_id, v.id, lower(btrim(v.email)), left(v.contact_name, 120), 'owner', case when coalesce(v.country, 'Türkiye') in ('Türkiye', 'Turkey', 'TR') then 'tr' else 'en' end)
      on conflict (org_id, email) do nothing;
  end if;
  for a in select * from sp_accounts where vendor_id = v.id and status <> 'blocked' and (p_only is null or id = p_only) and (mail_on or p_kind in ('invite', 'auction', 'result')) order by role desc, created_at, id limit 10 loop
    t := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    insert into rfq_mails(org_id, rfq_id, vendor_id, account_id, email, kind, token_hash) values (v.org_id, p_rfq, v.id, a.id, a.email, p_kind, encode(sha256(t::bytea), 'hex')) returning id into m;
    o := o || jsonb_build_object('id', m, 'email', a.email, 'name', a.name, 'lang', a.lang, 'firm', v.name, 'vendor', v.id, 'token', t);
  end loop;
  return o;
end $$;

-- Invites firms: from now on they see the RFQ. Answer: how many, the mails to send, and who was left out with the reason.
create or replace function public.rfq_invite(p_rfq uuid, p_vendors uuid[], p_source text default 'list') returns jsonb language plpgsql security definer set search_path = public as $$
declare r rfq := rfq_own(p_rfq); v record; why text; n int := 0; mails jsonb := '[]'; skipped jsonb := '[]'; fresh boolean;
begin
  if r.status <> 'open' then raise exception 'Only an open RFQ can be edited.'; end if;
  if rfq_closes(p_rfq) <= now() then raise exception 'The closing time has passed. Move it first.'; end if;
  if not exists (select 1 from rfq_lines where rfq_id = p_rfq) then raise exception 'Add the items first, then invite.'; end if;
  if p_source not in ('manual', 'list') then raise exception 'Unknown value'; end if;
  for v in select x.id, x.name, x.status, x.approved_until, x.sample from vendors x where x.id = any(p_vendors) and x.org_id = r.org_id order by x.name, x.id loop
    why := case when v.status not in ('active', 'approved', 'candidate') then 'status' when v.approved_until < core_today() then 'expired'
                when r.nda_required and not vendor_valid_doc(v.id, 'nda', r.project_id, r.id) then 'nda' end;
    if why is not null then skipped := skipped || jsonb_build_object('vendor', v.id, 'name', v.name, 'why', why); continue; end if;
    perform set_config('ime.may', 'procurement.rfq.change', true), set_config('ime.candidates', 'yes', true);
    insert into rfq_vendors(rfq_id, vendor_id, org_id) values (p_rfq, v.id, r.org_id) on conflict do nothing;
    perform set_config('ime.may', '', true), set_config('ime.candidates', '', true);
    update rfq_invites set sent_at = now(), invited_by = auth.uid(), source = case when v.status = 'candidate' then 'candidate' else p_source end where rfq_id = p_rfq and vendor_id = v.id and sent_at is null returning true into fresh;
    if fresh then n := n + 1; mails := mails || rfq_mail_rows(p_rfq, v.id, 'invite'); end if;
    fresh := null;
  end loop;
  insert into audit_log(actor, actor_email, action, target, detail, org_id) values (auth.uid(), core_my_email(), 'rfq_invite', r.number, jsonb_build_object('rfq_id', p_rfq, 'invited', n, 'skipped', jsonb_array_length(skipped)), r.org_id);
  return jsonb_build_object('invited', n, 'mails', mails, 'skipped', skipped);
end $$;

-- "Invite all firms": every firm that sells the items, and the bidders that were only noted so far. p_scope: approved, or all (with the candidates of the directory whose address is known; an invitation that reaches nobody would only fill the list).
create or replace function public.rfq_invite_all(p_rfq uuid, p_scope text default 'approved') returns jsonb language plpgsql security definer set search_path = public as $$
declare ids uuid[];
begin
  perform rfq_own(p_rfq);
  if p_scope not in ('approved', 'all') then raise exception 'Unknown value'; end if;
  select array_agg(x.id) into ids from (
    select f.vendor_id as id from rfq_firm_list(p_rfq) f where not f.invited and (f.standing = 'approved' or (p_scope = 'all' and f.has_mail)) and not exists (select 1 from rfq_vendors b where b.rfq_id = p_rfq and b.vendor_id = f.vendor_id and b.status = 'declined')
    union select b.vendor_id from rfq_vendors b join rfq_invites i on i.rfq_id = b.rfq_id and i.vendor_id = b.vendor_id where b.rfq_id = p_rfq and i.sent_at is null and b.status <> 'declined') x;
  if ids is null then return jsonb_build_object('invited', 0, 'mails', '[]'::jsonb, 'skipped', '[]'::jsonb); end if;
  return rfq_invite(p_rfq, ids, 'list');
end $$;

-- Somebody was added to an invited firm, or an address was corrected: this person gets the invitation too.
create or replace function public.rfq_invite_person(p_rfq uuid, p_account uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare r rfq := rfq_own(p_rfq); v uuid;
begin
  select a.vendor_id into v from sp_accounts a join rfq_invites i on i.vendor_id = a.vendor_id and i.rfq_id = p_rfq and i.sent_at is not null where a.id = p_account and a.org_id = r.org_id and a.status <> 'blocked';
  if v is null or r.status <> 'open' or rfq_out(p_rfq, v) or rfq_closes(p_rfq) <= now()
     or exists (select 1 from rfq_mails where rfq_id = p_rfq and account_id = p_account and created_at > now() - interval '10 minutes') then return '[]'; end if;
  return rfq_mail_rows(p_rfq, v, 'invite', p_account);
end $$;

-- Reminds firms that have not answered or not quoted yet; the same firm at most once an hour.
create or replace function public.rfq_remind(p_rfq uuid, p_vendors uuid[] default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare r rfq := rfq_own(p_rfq); i record; n int := 0; mails jsonb := '[]';
begin
  if r.status <> 'open' then raise exception 'Only an open RFQ can be edited.'; end if;
  if rfq_hold(p_rfq) is not null then raise exception 'This request goes on as the auction %', rfq_hold(p_rfq); end if;
  if rfq_closes(p_rfq) <= now() then raise exception 'The closing time has passed. Move it first.'; end if;
  for i in select v.vendor_id from rfq_invites v where v.rfq_id = p_rfq and v.sent_at is not null and v.answer is distinct from 'no' and not rfq_out(p_rfq, v.vendor_id) and rfq_owes(p_rfq, v.vendor_id) and (p_vendors is null or v.vendor_id = any(p_vendors))
             and greatest(v.sent_at, v.reminded_at) < now() - interval '1 hour' order by v.vendor_id loop
    update rfq_invites set reminded_at = now(), reminders = reminders + 1 where rfq_id = p_rfq and vendor_id = i.vendor_id;
    n := n + 1; mails := mails || rfq_mail_rows(p_rfq, i.vendor_id, 'reminder');
  end loop;
  return jsonb_build_object('reminded', n, 'mails', mails);
end $$;

-- Mails to every firm that takes part, about something new: a new round, an addendum, an answer, another closing day. Nobody gets two of a kind within ten minutes, unless the news cannot wait (`p_at_once`).
create or replace function public.rfq_mail_all(p_rfq uuid, p_kind text, p_at_once boolean default false) returns jsonb language plpgsql security definer set search_path = public as $$
declare r rfq := rfq_own(p_rfq); i record; mails jsonb := '[]';
begin
  if p_kind not in ('round', 'notice') then raise exception 'Unknown value'; end if;
  for i in select v.vendor_id from rfq_invites v join rfq_vendors b on b.rfq_id = v.rfq_id and b.vendor_id = v.vendor_id where v.rfq_id = p_rfq and v.sent_at is not null and b.status <> 'declined' and b.tech_result is distinct from 'rejected'
             and (p_at_once or not exists (select 1 from rfq_mails m where m.rfq_id = p_rfq and m.vendor_id = v.vendor_id and m.kind = p_kind and m.created_at > now() - interval '10 minutes')) order by v.vendor_id loop
    mails := mails || rfq_mail_rows(p_rfq, i.vendor_id, p_kind);
  end loop;
  return mails;
end $$;

-- What a mail about an RFQ says.
create or replace function public.rfq_facts(p_rfq uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', r.id, 'number', r.number, 'title', r.title, 'company', g.name, 'project', p.name, 'closes_at', rfq_closes(r.id), 'by_hour', r.bid_close_at is not null and rfq_round_now(r.id) = 1, 'round', rfq_round_now(r.id),
         'lines', (select count(*) from rfq_lines l where l.rfq_id = r.id), 'buyer', (select btrim(concat_ws(' ', b.first_name, b.last_name)) from profiles b where b.id = coalesce(r.buyer, r.originator, r.created_by)))
    from rfq r join organizations g on g.id = r.org_id left join projects p on p.id = r.project_id where r.id = p_rfq
$$;
create or replace function public.rfq_mail_facts(p_rfq uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from rfq where id = p_rfq and org_id = current_org()) or not is_active() or core_is_external() then raise exception 'RFQ not found' using errcode = 'P0002'; end if;
  return rfq_facts(p_rfq);
end $$;

-- The morning job of the site (service key): firms whose RFQ closes within two days and that owe a price. With one run a day each firm hears of it the day before and on the same morning.
create or replace function public.rfq_remind_due() returns jsonb language plpgsql security definer set search_path = public as $$
declare i record; m jsonb; o jsonb := '[]';
begin
  for i in select r.id, array_agg(v.vendor_id order by v.vendor_id) as firms from rfq_invites v join rfq r on r.id = v.rfq_id
            where r.status = 'open' and v.sent_at is not null and v.answer is distinct from 'no' and rfq_closes(r.id) > now() and rfq_closes(r.id) <= now() + interval '48 hours' and rfq_hold(r.id) is null
              and not rfq_out(r.id, v.vendor_id) and rfq_owes(r.id, v.vendor_id) and greatest(v.sent_at, v.reminded_at) < now() - interval '12 hours' group by r.id order by min(rfq_closes(r.id)), r.id limit 200 loop
    update rfq_invites set reminded_at = now(), reminders = reminders + 1 where rfq_id = i.id and vendor_id = any(i.firms);
    select coalesce(jsonb_agg(x), '[]') into m from unnest(i.firms) f, jsonb_array_elements(rfq_mail_rows(i.id, f, 'reminder')) x;
    if jsonb_array_length(m) > 0 then o := o || jsonb_build_object('facts', rfq_facts(i.id), 'mails', m); end if;
  end loop;
  return o;
end $$;

-- What became of the mails, reported by the site right after sending: [{id, ok, provider, error}].
create or replace function public.rfq_mail_done(p jsonb) returns void language sql security definer set search_path = public as $$
  update rfq_mails m set status = case when x.ok then 'sent' else 'failed' end, sent_at = case when x.ok then now() end, provider_id = coalesce(x.provider, m.provider_id), error = left(x.error, 300)
    from jsonb_to_recordset(p) as x(id uuid, ok boolean, provider text, error text) where m.id = x.id and m.status = 'waiting'
$$;
create or replace function public.rfq_mail_sent(p jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  perform rfq_mail_done(jsonb_agg(x)) from jsonb_array_elements(p) x join rfq_mails m on m.id = (x->>'id')::uuid
    where m.org_id = current_org() and is_active() and has_perm(m.org_id, 'procurement.rfq.change', null, (select project_id from rfq where id = m.rfq_id)) having count(*) > 0;
end $$;
-- What the mail service reports later (service key). A mail that came back is told to the buyer, once.
create or replace function public.rfq_mail_event(p_provider text, p_state text, p_error text default null) returns boolean language plpgsql security definer set search_path = public as $$
declare m record;
begin
  if p_state = 'delivered' then
    update rfq_mails set status = 'delivered', delivered_at = coalesce(delivered_at, now()) where provider_id = p_provider and status in ('waiting', 'sent');
    return found;
  end if;
  if p_state not in ('bounced', 'failed') then return false; end if;
  update rfq_mails set status = p_state, bounced_at = now(), error = left(p_error, 300) where provider_id = p_provider and opened_at is null and status not in ('bounced', 'failed') returning rfq_id, vendor_id, email into m;
  if m.rfq_id is null then return false; end if;
  perform rfq_tell(m.rfq_id, 'rfq_firm', (select name from vendors where id = m.vendor_id) || ': the e-mail came back', m.email, 'teklifci', 'rfq-bounce:' || m.rfq_id || ':' || m.vendor_id);
  return true;
end $$;

-- The link of a mail, opened by anybody who holds it: enough to recognise the RFQ and to ask for a sign-in code, nothing more.
create or replace function public.sp_link(p_token text) returns jsonb language plpgsql security definer set search_path = public as $$
declare m record;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{64}$' then return null; end if;
  select x.id, x.rfq_id, x.vendor_id, x.email, x.kind, r.number, r.title, r.status, r.bid_close_at is not null as by_hour, o.name as org, v.name as firm into m
    from rfq_mails x join rfq r on r.id = x.rfq_id join organizations o on o.id = x.org_id join vendors v on v.id = x.vendor_id
    join sp_accounts a on a.id = x.account_id and a.status <> 'blocked' where x.token_hash = encode(sha256(p_token::bytea), 'hex');
  if m.id is null then return null; end if;
  update rfq_mails set opened_at = coalesce(opened_at, now()), delivered_at = coalesce(delivered_at, now()), status = case when status in ('waiting', 'sent') then 'delivered' else status end where id = m.id;
  update rfq_invites set opened_at = coalesce(opened_at, now()) where rfq_id = m.rfq_id and vendor_id = m.vendor_id;
  return jsonb_build_object('rfq', m.rfq_id, 'number', m.number, 'title', m.title, 'org', m.org, 'firm', m.firm, 'email', m.email, 'kind', m.kind, 'open', m.status = 'open', 'closes_at', rfq_closes(m.rfq_id), 'by_hour', m.by_hour and rfq_round_now(m.rfq_id) = 1);
end $$;

-- People of a firm, kept by the buyer. While a closed envelope of the firm waits, nobody can be added: a new person could look into it.
create or replace function public.sp_account_save(p_vendor uuid, p_email text, p_name text default null, p_phone text default null) returns uuid language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('procurement.supplier_accounts.change'); v uuid; mail text := lower(btrim(coalesce(p_email, ''))); other text;
begin
  if not exists (select 1 from vendors where id = p_vendor and org_id = o and status not in ('merged', 'blacklist')) then raise exception 'Supplier not found' using errcode = 'P0002'; end if;
  if mail !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid e-mail address'; end if;
  if exists (select 1 from profiles where lower(email) = mail and status = 'active') then raise exception 'This address belongs to an account of the company'; end if;
  select x.name into other from sp_accounts a join vendors x on x.id = a.vendor_id where a.org_id = o and a.email = mail and a.vendor_id <> p_vendor;
  if other is not null then raise exception 'This address already belongs to %', other; end if;
  if exists (select 1 from sp_accounts where vendor_id = p_vendor and status = 'active' and email <> mail) and exists (select 1 from rfq_envelopes where vendor_id = p_vendor and sent_at is not null and opened_at is null) then
    raise exception 'A closed quote of this firm is waiting to be opened. Add the person afterwards, or ask the firm to add them.';
  end if;
  insert into sp_accounts(org_id, vendor_id, email, name, phone, role) values (o, p_vendor, mail, nullif(left(btrim(p_name), 120), ''), nullif(left(btrim(p_phone), 40), ''), case when exists (select 1 from sp_accounts where vendor_id = p_vendor and role = 'owner' and status <> 'blocked') then 'member' else 'owner' end)
    on conflict (org_id, email) do update set name = coalesce(excluded.name, sp_accounts.name), phone = coalesce(excluded.phone, sp_accounts.phone), status = case when sp_accounts.status = 'blocked' then case when sp_accounts.user_id is null then 'invited' else 'active' end else sp_accounts.status end returning id into v;
  insert into audit_log(actor, actor_email, action, target, detail, org_id) values (auth.uid(), core_my_email(), 'supplier_account_save', mail, jsonb_build_object('vendor_id', p_vendor), o);
  return v;
end $$;

create or replace function public.sp_account_block(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('procurement.supplier_accounts.change'); m text;
begin
  update sp_accounts set status = 'blocked' where id = p_id and org_id = o returning email into m;
  if m is null then raise exception 'Account not found' using errcode = 'P0002'; end if;
  insert into audit_log(actor, actor_email, action, target, detail, org_id) values (auth.uid(), core_my_email(), 'supplier_account_block', m, jsonb_build_object('id', p_id), o);
end $$;

-- ───────────── Envelopes ─────────────
-- A closed envelope counts like a quote: the seal stays, the closing is not brought forward, the evaluation criteria are fixed.
do $do$ declare d text := pg_get_functiondef('public.rfq_closing'::regproc); n text; begin
  n := replace(d, 'and exists (select 1 from rfq_quotes where rfq_id = new.id) then', 'and (exists (select 1 from rfq_quotes where rfq_id = new.id) or exists (select 1 from rfq_envelopes where rfq_id = new.id and sent_at is not null)) then');
  if n = d then raise exception '0189: rfq_closing not changed'; end if;
  execute n;
end $do$;
create trigger w3_lock_on_envelope after insert or update of sent_at on public.rfq_envelopes for each row when (new.sent_at is not null) execute function public.rfq_lock_on_quote();

-- Opens what may be opened: the round has closed (or was never sealed) and, where a technical evaluation is required, the firm has passed it.
create or replace function public.rfq_open_envelopes(p_rfq uuid) returns int language plpgsql security definer set search_path = public as $$
declare e record; r record; n int := 0; may text := current_setting('ime.may', true);
begin
  select id, org_id, number, tbe_required, sealed_bid, status into r from rfq where id = p_rfq;
  if r.id is null or r.status = 'cancelled' then return 0; end if;
  perform set_config('ime.may', 'procurement.rfq.change', true);
  for e in select x.* from rfq_envelopes x join rfq_vendors rv on rv.rfq_id = x.rfq_id and rv.vendor_id = x.vendor_id
            where x.rfq_id = p_rfq and x.sent_at is not null and x.opened_at is null and not coalesce(r.sealed_bid and rfq_closes(p_rfq, x.round) > now(), false) and rv.tech_result is distinct from 'rejected' and rv.status <> 'declined' and (not r.tbe_required or rv.tech_result in ('accepted', 'conditional'))
            order by x.round, x.sent_at, x.id for update of x skip locked loop
    delete from rfq_quotes where rfq_id = p_rfq and vendor_id = e.vendor_id and round = e.round;
    insert into rfq_quotes(rfq_id, rfq_line_id, vendor_id, org_id, round, unit_price, currency, lead_days, compliant, remarks)
      select p_rfq, l.id, e.vendor_id, e.org_id, e.round, q.price, e.body->>'currency', coalesce(q.lead_days, (e.body->>'lead_days')::int), coalesce(q.compliant, true), q.note
        from jsonb_to_recordset(e.body->'lines') as q(id uuid, price numeric, lead_days int, compliant boolean, note text) join rfq_lines l on l.id = q.id and l.rfq_id = p_rfq where q.price is not null;
    update rfq_vendors set status = 'quoted', currency = e.body->>'currency', lead_days = (e.body->>'lead_days')::int, payment_terms = e.body->>'payment_terms', delivery_terms = e.body->>'delivery_terms', validity_date = (e.body->>'validity_date')::date
     where rfq_id = p_rfq and vendor_id = e.vendor_id;
    update rfq_envelopes set opened_at = now() where id = e.id;
    n := n + 1;
  end loop;
  perform set_config('ime.may', coalesce(may, ''), true);
  return n;
end $$;
-- The result of the technical evaluation opens the envelope of that firm.
create or replace function public.rfq_tech_opens() returns trigger language plpgsql security definer set search_path = public as $$
begin perform rfq_open_envelopes(new.rfq_id); return null; end $$;
create trigger zz_tech_opens after update of tech_result on public.rfq_vendors for each row when (new.tech_result in ('accepted', 'conditional') and new.tech_result is distinct from old.tech_result) execute function public.rfq_tech_opens();
-- The closing hour passes without anybody pressing a button: the clock of the database opens, and so does the page of the RFQ.
create or replace function public.rfq_open_due() returns int language plpgsql security definer set search_path = public as $$
declare i uuid; n int := 0;
begin
  for i in select distinct e.rfq_id from rfq_envelopes e where e.sent_at is not null and e.opened_at is null loop n := n + rfq_open_envelopes(i); end loop;
  return n;
end $$;
create or replace function public.rfq_open_now(p_rfq uuid) returns int language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from rfq where id = p_rfq and org_id = current_org()) or not is_active() or is_read_only() then return 0; end if;
  return rfq_open_envelopes(p_rfq);
end $$;

-- ───────────── The firm ─────────────
-- Checks a typed quote and gives it back in clean form with its total.
create or replace function public.sp_clean_quote(p_rfq uuid, p jsonb, p_send boolean) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare x record; l record; rows jsonb := '[]'; total numeric := 0; n int := 0; cur text := upper(coalesce(nullif(btrim(p->>'currency'), ''), 'TRY'));
begin
  if jsonb_typeof(p) is distinct from 'object' or pg_column_size(p) > 400000 then raise exception 'The quote could not be read'; end if;
  if not exists (select 1 from currencies where code = cur) then raise exception 'Unknown currency: %', cur; end if;
  for x in select * from jsonb_to_recordset(coalesce(p->'lines', '[]')) as q(id uuid, price numeric, free boolean, lead_days int, compliant boolean, note text) loop
    select id, item_no, qty into l from rfq_lines where id = x.id and rfq_id = p_rfq;
    if l.id is null then raise exception 'An item does not belong to this RFQ' using errcode = '22023'; end if;
    if x.price < 0 or x.price >= 1e12 or x.lead_days not between 0 and 3650 then raise exception 'Item %: the figure is out of range', trim_scale(l.item_no); end if;
    if p_send and x.price = 0 and not coalesce(x.free, false) then raise exception 'Item %: the price is 0. Leave it empty, or mark it as free of charge.', trim_scale(l.item_no); end if;
    if x.price is not null then n := n + 1; total := total + round(x.price, 4) * l.qty; end if;
    rows := rows || jsonb_strip_nulls(jsonb_build_object('id', x.id, 'price', round(x.price, 4), 'free', nullif(x.free, false), 'lead_days', x.lead_days, 'compliant', x.compliant, 'note', nullif(left(btrim(x.note), 500), '')));
  end loop;
  if p_send and n = 0 then raise exception 'Enter at least one item price.'; end if;
  return jsonb_strip_nulls(jsonb_build_object('currency', cur, 'lead_days', least(greatest((nullif(p->>'lead_days', ''))::int, 0), 3650), 'payment_terms', nullif(left(btrim(p->>'payment_terms'), 500), ''), 'delivery_terms', nullif(left(btrim(p->>'delivery_terms'), 500), ''),
    'validity_date', (nullif(p->>'validity_date', ''))::date, 'lines', rows, 'priced', n, 'total', round(total, 2)));
end $$;

-- "We will quote" (the rules are accepted with it) or "we will not", with the reason.
create or replace function public.sp_answer(p_rfq uuid, p_answer text, p_terms boolean default false, p_reason text default null, p_note text default null) returns void language plpgsql security definer set search_path = public as $$
declare v uuid := sp_mine(p_rfq); nm text;
begin
  if p_answer not in ('yes', 'no') then raise exception 'Unknown value'; end if;
  if p_answer = 'yes' and not coalesce(p_terms, false) then raise exception 'Accept the rules first'; end if;
  if p_answer = 'no' and coalesce(p_reason, '') not in ('no_capacity', 'no_product', 'short_time', 'not_interested', 'other') then raise exception 'Choose a reason'; end if;
  if p_answer = 'no' and exists (select 1 from rfq_envelopes where rfq_id = p_rfq and vendor_id = v and sent_at is not null) then raise exception 'You have sent a quote. Write to the buyer to withdraw it.'; end if;
  update rfq_invites set answer = p_answer, answered_at = now(), answered_by = auth.uid(), terms_at = case when p_answer = 'yes' then coalesce(terms_at, now()) end, terms_by = case when p_answer = 'yes' then coalesce(terms_by, auth.uid()) end, seen_at = now() where rfq_id = p_rfq and vendor_id = v;
  perform set_config('ime.may', 'procurement.rfq.change', true);
  update rfq_vendors set status = case when p_answer = 'no' then 'declined' when status = 'declined' then 'invited' else status end, passive_at = case when p_answer = 'no' then now() end,
         no_bid_reason = case when p_answer = 'no' then p_reason end, no_bid_note = case when p_answer = 'no' then nullif(left(btrim(p_note), 500), '') end where rfq_id = p_rfq and vendor_id = v;
  perform set_config('ime.may', '', true);
  select name into nm from vendors where id = v;
  perform rfq_tell(p_rfq, 'rfq_firm', case when p_answer = 'yes' then nm || ' will send a quote' else nm || ' will not quote' end, (select number || ' · ' || title from rfq where id = p_rfq), 'teklifci', 'rfq-answer:' || p_rfq || ':' || v || ':' || p_answer);
end $$;

-- An RFQ that is open to everybody: the firm joins by itself and the buyer is told.
create or replace function public.sp_join(p_rfq uuid) returns void language plpgsql security definer set search_path = public as $$
declare w record; r record; st record;
begin
  select * into w from sp_who(p_rfq);
  if w.looking or exists (select 1 from rfq_invites where rfq_id = p_rfq and vendor_id = w.vendor and sent_at is not null) then return; end if;
  select id, number, title, project_id, nda_required into r from rfq where id = p_rfq;
  if rfq_closes(p_rfq) <= now() then raise exception 'This request for quotation is closed'; end if;
  select name, status, approved_until into st from vendors where id = w.vendor;
  if st.status not in ('active', 'approved', 'candidate') or st.approved_until < core_today() or (r.nda_required and not vendor_valid_doc(w.vendor, 'nda', r.project_id, p_rfq)) then raise exception 'Your firm cannot join this request by itself. Write to the buyer.'; end if;
  perform set_config('ime.may', 'procurement.rfq.change', true), set_config('ime.candidates', 'yes', true);
  insert into rfq_vendors(rfq_id, vendor_id, org_id) values (p_rfq, w.vendor, w.org) on conflict do nothing;
  perform set_config('ime.may', '', true), set_config('ime.candidates', '', true);
  update rfq_invites set sent_at = now(), opened_at = now(), entered_at = now(), seen_at = now(), source = 'open' where rfq_id = p_rfq and vendor_id = w.vendor;
  perform rfq_tell(p_rfq, 'rfq_firm', st.name || ' joined an open RFQ', r.number || ' · ' || r.title, 'teklifci', 'rfq-join:' || p_rfq || ':' || w.vendor);
end $$;

-- Keeps a draft, or sends the quote of the current round. Until the closing a sent quote can be replaced.
create or replace function public.sp_quote(p_rfq uuid, p jsonb, p_send boolean default false) returns jsonb language plpgsql security definer set search_path = public as $$
declare v uuid := sp_mine(p_rfq); i record; rv record; n int; q jsonb; e record; nm text; opened boolean;
begin
  perform core_lock('rfq-quote:' || p_rfq || ':' || v);
  select answer, terms_at into i from rfq_invites where rfq_id = p_rfq and vendor_id = v;
  if i.answer is distinct from 'yes' or i.terms_at is null then raise exception 'Answer the invitation first'; end if;
  if rfq_hold(p_rfq) is not null then raise exception 'This request goes on as the auction %', rfq_hold(p_rfq); end if;
  if rfq_closes(p_rfq) <= now() then raise exception 'The closing time has passed. No quote can be sent any more.'; end if;
  select tech_result into rv from rfq_vendors where rfq_id = p_rfq and vendor_id = v;
  if rv.tech_result = 'rejected' then raise exception 'Your firm did not pass the technical evaluation'; end if;
  n := rfq_round_now(p_rfq); q := sp_clean_quote(p_rfq, p, p_send);
  insert into rfq_envelopes(org_id, rfq_id, vendor_id, round, draft, saved_by) select org_id, p_rfq, v, n, q, auth.uid() from rfq where id = p_rfq
    on conflict (rfq_id, vendor_id, round) do update set draft = excluded.draft, saved_at = now(), saved_by = excluded.saved_by;
  if not p_send then return jsonb_build_object('state', 'draft', 'total', q->'total'); end if;
  select * into e from rfq_envelopes where rfq_id = p_rfq and vendor_id = v and round = n;
  update rfq_envelopes set body = q - 'priced' - 'total', total = (q->>'total')::numeric, draft = null, sent_at = now(), sent_by = auth.uid(), opened_at = null,
         past = case when e.sent_at is null then past else (case when jsonb_array_length(past) >= 30 then past - 0 else past end) || jsonb_build_object('at', e.sent_at, 'total', e.total, 'currency', e.body->>'currency') end where id = e.id;
  update rfq_invites set quoted_at = now(), seen_at = now() where rfq_id = p_rfq and vendor_id = v;
  perform rfq_open_envelopes(p_rfq);
  select opened_at is not null into opened from rfq_envelopes where id = e.id;
  select name into nm from vendors where id = v;
  perform rfq_tell(p_rfq, 'rfq_firm', case when opened then nm || ' sent a quote' else nm || ' sent a closed quote' end, (select number || ' · ' || title from rfq where id = p_rfq), 'teklifci', 'rfq-quote:' || p_rfq || ':' || v || ':' || n);
  return jsonb_build_object('state', case when opened then 'opened' else 'sealed' end, 'total', q->'total', 'round', n);
end $$;

-- chat: between the firm and the buyer. question: the answer goes to every firm, without a name.
create or replace function public.sp_say(p_rfq uuid, p_body text, p_kind text default 'chat') returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid := sp_mine(p_rfq, false); r record; m uuid; nm text;
begin
  if p_kind not in ('chat', 'question') then raise exception 'Unknown value'; end if;
  if nullif(btrim(coalesce(p_body, '')), '') is null then raise exception 'Write a message'; end if;
  if length(p_body) > 4000 then raise exception 'The message is too long'; end if;
  if (select count(*) from rfq_messages where rfq_id = p_rfq and author = auth.uid() and created_at > now() - interval '10 minutes') >= 40 then raise exception 'Too many messages at once. Wait a few minutes.'; end if;
  select org_id, number, title, status, coalesce(qa_close_at, rfq_day_end(qa_deadline, time_zone)) as until into r from rfq where id = p_rfq;
  if p_kind = 'question' and (r.status <> 'open' or r.until <= now()) then raise exception 'The time for questions has passed. Write to the buyer instead.'; end if;
  perform set_config('ime.may', 'procurement.rfq.change', true);
  insert into rfq_messages(rfq_id, vendor_id, org_id, kind, body, visibility, status) values (p_rfq, v, r.org_id, p_kind, btrim(p_body), 'vendor', case when p_kind = 'question' then 'open' end) returning id into m;
  perform set_config('ime.may', '', true);
  update rfq_invites set seen_at = now() where rfq_id = p_rfq and vendor_id = v;
  insert into rfq_reads(rfq_id, vendor_id, user_id, org_id) values (p_rfq, v, auth.uid(), r.org_id) on conflict (rfq_id, vendor_id, user_id) do update set read_at = now();
  select name into nm from vendors where id = v;
  perform rfq_tell(p_rfq, 'rfq_firm_message', case when p_kind = 'question' then nm || ' asks a question' else nm || ' wrote to you' end, left(btrim(p_body), 200), 'iletisim', 'rfq-say:' || m);
  return m;
end $$;

-- The company writes: to one firm (p_vendor), or to all of them as an announcement. Answer: the mails to send.
create or replace function public.rfq_say(p_rfq uuid, p_body text, p_vendor uuid default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare r rfq := rfq_own(p_rfq); i record; mails jsonb := '[]'; m uuid;
begin
  if nullif(btrim(coalesce(p_body, '')), '') is null then raise exception 'Write a message'; end if;
  if length(p_body) > 4000 then raise exception 'The message is too long'; end if;
  if p_vendor is not null and not exists (select 1 from rfq_invites where rfq_id = p_rfq and vendor_id = p_vendor and sent_at is not null) then raise exception 'This firm was not invited yet'; end if;
  insert into rfq_messages(rfq_id, vendor_id, org_id, kind, body, visibility) values (p_rfq, p_vendor, r.org_id, case when p_vendor is null then 'notice' else 'chat' end, btrim(p_body), case when p_vendor is null then 'all' else 'vendor' end) returning id into m;
  for i in select v.vendor_id from rfq_invites v where v.rfq_id = p_rfq and v.sent_at is not null and v.answer is distinct from 'no' and (p_vendor is not null or not rfq_out(p_rfq, v.vendor_id)) and (p_vendor is null or v.vendor_id = p_vendor) and coalesce(v.seen_at, '-infinity') < now() - interval '2 minutes' order by 1 loop
    mails := mails || rfq_mail_rows(p_rfq, i.vendor_id, case when p_vendor is null then 'notice' else 'message' end);
  end loop;
  return jsonb_build_object('id', m, 'mails', mails);
end $$;

-- "I have read the talk": the firm its own, a member of the company the one with p_vendor.
create or replace function public.rfq_read(p_rfq uuid, p_vendor uuid default null) returns void language plpgsql security definer set search_path = public as $$
declare o uuid; v uuid;
begin
  select org_id into o from rfq where id = p_rfq;
  v := sp_firm(o);
  if v is null and o = current_org() and is_active() and not is_read_only() and not core_is_external() then v := p_vendor; end if;
  if v is null or not exists (select 1 from rfq_invites where rfq_id = p_rfq and vendor_id = v) then return; end if;
  insert into rfq_reads(rfq_id, vendor_id, user_id, org_id) values (p_rfq, v, auth.uid(), o) on conflict (rfq_id, vendor_id, user_id) do update set read_at = now();
end $$;

-- The lines of one talk and the notices to all firms. The firm reads the name of the buyer, the company the name of whoever wrote. Without p_vendor the company gets the talks with all firms, each line with its firm.
create or replace function public.rfq_talk_rows(p_rfq uuid, p_vendor uuid, p_firm boolean, p_after timestamptz default null) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'mine', (s.id is not null) = p_firm, 'who', case when s.id is not null then coalesce(s.name, s.email) else nullif(btrim(concat_ws(' ', b.first_name, b.last_name)), '') end, 'body', m.body, 'at', m.created_at) || case when p_firm then '{}'::jsonb else jsonb_build_object('vendor', m.vendor_id) end order by m.created_at, m.id), '[]')
    from rfq_messages m join rfq q on q.id = m.rfq_id left join sp_accounts s on s.user_id = m.author and s.org_id = m.org_id
    left join profiles b on b.id = case when p_firm then coalesce(q.buyer, q.originator, q.created_by) else m.author end
   where m.rfq_id = p_rfq and ((m.kind = 'chat' and (m.vendor_id = p_vendor or (p_vendor is null and not p_firm and m.vendor_id is not null))) or m.kind = 'notice') and (p_after is null or m.created_at > p_after)
$$;
-- What an open talk asks every few seconds, from both sides: a firm always gets its own, a member of the company the one with p_vendor, or all. read_at: when the other side last looked.
create or replace function public.rfq_talk(p_rfq uuid, p_vendor uuid default null, p_after timestamptz default null) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare o uuid; v uuid; firm boolean;
begin
  select org_id into o from rfq where id = p_rfq;
  v := sp_firm(o); firm := v is not null;
  if not firm and o = current_org() and is_active() and not core_is_external() then
    if p_vendor is null then return jsonb_build_object('talk', rfq_talk_rows(p_rfq, null, false, p_after), 'read_at', null); end if;
    v := p_vendor;
  end if;
  if v is null or not exists (select 1 from rfq_invites where rfq_id = p_rfq and vendor_id = v and sent_at is not null) then return '{"talk": [], "read_at": null}'; end if;
  return jsonb_build_object('talk', rfq_talk_rows(p_rfq, v, firm, p_after), 'read_at',
    (select max(x.read_at) from rfq_reads x where x.rfq_id = p_rfq and x.vendor_id = v and exists (select 1 from sp_accounts s where s.user_id = x.user_id and s.org_id = x.org_id) <> firm));
end $$;

create or replace function public.sp_ack(p_addendum uuid) returns void language plpgsql security definer set search_path = public as $$
declare a record; v uuid;
begin
  select id, rfq_id, org_id into a from rfq_addenda where id = p_addendum;
  if a.id is null then raise exception 'This request for quotation was not found' using errcode = 'P0002'; end if;
  v := sp_mine(a.rfq_id, false);
  insert into rfq_addendum_acks(addendum_id, vendor_id, org_id) values (a.id, v, a.org_id) on conflict do nothing;
end $$;

-- A sign of life from an open page of the firm.
create or replace function public.sp_here(p_rfq uuid) returns void language plpgsql security definer set search_path = public as $$
declare w record;
begin
  select * into w from sp_who(p_rfq);
  if not w.looking then
    update rfq_invites set opened_at = coalesce(opened_at, now()), entered_at = coalesce(entered_at, now()), seen_at = now() where rfq_id = p_rfq and vendor_id = w.vendor and sent_at is not null and (entered_at is null or seen_at is null or seen_at < now() - interval '10 seconds');
  end if;
end $$;

-- People of the own firm. Only the owner changes the list, and the last owner stays.
create or replace function public.sp_people() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'org', a.org_id, 'email', a.email, 'name', a.name, 'phone', a.phone, 'role', a.role, 'status', a.status, 'me', a.user_id = auth.uid(), 'last_seen_at', a.last_seen_at, 'lang', a.lang, 'mail_on', a.mail_on) order by a.role desc, a.created_at, a.id), '[]')
    from sp_accounts a where a.vendor_id = sp_firm(a.org_id) and a.org_id in (select m.org_id from sp_accounts m where m.user_id = auth.uid()));
end $$;
create or replace function public.sp_person_save(p_org uuid, p_email text, p_name text) returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid := sp_firm(p_org); mail text := lower(btrim(coalesce(p_email, ''))); a uuid;
begin
  if v is null or not exists (select 1 from sp_accounts where user_id = auth.uid() and org_id = p_org and role = 'owner') then raise exception 'Only the person in charge of the firm can do this' using errcode = '42501'; end if;
  if mail !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid e-mail address'; end if;
  if exists (select 1 from sp_accounts where org_id = p_org and email = mail and vendor_id <> v) or exists (select 1 from profiles where lower(email) = mail and status = 'active') then raise exception 'This address cannot be added'; end if;
  if (select count(*) from sp_accounts where vendor_id = v and status <> 'blocked') >= 20 then raise exception 'A firm can have at most 20 people here'; end if;
  insert into sp_accounts(org_id, vendor_id, email, name) values (p_org, v, mail, nullif(left(btrim(p_name), 120), '')) on conflict (org_id, email) do update set name = coalesce(excluded.name, sp_accounts.name),
    status = case when sp_accounts.status = 'blocked' then case when sp_accounts.user_id is null then 'invited' else 'active' end else sp_accounts.status end returning id into a;
  return a;
end $$;
create or replace function public.sp_person_set(p_id uuid, p_role text default null, p_blocked boolean default null) returns void language plpgsql security definer set search_path = public as $$
declare a record;
begin
  select * into a from sp_accounts where id = p_id;
  if a.id is null or a.vendor_id is distinct from sp_firm(a.org_id) or not exists (select 1 from sp_accounts where user_id = auth.uid() and org_id = a.org_id and role = 'owner') then raise exception 'Only the person in charge of the firm can do this' using errcode = '42501'; end if;
  if p_role is not null and p_role not in ('owner', 'member') then raise exception 'Unknown value'; end if;
  if (p_role = 'member' or p_blocked) and not exists (select 1 from sp_accounts where vendor_id = a.vendor_id and role = 'owner' and status = 'active' and id <> a.id) and a.role = 'owner' then raise exception 'At least one person has to stay in charge of the firm'; end if;
  update sp_accounts set role = coalesce(p_role, role), status = case when p_blocked then 'blocked' when p_blocked is false and status = 'blocked' then case when user_id is null then 'invited' else 'active' end else status end where id = p_id;
end $$;
create or replace function public.sp_me_save(p_name text, p_phone text, p_lang text, p_mail_on boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_lang not in ('tr', 'en') then raise exception 'Unknown value'; end if;
  update sp_accounts set name = nullif(left(btrim(p_name), 120), ''), phone = nullif(left(btrim(p_phone), 40), ''), lang = p_lang, mail_on = coalesce(p_mail_on, mail_on) where user_id = auth.uid() and status = 'active';
end $$;

-- ───────────── What a firm reads ─────────────
-- Own prices of a round, as the firm gave them (or as the buyer typed them for the firm). For a member of the company only what is open.
create or replace function public.sp_own_rounds(p_rfq uuid, p_vendor uuid, p_looking boolean) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare shut boolean := p_looking and rfq_is_sealed(p_rfq);
begin
  return (select coalesce(jsonb_agg(x.j order by x.n), '[]') from (
    select r.round_no as n, jsonb_build_object('round', r.round_no, 'reason', r.reason_code, 'opened_at', r.opened_at, 'due', r.due_at,
        'sent_at', e.sent_at, 'sealed', e.sent_at is not null and e.opened_at is null,
        'total', case when p_looking and e.sent_at is not null and e.opened_at is null or shut then null else coalesce(e.total, q.total) end, 'currency', case when p_looking and e.sent_at is not null and e.opened_at is null or shut then null else coalesce(e.body->>'currency', q.currency) end,
        'past', case when p_looking then '[]' else coalesce(e.past, '[]') end, 'carried', coalesce(q.carried, false)) as j
      from rfq_rounds r left join rfq_envelopes e on e.rfq_id = r.rfq_id and e.round = r.round_no and e.vendor_id = p_vendor and e.sent_at is not null
      left join lateral (select round(sum(x.unit_price * l.qty), 2) as total, max(x.currency) as currency, bool_and(x.carried_from_round is not null) as carried from rfq_quotes x join rfq_lines l on l.id = x.rfq_line_id where x.rfq_id = r.rfq_id and x.vendor_id = p_vendor and x.round = r.round_no) q on true
     where r.rfq_id = p_rfq) x);
end $$;

-- One RFQ with everything the firm may know: what is asked, its own prices, answers, messages, papers and result. Nothing about other firms.
create or replace function public.sp_rfq(p_rfq uuid, p_as uuid default null) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare w record; r record; i record; n int; e record; done boolean; o jsonb; shut boolean;
begin
  select * into w from sp_who(p_rfq, p_as);
  select q.*, p.name as project, b.first_name || ' ' || coalesce(b.last_name, '') as buyer_name, g.name as company into r from rfq q left join projects p on p.id = q.project_id left join profiles b on b.id = coalesce(q.buyer, q.originator, q.created_by) join organizations g on g.id = q.org_id where q.id = p_rfq;
  select * into i from rfq_invites where rfq_id = p_rfq and vendor_id = w.vendor;
  n := rfq_round_now(p_rfq); done := r.results_sent_at is not null or r.status = 'cancelled';
  select * into e from rfq_envelopes where rfq_id = p_rfq and vendor_id = w.vendor and round = n;
  shut := w.looking and (rfq_is_sealed(p_rfq) or (e.sent_at is not null and e.opened_at is null));   -- a colleague sees only what is open
  o := jsonb_build_object(
    'id', r.id, 'number', r.number, 'title', r.title, 'status', r.status, 'company', r.company, 'project', r.project, 'buyer', btrim(r.buyer_name), 'looking', w.looking, 'now', clock_timestamp(),
    'firm', (select jsonb_build_object('id', id, 'name', name) from vendors where id = w.vendor),
    'closes_at', rfq_closes(p_rfq), 'by_hour', r.bid_close_at is not null and n = 1, 'questions_until', coalesce(r.qa_close_at, rfq_day_end(r.qa_deadline, r.time_zone)), 'sealed', r.sealed_bid, 'two_step', r.tbe_required, 'round', n, 'open_to_all', r.open_to_all,
    'terms', jsonb_strip_nulls(jsonb_build_object('currency', r.currency, 'payment', r.payment_terms, 'incoterm', r.incoterm_code, 'address', nullif(concat_ws(', ', r.delivery_address, r.city, r.country), ''), 'latest_delivery', r.latest_delivery_date, 'partial', r.allow_partial_delivery, 'pricing', r.pricing_type, 'valid_until', r.price_validity, 'bonds', r.bonds_warranties, 'instructions', r.instructions, 'criteria', r.eval_criteria)),
    'hold', rfq_hold(p_rfq), 'auction', sp_auction_brief(p_rfq, w.vendor), 'invited', i.sent_at is not null, 'sent_at', i.sent_at, 'answer', i.answer, 'answered_at', i.answered_at, 'terms_at', i.terms_at, 'source', i.source, 'out', rfq_out(p_rfq, w.vendor),
    'lines', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', l.id, 'no', trim_scale(l.item_no), 'item', l.description, 'qty', trim_scale(l.qty), 'unit', l.unit, 'code', l.stock_code, 'brand', l.brand, 'model', l.model, 'maker', l.manufacturer, 'size', l.size_info, 'drawing', l.drawing_no, 'needed', l.required_date,
        'last', case when shut then null else trim_scale((select x.unit_price from rfq_quotes x where x.rfq_line_id = l.id and x.vendor_id = w.vendor and x.round <= n order by x.round desc limit 1)) end)) order by l.item_no, l.id), '[]') from rfq_lines l where l.rfq_id = p_rfq),
    'rounds', sp_own_rounds(p_rfq, w.vendor, w.looking), 'folder', case when not w.looking then i.org_id || '/rfq_offer/' || i.id end,
    'draft', case when not w.looking then e.draft end, 'sent', case when not shut then e.body end,
    'addenda', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'no', a.no, 'title', a.title, 'body', a.body, 'at', a.issued_at, 'new_due', a.new_due_date, 'seen', exists (select 1 from rfq_addendum_acks k where k.addendum_id = a.id and k.vendor_id = w.vendor)) order by a.no), '[]') from rfq_addenda a where a.rfq_id = p_rfq),
    'files', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.file_name, 'size', f.size_bytes, 'at', f.created_at, 'mine', f.doc_type = 'rfq_offer', 'category', f.category) order by f.doc_type, f.created_at, f.id), '[]') from attachments f
        where (f.doc_type = 'rfq' and f.doc_id = p_rfq and f.for_firms) or (f.doc_type = 'rfq_offer' and f.doc_id = i.id and (not w.looking or rfq_offer_seen(f.doc_id, f.category)))));
  if i.sent_at is null then return o; end if;
  return o || jsonb_build_object(
    'talk', rfq_talk_rows(p_rfq, w.vendor, true), 'read_at', (select max(x.read_at) from rfq_reads x where x.rfq_id = p_rfq and x.vendor_id = w.vendor and not exists (select 1 from sp_accounts s where s.user_id = x.user_id and s.org_id = x.org_id)),
    'questions', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'body', m.body, 'at', m.created_at, 'mine', m.vendor_id = w.vendor, 'answer', a.body, 'answered_at', a.created_at) order by m.created_at, m.id), '[]')
        from rfq_messages m left join lateral (select x.body, x.created_at from rfq_messages x where x.parent_id = m.id and x.kind = 'answer' and x.visibility = 'all' order by x.created_at desc limit 1) a on true
       where m.rfq_id = p_rfq and m.kind = 'question' and (m.vendor_id = w.vendor or a.body is not null)),
    'unread', rfq_unread(p_rfq, w.vendor, auth.uid(), true),
    'result', case when done then sp_result(p_rfq, w.vendor) end);
end $$;

-- Messages the reader has not seen: for a firm those of the company, for the company those of the firm.
create or replace function public.rfq_unread(p_rfq uuid, p_vendor uuid, p_user uuid, p_firm boolean) returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from rfq_messages m where m.rfq_id = p_rfq and m.created_at > coalesce((select k.read_at from rfq_reads k where k.rfq_id = p_rfq and k.vendor_id = p_vendor and k.user_id = p_user), '-infinity')
    and case when p_firm then (m.kind = 'notice' or (m.kind = 'chat' and m.vendor_id = p_vendor)) and not exists (select 1 from sp_accounts s where s.user_id = m.author)
             else m.kind in ('chat', 'question') and m.vendor_id = p_vendor and exists (select 1 from sp_accounts s where s.user_id = m.author) end
$$;

-- The own result: won or not, the own place among those who quoted, the reason, the orders. No name and no price of anybody else.
create or replace function public.sp_result(p_rfq uuid, p_vendor uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r record; won boolean; d record; pl int; n int;
begin
  select status, results_sent_at into r from rfq where id = p_rfq;
  if r.status = 'cancelled' then return jsonb_build_object('state', 'cancelled'); end if;
  won := exists (select 1 from rfq_awards a join rfq_lines l on l.id = a.rfq_line_id where l.rfq_id = p_rfq and a.vendor_id = p_vendor);
  select outcome, reason_code into d from rfq_award_decisions where rfq_id = p_rfq and vendor_id = p_vendor;
  select x.pl, x.n into pl, n from (select v.vendor_id, rank() over (order by v.quote_total * coalesce(f.rate_try, 1)) as pl, count(*) over () as n from rfq_vendors v left join v_fx_now f on f.currency = coalesce(v.currency, 'TRY') where v.rfq_id = p_rfq and v.quote_total > 0) x where x.vendor_id = p_vendor;
  return jsonb_strip_nulls(jsonb_build_object('state', case when won then 'won' else 'lost' end, 'place', pl, 'of', n, 'reason', d.reason_code, 'at', r.results_sent_at,
    'items', case when won then (select count(*) from rfq_awards a join rfq_lines l on l.id = a.rfq_line_id where l.rfq_id = p_rfq and a.vendor_id = p_vendor) end,
    'orders', case when won then (select jsonb_agg(o.number order by o.created_at) from po o where o.rfq_id = p_rfq and o.vendor_id = p_vendor and o.status = 'approved') end));
end $$;

-- The start page of a firm: its RFQs of the last year and a half, and the open ones it was not invited to.
create or replace function public.sp_home(p_as uuid default null) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare firms jsonb; ids uuid[]; looking boolean := false; me jsonb;
begin
  select array_agg(sp_firm(a.org_id)), jsonb_agg(jsonb_build_object('org', o.id, 'company', o.name, 'id', v.id, 'name', v.name, 'role', a.role) order by o.name) into ids, firms
    from sp_accounts a join organizations o on o.id = a.org_id join vendors v on v.id = a.vendor_id where a.user_id = auth.uid() and a.status = 'active' and sp_firm(a.org_id) is not null;
  if ids is null and p_as is not null and is_active() and not core_is_external() and can_see_price() then
    select array[v.id], jsonb_build_array(jsonb_build_object('org', o.id, 'company', o.name, 'id', v.id, 'name', v.name, 'role', 'member')) into ids, firms from vendors v join organizations o on o.id = v.org_id where v.id = p_as and v.org_id = current_org();
    looking := true;
  end if;
  if ids is null then raise exception 'No firm belongs to this account' using errcode = '42501'; end if;
  select jsonb_build_object('name', a.name, 'email', a.email, 'phone', a.phone, 'lang', a.lang, 'mail_on', a.mail_on) into me from sp_accounts a where a.user_id = auth.uid() and a.status = 'active' order by a.created_at limit 1;
  return jsonb_build_object('looking', looking, 'now', clock_timestamp(), 'me', me, 'firms', firms,
    'rfqs', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'number', r.number, 'title', r.title, 'project', p.name, 'company', g.name, 'vendor', i.vendor_id, 'status', r.status, 'closes_at', rfq_closes(r.id), 'by_hour', r.bid_close_at is not null and rfq_round_now(r.id) = 1, 'auction', sp_auction_brief(r.id, i.vendor_id), 'sent_at', i.sent_at, 'new', i.entered_at is null, 'answer', i.answer,
          'round', rfq_round_now(r.id), 'rounds', sp_own_rounds(r.id, i.vendor_id, looking), 'terms_at', i.terms_at, 'hold', rfq_hold(r.id), 'out', rfq_out(r.id, i.vendor_id),
          'priced', (select (e.draft->>'priced')::int from rfq_envelopes e where e.rfq_id = r.id and e.vendor_id = i.vendor_id and e.round = rfq_round_now(r.id) and e.draft is not null and not looking),
          'talk', (select jsonb_build_object('body', left(m.body, 160), 'at', m.created_at, 'mine', exists (select 1 from sp_accounts s where s.user_id = m.author and s.org_id = m.org_id)) from rfq_messages m where m.rfq_id = r.id and (m.kind = 'notice' or (m.kind = 'chat' and m.vendor_id = i.vendor_id)) order by m.created_at desc, m.id desc limit 1),
          'lines', (select count(*) from rfq_lines l where l.rfq_id = r.id), 'unread', rfq_unread(r.id, i.vendor_id, auth.uid(), true), 'result', case when r.results_sent_at is not null or r.status = 'cancelled' then sp_result(r.id, i.vendor_id) end) order by i.sent_at desc, r.id), '[]')
        from (select * from rfq_invites x where x.vendor_id = any(ids) and x.sent_at > now() - interval '18 months' order by x.sent_at desc limit 300) i join rfq r on r.id = i.rfq_id left join projects p on p.id = r.project_id join organizations g on g.id = r.org_id),
    'open', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'number', r.number, 'title', r.title, 'project', p.name, 'company', g.name, 'closes_at', rfq_closes(r.id), 'by_hour', r.bid_close_at is not null and rfq_round_now(r.id) = 1, 'lines', (select count(*) from rfq_lines l where l.rfq_id = r.id)) order by rfq_closes(r.id) nulls last, r.id), '[]')
        from rfq r join vendors v on v.id = any(ids) and v.org_id = r.org_id left join projects p on p.id = r.project_id join organizations g on g.id = r.org_id
       where r.open_to_all and r.status = 'open' and coalesce(rfq_closes(r.id), 'infinity') > now() and not exists (select 1 from rfq_invites x where x.rfq_id = r.id and x.vendor_id = v.id and x.sent_at is not null)));
end $$;

-- ───────────── What the company reads ─────────────
-- The board of an RFQ: one line per firm with every step it has taken. A closed envelope shows only that it is there.
create or replace function public.rfq_board(p_rfq uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r record; prices boolean;
begin
  select q.id, q.org_id, q.status, q.sealed_bid, q.tbe_required into r from rfq q where q.id = p_rfq;
  if r.id is null or not coalesce(r.org_id = current_org(), false) or not is_active() or core_is_external() then raise exception 'RFQ not found' using errcode = 'P0002'; end if;
  prices := can_see_price() and not rfq_is_sealed(p_rfq);
  return jsonb_build_object('now', clock_timestamp(), 'closes_at', rfq_closes(p_rfq), 'round', rfq_round_now(p_rfq), 'sealed', rfq_is_sealed(p_rfq), 'hold', rfq_hold(p_rfq), 'firms', (select coalesce(jsonb_agg(jsonb_build_object(
      'vendor', v.id, 'name', v.name, 'city', v.city, 'standing', case when v.status = 'candidate' then 'candidate' else 'approved' end, 'sample', v.sample, 'source', i.source, 'status', rv.status, 'tech', rv.tech_result,
      'people', (select count(*) from sp_accounts a where a.vendor_id = v.id and a.status <> 'blocked'), 'mail', m.state, 'mail_at', m.at, 'mail_error', m.error,
      'sent_at', i.sent_at, 'opened_at', i.opened_at, 'entered_at', i.entered_at, 'seen_at', i.seen_at, 'inside', coalesce(i.seen_at > now() - interval '45 seconds', false),
      'answer', i.answer, 'answered_at', i.answered_at, 'reason', rv.no_bid_reason, 'note', rv.no_bid_note, 'terms_at', i.terms_at, 'quoted_at', i.quoted_at, 'quoted_round', (select max(e.round) from rfq_envelopes e where e.rfq_id = p_rfq and e.vendor_id = v.id and e.sent_at is not null), 'closed', exists (select 1 from rfq_envelopes e where e.rfq_id = p_rfq and e.vendor_id = v.id and e.sent_at is not null and e.opened_at is null),
      'total', case when prices then rv.quote_total end, 'currency', case when prices then rv.currency end, 'owes', rfq_owes(p_rfq, v.id), 'out', rv.status = 'declined' and i.answer is distinct from 'no', 'called_at', rv.followed_up_at, 'reminders', i.reminders, 'reminded_at', i.reminded_at, 'unread', rfq_unread(p_rfq, v.id, auth.uid(), false)) order by i.sent_at nulls last, v.name, v.id), '[]')
    from rfq_vendors rv join vendors v on v.id = rv.vendor_id join rfq_invites i on i.rfq_id = rv.rfq_id and i.vendor_id = rv.vendor_id
    left join lateral (select case when bool_or(x.opened_at is not null) then 'opened' when bool_or(x.status = 'delivered') then 'delivered' when bool_or(x.status = 'sent') then 'sent' when bool_or(x.status = 'waiting') then 'waiting' when bool_or(x.status = 'bounced') then 'bounced' when bool_or(x.status = 'failed') then 'failed' end as state,
           max(coalesce(x.opened_at, x.delivered_at, x.bounced_at, x.sent_at, x.created_at)) as at, max(x.error) as error from rfq_mails x where x.rfq_id = p_rfq and x.vendor_id = v.id) m on true
   where rv.rfq_id = p_rfq));
end $$;

-- From here on every firm sees its own result. Answer: the mails to send.
create or replace function public.rfq_send_results(p_rfq uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare r rfq := rfq_own(p_rfq); i record; mails jsonb := '[]'; n int := 0;
begin
  if r.status not in ('awarded', 'closed') then raise exception 'Record the award first, then tell the firms.'; end if;
  if r.results_sent_at is not null then raise exception 'The firms have already been told'; end if;
  perform set_config('ime.may', 'procurement.rfq.change', true); update rfq set results_sent_at = now() where id = p_rfq; perform set_config('ime.may', '', true);
  for i in select v.vendor_id from rfq_invites v join rfq_vendors rv on rv.rfq_id = v.rfq_id and rv.vendor_id = v.vendor_id where v.rfq_id = p_rfq and v.sent_at is not null and rv.status = 'quoted' order by 1 loop
    n := n + 1; mails := mails || rfq_mail_rows(p_rfq, i.vendor_id, 'result');
  end loop;
  insert into audit_log(actor, actor_email, action, target, detail, org_id) values (auth.uid(), core_my_email(), 'rfq_results', r.number, jsonb_build_object('rfq_id', p_rfq, 'firms', n), r.org_id);
  return jsonb_build_object('firms', n, 'mails', mails);
end $$;

-- ───────────── Files ─────────────
-- Papers of a firm: <company>/rfq_offer/<invite>/<technical|price|other>/<name>. A price paper stays shut as long as the envelope does.
create or replace function public.rfq_offer_seen(p_invite uuid, p_category text) returns boolean language plpgsql stable security definer set search_path = public as $$
declare i record;
begin
  select x.rfq_id, x.vendor_id, x.org_id into i from rfq_invites x where x.id = p_invite;
  if i.rfq_id is null or not coalesce(i.org_id = current_org(), false) then return false; end if;
  return p_category <> 'price' or (can_see_price() and not rfq_is_sealed(i.rfq_id) and not exists (select 1 from rfq_envelopes e where e.rfq_id = i.rfq_id and e.vendor_id = i.vendor_id and e.sent_at is not null and e.opened_at is null)
    and (not (select tbe_required from rfq where id = i.rfq_id) or exists (select 1 from rfq_vendors v where v.rfq_id = i.rfq_id and v.vendor_id = i.vendor_id and v.tech_result in ('accepted', 'conditional'))));
end $$;
create policy rfq_offer_wall on public.attachments as restrictive for select to public using (doc_type <> 'rfq_offer' or public.rfq_offer_seen(doc_id, category));
create policy rfq_offer_add on public.attachments as restrictive for insert to public with check (doc_type <> 'rfq_offer');
create policy rfq_offer_change on public.attachments as restrictive for update to public using (doc_type <> 'rfq_offer') with check (doc_type <> 'rfq_offer');
create policy rfq_offer_remove on public.attachments as restrictive for delete to public using (doc_type <> 'rfq_offer');

-- Papers of the RFQ itself, for the firms or only for the company: whoever may change RFQs adds, shares and removes them.
do $do$ declare d text := pg_get_functiondef('public.core_file_perm'::regproc); n text; begin
  n := replace(d, 'select case p_type when ', 'select case p_type when ''rfq'' then ''procurement.rfq.change'' when ');
  if n = d then raise exception '0189: core_file_perm not changed'; end if;
  execute n;
end $do$;
create policy rfq_file_change on public.attachments as restrictive for update to public using (doc_type <> 'rfq' or public.has_perm(public.current_org(), 'procurement.rfq.change')) with check (doc_type <> 'rfq' or public.has_perm(public.current_org(), 'procurement.rfq.change'));

-- May this firm open the stored file? Papers shared with the firms of an RFQ it takes part in, and its own.
create or replace function public.sp_file_ok(p_name text) returns boolean language plpgsql stable security definer set search_path = public as $$
declare a record; v uuid;
begin
  if p_name !~ '^[0-9a-f-]{36}/' then return false; end if;
  v := sp_firm(split_part(p_name, '/', 1)::uuid);
  if v is null then return false; end if;
  if split_part(p_name, '/', 2) = 'rfq_offer' then return exists (select 1 from rfq_invites i where i.id::text = split_part(p_name, '/', 3) and i.vendor_id = v); end if;
  return exists (select 1 from attachments f join rfq r on r.id = f.doc_id where f.storage_path = p_name and f.doc_type = 'rfq' and f.for_firms
    and ((r.open_to_all and r.status = 'open') or exists (select 1 from rfq_invites i where i.rfq_id = r.id and i.vendor_id = v and i.sent_at is not null)));
exception when invalid_text_representation then return false;
end $$;
-- Kinds of files a firm may send; the page has the same list (src/app/supplier/Files.tsx). No web pages, scripts or programs; anything else goes into a ZIP.
create or replace function public.sp_file_kind(p_name text) returns boolean language sql immutable set search_path = public as $$
  select lower(p_name) ~ '\.(pdf|jpe?g|png|webp|heic|heif|tiff?|bmp|docx?|xls[xmb]?|pptx?|odt|ods|odp|rtf|txt|csv|zip|rar|7z|dwg|dxf|dwf|dgn|ifc|rvt|skp|step|stp|igs|iges|stl|mpp|xer|msg|eml|p7m|p7s|asice)$' $$;
create or replace function public.sp_upload_ok(p_name text) returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  return p_name ~ '^[0-9a-f-]{36}/rfq_offer/[0-9a-f-]{36}/(technical|price|other)/[A-Za-z0-9][A-Za-z0-9_.-]{0,199}$' and sp_file_kind(p_name) and sp_file_ok(p_name)
    and (select count(*) from storage.objects o where o.bucket_id = 'attachments' and o.name like split_part(p_name, '/', 1) || '/rfq_offer/' || split_part(p_name, '/', 3) || '/%') <= 60   -- files that were stored and never added count too
    and exists (select 1 from rfq_invites i join rfq r on r.id = i.rfq_id where i.id::text = split_part(p_name, '/', 3) and i.sent_at is not null and r.status = 'open' and coalesce(rfq_closes(r.id), 'infinity') > now());
end $$;
create or replace function public.sp_add_file(p_rfq uuid, p_path text, p_name text, p_size bigint) returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid := sp_mine(p_rfq); i uuid; a uuid;
begin
  select id into i from rfq_invites where rfq_id = p_rfq and vendor_id = v;
  if split_part(p_path, '/', 3) <> i::text or not sp_upload_ok(p_path) then raise exception 'The file could not be stored'; end if;
  if (select count(*) from attachments where doc_type = 'rfq_offer' and doc_id = i) >= 30 then raise exception 'At most 30 files can be added to one RFQ'; end if;
  insert into attachments(org_id, doc_type, doc_id, category, file_name, storage_path, size_bytes, uploaded_by) values (split_part(p_path, '/', 1)::uuid, 'rfq_offer', i, split_part(p_path, '/', 4), left(p_name, 200), p_path, p_size, auth.uid()) returning id into a;
  return a;
end $$;
create or replace function public.sp_file(p_id uuid, p_as uuid default null) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare f record;
begin
  select storage_path, file_name into f from attachments where id = p_id and doc_type in ('rfq', 'rfq_offer');
  if f.storage_path is null or not sp_file_ok(f.storage_path) then raise exception 'File not found' using errcode = 'P0002'; end if;
  return jsonb_build_object('path', f.storage_path, 'name', f.file_name);
end $$;

-- Storage: the wall of the company lets the own files of a firm through; everything else stays as it was.
do $do$ declare d text := pg_get_functiondef('public.core_file_is_mine'::regproc); n text; begin
  n := replace(d, 'begin return (select current_org() is not null and (', 'begin if current_org() is null then return sp_file_ok(p_name); end if; return (select current_org() is not null and (');
  if n = d then raise exception '0189: core_file_is_mine not changed'; end if;
  execute n;
end $do$;
create policy "firma: kendi dosyasını okur" on storage.objects for select to authenticated using (bucket_id = 'attachments' and public.sp_file_ok(name));
create policy "firma: kendi dosyasını yükler" on storage.objects for insert to authenticated with check (bucket_id = 'attachments' and public.sp_upload_ok(name));
create or replace function public.rfq_offer_path_ok(p_name text) returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  if split_part(p_name, '/', 2) <> 'rfq_offer' or current_org() is null then return true; end if;
  return rfq_offer_seen(split_part(p_name, '/', 3)::uuid, split_part(p_name, '/', 4));
exception when invalid_text_representation then return false;
end $$;
create policy rfq_offer_wall on storage.objects as restrictive for select to public using (bucket_id <> 'attachments' or public.rfq_offer_path_ok(name));
create policy rfq_offer_keep on storage.objects as restrictive for delete to public using (bucket_id <> 'attachments' or split_part(name, '/', 2) <> 'rfq_offer');

-- The guard in front of every API request (0068) gets a second duty: an account nobody in the company has approved, and every account of a firm, calls what was
-- made for it and nothing else of the programme. The rules of the tables and functions behind it stay as they are; this is one more wall.
-- A new call of the firm's pages has to be named here (tests/supplier-door.test.mjs compares the two).
create or replace function public.read_only_guard() returns void language plpgsql security definer set search_path = public as $$
declare p record; at text := nullif(current_setting('request.path', true), '');   -- set by the API for each request; empty anywhere else
begin
  if auth.uid() is null then return; end if;
  select read_only, status, kind into p from profiles where id = auth.uid();
  if p.read_only then perform set_config('transaction_read_only', 'on', true); end if;
  if (p.status is distinct from 'active' or p.kind = 'supplier') and at is not null
     and at !~ '(^|/)(rpc/(sp_[a-z_]+|rfq_auction_tick|rfq_talk|rfq_read)|core_consents|core_privacy_requests)$' and not (at ~ '(^|/)profiles$' and current_setting('request.method', true) in ('GET', 'HEAD')) then
    raise exception 'You are not authorized for this action' using errcode = '42501';
  end if;
end $$;

-- ───────────── Who may call what ─────────────
revoke all on function public.sp_profile_guard(), public.sp_file_kind(text), public.sp_drop_old_password(), public.sp_who(uuid, uuid), public.sp_mine(uuid, boolean), public.rfq_own(uuid, text), public.rfq_tell(uuid, text, text, text, text, text), public.rfq_invite_line(), public.sp_vendor_merged(),
  public.rfq_mail_rows(uuid, uuid, text, uuid), public.rfq_open_envelopes(uuid), public.rfq_tech_opens(), public.rfq_open_due(), public.sp_clean_quote(uuid, jsonb, boolean), public.rfq_round_now(uuid), public.sp_own_rounds(uuid, uuid, boolean), public.rfq_unread(uuid, uuid, uuid, boolean), public.sp_result(uuid, uuid), public.rfq_closes(uuid, int), public.rfq_hold(uuid), public.sp_auction_brief(uuid, uuid), public.rfq_talk_rows(uuid, uuid, boolean, timestamptz), public.rfq_out(uuid, uuid), public.rfq_owes(uuid, uuid), public.rfq_facts(uuid),
  public.rfq_remind_due(), public.rfq_mail_done(jsonb), public.rfq_mail_event(text, text, text) from public, anon, authenticated;
grant execute on function public.rfq_remind_due(), public.rfq_mail_done(jsonb), public.rfq_mail_event(text, text, text) to service_role;
revoke all on function public.sp_claim(), public.sp_firm(uuid), public.rfq_firm_list(uuid), public.rfq_invite(uuid, uuid[], text), public.rfq_invite_all(uuid, text), public.rfq_remind(uuid, uuid[]), public.rfq_invite_person(uuid, uuid), public.rfq_mail_sent(jsonb), public.rfq_mail_all(uuid, text, boolean), public.rfq_mail_facts(uuid), public.sp_link(text), public.sp_account_save(uuid, text, text, text), public.sp_account_block(uuid), public.rfq_open_now(uuid),
  public.sp_answer(uuid, text, boolean, text, text), public.sp_join(uuid), public.sp_quote(uuid, jsonb, boolean), public.sp_say(uuid, text, text), public.rfq_say(uuid, text, uuid), public.rfq_read(uuid, uuid), public.rfq_talk(uuid, uuid, timestamptz), public.sp_ack(uuid), public.sp_here(uuid), public.sp_people(), public.sp_person_save(uuid, text, text), public.sp_person_set(uuid, text, boolean), public.sp_me_save(text, text, text, boolean),
  public.sp_rfq(uuid, uuid), public.sp_home(uuid), public.rfq_board(uuid), public.rfq_send_results(uuid), public.rfq_offer_seen(uuid, text), public.sp_file_ok(text), public.sp_upload_ok(text), public.sp_add_file(uuid, text, text, bigint), public.sp_file(uuid, uuid), public.rfq_offer_path_ok(text) from public, anon;
grant execute on function public.sp_claim(), public.sp_firm(uuid), public.rfq_firm_list(uuid), public.rfq_invite(uuid, uuid[], text), public.rfq_invite_all(uuid, text), public.rfq_remind(uuid, uuid[]), public.rfq_invite_person(uuid, uuid), public.rfq_mail_sent(jsonb), public.rfq_mail_all(uuid, text, boolean), public.rfq_mail_facts(uuid), public.sp_link(text), public.sp_account_save(uuid, text, text, text), public.sp_account_block(uuid), public.rfq_open_now(uuid),
  public.sp_answer(uuid, text, boolean, text, text), public.sp_join(uuid), public.sp_quote(uuid, jsonb, boolean), public.sp_say(uuid, text, text), public.rfq_say(uuid, text, uuid), public.rfq_read(uuid, uuid), public.rfq_talk(uuid, uuid, timestamptz), public.sp_ack(uuid), public.sp_here(uuid), public.sp_people(), public.sp_person_save(uuid, text, text), public.sp_person_set(uuid, text, boolean), public.sp_me_save(text, text, text, boolean),
  public.sp_rfq(uuid, uuid), public.sp_home(uuid), public.rfq_board(uuid), public.rfq_send_results(uuid), public.rfq_offer_seen(uuid, text), public.sp_file_ok(text), public.sp_upload_ok(text), public.sp_add_file(uuid, text, text, bigint), public.sp_file(uuid, uuid), public.rfq_offer_path_ok(text) to authenticated;
grant execute on function public.sp_link(text), public.rfq_offer_path_ok(text), public.sp_file_ok(text) to anon;

do $do$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('rfq-open-envelopes', '*/5 * * * *', 'select public.rfq_open_due()');
  end if;
end $do$;
select public.core_tune_rules();

insert into ops.schema_versions(version) values ('0189_supplier_accounts') on conflict do nothing;
