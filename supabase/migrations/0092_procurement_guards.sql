-- 0092: procurement guards (Wave 3 · W3-01, W3-02, W3-03, W3-05, W3-06).
--   W3-01 Vendor usability: a passive / disabled / blacklisted vendor, or one whose approval date has passed, cannot be
--         invited to an RFQ, put on an order or have an order sent to / through approval. A blank approved_until counts
--         as approved (same as supply-risk.ts). Blacklisting needs procurement.vendors.block and withdraws the vendor
--         from open RFQs. The legacy seed status 'approved' is treated like 'active' (32 vendors carry it).
--   W3-02 "Technical evaluation before price" (rfq/actions.ts saveQuotes) is now also enforced in the database.
--   W3-03 Award decision record (one row per bidder, outcome + reason) and lock: once a live order exists for a
--         vendor, its award lines, its decision row and the RFQ status cannot be rewritten. An order from an RFQ needs
--         a "selected" decision for its vendor.
--   W3-05 Criteria lock: the first quote locks the evaluation criteria (rfq.eval_criteria, tbe_required and the
--         weights / minimum score / currency in rfq_bid_eval). Unlock only through rfq_unlock_criteria() with a reason
--         (procurement.bid_eval.unlock, written to audit_log). The next quote locks again. Existing RFQs are not backfilled.
--   W3-06 Conflict-of-interest declaration per RFQ and user. Required when the company policy
--         (bid_eval_policy.coi_required) or the RFQ setting (rfq_bid_eval.coi_required) is on. Default off.
-- Guards skip seeds, imports and the system (no signed-in user), as in 0047 / 0053.
-- Messages are English with a PREFIX: ; Turkish in src/locales/tr/wave3-procurement.ts (wave3ProcurementDb).

-- ───────────── Permissions ─────────────
insert into public.permissions(key, module, name_en, name_tr) values
  ('procurement.vendors.block','procurement','Vendors: blacklist or un-blacklist','Tedarikçi: kara listeye al / kara listeden çıkar'),
  ('procurement.bid_eval.unlock','procurement','Bid evaluation: unlock criteria after the first quote','Teklif değerlendirme: ilk tekliften sonra kriter kilidini aç')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, k.key from public.access_profiles p
  cross join (values ('procurement.vendors.block'), ('procurement.bid_eval.unlock')) k(key)
  where p.is_system and p.code = 'org_admin'
on conflict do nothing;

-- A signed-in app user (not a seed, import, cron or service key).
create or replace function public.w3_app_user() returns boolean
language sql stable set search_path = public as $$
  select auth.uid() is not null and coalesce(current_setting('role', true), '') = 'authenticated';
$$;

-- ═════════════ W3-01 · Vendor usability ═════════════
-- null = usable. Otherwise the reason in English ('status is passive', 'approval expired on 2026-01-31').
create or replace function public.vendor_block_reason(p_vendor uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when v.status not in ('active', 'approved') then 'status is ' || v.status
    when v.approved_until is not null and v.approved_until < current_date then 'approval expired on ' || to_char(v.approved_until, 'YYYY-MM-DD')
  end
  from public.vendors v
  where v.id = p_vendor and (auth.uid() is null or v.org_id = public.current_org());
$$;
revoke all on function public.vendor_block_reason(uuid) from public, anon;
grant execute on function public.vendor_block_reason(uuid) to authenticated, service_role;

create or replace function public.vendor_usable_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_reason text; v_name text;
begin
  if not w3_app_user() or new.vendor_id is null then return new; end if;
  if tg_table_name = 'po' and tg_op = 'UPDATE'
     and new.vendor_id is not distinct from old.vendor_id
     and not (new.status in ('waiting', 'approved') and old.status is distinct from new.status) then
    return new;
  end if;
  v_reason := vendor_block_reason(new.vendor_id);
  if v_reason is not null then
    select name into v_name from vendors where id = new.vendor_id;
    raise exception 'VEND: vendor % cannot be used: %.', v_name, v_reason;
  end if;
  return new;
end $$;
create trigger w3_vendor_usable before insert on public.rfq_vendors for each row execute function public.vendor_usable_guard();
create trigger w3_vendor_usable before insert or update of vendor_id, status on public.po for each row execute function public.vendor_usable_guard();

-- Blacklisting and lifting a blacklist need procurement.vendors.block.
create or replace function public.vendor_status_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not w3_app_user() or new.status is not distinct from old.status then return new; end if;
  if (new.status = 'blacklist' or old.status = 'blacklist') and not has_perm(old.org_id, 'procurement.vendors.block') then
    raise exception 'VEND: only users with the block right can blacklist or un-blacklist a vendor.';
  end if;
  return new;
end $$;
create trigger w3_vendor_status_guard before update of status on public.vendors for each row execute function public.vendor_status_guard();

-- A blacklisted vendor is withdrawn from open RFQs (same as "Deactivate" on the bidder list).
create or replace function public.vendor_blacklist_cascade() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update rfq_vendors rv set status = 'declined', passive_at = now()
    from rfq r
   where r.id = rv.rfq_id and r.status = 'open' and rv.vendor_id = new.id and rv.status <> 'declined';
  return null;
end $$;
create trigger w3_vendor_blacklist_cascade after update of status on public.vendors
  for each row when (new.status = 'blacklist' and old.status is distinct from 'blacklist')
  execute function public.vendor_blacklist_cascade();

-- ═════════════ W3-02 · Technical evaluation before price ═════════════
create or replace function public.rfq_quote_tbe_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_tr text; v_tbe boolean;
begin
  if not w3_app_user() or new.unit_price is null then return new; end if;
  select tech_result into v_tr from rfq_vendors where rfq_id = new.rfq_id and vendor_id = new.vendor_id;
  select tbe_required into v_tbe from rfq where id = new.rfq_id;
  if v_tr = 'rejected' then
    raise exception 'TBE: no price can be entered for a vendor rejected in technical evaluation.';
  end if;
  if coalesce(v_tbe, false) and (v_tr is null or v_tr = 'pending') then
    raise exception 'TBE: technical evaluation is required for this RFQ; no price before the vendor''s result is entered.';
  end if;
  return new;
end $$;
create trigger w3_quote_tbe_guard before insert or update of unit_price on public.rfq_quotes for each row execute function public.rfq_quote_tbe_guard();

-- ═════════════ W3-03 · Award decision record and lock ═════════════
create table public.rfq_award_decisions (
  rfq_id      uuid not null references public.rfq(id) on delete cascade,
  vendor_id   uuid not null references public.vendors(id),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  outcome     text not null check (outcome in ('selected', 'not_selected', 'eliminated')),
  reason_code text not null check (reason_code in ('lowest_compliant', 'best_value', 'delivery', 'technical', 'client_nominated', 'sole_source',
                                                   'higher_price', 'tech_rejected', 'late_or_incomplete', 'declined', 'other')),
  reason_text text not null check (length(trim(reason_text)) >= 5),
  decided_by  uuid default auth.uid() references auth.users(id),
  decided_at  timestamptz not null default now(),
  primary key (rfq_id, vendor_id)
);
create index rfq_award_decisions_org on public.rfq_award_decisions(org_id);
create index rfq_award_decisions_vendor on public.rfq_award_decisions(vendor_id);
create trigger aa_fill_org before insert or update on public.rfq_award_decisions for each row execute function public.core_fill_org('rfq_id:rfq', 'vendor_id:vendors');

alter table public.rfq_award_decisions enable row level security;
revoke all on public.rfq_award_decisions from anon;
create policy org_wall on public.rfq_award_decisions as restrictive for all to public
  using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));
-- Same visibility as rfq_bid_eval_vendors (0081); writing needs the RFQ change right (rfq_awards has no separate right).
create policy read on public.rfq_award_decisions for select to authenticated
  using (public.is_org_member(org_id) and exists (select 1 from public.rfq r where r.id = rfq_id));
create policy add on public.rfq_award_decisions for insert to authenticated
  with check (public.has_perm(org_id, 'procurement.rfq.change')
    and exists (select 1 from public.rfq r where r.id = rfq_id)
    and exists (select 1 from public.vendors v where v.id = vendor_id));
create policy change on public.rfq_award_decisions for update to authenticated
  using (public.has_perm(org_id, 'procurement.rfq.change') and exists (select 1 from public.rfq r where r.id = rfq_id))
  with check (public.has_perm(org_id, 'procurement.rfq.change') and exists (select 1 from public.rfq r where r.id = rfq_id));

-- Live order of an RFQ for a vendor (not declined / cancelled): its number, or null.
create or replace function public.rfq_live_po(p_rfq uuid, p_vendor uuid) returns text
language sql stable security definer set search_path = public as $$
  select o.number from po o
   where o.rfq_id = p_rfq and (p_vendor is null or o.vendor_id = p_vendor) and o.status not in ('cancelled', 'declined')
   order by o.created_at limit 1;
$$;
revoke all on function public.rfq_live_po(uuid, uuid) from public, anon;
grant execute on function public.rfq_live_po(uuid, uuid) to authenticated, service_role;

-- Award lines and decision rows of a vendor with a live order are locked.
create or replace function public.rfq_award_lock() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_rfq uuid; v_vendor uuid; v_po text;
begin
  if not w3_app_user() then return case when tg_op = 'DELETE' then old else new end; end if;
  foreach v_vendor in array array_remove(array[case when tg_op <> 'INSERT' then old.vendor_id end, case when tg_op <> 'DELETE' then new.vendor_id end], null) loop
    if tg_table_name = 'rfq_awards' then
      select l.rfq_id into v_rfq from rfq_lines l where l.id = case when tg_op = 'DELETE' then old.rfq_line_id else new.rfq_line_id end;
    else
      v_rfq := case when tg_op = 'DELETE' then old.rfq_id else new.rfq_id end;
    end if;
    -- An unchanged decision row may be saved again (nested ifs: rfq_awards has no "outcome" column).
    if tg_table_name = 'rfq_award_decisions' and tg_op = 'UPDATE' then
      if (new.outcome, new.reason_code, new.reason_text, new.vendor_id, new.rfq_id) is not distinct from (old.outcome, old.reason_code, old.reason_text, old.vendor_id, old.rfq_id) then
        continue;
      end if;
    end if;
    v_po := rfq_live_po(v_rfq, v_vendor);
    if v_po is not null then
      raise exception 'AWARD: the award is locked; order % already exists for this vendor.', v_po;
    end if;
  end loop;
  if tg_table_name = 'rfq_award_decisions' then
    if tg_op = 'UPDATE' then new.decided_by := auth.uid(); new.decided_at := now(); end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger w3_award_lock before insert or update or delete on public.rfq_awards for each row execute function public.rfq_award_lock();
create trigger w3_award_lock before insert or update or delete on public.rfq_award_decisions for each row execute function public.rfq_award_lock();

-- An awarded RFQ with a live order cannot go back to open or be cancelled.
create or replace function public.rfq_award_status_lock() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_po text;
begin
  if not w3_app_user() then return new; end if;
  if old.status = 'awarded' and new.status in ('open', 'cancelled') then
    v_po := rfq_live_po(new.id, null);
    if v_po is not null then
      raise exception 'AWARD: the RFQ cannot be reopened or cancelled; order % already exists.', v_po;
    end if;
  end if;
  return new;
end $$;
create trigger w3_award_status_lock before update of status on public.rfq for each row execute function public.rfq_award_status_lock();

-- An order linked to an RFQ needs a "selected" decision for its vendor.
create or replace function public.po_award_decision_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not w3_app_user() or new.rfq_id is null or new.vendor_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.rfq_id is not distinct from old.rfq_id and new.vendor_id is not distinct from old.vendor_id then return new; end if;
  if not exists (select 1 from rfq_award_decisions d where d.rfq_id = new.rfq_id and d.vendor_id = new.vendor_id and d.outcome = 'selected') then
    raise exception 'AWARD: record the award decision and its reason before creating the order.';
  end if;
  return new;
end $$;
create trigger w3_po_award_decision before insert or update of rfq_id, vendor_id on public.po for each row execute function public.po_award_decision_guard();

-- ═════════════ W3-05 · Criteria lock ═════════════
alter table public.rfq add column if not exists criteria_locked_at timestamptz;
alter table public.rfq add column if not exists criteria_locked_by uuid references auth.users(id);
-- rfq has column-level read grants (0049): open the new columns and append them to rfq_r.
grant select (criteria_locked_at, criteria_locked_by) on public.rfq to authenticated;
create or replace view public.rfq_r with (security_invoker = true) as
select t.id, t.mr_id, t.number, t.title, t.due_date, t.status, t.created_by, t.created_at, t.project_id, t.rfq_type, t.buyer,
  t.qa_deadline, t.cancel_reason, t.cancel_code, t.category_code, t.eval_criteria,
  public.price_rfq(t.id)::numeric(18,2) as budget, t.tbe_required, t.qty_tolerance_pct, t.org_id,
  t.criteria_locked_at, t.criteria_locked_by
from public.rfq t;
grant select on public.rfq_r to authenticated, service_role;

-- First quote locks the criteria (also when a seed writes the quote).
create or replace function public.rfq_lock_on_quote() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update rfq set criteria_locked_at = now(), criteria_locked_by = auth.uid()
   where id = new.rfq_id and criteria_locked_at is null;
  return null;
end $$;
create trigger w3_lock_on_quote after insert on public.rfq_quotes for each row execute function public.rfq_lock_on_quote();

create or replace function public.rfq_criteria_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_at timestamptz; p record;
begin
  if tg_table_name = 'rfq' then
    -- The lock columns change only through the quote trigger or rfq_unlock_criteria().
    if pg_trigger_depth() = 1 and coalesce(current_setting('app.rfq_unlock', true), '') <> '1' then
      new.criteria_locked_at := old.criteria_locked_at; new.criteria_locked_by := old.criteria_locked_by;
    end if;
    if not w3_app_user() or old.criteria_locked_at is null or new.criteria_locked_at is null then return new; end if;
    if new.eval_criteria is distinct from old.eval_criteria or new.tbe_required is distinct from old.tbe_required then
      raise exception 'LOCK: evaluation criteria are locked since the first quote (%); unlock with a reason.', to_char(old.criteria_locked_at, 'YYYY-MM-DD');
    end if;
    return new;
  end if;
  -- rfq_bid_eval
  if not w3_app_user() then return new; end if;
  select criteria_locked_at into v_at from rfq where id = new.rfq_id;
  if v_at is null then return new; end if;
  if tg_op = 'UPDATE' then
    if (new.technical_weight, new.commercial_weight, new.min_tech_score, new.currency)
       is distinct from (old.technical_weight, old.commercial_weight, old.min_tech_score, old.currency) then
      raise exception 'LOCK: evaluation criteria are locked since the first quote (%); unlock with a reason.', to_char(v_at, 'YYYY-MM-DD');
    end if;
  else
    -- First save after the lock: only the company default (or the built-in default) may be copied.
    select technical_weight, commercial_weight, min_tech_score into p from bid_eval_policy where org_id = new.org_id;
    if (new.technical_weight, new.commercial_weight, new.min_tech_score, new.currency)
       is distinct from (coalesce(p.technical_weight, 40)::numeric(6,2), coalesce(p.commercial_weight, 60)::numeric(6,2), coalesce(p.min_tech_score, 60)::numeric(5,2), 'TRY') then
      raise exception 'LOCK: evaluation criteria are locked since the first quote (%); unlock with a reason.', to_char(v_at, 'YYYY-MM-DD');
    end if;
  end if;
  return new;
end $$;
create trigger w3_criteria_guard before update on public.rfq for each row execute function public.rfq_criteria_guard();
create trigger w3_criteria_guard before insert or update on public.rfq_bid_eval for each row execute function public.rfq_criteria_guard();

create or replace function public.rfq_unlock_criteria(p_rfq uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_org uuid; v_num text; v_at timestamptz;
begin
  if auth.uid() is null then raise exception 'No session' using errcode = '42501'; end if;
  select org_id, number, criteria_locked_at into v_org, v_num, v_at from rfq where id = p_rfq;
  if v_org is null or v_org is distinct from current_org() then raise exception 'LOCK: RFQ not found.'; end if;
  if not has_perm(v_org, 'procurement.bid_eval.unlock') then
    raise exception 'LOCK: you do not have the right to unlock evaluation criteria.';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 10 then
    raise exception 'LOCK: write an unlock reason of at least 10 characters.';
  end if;
  if v_at is null then return; end if;
  perform set_config('app.rfq_unlock', '1', true);
  update rfq set criteria_locked_at = null, criteria_locked_by = null where id = p_rfq;
  perform set_config('app.rfq_unlock', '', true);
  insert into audit_log(actor, actor_email, action, target, detail, org_id)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), 'rfq_unlock_criteria', v_num,
          jsonb_build_object('rfq_id', p_rfq, 'reason', trim(p_reason), 'locked_at', v_at), v_org);
end $$;
revoke all on function public.rfq_unlock_criteria(uuid, text) from public, anon;
grant execute on function public.rfq_unlock_criteria(uuid, text) to authenticated, service_role;

-- ═════════════ W3-06 · Conflict-of-interest declaration ═════════════
alter table public.bid_eval_policy add column if not exists coi_required boolean not null default false;
alter table public.rfq_bid_eval add column if not exists coi_required boolean not null default false;

create table public.rfq_coi (
  rfq_id              uuid not null references public.rfq(id) on delete cascade,
  user_id             uuid not null default auth.uid() references auth.users(id),
  org_id              uuid not null default public.current_org() references public.organizations(id),
  has_conflict        boolean not null,
  conflict_vendor_ids uuid[] not null default '{}',
  note                text,
  declared_at         timestamptz not null default now(),
  primary key (rfq_id, user_id),
  check (has_conflict or cardinality(conflict_vendor_ids) = 0)
);
create index rfq_coi_org on public.rfq_coi(org_id);
create index rfq_coi_user on public.rfq_coi(user_id);
create trigger aa_fill_org before insert or update on public.rfq_coi for each row execute function public.core_fill_org('rfq_id:rfq');

alter table public.rfq_coi enable row level security;
revoke all on public.rfq_coi from anon;
create policy org_wall on public.rfq_coi as restrictive for all to public
  using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));
create policy read on public.rfq_coi for select to authenticated
  using (public.is_org_member(org_id) and exists (select 1 from public.rfq r where r.id = rfq_id));
create policy add on public.rfq_coi for insert to authenticated
  with check (user_id = auth.uid() and public.is_org_member(org_id) and exists (select 1 from public.rfq r where r.id = rfq_id));
create policy change on public.rfq_coi for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.rfq_coi_touch() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' then new.user_id := old.user_id; new.rfq_id := old.rfq_id; end if;
  if not new.has_conflict then new.conflict_vendor_ids := '{}'; end if;
  new.declared_at := now();
  return new;
end $$;
create trigger rfq_coi_touch before insert or update on public.rfq_coi for each row execute function public.rfq_coi_touch();

-- Declaration required: company policy on, or switched on for this RFQ.
create or replace function public.rfq_coi_required(p_rfq uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select e.coi_required from rfq_bid_eval e where e.rfq_id = p_rfq), false)
      or coalesce((select p.coi_required from bid_eval_policy p join rfq r on r.org_id = p.org_id where r.id = p_rfq), false);
$$;
revoke all on function public.rfq_coi_required(uuid) from public, anon;
grant execute on function public.rfq_coi_required(uuid) to authenticated, service_role;

-- Scoring, technical result and award need a declaration, and not for a vendor the user declared a conflict with.
create or replace function public.rfq_coi_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_rfq uuid; d record;
begin
  if not w3_app_user() then return new; end if;
  if tg_table_name = 'rfq_bid_eval_vendors' then
    if new.tech_score is null or (tg_op = 'UPDATE' and new.tech_score is not distinct from old.tech_score) then return new; end if;
    v_rfq := new.rfq_id;
  elsif tg_table_name = 'rfq_vendors' then
    if new.tech_result is not distinct from old.tech_result then return new; end if;
    v_rfq := new.rfq_id;
  else
    select l.rfq_id into v_rfq from rfq_lines l where l.id = new.rfq_line_id;
  end if;
  if v_rfq is null or not rfq_coi_required(v_rfq) then return new; end if;
  select * into d from rfq_coi c where c.rfq_id = v_rfq and c.user_id = auth.uid();
  if not found then raise exception 'COI: declare conflicts of interest for this RFQ first.'; end if;
  if d.has_conflict and new.vendor_id = any(d.conflict_vendor_ids) then
    raise exception 'COI: you declared a conflict with this vendor.';
  end if;
  return new;
end $$;
create trigger w3_coi_guard before insert or update of tech_score on public.rfq_bid_eval_vendors for each row execute function public.rfq_coi_guard();
create trigger w3_coi_guard before update of tech_result on public.rfq_vendors for each row execute function public.rfq_coi_guard();
create trigger w3_coi_guard before insert on public.rfq_awards for each row execute function public.rfq_coi_guard();

insert into ops.schema_versions(version) values ('0092_procurement_guards') on conflict do nothing;
