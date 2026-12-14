-- 0096: tender process (Wave 4 · Builder A · M118, M119, M11, M15, minimum bid period).
--   M118 RFQ rounds: a header row per round (reason, linked MR revision), opening a new round through rfq_open_round()
--        (right procurement.rfq.new_round) which can carry the last valid quote of every unchanged line into the new
--        round, a warning view for open RFQs whose MR was revised since the last round, and a warning view for quotes
--        older than 14 days whose exchange rate was not refreshed.
--   M119 Bidder-count loop: no-bid reason and follow-up mark on rfq_vendors, follow-up task for invited vendors that
--        have not quoted (2 days before closing, also from pg_cron), views for "suggested but not invited" and for
--        vendors without a category code.
--   M11  Q&A room: question / answer link, category, answered alias ("Authority-N", the author stays internal), public
--        view without the asker. Addenda with acknowledgement per invited vendor. Company policy flags (default OFF):
--        addendum_ack_required, open_questions_block_award; the guard runs on award (rfq_awards insert, RFQ -> awarded).
--   M15  Itemised bid adjustments; their sum feeds rfq_bid_eval_vendors.other_adjust (old column kept).
--   Minimum bid period: company rule rows (RFQ type + value band -> minimum days between issue and closing). The guard
--        runs only when tender_policy.min_bid_days_on is true (default OFF).
-- Guards skip seeds, imports and the system (no signed-in user): w3_app_user() from 0092.
-- Messages are English with a PREFIX: ; Turkish in src/locales/tr/wave4-tender.ts (wave4TenderDb).

-- ───────────── Permissions ─────────────
insert into public.permissions(key, module, name_en, name_tr) values
  ('procurement.rfq.new_round','procurement','RFQ: open a new quote round','RFQ: yeni teklif turu aç'),
  ('procurement.rfq.qa_manage','procurement','RFQ: answer questions, issue and acknowledge addenda','RFQ: soru cevapla, zeyilname yayınla ve teyit gir'),
  ('procurement.tender_policy.change','procurement','Tender rules: set company policy (addenda, minimum bid period)','İhale kuralları: şirket politikasını belirle (zeyilname, asgari teklif süresi)')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, k.key from public.access_profiles p
  cross join (values ('procurement.rfq.new_round'), ('procurement.rfq.qa_manage')) k(key)
  where p.code = 'standard' or (p.is_system and p.code = 'org_admin')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, 'procurement.tender_policy.change' from public.access_profiles p
  where p.is_system and p.code = 'org_admin'
on conflict do nothing;

-- ═════════════ Company policy (all flags default OFF) ═════════════
create table public.tender_policy (
  id                        uuid primary key default gen_random_uuid(),
  org_id                    uuid not null default public.current_org() references public.organizations(id),
  addendum_ack_required     boolean not null default false,   -- award needs every invited vendor to acknowledge every addendum
  open_questions_block_award boolean not null default false,  -- award needs every vendor question answered
  min_bid_days_on           boolean not null default false,   -- enforce tender_min_days
  updated_by                uuid default auth.uid(),
  updated_at                timestamptz not null default now()
);
create unique index tender_policy_org on public.tender_policy(org_id);
create trigger bid_eval_touch before update on public.tender_policy for each row execute function public.bid_eval_touch();

-- Minimum days between issue and closing. rfq_type null = every type. The longest matching row applies.
create table public.tender_min_days (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  rfq_type    text,
  budget_from numeric(18,2) not null default 0 check (budget_from >= 0),   -- RFQ budget in TRY, from this value up
  days        int not null check (days between 1 and 365),
  updated_by  uuid default auth.uid(),
  updated_at  timestamptz not null default now()
);
create index tender_min_days_org on public.tender_min_days(org_id);
create trigger bid_eval_touch before update on public.tender_min_days for each row execute function public.bid_eval_touch();

-- ═════════════ M118 · RFQ rounds ═════════════
alter table public.rfq_quotes add column if not exists carried_from_round int;       -- set when the row was carried over by rfq_open_round()
alter table public.rfq_lines  add column if not exists mr_line_rev int;               -- rev of the MR line when the RFQ line was made

create or replace function public.rfq_line_mr_rev() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.mr_line_id is not null and new.mr_line_rev is null then
    select l.rev into new.mr_line_rev from mr_lines l where l.id = new.mr_line_id;
  end if;
  return new;
end $$;
create trigger w4_rfq_line_mr_rev before insert on public.rfq_lines for each row execute function public.rfq_line_mr_rev();

create table public.rfq_rounds (
  rfq_id         uuid not null references public.rfq(id) on delete cascade,
  round_no       int not null check (round_no >= 1),
  org_id         uuid not null default public.current_org() references public.organizations(id),
  reason_code    text not null check (reason_code in ('initial', 'price_reduction', 'mr_revision', 'clarification', 'bafo', 'other')),
  mr_rev         int,
  due_at         date,
  note           text,
  carried_quotes int not null default 0,
  opened_by      uuid default auth.uid() references auth.users(id),
  opened_at      timestamptz not null default now(),
  primary key (rfq_id, round_no)
);
create index rfq_rounds_org on public.rfq_rounds(org_id);
create trigger aa_fill_org before insert or update on public.rfq_rounds for each row execute function public.core_fill_org('rfq_id:rfq');
alter table public.rfq_rounds enable row level security;
revoke all on public.rfq_rounds from anon;
create policy org_wall on public.rfq_rounds as restrictive for all to public
  using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));
create policy read on public.rfq_rounds for select to authenticated
  using (public.is_org_member(org_id) and exists (select 1 from public.rfq r where r.id = rfq_id));
-- Rows are written by the trigger below and by rfq_open_round() only.

-- Round 1 for every new RFQ (existing RFQs are not backfilled).
create or replace function public.rfq_round_one() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into rfq_rounds(rfq_id, round_no, org_id, reason_code, mr_rev, due_at, opened_by)
  values (new.id, 1, new.org_id, 'initial', (select m.rev from mr m where m.id = new.mr_id), new.due_date, auth.uid())
  on conflict do nothing;
  return null;
end $$;
create trigger w4_rfq_round_one after insert on public.rfq for each row execute function public.rfq_round_one();

-- Open a new quote round. p_reuse = carry the last valid quote of every line that has not changed since the RFQ line was
-- made (same MR line, same description and unit, MR line rev not raised) for vendors that are still in and acceptable.
create or replace function public.rfq_open_round(p_rfq uuid, p_reason text, p_due date, p_note text, p_reuse boolean default true) returns int
language plpgsql security definer set search_path = public as $$
declare r record; v_next int; v_carried int := 0; v_mr_rev int;
begin
  if auth.uid() is null then raise exception 'No session' using errcode = '42501'; end if;
  select id, org_id, number, status, mr_id, tbe_required into r from rfq where id = p_rfq;
  if r.id is null or r.org_id is distinct from current_org() then raise exception 'ROUND: RFQ not found.'; end if;
  if not has_perm(r.org_id, 'procurement.rfq.new_round') then
    raise exception 'ROUND: you do not have the right to open a new round.';
  end if;
  if r.status <> 'open' then raise exception 'ROUND: a new round can only be opened on an open RFQ.'; end if;
  if p_reason is null or p_reason not in ('price_reduction', 'mr_revision', 'clarification', 'bafo', 'other') then
    raise exception 'ROUND: select a reason for the new round.';
  end if;
  select greatest(coalesce((select max(round_no) from rfq_rounds where rfq_id = p_rfq), 0), coalesce((select max(round) from rfq_quotes where rfq_id = p_rfq), 1)) + 1 into v_next;
  select m.rev into v_mr_rev from mr m where m.id = r.mr_id;
  insert into rfq_rounds(rfq_id, round_no, org_id, reason_code, mr_rev, due_at, note)
  values (p_rfq, v_next, r.org_id, p_reason, v_mr_rev, p_due, nullif(trim(coalesce(p_note, '')), ''));
  if p_due is not null then update rfq set due_date = p_due where id = p_rfq; end if;
  if coalesce(p_reuse, true) then
    insert into rfq_quotes(rfq_id, rfq_line_id, vendor_id, unit_price, currency, lead_days, compliant, remarks, round, carried_from_round, org_id)
    select distinct on (q.rfq_line_id, q.vendor_id)
           q.rfq_id, q.rfq_line_id, q.vendor_id, q.unit_price, q.currency, q.lead_days, q.compliant, q.remarks, v_next, q.round, q.org_id
      from rfq_quotes q
      join rfq_lines l on l.id = q.rfq_line_id
      join mr_lines ml on ml.id = l.mr_line_id
      join rfq_vendors rv on rv.rfq_id = q.rfq_id and rv.vendor_id = q.vendor_id
     where q.rfq_id = p_rfq and q.unit_price is not null
       and rv.status <> 'declined' and coalesce(rv.tech_result, '') <> 'rejected'
       and (not coalesce(r.tbe_required, false) or coalesce(rv.tech_result, 'pending') <> 'pending')
       and l.mr_line_rev is not null and ml.rev <= l.mr_line_rev and not ml.deleted
       and ml.description = l.description and ml.unit = l.unit
     order by q.rfq_line_id, q.vendor_id, q.round desc;
    get diagnostics v_carried = row_count;
    update rfq_rounds set carried_quotes = v_carried where rfq_id = p_rfq and round_no = v_next;
  end if;
  insert into audit_log(actor, actor_email, action, target, detail, org_id)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), 'rfq_open_round', r.number,
          jsonb_build_object('rfq_id', p_rfq, 'round', v_next, 'reason', p_reason, 'carried', v_carried), r.org_id);
  return v_next;
end $$;
revoke all on function public.rfq_open_round(uuid, text, date, text, boolean) from public, anon;
grant execute on function public.rfq_open_round(uuid, text, date, text, boolean) to authenticated, service_role;

-- Open RFQs whose requisition was revised after the latest round.
create or replace view public.v_rfq_mr_rev_stale with (security_invoker = true) as
select r.id as rfq_id, r.number as rfq_number, r.mr_id, m.number as mr_number, m.rev as mr_rev, rr.round_no, rr.mr_rev as round_mr_rev
from public.rfq r
join public.mr m on m.id = r.mr_id
join lateral (select x.round_no, x.mr_rev from public.rfq_rounds x where x.rfq_id = r.id order by x.round_no desc limit 1) rr on true
where r.status = 'open' and rr.mr_rev is not null and m.rev > rr.mr_rev;
grant select on public.v_rfq_mr_rev_stale to authenticated, service_role;

-- Foreign-currency quotes older than 14 days whose exchange rate was not refreshed in the last 14 days.
alter table public.rfq_bid_eval_vendors add column if not exists fx_refreshed_at timestamptz;
create or replace view public.v_rfq_fx_stale with (security_invoker = true) as
select q.rfq_id, q.vendor_id, q.currency, max(q.created_at)::date as quote_date, (current_date - max(q.created_at)::date) as age_days
from public.rfq_quotes q
join public.rfq r on r.id = q.rfq_id and r.status = 'open'
left join public.rfq_bid_eval_vendors e on e.rfq_id = q.rfq_id and e.vendor_id = q.vendor_id
where q.currency <> 'TRY' and q.unit_price is not null
group by q.rfq_id, q.vendor_id, q.currency, e.fx_refreshed_at
having max(q.created_at) < now() - interval '14 days' and coalesce(e.fx_refreshed_at, '-infinity'::timestamptz) < now() - interval '14 days';
grant select on public.v_rfq_fx_stale to authenticated, service_role;

-- ═════════════ M119 · Bidder-count loop ═════════════
alter table public.rfq_vendors add column if not exists no_bid_reason text
  check (no_bid_reason in ('no_capacity', 'no_product', 'short_time', 'not_interested', 'no_response', 'other'));
alter table public.rfq_vendors add column if not exists no_bid_note text;
alter table public.rfq_vendors add column if not exists followed_up_at timestamptz;
alter table public.rfq_vendors add column if not exists followed_up_by uuid references auth.users(id);
grant select (no_bid_reason, no_bid_note, followed_up_at, followed_up_by) on public.rfq_vendors to authenticated;
create or replace view public.rfq_vendors_r with (security_invoker = true) as
select t.rfq_id, t.vendor_id, public.price_rfq_vendors(t.rfq_id, t.vendor_id)::numeric(18,2) as quote_total, t.currency, t.lead_days, t.status,
  t.invited_at, t.passive_at, t.tech_result, t.tech_notes, t.payment_terms, t.validity_date, t.delivery_terms, t.org_id,
  t.no_bid_reason, t.no_bid_note, t.followed_up_at
from public.rfq_vendors t;
grant select on public.rfq_vendors_r to authenticated, service_role;

-- Active vendors that match the RFQ category but were not invited (open RFQs).
create or replace view public.v_rfq_uninvited_suggestions with (security_invoker = true) as
select r.id as rfq_id, v.id as vendor_id, v.name, v.created_at as vendor_created_at, (v.created_at > now() - interval '90 days') as is_new
from public.rfq r
join public.vendors v on v.org_id = r.org_id and v.status in ('active', 'approved')
  and (v.approved_until is null or v.approved_until >= current_date) and v.category_codes @> array[r.category_code]
where r.status = 'open' and r.category_code is not null
  and not exists (select 1 from public.rfq_vendors rv where rv.rfq_id = r.id and rv.vendor_id = v.id);
grant select on public.v_rfq_uninvited_suggestions to authenticated, service_role;

-- Vendors that cannot be suggested because they carry no category code.
create or replace view public.v_vendors_no_category with (security_invoker = true) as
select v.id as vendor_id, v.name, v.status, v.country, v.created_at
from public.vendors v
where v.status in ('active', 'approved', 'candidate') and cardinality(v.category_codes) = 0;
grant select on public.v_vendors_no_category to authenticated, service_role;

-- Follow-up tasks: invited vendors without a quote, no reason recorded, closing within p_days. One task per RFQ and vendor.
-- Signed-in user: needs p_rfq and the right to change the RFQ. Cron / seed (no user): every open RFQ.
create or replace function public.rfq_create_followups(p_rfq uuid default null, p_days int default 2) returns int
language plpgsql security definer set search_path = public as $$
declare x record; v_space uuid; v_n int := 0; v_ref text; v_org uuid;
begin
  if auth.uid() is not null then
    if p_rfq is null then raise exception 'FOLLOWUP: select an RFQ.'; end if;
    select org_id into v_org from rfq where id = p_rfq;
    if v_org is null or v_org is distinct from current_org() or not has_perm(v_org, 'procurement.rfq.change') then
      raise exception 'FOLLOWUP: you do not have the right to change this RFQ.';
    end if;
  end if;
  for x in
    select r.id as rfq_id, r.number, r.buyer, r.project_id, r.due_date, rv.vendor_id, v.name as vendor
      from rfq r
      join rfq_vendors rv on rv.rfq_id = r.id and rv.status = 'invited' and rv.no_bid_reason is null
      join vendors v on v.id = rv.vendor_id
     where r.status = 'open' and r.due_date is not null and r.due_date - current_date between 0 and greatest(p_days, 0)
       and (p_rfq is null or r.id = p_rfq)
       and not exists (select 1 from rfq_quotes q where q.rfq_id = r.id and q.vendor_id = rv.vendor_id and q.unit_price is not null)
  loop
    v_ref := x.rfq_id || ':' || x.vendor_id;
    if exists (select 1 from tm_items i where i.source = 'rfq_followup' and i.source_ref = v_ref) then continue; end if;
    select s.id into v_space from tm_spaces s
     where s.archived_at is null and ((s.project_id = x.project_id and s.department = 'PRC') or (s.category = 'central' and s.department = 'PRC'))
     order by (s.project_id is not null) desc limit 1;
    if v_space is null then continue; end if;
    insert into tm_items(space_id, type_code, title, description, status, priority, assignee_id, reporter_id, start_date, due_date, source, source_ref)
    values (v_space, 'TSK', 'Call ' || x.vendor || ' about ' || x.number,
            'The vendor was invited to ' || x.number || ' and has not quoted. Closing date ' || to_char(x.due_date, 'YYYY-MM-DD') || '. Ask for the quote or record why they will not bid on the Bidders tab.',
            'TODO', 'normal', (select p.id from profiles p where p.id = x.buyer), (select p.id from profiles p where p.id = x.buyer), current_date, x.due_date, 'rfq_followup', v_ref);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke all on function public.rfq_create_followups(uuid, int) from public, anon;
grant execute on function public.rfq_create_followups(uuid, int) to authenticated, service_role;

do $$ begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'rfq-followups';
    perform cron.schedule('rfq-followups', '10 5 * * *', 'select public.rfq_create_followups()');
  end if;
end $$;

-- ═════════════ M11 · Q&A room and addenda ═════════════
alter table public.rfq_messages add column if not exists parent_id uuid references public.rfq_messages(id) on delete set null;
alter table public.rfq_messages add column if not exists category text check (category in ('technical', 'commercial', 'schedule', 'contract', 'other'));
alter table public.rfq_messages add column if not exists visibility text not null default 'all' check (visibility in ('all', 'vendor'));
alter table public.rfq_messages add column if not exists alias_no int;
alter table public.rfq_messages add column if not exists status text check (status in ('open', 'answered'));
create index if not exists rfq_messages_parent on public.rfq_messages(parent_id);

create table public.rfq_msg_alias (
  rfq_id   uuid not null references public.rfq(id) on delete cascade,
  user_id  uuid not null references auth.users(id),
  org_id   uuid not null default public.current_org() references public.organizations(id),
  alias_no int not null,
  primary key (rfq_id, user_id)
);
create index rfq_msg_alias_org on public.rfq_msg_alias(org_id);
create trigger aa_fill_org before insert or update on public.rfq_msg_alias for each row execute function public.core_fill_org('rfq_id:rfq');
alter table public.rfq_msg_alias enable row level security;
revoke all on public.rfq_msg_alias from anon;
create policy org_wall on public.rfq_msg_alias as restrictive for all to public
  using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));
create policy read on public.rfq_msg_alias for select to authenticated using (public.is_org_member(org_id));

-- Question starts open (signed-in users only: imported history stays as it is). An answer takes the author's alias for
-- this RFQ, must point at a question of the same RFQ and closes it.
create or replace function public.rfq_msg_prepare() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_q record; v_no int;
begin
  if tg_op = 'INSERT' then
    if new.kind = 'question' and w3_app_user() and new.status is null then new.status := 'open'; end if;
    if new.parent_id is not null then
      select id, rfq_id, kind into v_q from rfq_messages where id = new.parent_id;
      if v_q.id is null or v_q.rfq_id <> new.rfq_id or v_q.kind <> 'question' or new.kind <> 'answer' then
        raise exception 'QA: an answer must refer to a question of the same RFQ.';
      end if;
    end if;
    if new.kind = 'answer' and auth.uid() is not null then
      select a.alias_no into v_no from rfq_msg_alias a where a.rfq_id = new.rfq_id and a.user_id = auth.uid();
      if v_no is null then
        select coalesce(max(a.alias_no), 0) + 1 into v_no from rfq_msg_alias a where a.rfq_id = new.rfq_id;
        insert into rfq_msg_alias(rfq_id, user_id, org_id, alias_no) values (new.rfq_id, auth.uid(), new.org_id, v_no);
      end if;
      new.alias_no := v_no;
    end if;
  end if;
  return new;
end $$;
create trigger w4_msg_prepare before insert on public.rfq_messages for each row execute function public.rfq_msg_prepare();

create or replace function public.rfq_msg_close_question() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update rfq_messages set status = 'answered' where id = new.parent_id and kind = 'question' and status is distinct from 'answered';
  return null;
end $$;
create trigger w4_msg_close after insert on public.rfq_messages for each row when (new.parent_id is not null and new.kind = 'answer') execute function public.rfq_msg_close_question();

-- Answers shared with every invited vendor: no asker, no author. Only answered questions with a shared answer.
create or replace view public.v_rfq_qa_public with (security_invoker = true) as
select q.rfq_id, q.id as question_id, q.category, q.body as question, a.body as answer, a.alias_no, a.created_at as answered_at
from public.rfq_messages q
join lateral (select x.body, x.alias_no, x.created_at from public.rfq_messages x
              where x.parent_id = q.id and x.kind = 'answer' and x.visibility = 'all' order by x.created_at desc limit 1) a on true
where q.kind = 'question' and q.visibility = 'all';
grant select on public.v_rfq_qa_public to authenticated, service_role;

-- Addenda
create table public.rfq_addenda (
  id           uuid primary key default gen_random_uuid(),
  rfq_id       uuid not null references public.rfq(id) on delete cascade,
  org_id       uuid not null default public.current_org() references public.organizations(id),
  no           int not null,
  title        text not null check (length(trim(title)) >= 3),
  body         text not null check (length(trim(body)) >= 5),
  new_due_date date,
  issued_by    uuid default auth.uid() references auth.users(id),
  issued_at    timestamptz not null default now(),
  unique (rfq_id, no)
);
create index rfq_addenda_org on public.rfq_addenda(org_id);
create trigger aa_fill_org before insert or update on public.rfq_addenda for each row execute function public.core_fill_org('rfq_id:rfq');
create table public.rfq_addendum_acks (
  addendum_id uuid not null references public.rfq_addenda(id) on delete cascade,
  vendor_id   uuid not null references public.vendors(id),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  acked_at    timestamptz not null default now(),
  acked_by    uuid default auth.uid() references auth.users(id),
  note        text,
  primary key (addendum_id, vendor_id)
);
create index rfq_addendum_acks_org on public.rfq_addendum_acks(org_id);
create trigger aa_fill_org before insert or update on public.rfq_addendum_acks for each row execute function public.core_fill_org('addendum_id:rfq_addenda', 'vendor_id:vendors');
do $$
declare t text;
begin
  foreach t in array array['tender_policy', 'tender_min_days', 'rfq_addenda', 'rfq_addendum_acks'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create policy org_wall on public.%I as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()))', t);
    execute format('create policy read on public.%I for select to authenticated using (public.is_org_member(org_id))', t);
  end loop;
end $$;
-- Policy rows: changed with procurement.tender_policy.change.
create policy add on public.tender_policy for insert to authenticated with check (public.has_perm(org_id, 'procurement.tender_policy.change'));
create policy change on public.tender_policy for update to authenticated
  using (public.has_perm(org_id, 'procurement.tender_policy.change')) with check (public.has_perm(org_id, 'procurement.tender_policy.change'));
create policy add on public.tender_min_days for insert to authenticated with check (public.has_perm(org_id, 'procurement.tender_policy.change'));
create policy change on public.tender_min_days for update to authenticated
  using (public.has_perm(org_id, 'procurement.tender_policy.change')) with check (public.has_perm(org_id, 'procurement.tender_policy.change'));
create policy remove on public.tender_min_days for delete to authenticated using (public.has_perm(org_id, 'procurement.tender_policy.change'));
-- Addenda and acknowledgements are written through the functions below only (no insert / update / delete policy).

-- Issue an addendum to every invited vendor (declined ones excepted). A new closing date is applied to the RFQ in the same call.
create or replace function public.rfq_issue_addendum(p_rfq uuid, p_title text, p_body text, p_new_due date default null) returns int
language plpgsql security definer set search_path = public as $$
declare r record; v_no int;
begin
  if auth.uid() is null then raise exception 'No session' using errcode = '42501'; end if;
  select id, org_id, number, status, due_date into r from rfq where id = p_rfq;
  if r.id is null or r.org_id is distinct from current_org() then raise exception 'ADDENDUM: RFQ not found.'; end if;
  if not has_perm(r.org_id, 'procurement.rfq.qa_manage') then raise exception 'ADDENDUM: you do not have the right to issue addenda.'; end if;
  if r.status <> 'open' then raise exception 'ADDENDUM: an addendum can only be issued on an open RFQ.'; end if;
  if length(trim(coalesce(p_title, ''))) < 3 or length(trim(coalesce(p_body, ''))) < 5 then raise exception 'ADDENDUM: write a title and a description.'; end if;
  select coalesce(max(no), 0) + 1 into v_no from rfq_addenda where rfq_id = p_rfq;
  insert into rfq_addenda(rfq_id, org_id, no, title, body, new_due_date) values (p_rfq, r.org_id, v_no, trim(p_title), trim(p_body), p_new_due);
  if p_new_due is not null then update rfq set due_date = p_new_due where id = p_rfq; end if;
  insert into audit_log(actor, actor_email, action, target, detail, org_id)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), 'rfq_addendum', r.number,
          jsonb_build_object('rfq_id', p_rfq, 'no', v_no, 'new_due_date', p_new_due), r.org_id);
  return v_no;
end $$;
revoke all on function public.rfq_issue_addendum(uuid, text, text, date) from public, anon;
grant execute on function public.rfq_issue_addendum(uuid, text, text, date) to authenticated, service_role;

-- Record that a vendor acknowledged an addendum (entered by the buyer). p_vendor null = every vendor still pending.
create or replace function public.rfq_ack_addendum(p_addendum uuid, p_vendor uuid default null, p_note text default null) returns int
language plpgsql security definer set search_path = public as $$
declare a record; v_n int;
begin
  if auth.uid() is null then raise exception 'No session' using errcode = '42501'; end if;
  select ad.id, ad.rfq_id, ad.org_id into a from rfq_addenda ad where ad.id = p_addendum;
  if a.id is null or a.org_id is distinct from current_org() then raise exception 'ADDENDUM: addendum not found.'; end if;
  if not has_perm(a.org_id, 'procurement.rfq.qa_manage') then raise exception 'ADDENDUM: you do not have the right to record acknowledgements.'; end if;
  insert into rfq_addendum_acks(addendum_id, vendor_id, org_id, note)
  select a.id, rv.vendor_id, a.org_id, nullif(trim(coalesce(p_note, '')), '')
    from rfq_vendors rv
   where rv.rfq_id = a.rfq_id and rv.status <> 'declined' and (p_vendor is null or rv.vendor_id = p_vendor)
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.rfq_ack_addendum(uuid, uuid, text) from public, anon;
grant execute on function public.rfq_ack_addendum(uuid, uuid, text) to authenticated, service_role;

-- Vendors that have not acknowledged an addendum yet (invited, not declined).
create or replace view public.v_rfq_addendum_pending with (security_invoker = true) as
select ad.rfq_id, ad.id as addendum_id, ad.no, ad.title, rv.vendor_id, v.name as vendor_name
from public.rfq_addenda ad
join public.rfq_vendors rv on rv.rfq_id = ad.rfq_id and rv.status <> 'declined'
join public.vendors v on v.id = rv.vendor_id
where not exists (select 1 from public.rfq_addendum_acks k where k.addendum_id = ad.id and k.vendor_id = rv.vendor_id);
grant select on public.v_rfq_addendum_pending to authenticated, service_role;

-- Award guard (policy flags, default OFF): acknowledged addenda and answered questions.
create or replace function public.rfq_tender_award_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_rfq uuid; v_org uuid; p record; v_n int; v_first record;
begin
  if not w3_app_user() then return new; end if;
  if tg_table_name = 'rfq' then
    if new.status is not distinct from old.status or new.status <> 'awarded' then return new; end if;
    v_rfq := new.id; v_org := new.org_id;
  else
    select l.rfq_id, l.org_id into v_rfq, v_org from rfq_lines l where l.id = new.rfq_line_id;
  end if;
  if v_rfq is null then return new; end if;
  select * into p from tender_policy t where t.org_id = v_org;
  if not found then return new; end if;
  if p.addendum_ack_required then
    select count(*) into v_n from rfq_addenda ad join rfq_vendors rv on rv.rfq_id = ad.rfq_id and rv.status <> 'declined'
     where ad.rfq_id = v_rfq and not exists (select 1 from rfq_addendum_acks k where k.addendum_id = ad.id and k.vendor_id = rv.vendor_id);
    if v_n > 0 then
      select ad.no, v.name into v_first from rfq_addenda ad join rfq_vendors rv on rv.rfq_id = ad.rfq_id and rv.status <> 'declined' join vendors v on v.id = rv.vendor_id
       where ad.rfq_id = v_rfq and not exists (select 1 from rfq_addendum_acks k where k.addendum_id = ad.id and k.vendor_id = rv.vendor_id)
       order by ad.no, v.name limit 1;
      raise exception 'ADDENDUM: % acknowledgement(s) are missing, first: addendum % by %.', v_n, v_first.no, v_first.name;
    end if;
  end if;
  if p.open_questions_block_award then
    select count(*) into v_n from rfq_messages m where m.rfq_id = v_rfq and m.kind = 'question' and m.status = 'open';
    if v_n > 0 then raise exception 'QA: % open question(s) must be answered before the award.', v_n; end if;
  end if;
  return new;
end $$;
create trigger w4_tender_award_guard before insert on public.rfq_awards for each row execute function public.rfq_tender_award_guard();
create trigger w4_tender_award_guard before update of status on public.rfq for each row execute function public.rfq_tender_award_guard();

-- ═════════════ Minimum bid period ═════════════
create or replace function public.rfq_bid_period_required(p_org uuid, p_type text, p_budget numeric) returns int
language sql stable security definer set search_path = public as $$
  select max(d.days) from tender_min_days d
   where d.org_id = p_org and (d.rfq_type is null or d.rfq_type = p_type) and d.budget_from <= coalesce(p_budget, 0);
$$;
revoke all on function public.rfq_bid_period_required(uuid, text, numeric) from public, anon;
grant execute on function public.rfq_bid_period_required(uuid, text, numeric) to authenticated, service_role;

create or replace function public.rfq_bid_period_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_req int; v_days int;
begin
  if not w3_app_user() or new.due_date is null then return new; end if;
  if tg_op = 'UPDATE' and new.due_date is not distinct from old.due_date and new.rfq_type is not distinct from old.rfq_type and new.budget is not distinct from old.budget then return new; end if;
  if not exists (select 1 from tender_policy t where t.org_id = new.org_id and t.min_bid_days_on) then return new; end if;
  v_req := rfq_bid_period_required(new.org_id, new.rfq_type, new.budget);
  if v_req is null then return new; end if;
  v_days := new.due_date - coalesce(new.created_at, now())::date;
  if v_days < v_req then
    raise exception 'PERIOD: the closing date is % day(s) after issue; the minimum is % day(s).', v_days, v_req;
  end if;
  return new;
end $$;
create trigger w4_bid_period_guard before insert or update of due_date, rfq_type, budget on public.rfq for each row execute function public.rfq_bid_period_guard();

-- Required days for one RFQ (reads the raw budget column, which authenticated users cannot select directly).
create or replace function public.rfq_bid_period_required_for(p_rfq uuid) returns int
language sql stable security definer set search_path = public as $$
  select public.rfq_bid_period_required(r.org_id, r.rfq_type, r.budget) from rfq r where r.id = p_rfq and r.org_id = public.current_org();
$$;
revoke all on function public.rfq_bid_period_required_for(uuid) from public, anon;
grant execute on function public.rfq_bid_period_required_for(uuid) to authenticated, service_role;

-- Bid period per RFQ against the rule (for the "short bid period" share).
create or replace view public.v_rfq_bid_period with (security_invoker = true) as
select r.id as rfq_id, r.number, r.status, r.created_at::date as issue_date, r.due_date, (r.due_date - r.created_at::date) as days,
       public.rfq_bid_period_required_for(r.id) as required_days,
       ((r.due_date - r.created_at::date) < coalesce(public.rfq_bid_period_required_for(r.id), 0)) as is_short
from public.rfq r
where r.due_date is not null;
grant select on public.v_rfq_bid_period to authenticated, service_role;

-- ═════════════ M15 · Itemised bid adjustments ═════════════
create table public.rfq_bid_adjustments (
  id         uuid primary key default gen_random_uuid(),
  rfq_id     uuid not null references public.rfq(id) on delete cascade,
  vendor_id  uuid not null references public.vendors(id),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  kind       text not null check (kind in ('incoterm_gap', 'packaging', 'scope_gap', 'quality', 'payment_term', 'other')),
  amount     numeric(18,2) not null,                      -- bidder's quote currency; + extra cost / − credit
  basis_text text not null check (length(trim(basis_text)) >= 5),
  agreed_by  uuid[] not null default '{}',
  created_by uuid default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);
create index rfq_bid_adjustments_rfq on public.rfq_bid_adjustments(rfq_id, vendor_id);
create index rfq_bid_adjustments_org on public.rfq_bid_adjustments(org_id);
create trigger aa_fill_org before insert or update on public.rfq_bid_adjustments for each row execute function public.core_fill_org('rfq_id:rfq', 'vendor_id:vendors');
alter table public.rfq_bid_adjustments enable row level security;
revoke all on public.rfq_bid_adjustments from anon;
create policy org_wall on public.rfq_bid_adjustments as restrictive for all to public
  using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));
create policy read on public.rfq_bid_adjustments for select to authenticated
  using (public.is_org_member(org_id) and exists (select 1 from public.rfq r where r.id = rfq_id));
create policy add on public.rfq_bid_adjustments for insert to authenticated
  with check (public.has_perm(org_id, 'procurement.bid_eval.change') and exists (select 1 from public.rfq r where r.id = rfq_id) and exists (select 1 from public.vendors v where v.id = vendor_id));
create policy change on public.rfq_bid_adjustments for update to authenticated
  using (public.has_perm(org_id, 'procurement.bid_eval.change') and exists (select 1 from public.rfq r where r.id = rfq_id))
  with check (public.has_perm(org_id, 'procurement.bid_eval.change') and exists (select 1 from public.rfq r where r.id = rfq_id));
create policy remove on public.rfq_bid_adjustments for delete to authenticated
  using (public.has_perm(org_id, 'procurement.bid_eval.change') and exists (select 1 from public.rfq r where r.id = rfq_id));

-- The sum of the items is the vendor's other_adjust. A vendor with a live order keeps its items.
create or replace function public.rfq_adjust_apply() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_rfq uuid := coalesce(new.rfq_id, old.rfq_id); v_vendor uuid := coalesce(new.vendor_id, old.vendor_id); v_org uuid := coalesce(new.org_id, old.org_id); v_sum numeric(18,2);
begin
  select coalesce(sum(a.amount), 0) into v_sum from rfq_bid_adjustments a where a.rfq_id = v_rfq and a.vendor_id = v_vendor;
  insert into rfq_bid_eval_vendors(rfq_id, vendor_id, org_id, other_adjust) values (v_rfq, v_vendor, v_org, v_sum)
  on conflict (rfq_id, vendor_id) do update set other_adjust = excluded.other_adjust;
  return null;
end $$;
-- Lock check first (before), then the sum (after).
create or replace function public.rfq_adjust_lock() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_po text; v_rfq uuid := coalesce(new.rfq_id, old.rfq_id); v_vendor uuid := coalesce(new.vendor_id, old.vendor_id);
begin
  if w3_app_user() then
    v_po := rfq_live_po(v_rfq, v_vendor);
    if v_po is not null then raise exception 'ADJUST: the adjustments are locked; order % already exists for this vendor.', v_po; end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger w4_adjust_lock before insert or update or delete on public.rfq_bid_adjustments for each row execute function public.rfq_adjust_lock();
create trigger w4_adjust_apply after insert or update or delete on public.rfq_bid_adjustments for each row execute function public.rfq_adjust_apply();

-- A single hand-entered other_adjust becomes one item (so nothing is lost when the sum takes over).
insert into public.rfq_bid_adjustments(rfq_id, vendor_id, org_id, kind, amount, basis_text)
select e.rfq_id, e.vendor_id, e.org_id, 'other', e.other_adjust, 'Migrated from the single adjustment field'
  from public.rfq_bid_eval_vendors e
 where e.other_adjust <> 0
   and not exists (select 1 from public.rfq_bid_adjustments a where a.rfq_id = e.rfq_id and a.vendor_id = e.vendor_id);

insert into ops.schema_versions(version) values ('0096_tender_process') on conflict do nothing;
notify pgrst, 'reload schema';
