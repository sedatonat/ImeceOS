-- 0094: Wave 3 · supply. Stock and duplicate check on MR (W3-09), lessons learned links, read receipts and
--   5 whys (W3-10), expiry list, FEFO and expired-issue guard (W3-11).
--
-- W3-09  An MR line with a stock code is compared with: open requests (other MRs of the same project, quantity
--        not yet ordered), open orders (PO lines of the same project, quantity not yet received) and free stock
--        (v_stock_free, 0083) in the project's own warehouses and in all other warehouses (only lines not
--        reserved for a project). The stock code is matched as in v_wh_item_lines: the inventory item's code
--        or, when empty, the PO line's code (inventory_items.stock_code is rarely filled).
--        Sending a draft MR to approval needs a reason on every line with a hit. It never blocks outright.
-- W3-10  lessons_learned gets category codes, vendor, source and 5 whys; lesson_reads keeps "I read it" per
--        user and record (MR / RFQ / PO).
-- W3-11  Expiry dates live on stock_moves.expiry_date (set on the receipt line). The remaining quantity of each
--        lot is estimated first-expired-first-out: what is still in stock is taken to be the latest-expiring
--        lots (a lot without a date counts as never expiring). An issue that would have to take expired stock
--        needs warehouse.expired.issue (org_admin). The 30-day expiry alert already exists (src/lib/alerts.ts).
-- Additive only. Guards skip seeds and imports (auth.uid() null or role not authenticated), as in 0047 / 0053.

-- ── W3-09 Stock and duplicate check on MR ──────────────────────────────────────────────────────────────
alter table public.mr_lines add column if not exists stock_check_reason text;
-- mr_lines is read through column grants (prices are hidden); the new column needs its own grant.
grant select (stock_check_reason) on public.mr_lines to authenticated;

-- Supply already in sight for one stock code in one project. p_mr = the MR asking (its own lines and the
-- orders opened from them are left out). Security invoker: the caller's RLS applies.
-- Item ids are collected first so v_stock_free is only aggregated for those items (the filter is pushed
-- into the grouped view); receipts count when approved, as in stock_doc_final. The stock code and the
-- "reserved" flag follow v_wh_item_lines, written out because that view reads price columns users may not see.
create index if not exists mr_lines_stock_code on public.mr_lines ((trim(stock_code))) where not deleted;
create index if not exists po_lines_stock_code on public.po_lines ((trim(stock_code)));
create index if not exists inventory_items_stock_code on public.inventory_items ((trim(stock_code))) where stock_code is not null;

create or replace function public.mr_supply_numbers(p_project uuid, p_code text, p_mr uuid default null)
returns table(open_mr_qty numeric, open_po_qty numeric, free_qty_project numeric, free_qty_central numeric)
language sql stable set search_path = public as $$
  with items as (
    select i.id, (coalesce(pl.material_type, 'permanent') not in ('consumable', 'service') and (i.project_id is not null or pl.mr_line_id is not null)) as reserved
      from inventory_items i left join po_lines pl on pl.id = i.po_line_id
     where trim(i.stock_code) = trim(p_code)
    union
    select i.id, (coalesce(pl.material_type, 'permanent') not in ('consumable', 'service') and (i.project_id is not null or pl.mr_line_id is not null))
      from po_lines pl join inventory_items i on i.po_line_id = pl.id
     where trim(pl.stock_code) = trim(p_code) and nullif(trim(i.stock_code), '') is null
  ), free as (
    select f.free_qty, w.project_id, it.reserved
      from v_stock_free f
      join items it on it.id = f.inventory_item_id
      join warehouses w on w.id = f.warehouse_id
     where f.inventory_item_id = any (array(select id from items))
  )
  select
    coalesce((select sum(greatest(l.qty - coalesce((select sum(p.qty) from po_lines p where p.mr_line_id = l.id and not p.deleted), 0), 0))
                from mr_lines l join mr m on m.id = l.mr_id
               where trim(l.stock_code) = trim(p_code) and not l.deleted and m.project_id = p_project
                 and m.id is distinct from p_mr and m.status not in ('declined', 'closed')), 0)::numeric,
    coalesce((select sum(greatest(pl.qty - coalesce((select sum(sm.qty) from inventory_items i
                                                        join stock_moves sm on sm.inventory_item_id = i.id
                                                        join stock_docs d on d.id = sm.doc_id
                                                       where i.po_line_id = pl.id and d.doc_type = 'receipt' and d.status = 'approved'), 0), 0))
                from po_lines pl join po o on o.id = pl.po_id
               where trim(pl.stock_code) = trim(p_code) and not pl.deleted and o.project_id = p_project and o.status <> 'closed'
                 and (p_mr is null or not exists (select 1 from mr_lines ml where ml.id = pl.mr_line_id and ml.mr_id = p_mr))), 0)::numeric,
    coalesce((select sum(free_qty) from free where project_id = p_project), 0)::numeric,
    coalesce((select sum(free_qty) from free where project_id is distinct from p_project and not reserved), 0)::numeric
$$;
revoke all on function public.mr_supply_numbers(uuid, text, uuid) from public, anon;
grant execute on function public.mr_supply_numbers(uuid, text, uuid) to authenticated, service_role;

-- One row per live MR line that has a stock code.
create or replace view public.v_mr_line_supply with (security_invoker = true) as
select l.id as mr_line_id, l.mr_id, l.org_id, m.project_id, l.item_no, l.rev, l.description, trim(l.stock_code) as stock_code,
  l.qty, l.unit, l.stock_check_reason,
  s.open_mr_qty, s.open_po_qty, s.free_qty_project, s.free_qty_central,
  (s.open_mr_qty > 0 or s.open_po_qty > 0 or s.free_qty_project > 0 or s.free_qty_central > 0) as has_hit
from public.mr_lines l
join public.mr m on m.id = l.mr_id
cross join lateral public.mr_supply_numbers(m.project_id, l.stock_code, m.id) s
where not l.deleted and nullif(trim(l.stock_code), '') is not null;
revoke all on public.v_mr_line_supply from anon;
grant select on public.v_mr_line_supply to authenticated, service_role;

-- Draft → waiting / approved: every line of the current revision with a hit needs a reason.
-- Messages use the default error code so the app shows the text (fail() rewrites 23514 / 42501 to generic sentences).
create or replace function public.mr_supply_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null or coalesce(current_setting('role', true), '') <> 'authenticated' then return new; end if;
  if old.status is distinct from 'draft' or new.status not in ('waiting', 'approved') then return new; end if;
  select count(*) into n from v_mr_line_supply v
   where v.mr_id = new.id and v.rev = new.rev and v.has_hit and coalesce(trim(v.stock_check_reason), '') = '';
  if n > 0 then
    raise exception 'MRCHK: % line(s) have open requests, open orders or free stock; enter a reason on each.', n;
  end if;
  return new;
end $$;
drop trigger if exists mr_supply_guard on public.mr;
create trigger mr_supply_guard before update of status on public.mr for each row execute function public.mr_supply_guard();

-- ── W3-10 Lessons learned: links, 5 whys, read receipts ────────────────────────────────────────────────
alter table public.lessons_learned
  add column if not exists category_codes text[] not null default '{}',
  add column if not exists vendor_id uuid references public.vendors(id) on delete set null,
  add column if not exists source text check (source in ('audit', 'ncr', 'uosd', 'delay', 'exception', 'site', 'rfq')),
  add column if not exists source_ref text,
  add column if not exists whys jsonb not null default '[]';
create index if not exists lessons_learned_categories on public.lessons_learned using gin (category_codes);
create index if not exists lessons_learned_vendor on public.lessons_learned(vendor_id) where vendor_id is not null;

create table if not exists public.lesson_reads (
  lesson_id   uuid not null references public.lessons_learned(id) on delete cascade,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  org_id      uuid not null default public.current_org() references public.organizations(id),
  context_ref text not null default '',
  read_at     timestamptz not null default now(),
  primary key (lesson_id, user_id, context_ref)
);
create index if not exists lesson_reads_user on public.lesson_reads(user_id, context_ref);
alter table public.lesson_reads enable row level security;
revoke all on public.lesson_reads from anon;
grant select, insert on public.lesson_reads to authenticated;
drop policy if exists org_wall on public.lesson_reads;
create policy org_wall on public.lesson_reads as restrictive for all to public
  using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));
drop policy if exists read on public.lesson_reads;
create policy read on public.lesson_reads for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists add on public.lesson_reads;
create policy add on public.lesson_reads for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.lessons_learned l where l.id = lesson_id));

-- ── W3-11 Expiry list, FEFO, expired-issue guard ───────────────────────────────────────────────────────
insert into public.permissions(key, module, name_en, name_tr) values
  ('warehouse.expired.issue', 'warehouse', 'Issue stock past its expiry date', 'Süresi geçmiş malın çıkışı')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, 'warehouse.expired.issue' from public.access_profiles p where p.is_system and p.code = 'org_admin'
on conflict do nothing;

-- Lots with an expiry date that are (by FEFO estimate) still in stock.
create or replace view public.v_wh_expiring with (security_invoker = true) as
with ins as (
  select m.inventory_item_id, m.warehouse_id, m.expiry_date, sum(m.qty) as lot_qty,
    (array_agg(m.location_id order by m.created_at) filter (where m.location_id is not null))[1] as location_id
  from public.stock_moves m join public.stock_docs d on d.id = m.doc_id
  where m.qty > 0 and public.stock_doc_final(d.doc_type, d.status)
  group by 1, 2, 3
), bal as (
  select inventory_item_id, warehouse_id, sum(qty) as qty, sum(free_qty) as free_qty from public.v_stock_free group by 1, 2
), lots as (
  select i.*, b.qty as bal_qty, b.free_qty as bal_free,
    coalesce(sum(i.lot_qty) over (partition by i.inventory_item_id, i.warehouse_id order by i.expiry_date desc nulls first
                                  rows between unbounded preceding and 1 preceding), 0) as later_qty
  from ins i join bal b on b.inventory_item_id = i.inventory_item_id and b.warehouse_id = i.warehouse_id
  where b.qty > 0
)
select it.org_id, l.inventory_item_id, it.inv_no, it.description, it.unit, coalesce(it.stock_code, pl.stock_code) as stock_code,
  public.wh_item_key(coalesce(it.stock_code, pl.stock_code), it.description) as item_key, it.project_id,
  l.warehouse_id, w.code as warehouse_code, l.location_id, lc.code as location_code, l.expiry_date,
  least(l.lot_qty, greatest(l.bal_qty - l.later_qty, 0)) as qty,
  least(l.lot_qty, greatest(l.bal_qty - l.later_qty, 0), greatest(l.bal_free, 0)) as free_qty,
  (l.expiry_date - current_date) as days_left
from lots l
join public.inventory_items it on it.id = l.inventory_item_id
left join public.po_lines pl on pl.id = it.po_line_id
join public.warehouses w on w.id = l.warehouse_id
left join public.locations lc on lc.id = l.location_id
where l.expiry_date is not null and l.bal_qty - l.later_qty > 0;
revoke all on public.v_wh_expiring from anon;
grant select on public.v_wh_expiring to authenticated, service_role;

-- Guard: an issue, custody or transfer out may not take expired stock without warehouse.expired.issue.
-- Under FEFO the stock not yet expired is what remains last, so it is min(balance, not-expired receipts).
create or replace function public.wh_expiry_issue_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_type text; v_org uuid; v_ok numeric; v_bal numeric; v_exp date; v_desc text;
begin
  if new.qty >= 0 or auth.uid() is null or coalesce(current_setting('role', true), '') <> 'authenticated' then return new; end if;
  select doc_type, org_id into v_type, v_org from stock_docs where id = new.doc_id;
  if v_type is null or v_type not in ('withdrawal', 'debit', 'transfer') then return new; end if;
  select coalesce(sum(m.qty) filter (where m.qty > 0 and (m.expiry_date is null or m.expiry_date >= current_date)), 0),
         coalesce(sum(m.qty), 0),
         max(m.expiry_date) filter (where m.qty > 0 and m.expiry_date < current_date)
    into v_ok, v_bal, v_exp
    from stock_moves m join stock_docs d on d.id = m.doc_id
   where m.inventory_item_id = new.inventory_item_id and m.warehouse_id = new.warehouse_id
     and stock_doc_final(d.doc_type, d.status);
  if v_exp is null then return new; end if;
  if -new.qty <= greatest(least(v_ok, v_bal), 0) + 1e-9 then return new; end if;
  if has_perm(coalesce(v_org, new.org_id), 'warehouse.expired.issue') then return new; end if;
  select coalesce(description, inv_no::text) into v_desc from inventory_items where id = new.inventory_item_id;
  raise exception 'EXP: % is past its expiry date (%); issuing needs the expired-issue right.', v_desc, to_char(v_exp, 'DD.MM.YYYY');
end $$;
drop trigger if exists wh_expiry_issue_guard on public.stock_moves;
create trigger wh_expiry_issue_guard before insert on public.stock_moves for each row execute function public.wh_expiry_issue_guard();

insert into ops.schema_versions(version) values ('0094_mr_stock_lessons_expiry') on conflict do nothing;
