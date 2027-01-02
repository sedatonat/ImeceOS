-- 0191: the five auction kinds that were still missing. Same page, same clocks, same rules as in 0190.
--   criteria   English on the value of an offer: payment days, delivery time and warranty are turned into a percentage of the price
--   yankee     the unit price rises by itself; firms take a part of the quantity at the price of the moment until everything is placed
--   brazil     the unit price falls by itself; in every round a firm writes how much it can supply, until the firms no longer cover the need
--   package    one closed round; besides its single prices a firm may give a lower price for several items together, and the cheapest combination wins
--   sale       English the other way round, for scrap and surplus: every price beats the best one and the highest wins
-- Yankee and Brazilian can split one item between firms (rfq_auction_shares). The functions of 0190 that change are given here in full.

alter table public.rfq_auctions drop constraint rfq_auctions_kind_check;
alter table public.rfq_auctions add constraint rfq_auctions_kind_check check (kind in ('sealed', 'sealed_rounds', 'two_envelope', 'english_price', 'english_rank', 'english_beat', 'traffic_light', 'dutch', 'japanese', 'vickrey', 'knockout', 'two_stage', 'open_sealed', 'turns', 'rate', 'criteria', 'yankee', 'brazil', 'package', 'sale'));
-- {pay: {ref, pct, cap}, lead: {...}, warranty: {...}}, only what counts. ref: the usual value, pct: what 30 days of payment, 7 days of delivery or 12 months of warranty are worth in percent, cap: better than this brings nothing more.
alter table public.rfq_auctions add column criteria jsonb;
grant select (criteria) on public.rfq_auctions to authenticated;
-- Unit prices need four decimals.
alter table public.rfq_auction_items alter column start_price type numeric(18,4), alter column step type numeric(18,4), alter column limit_price type numeric(18,4), alter column target type numeric(18,4);
alter table public.rfq_bids add column terms jsonb;                                 -- several criteria: {pay, lead, warranty} of this offer
alter table public.rfq_bids add column qty numeric(18,4) check (qty > 0);           -- Yankee, Brazilian: the quantity; `amount` is then quantity x unit price, `score` the unit price
-- Who supplies how much of an item that was split.
create table public.rfq_auction_shares (
  item_id     uuid not null references public.rfq_auction_items(id) on delete cascade,
  vendor_id   uuid not null references public.vendors(id),
  auction_id  uuid not null references public.rfq_auctions(id) on delete cascade,
  org_id      uuid not null references public.organizations(id),
  qty         numeric(18,4) not null check (qty > 0),
  price       numeric(18,4) not null check (price > 0),       -- of one unit, as compared
  unit_price  numeric(18,4) not null check (unit_price > 0),  -- of one unit, in the currency of the firm
  primary key (item_id, vendor_id)
);
create table public.rfq_package_bids (
  id          bigint generated always as identity primary key,
  auction_id  uuid not null references public.rfq_auctions(id) on delete cascade,
  vendor_id   uuid not null references public.vendors(id),
  org_id      uuid not null references public.organizations(id),
  items       uuid[] not null check (cardinality(items) >= 2),   -- sorted
  amount      numeric(18,2) not null check (amount > 0),
  score       numeric(18,4) not null check (score > 0),
  user_id     uuid references auth.users(id) on delete set null,
  at          timestamptz not null default now(),
  removed_at  timestamptz,                                     -- a newer price for the same items, or taken out by the firm before the end
  won         boolean not null default false
);
create index rfq_package_bids_auction on public.rfq_package_bids(auction_id, vendor_id) where removed_at is null;
select public.core_setup_table(t, null, null) from unnest(array['rfq_auction_shares', 'rfq_package_bids']) t;
revoke all on public.rfq_auction_shares, public.rfq_package_bids from anon, authenticated;

-- ───────────── Several criteria ─────────────
create or replace function public.rfq_criteria_clean(p jsonb) returns jsonb language plpgsql immutable set search_path = public as $$
declare k text; o jsonb := '{}'; c jsonb; r numeric; pc numeric; cp numeric;
begin
  foreach k in array array['pay', 'lead', 'warranty'] loop
    c := p->k; if c is null or jsonb_typeof(c) <> 'object' then continue; end if;
    r := (c->>'ref')::numeric; pc := (c->>'pct')::numeric; cp := coalesce((c->>'cap')::numeric, r);
    if r is null or pc is null or r < 0 or r > 3650 or r <> trunc(r) or cp < 0 or cp > 3650 or cp <> trunc(cp) or pc <= 0 or pc > 20 then raise exception 'Enter the usual value and the percentage of every criterion'; end if;
    if (case k when 'lead' then cp > r else cp < r end) then raise exception 'The last value that counts must be at least as good as the usual value'; end if;
    o := o || jsonb_build_object(k, jsonb_build_object('ref', r, 'pct', pc, 'cap', cp));
  end loop;
  if o = '{}' then raise exception 'Choose at least one criterion besides the price'; end if;
  return o;
end $$;
-- What a price is multiplied with: late delivery makes it dearer, longer payment and warranty make it cheaper.
create or replace function public.rfq_terms_factor(c jsonb, t jsonb) returns numeric language sql immutable set search_path = public as $$
  select round(least(greatest(1
    + coalesce((c->'lead'->>'pct')::numeric * (greatest((t->>'lead')::numeric, (c->'lead'->>'cap')::numeric) - (c->'lead'->>'ref')::numeric) / 7, 0) / 100
    - coalesce((c->'pay'->>'pct')::numeric * (least((t->>'pay')::numeric, (c->'pay'->>'cap')::numeric) - (c->'pay'->>'ref')::numeric) / 30, 0) / 100
    - coalesce((c->'warranty'->>'pct')::numeric * (least((t->>'warranty')::numeric, (c->'warranty'->>'cap')::numeric) - (c->'warranty'->>'ref')::numeric) / 12, 0) / 100, 0.5), 2), 6)
$$;
-- Only the criteria of this auction, whole numbers; nothing if one is missing.
create or replace function public.rfq_terms_clean(a public.rfq_auctions, t jsonb) returns jsonb language plpgsql immutable set search_path = public as $$
declare k text; o jsonb := '{}';
begin
  for k in select jsonb_object_keys(a.criteria) loop
    if coalesce(t->>k, '') !~ '^\d{1,4}$' or (t->>k)::int > 3650 then return null; end if;
    o := o || jsonb_build_object(k, (t->>k)::int);
  end loop;
  return o;
end $$;
-- What the firm offered in the RFQ; where it said nothing, the usual value.
create or replace function public.rfq_terms_first(a public.rfq_auctions, p_vendor uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(k, case k
      when 'pay' then least(coalesce((regexp_match(v.payment_terms, '(\d{1,4})\s*(?:gün|day)', 'i'))[1]::int, (a.criteria->k->>'ref')::int), 3650)
      when 'lead' then least(coalesce((select max(q.lead_days) from rfq_quotes q where q.rfq_id = a.rfq_id and q.vendor_id = p_vendor and q.round = (select max(x.round) from rfq_quotes x where x.rfq_id = a.rfq_id and x.vendor_id = p_vendor)), v.lead_days, (a.criteria->k->>'ref')::int), 3650)
      else (a.criteria->k->>'ref')::int end), '{}')
    from jsonb_object_keys(a.criteria) k left join rfq_vendors v on v.rfq_id = a.rfq_id and v.vendor_id = p_vendor
$$;

-- ───────────── Clock ─────────────

create or replace function public.rfq_auction_engine(p_kind text) returns text language sql immutable set search_path = public as $$
  select case when p_kind like 'english%' or p_kind in ('traffic_light', 'knockout', 'two_stage', 'open_sealed', 'rate', 'criteria', 'sale') then 'english' when p_kind in ('dutch', 'japanese', 'turns', 'yankee', 'brazil') then p_kind else 'sealed' end
$$;

create or replace function public.rfq_auction_steps(p_engine text, i public.rfq_auction_items) returns int language sql immutable set search_path = public as $$
  select case case p_engine when 'yankee' then 'dutch' when 'brazil' then 'japanese' else p_engine end when 'dutch' then floor((i.limit_price - i.start_price) / i.step)::int when 'japanese' then floor((i.start_price - coalesce(i.limit_price, i.step)) / i.step)::int + 1 end
$$;

-- Quantity kinds. The quantity an item needs, and the last quantity of every firm in a round (Yankee: every take counts).
create or replace function public.rfq_qty_need(p_item uuid) returns numeric language sql stable security definer set search_path = public as $$
  select sum(l.qty) from rfq_auction_lines al join rfq_lines l on l.id = al.rfq_line_id where al.item_id = p_item
$$;
create or replace function public.rfq_qty_bids(p_item uuid, p_stage int) returns table(vendor_id uuid, qty numeric, at timestamptz, id bigint) language sql stable security definer set search_path = public as $$
  select distinct on (b.vendor_id) b.vendor_id, b.qty, b.at, b.id from rfq_bids b join rfq_auction_firms f on f.auction_id = b.auction_id and f.vendor_id = b.vendor_id and f.state = 'in'
   where b.item_id = p_item and b.stage = p_stage and b.qty is not null order by b.vendor_id, b.id desc
$$;
create or replace function public.rfq_qty_taken(a public.rfq_auctions, i public.rfq_auction_items, p_k int) returns numeric language sql stable security definer set search_path = public as $$
  select case when a.kind = 'brazil' then (select coalesce(sum(q.qty), 0) from rfq_qty_bids(i.id, p_k) q)
    else (select coalesce(sum(b.qty), 0) from rfq_bids b join rfq_auction_firms f on f.auction_id = b.auction_id and f.vendor_id = b.vendor_id and f.state = 'in' where b.item_id = i.id and b.qty is not null) end
$$;
-- Yankee: step k from 0, over when everything is placed or the highest price has passed.
-- Brazilian: round k from 1, over with the first round that no longer covers the need, or after the last one.
create or replace function public.rfq_auction_qclock(a public.rfq_auctions, i public.rfq_auction_items, m int, run numeric, out k int, out price numeric, out next_in numeric, out over boolean, out inside int) language plpgsql stable security definer set search_path = public as $$
declare need numeric := rfq_qty_need(i.id); done int; e int;
begin
  if a.kind = 'yankee' then
    k := floor(run / a.interval_s)::int; over := i.closed_at is not null or k > m or rfq_qty_taken(a, i, 0) >= need;
    if over and k <= m then k := coalesce((select max(b.stage) from rfq_bids b where b.item_id = i.id and b.qty is not null), k); end if;
    k := least(k, m); price := i.start_price + k * i.step; next_in := case when not over then (k + 1) * a.interval_s - run end;
  else
    done := least(floor(run / a.interval_s)::int, m);
    select min(r.n) into e from generate_series(1, done) r(n) where r.n = m or rfq_qty_taken(a, i, r.n) < need;
    over := e is not null or i.closed_at is not null; k := coalesce(e, least(done + 1, m)); price := i.start_price - (k - 1) * i.step;
    if k > 1 then select count(*) into inside from rfq_qty_bids(i.id, k - 1); else select count(*) into inside from rfq_auction_firms f where f.auction_id = a.id and f.state = 'in' and f.accepted_at is not null; end if;
    next_in := case when not over then k * a.interval_s - run end;
  end if;
end $$;

create or replace function public.rfq_auction_clock(a public.rfq_auctions) returns table(item_id uuid, k int, price numeric, next_in numeric, over boolean, winner uuid, bid bigint, won_price numeric, inside int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare run numeric := rfq_auction_run(a); eng text := rfq_auction_engine(a.kind); i rfq_auction_items; m int; done int; e int;
begin
  if eng not in ('dutch', 'japanese', 'yankee', 'brazil') then return; end if;
  for i in select * from rfq_auction_items x where x.auction_id = a.id order by x.no loop
    item_id := i.id; winner := i.winner_id; bid := i.win_bid; won_price := i.win_score; over := i.closed_at is not null; inside := null; m := rfq_auction_steps(eng, i);
    -- Quantities: the item ends once enough is promised (Yankee), or once the firms no longer cover the need (Brazilian).
    if eng in ('yankee', 'brazil') then
      select z.k, z.price, z.next_in, z.over, z.inside into k, price, next_in, over, inside from rfq_auction_qclock(a, i, m, run) z; return next; continue;
    end if;
    if eng = 'dutch' then
      k := floor(run / a.interval_s)::int; over := over or k > m; k := least(k, m); price := i.start_price + k * i.step;
      if i.win_bid is not null then k := (select b.stage from rfq_bids b where b.id = i.win_bid); price := i.win_score; end if;
      next_in := case when not over then (k + 1) * a.interval_s - run end;
    else
      done := least(floor(run / a.interval_s)::int, m);
      -- A firm confirms round by round without a gap, so its last confirmed round tells how far it has come.
      with c as materialized (select b.vendor_id as v, max(b.stage) as upto from rfq_bids b join rfq_auction_firms f on f.auction_id = a.id and f.vendor_id = b.vendor_id and f.state = 'in' where b.auction_id = a.id and b.item_id = i.id and b.stage >= 1 group by 1)
      select min(r.n) into e from generate_series(1, done) r(n), lateral (select count(*) filter (where c.upto >= r.n) as still, count(*) as all_in from c) s
       where s.still = 0 or (s.still = 1 and s.all_in > 1 and not a.until_none) or r.n = m;
      if i.closed_at is null then
        over := e is not null; k := coalesce(e, done + 1);
        -- The winner stands at the last round somebody confirmed; the earliest confirmation counts.
        select b.vendor_id, b.id, b.score into winner, bid, won_price from rfq_bids b join rfq_auction_firms f on f.auction_id = a.id and f.vendor_id = b.vendor_id and f.state = 'in'
         where b.auction_id = a.id and b.item_id = i.id and b.stage between 1 and least(coalesce(e, done), done) order by b.stage desc, b.at, b.id limit 1;
      else k := coalesce((select b.stage from rfq_bids b where b.id = i.win_bid), done); end if;
      price := i.start_price - (k - 1) * i.step;
      select count(distinct b.vendor_id) into inside from rfq_bids b join rfq_auction_firms f on f.auction_id = a.id and f.vendor_id = b.vendor_id and f.state = 'in' where b.auction_id = a.id and b.item_id = i.id and b.stage = greatest(k - 1, 1);
      if k = 1 then select count(*) into inside from rfq_auction_firms f where f.auction_id = a.id and f.state = 'in' and f.accepted_at is not null; end if;
      next_in := case when not over then k * a.interval_s - run end;
    end if;
    return next;
  end loop;
end $$;

-- ───────────── Prices ─────────────
-- A sale is the other way round: the highest price comes first.

create or replace function public.rfq_standing(p_auction uuid, p_upto int default null) returns table(item_id uuid, vendor_id uuid, bid_id bigint, amount numeric, score numeric, units jsonb, at timestamptz, made_by text, stage int, place int, firms int)
language sql stable security definer set search_path = public as $$
  select x.item_id, x.vendor_id, x.id, x.amount, x.score, x.units, x.at, x.made_by, x.stage, (row_number() over (partition by x.item_id order by case when (select a.kind from rfq_auctions a where a.id = p_auction) = 'sale' then -x.score else x.score end, x.at, x.id))::int, (count(*) over (partition by x.item_id))::int
    from (select distinct on (b.item_id, b.vendor_id) b.* from rfq_bids b join rfq_auction_firms f on f.auction_id = b.auction_id and f.vendor_id = b.vendor_id and f.state = 'in'
           where b.auction_id = p_auction and (p_upto is null or b.stage <= p_upto) and not exists (select 1 from rfq_bid_strikes s where s.bid_id = b.id and s.accepted)
           order by b.item_id, b.vendor_id, b.stage desc, b.id desc) x
$$;

-- Several criteria: prices are compared with the value of the terms, so the limit is a compared price too. A sale: the lowest price a firm may give next.

create or replace function public.rfq_next_top(a public.rfq_auctions, i public.rfq_auction_items, f public.rfq_auction_firms, out top numeric, out lead boolean) language plpgsql stable security definer set search_path = public as $$
declare own record; best record; c numeric := f.rate * f.weight; x numeric;
begin
  lead := false;
  if a.kind = 'sale' then
    select s.vendor_id = f.vendor_id as mine, s.score into best from rfq_standing(a.id) s where s.item_id = i.id and s.place = 1;
    lead := best.mine is false;
    top := case when best.score is null then ceil(coalesce(i.start_price, 0.01) / c * 100) / 100 else ceil(greatest(case a.step_kind when 'pct' then best.score * (1 + a.step / 100) else best.score + a.step end, best.score + 0.01 * c) / c * 100 - 0.000001) / 100 end;
    return;
  end if;
  select case when a.kind = 'criteria' then s.score / c else s.amount end as amount, s.place into own from rfq_standing(a.id, case when rfq_auction_engine(a.kind) = 'sealed' then a.round - 1 end) s where s.item_id = i.id and s.vendor_id = f.vendor_id;
  if own.amount is null then top := trunc(i.start_price / case when a.kind = 'rate' then f.rate else c end, 2);   -- rate auction: nobody may be above the list price
  elsif rfq_auction_engine(a.kind) = 'sealed' then top := own.amount;
  else top := least(trunc(case a.step_kind when 'pct' then own.amount * (1 - a.step / 100) else own.amount - a.step / c end, 2), own.amount - 0.01); end if;
  if a.kind = 'english_beat' and own.place is distinct from 1 then
    select s.score into best from rfq_standing(a.id) s where s.item_id = i.id and s.place = 1;
    if best.score is not null then
      x := trunc(case a.step_kind when 'pct' then best.score * (1 - a.step / 100) else best.score - a.step end / c - case when a.step = 0 then 0.01 else 0 end, 2);
      if top is null or x < top then top := x; lead := true; end if;
    end if;
  end if;
end $$;

-- ───────────── Start, end, result ─────────────

create or replace function public.rfq_auction_wake(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare a rfq_auctions; tm jsonb; tf numeric; f record; i record; q record; base numeric; r numeric; cur text;
begin
  select * into a from rfq_auctions where id = p_id;
  if a.status <> 'scheduled' or now() < a.starts_at then return; end if;
  base := case when a.currency = 'TRY' then 1 else (select rate_try from v_fx_now where currency = a.currency) end;
  for f in select x.vendor_id, x.weight, l.currency, l.created_at from rfq_auction_firms x
             left join lateral (select y.currency, y.created_at from rfq_quotes y where y.rfq_id = a.rfq_id and y.vendor_id = x.vendor_id and y.unit_price is not null order by y.round desc, y.created_at desc limit 1) l on true
            where x.auction_id = p_id and x.state = 'in' order by l.created_at nulls last, x.vendor_id loop
    cur := coalesce(f.currency, a.currency); r := case when cur = a.currency then 1 else case when cur = 'TRY' then 1 else (select rate_try from v_fx_now where currency = cur) end / base end;
    if r is null then
      update rfq_auction_firms set state = 'out', out_note = 'no_rate' where auction_id = p_id and vendor_id = f.vendor_id; perform rfq_auction_note(p_id, 'out', jsonb_build_object('why', 'no_rate', 'currency', cur), f.vendor_id); continue;
    end if;
    update rfq_auction_firms set currency = cur, rate = r where auction_id = p_id and vendor_id = f.vendor_id;
    -- several criteria: the terms of the quote count from the first price on
    tm := case when a.kind = 'criteria' then rfq_terms_first(a, f.vendor_id) end; tf := case when tm is null then 1 else rfq_terms_factor(a.criteria, tm) end;
    for i in select id from rfq_auction_items where auction_id = p_id order by no loop
      select * into q from rfq_start_price(i.id, f.vendor_id);
      -- rate auction: an RFQ price above the list price is no discount, so such a firm starts without a price. A sale: the same for a price below the least one
      if q.amount > 0 and (a.kind <> 'rate' or q.amount * r <= (select z.start_price from rfq_auction_items z where z.id = i.id)) and (a.kind <> 'sale' or q.amount * r * f.weight >= coalesce((select z.start_price from rfq_auction_items z where z.id = i.id), 0)) then
        insert into rfq_bids(org_id, auction_id, item_id, vendor_id, stage, amount, score, units, made_by, at, terms) values (a.org_id, p_id, i.id, f.vendor_id, 0, q.amount, round(q.amount * r * f.weight * tf, 4), case when a.kind = 'rate' then rfq_units(i.id, f.vendor_id, q.amount) else q.units end, 'start', a.starts_at, tm);
      end if;
    end loop;
  end loop;
  -- Elimination: the firms with the lowest first prices for everything go on. A firm without a first price cannot be compared and is out.
  if a.kind = 'knockout' then
    for f in select ko.vendor_id from (
                select x.vendor_id, t.n = c.n as whole, row_number() over (order by (t.n = c.n) desc, t.total, x.vendor_id) as rn
                  from rfq_auction_firms x cross join (select count(*) as n from rfq_auction_items where auction_id = p_id) c
                  cross join lateral (select sum(b.score) as total, count(*) as n from rfq_bids b where b.auction_id = p_id and b.vendor_id = x.vendor_id and b.made_by = 'start') t
                 where x.auction_id = p_id and x.state = 'in') ko where not ko.whole or ko.rn > coalesce(a.keep, 3) loop
      update rfq_auction_firms set state = 'out', out_note = 'knockout' where auction_id = p_id and vendor_id = f.vendor_id;
      perform rfq_auction_note(p_id, 'out', jsonb_build_object('why', 'knockout'), f.vendor_id, null, a.starts_at);
    end loop;
  end if;
  update rfq_auctions set status = 'live' where id = p_id;
  if rfq_auction_engine(a.kind) = 'turns' then update rfq_auctions x set ends_at = x.starts_at + x.rounds * x.interval_s * (select count(*) from rfq_auction_firms z where z.auction_id = p_id and z.state = 'in') * interval '1 second' where x.id = p_id; end if;
  perform rfq_auction_note(p_id, 'started', '{}', null, null, a.starts_at);
end $$;

-- Who supplies how much at the end.
--   Yankee      every firm gets what it took, at the average of the prices it took it at.
--   Brazilian   the price of the last round that covered the need. First comes what the firms still offered in the round after it, then the rest in the order of time. If even the first round did not cover the need, what was offered is taken.
create or replace function public.rfq_auction_share_out(a public.rfq_auctions) returns void language plpgsql security definer set search_path = public as $$
declare i rfq_auction_items; c record; need numeric; base int; x record; part numeric; fac numeric; p numeric;
begin
  for i in select * from rfq_auction_items where auction_id = a.id order by no loop
    if a.kind = 'yankee' then
      insert into rfq_auction_shares(item_id, vendor_id, auction_id, org_id, qty, price, unit_price)
        select i.id, b.vendor_id, a.id, a.org_id, sum(b.qty), round(sum(b.qty * b.score) / sum(b.qty), 4), round(sum(b.qty * round(b.score / (f.rate * f.weight), 4)) / sum(b.qty), 4)
          from rfq_bids b join rfq_auction_firms f on f.auction_id = a.id and f.vendor_id = b.vendor_id and f.state = 'in' where b.item_id = i.id and b.qty is not null group by b.vendor_id;
    else
      select * into c from rfq_auction_clock(a) z where z.item_id = i.id; need := rfq_qty_need(i.id);
      base := case when c.k = 1 or rfq_qty_taken(a, i, c.k) >= need then c.k else c.k - 1 end; p := i.start_price - (base - 1) * i.step;
      for x in select s.vendor_id, s.qty from (
                 select q.vendor_id, q.qty, 1 as part, q.at, q.id from rfq_qty_bids(i.id, c.k) q
                 union all select q.vendor_id, q.qty - coalesce(n.qty, 0), 2, q.at, q.id from rfq_qty_bids(i.id, base) q left join rfq_qty_bids(i.id, c.k) n on n.vendor_id = q.vendor_id where base < c.k) s
                where s.qty > 0 order by s.part, s.at, s.id loop
        part := least(x.qty, need); if part <= 0 then exit; end if;
        select f.rate * f.weight into fac from rfq_auction_firms f where f.auction_id = a.id and f.vendor_id = x.vendor_id;
        insert into rfq_auction_shares(item_id, vendor_id, auction_id, org_id, qty, price, unit_price) values (i.id, x.vendor_id, a.id, a.org_id, part, p, round(p / fac, 4))
          on conflict (item_id, vendor_id) do update set qty = rfq_auction_shares.qty + excluded.qty;
        need := need - part;
      end loop;
    end if;
    update rfq_auction_items set winner_id = s.vendor_id, win_score = s.price, closed_at = coalesce(closed_at, now()) from (select z.vendor_id, z.price from rfq_auction_shares z where z.item_id = i.id order by z.qty desc, z.price, z.vendor_id limit 1) s where id = i.id;
  end loop;
end $$;
-- A quantity at the price of the clock. Yankee: p_saw is the unit price on the screen, a take is final. Brazilian: p_saw is the round; until the round ends the quantity can be corrected.
create or replace function public.rfq_bid_qty(a public.rfq_auctions, i public.rfq_auction_items, f public.rfq_auction_firms, p_qty numeric, p_saw numeric, p_by text, p_note text) returns jsonb language plpgsql security definer set search_path = public as $$
declare c record; need numeric := rfq_qty_need(i.id); q numeric := round(p_qty, 4); fac numeric := f.rate * f.weight; kk int; price numeric; room numeric; n bigint; line uuid := (select al.rfq_line_id from rfq_auction_lines al where al.item_id = i.id limit 1);
begin
  select * into c from rfq_auction_clock(a) z where z.item_id = i.id; kk := c.k; price := c.price;
  if c.over then return jsonb_build_object('state', 'no', 'why', 'over'); end if;
  if coalesce(q, 0) <= 0 then return jsonb_build_object('state', 'no', 'why', 'qty'); end if;
  if a.kind = 'yankee' then
    if p_saw is not null and p_saw <> round(price / fac, 4) then
      if kk > 0 and p_saw = round((price - i.step) / fac, 4) and rfq_auction_run(a) - kk * a.interval_s <= 5 then kk := kk - 1; price := price - i.step;
      else return jsonb_build_object('state', 'no', 'why', 'price', 'price', round(price / fac, 4)); end if;
    end if;
    room := need - rfq_qty_taken(a, i, 0);
    if q > room then return jsonb_build_object('state', 'no', 'why', 'much', 'max', trim_scale(room)); end if;
  else
    if p_saw is not null and p_saw <> kk then return jsonb_build_object('state', 'no', 'why', 'round', 'round', kk, 'price', round(price / fac, 4)); end if;
    if kk > 1 then
      select z.qty into room from rfq_qty_bids(i.id, kk - 1) z where z.vendor_id = f.vendor_id;
      if room is null then return jsonb_build_object('state', 'no', 'why', 'left'); end if;
    else room := need; end if;
    if q > room then return jsonb_build_object('state', 'no', 'why', case when kk > 1 then 'more' else 'much' end, 'max', trim_scale(room)); end if;
  end if;
  insert into rfq_bids(org_id, auction_id, item_id, vendor_id, stage, amount, score, units, made_by, user_id, note, qty)
    values (a.org_id, a.id, i.id, f.vendor_id, kk, greatest(round(q * round(price / fac, 4), 2), 0.01), price, jsonb_build_object(line, round(price / fac, 4)), p_by, auth.uid(), p_note, q) returning id into n;
  if a.kind = 'yankee' and q = room then
    update rfq_auction_items set closed_at = now() where id = i.id; perform rfq_auction_note(a.id, 'filled', '{}', null, i.id);
    if not exists (select 1 from rfq_auction_clock(a) z where not z.over) then perform rfq_auction_settle(a.id); end if;
  end if;
  return jsonb_build_object('state', 'ok', 'id', n, 'amount', round(price / fac, 4), 'qty', trim_scale(q));
end $$;
-- What a firm sees of an item with quantities. Unit prices in its own currency.
--   need, left   quantity of the item, and what is still free (Yankee)        mine   what it has taken so far (Yankee) or offers now (Brazilian)
--   cap          the most it may write in this round                          share  what it got in the end
create or replace function public.rfq_qty_view(a public.rfq_auctions, i public.rfq_auction_items, f public.rfq_auction_firms, run boolean, lv int) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c record; need numeric := rfq_qty_need(i.id); fac numeric := f.rate * f.weight; o jsonb; prev numeric; given numeric; sh record;
begin
  o := jsonb_build_object('need', trim_scale(need), 'unit', (select l.unit from rfq_auction_lines al join rfq_lines l on l.id = al.rfq_line_id where al.item_id = i.id limit 1));
  if not run then return jsonb_strip_nulls(o); end if;
  select * into c from rfq_auction_clock(a) z where z.item_id = i.id;
  o := o || jsonb_build_object('step', c.k, 'price', round(c.price / fac, 4), 'next_in', c.next_in, 'over', c.over);
  if a.kind = 'yankee' then
    select sum(b.qty) into given from rfq_bids b where b.item_id = i.id and b.vendor_id = f.vendor_id and b.qty is not null;
    o := o || jsonb_build_object('left', trim_scale(need - rfq_qty_taken(a, i, 0)), 'last_step', c.k >= rfq_auction_steps('yankee', i), 'mine', trim_scale(given));
  else
    select z.qty into given from rfq_qty_bids(i.id, c.k) z where z.vendor_id = f.vendor_id;
    if c.k > 1 then select z.qty into prev from rfq_qty_bids(i.id, c.k - 1) z where z.vendor_id = f.vendor_id; else prev := need; end if;
    o := o || jsonb_build_object('mine', trim_scale(given), 'cap', trim_scale(prev), 'still_in', prev is not null, 'confirmed', given is not null, 'inside', case when lv >= 3 then c.inside end);
  end if;
  if a.status = 'ended' then
    select z.qty, z.unit_price into sh from rfq_auction_shares z where z.item_id = i.id and z.vendor_id = f.vendor_id;
    o := o || jsonb_build_object('won', sh.qty is not null, 'share', case when sh.qty is not null then jsonb_build_object('qty', trim_scale(sh.qty), 'unit_price', sh.unit_price) end);
  end if;
  return jsonb_strip_nulls(o);
end $$;

-- Package bids: the cheapest way to cover all items, each with one single price or as part of one package. At most 12 items, so every combination is looked at once.
-- The price of a winning package is spread over its items like the single prices of that firm.
create or replace function public.rfq_package_solve(p_auction uuid) returns table(item_id uuid, vendor_id uuid, score numeric, pay numeric, package bigint) language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare ids uuid[]; n int; om int[] := '{}'; oc numeric[] := '{}'; ov uuid[] := '{}'; op bigint[] := '{}'; cost numeric[]; pick int[]; x record; m int; b int; j int; v numeric; full_ int; fac numeric; total numeric; rest numeric; last_ uuid;
begin
  select array_agg(i.id order by i.no) into ids from rfq_auction_items i where i.auction_id = p_auction and exists (select 1 from rfq_standing(p_auction) s where s.item_id = i.id);
  n := coalesce(cardinality(ids), 0); if n = 0 or n > 12 then return; end if;
  for x in select s.item_id as it, s.vendor_id as ven, s.score as sc from rfq_standing(p_auction) s where s.place = 1 order by array_position(ids, s.item_id) loop
    om := om || (1 << (array_position(ids, x.it) - 1)); oc := oc || x.sc; ov := ov || x.ven; op := op || null::bigint;
  end loop;
  for x in select p.id, p.vendor_id as ven, p.score as sc, p.items from rfq_package_bids p join rfq_auction_firms f on f.auction_id = p_auction and f.vendor_id = p.vendor_id and f.state = 'in'
            where p.auction_id = p_auction and p.removed_at is null and not exists (select 1 from unnest(p.items) z where not exists (select 1 from rfq_standing(p_auction) s where s.item_id = z and s.vendor_id = p.vendor_id)) order by p.at, p.id loop
    om := om || (select sum(1 << (array_position(ids, z) - 1))::int from unnest(x.items) z); oc := oc || x.sc; ov := ov || x.ven; op := op || x.id;
  end loop;
  full_ := (1 << n) - 1; cost := array_fill(null::numeric, array[full_ + 1]); pick := array_fill(null::int, array[full_ + 1]); cost[1] := 0;
  -- cost[m + 1]: the cheapest way to cover exactly the items of m. Each step adds what covers the first open item.
  for m in 0 .. full_ - 1 loop
    if cost[m + 1] is null then continue; end if;
    b := 1; while (m & b) <> 0 loop b := b << 1; end loop;
    for j in 1 .. cardinality(om) loop
      if (om[j] & b) <> 0 and (om[j] & m) = 0 then
        v := cost[m + 1] + oc[j];
        if cost[(m | om[j]) + 1] is null or v < cost[(m | om[j]) + 1] then cost[(m | om[j]) + 1] := v; pick[(m | om[j]) + 1] := j; end if;
      end if;
    end loop;
  end loop;
  m := full_;
  while m > 0 loop
    j := pick[m + 1]; vendor_id := ov[j]; package := op[j];
    if op[j] is null then item_id := ids[(select g from generate_series(1, n) g where (1 << (g - 1)) = om[j])]; score := oc[j]; pay := null; return next;
    else
      select f.rate * f.weight into fac from rfq_auction_firms f where f.auction_id = p_auction and f.vendor_id = ov[j];
      select p.amount into rest from rfq_package_bids p where p.id = op[j]; total := rest;
      select s.item_id into last_ from rfq_standing(p_auction) s where s.vendor_id = ov[j] and (om[j] & (1 << (array_position(ids, s.item_id) - 1))) <> 0 order by s.amount desc, s.item_id limit 1;   -- the largest takes what rounding leaves
      for x in select s.item_id as it, round(total * s.amount / sum(s.amount) over (), 2) as part, s.item_id = last_ as big from rfq_standing(p_auction) s where s.vendor_id = ov[j] and (om[j] & (1 << (array_position(ids, s.item_id) - 1))) <> 0 order by 3, 1 loop
        item_id := x.it; pay := case when x.big then rest else greatest(x.part, 0.01) end; rest := rest - pay; score := round(pay * fac, 4); return next;
      end loop;
    end if;
    m := m & ~om[j];
  end loop;
end $$;
create or replace function public.rfq_package_list(p_auction uuid, p_vendor uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('items', to_jsonb(p.items), 'amount', p.amount, 'at', p.at, 'won', p.won) order by p.at, p.id), '[]') from rfq_package_bids p where p.auction_id = p_auction and p.vendor_id = p_vendor and p.removed_at is null
$$;
-- A package price of the calling firm; without an amount the package is taken out. Possible until the round is over.
create or replace function public.sp_package(p_auction uuid, p_items uuid[], p_amount numeric, p_sure boolean default false) returns jsonb language plpgsql security definer set search_path = public as $$
declare v uuid := sp_bidder(p_auction); a rfq_auctions; f rfq_auction_firms; own numeric; n int; s uuid[]; amt numeric := round(p_amount, 2);
begin
  a := rfq_auction_lock(p_auction);
  if a.kind <> 'package' then raise exception 'This auction has no package prices'; end if;
  if a.status = 'scheduled' and now() >= a.starts_at then perform rfq_auction_wake(a.id); select * into a from rfq_auctions where id = a.id; end if;
  select * into f from rfq_auction_firms where auction_id = a.id and vendor_id = v;
  if f.state = 'out' then return jsonb_build_object('state', 'no', 'why', 'out'); end if;
  if rfq_auction_phase(a) <> 'live' then return jsonb_build_object('state', 'no', 'why', rfq_auction_phase(a)); end if;
  if f.accepted_at is null then return jsonb_build_object('state', 'no', 'why', 'accept'); end if;
  select array_agg(distinct x order by x) into s from unnest(p_items) x;
  if amt is null then update rfq_package_bids set removed_at = now() where auction_id = a.id and vendor_id = v and items = s and removed_at is null; return jsonb_build_object('state', 'ok'); end if;
  if coalesce(cardinality(s), 0) < 2 then return jsonb_build_object('state', 'no', 'why', 'few'); end if;
  if amt <= 0 or amt >= 1e15 then return jsonb_build_object('state', 'no', 'why', 'empty'); end if;
  select sum(x.amount), count(*) into own, n from rfq_standing(a.id) x where x.vendor_id = v and x.item_id = any(s);
  if n < cardinality(s) then return jsonb_build_object('state', 'no', 'why', 'single'); end if;
  if amt >= own then return jsonb_build_object('state', 'no', 'why', 'package', 'max', own - 0.01); end if;
  if amt < own * (1 - a.big_drop / 100) and not coalesce(p_sure, false) then return jsonb_build_object('state', 'ask', 'from', own, 'to', amt, 'pct', round(100 * (1 - amt / own), 1)); end if;
  if (select count(*) from rfq_package_bids where auction_id = a.id and vendor_id = v and removed_at is null and items <> s) >= 20 then return jsonb_build_object('state', 'no', 'why', 'many'); end if;
  update rfq_package_bids set removed_at = now() where auction_id = a.id and vendor_id = v and items = s and removed_at is null;
  insert into rfq_package_bids(auction_id, vendor_id, org_id, items, amount, score, user_id) values (a.id, v, a.org_id, s, amt, round(amt * f.rate * f.weight, 4), auth.uid());
  return jsonb_build_object('state', 'ok', 'amount', amt);
end $$;

create or replace function public.rfq_auction_settle(p_id uuid, p_note text default null) returns void language plpgsql security definer set search_path = public as $$
declare a rfq_auctions; eng text; nx int; may text := current_setting('ime.may', true); n int; fin timestamptz;
begin
  select * into a from rfq_auctions where id = p_id; eng := rfq_auction_engine(a.kind);
  if eng in ('yankee', 'brazil') then perform rfq_auction_share_out(a); fin := now();
  elsif a.kind = 'package' then
    with s as materialized (select * from rfq_package_solve(p_id)), w as (update rfq_auction_items i set winner_id = s.vendor_id, win_score = s.score, pay = s.pay, closed_at = now() from s where i.auction_id = p_id and i.id = s.item_id)
    update rfq_package_bids b set won = true where b.auction_id = p_id and b.id in (select s.package from s);
    fin := case when p_note is null and rfq_auction_end(a) < now() then rfq_auction_end(a) else now() end;
  elsif eng in ('english', 'sealed', 'turns') then
    update rfq_auction_items i set winner_id = s.vendor_id, win_bid = s.bid_id, win_score = s.score, closed_at = now() from rfq_standing(p_id) s where i.auction_id = p_id and s.item_id = i.id and s.place = 1;
    fin := case when p_note is null and rfq_auction_end(a) < now() then rfq_auction_end(a) else now() end;
    -- Vickrey: the winner is paid the second lowest price. With one firm only there is no second price, and it is paid its own.
    if a.kind = 'vickrey' then
      update rfq_auction_items i set pay = round(coalesce(s2.score, i.win_score) / (f.rate * f.weight), 2)
        from rfq_auction_firms f, rfq_auction_items j left join rfq_standing(p_id) s2 on s2.item_id = j.id and s2.place = 2
       where i.auction_id = p_id and i.winner_id is not null and f.auction_id = p_id and f.vendor_id = i.winner_id and j.id = i.id;
    end if;
  else
    update rfq_auction_items i set winner_id = c.winner, win_bid = c.bid, win_score = c.won_price, closed_at = now() from rfq_auction_clock(a) c where i.auction_id = p_id and c.item_id = i.id and i.closed_at is null and c.winner is not null;
    -- A second stage nobody accepted: the best price of the first stage stands.
    if a.parent_id is not null then
      update rfq_auction_items i set winner_id = o.winner_id, win_score = o.win_score from rfq_auction_items o where o.auction_id = a.parent_id and o.no = i.no and i.auction_id = p_id and i.winner_id is null and o.winner_id is not null;
    end if;
    fin := now();
  end if;
  update rfq_auction_items set closed_at = now() where auction_id = p_id and closed_at is null;
  select greatest(coalesce((select max(round_no) from rfq_rounds where rfq_id = a.rfq_id), 0), coalesce((select max(round) from rfq_quotes where rfq_id = a.rfq_id), 0)) + 1 into nx;
  perform set_config('ime.auction', 'yes', true), set_config('ime.may', 'procurement.rfq.change', true);
  insert into rfq_rounds(rfq_id, round_no, org_id, reason_code, note, opened_by) values (a.rfq_id, nx, a.org_id, 'auction', a.number, a.manager);
  insert into rfq_quotes(rfq_id, rfq_line_id, vendor_id, org_id, round, unit_price, currency, lead_days, compliant, remarks, carried_from_round)
    select a.rfq_id, l.id, s.vendor_id, a.org_id, nx, coalesce(sh.unit_price, (coalesce(pu.units, s.units)->>l.id::text)::numeric), f.currency, coalesce((bt.terms->>'lead')::int, o.lead_days), coalesce(o.compliant, true), o.remarks, case when s.made_by = 'start' and sh.vendor_id is null then o.round end
      from rfq_standing(p_id, case when eng in ('yankee', 'brazil') then 0 end) s join rfq_auction_firms f on f.auction_id = p_id and f.vendor_id = s.vendor_id join rfq_auction_lines al on al.item_id = s.item_id join rfq_lines l on l.id = al.rfq_line_id
      join rfq_vendors rv on rv.rfq_id = a.rfq_id and rv.vendor_id = s.vendor_id and rv.tech_result is distinct from 'rejected'
      left join rfq_auction_shares sh on sh.item_id = s.item_id and sh.vendor_id = s.vendor_id left join rfq_bids bt on bt.id = s.bid_id
      left join lateral (select rfq_units(i.id, i.winner_id, i.pay) as units from rfq_auction_items i where i.id = s.item_id and i.winner_id = s.vendor_id and i.pay is not null and i.pay <> s.amount) pu on true
      left join lateral (select x.lead_days, x.compliant, x.remarks, x.round from rfq_quotes x where x.rfq_line_id = l.id and x.vendor_id = s.vendor_id and x.round < nx order by x.round desc limit 1) o on true
     where s.units ? l.id::text;
  get diagnostics n = row_count;
  -- A firm that promised a quantity without having a price in the RFQ.
  insert into rfq_quotes(rfq_id, rfq_line_id, vendor_id, org_id, round, unit_price, currency, compliant)
    select a.rfq_id, al.rfq_line_id, sh.vendor_id, a.org_id, nx, sh.unit_price, f.currency, true from rfq_auction_shares sh join rfq_auction_lines al on al.item_id = sh.item_id join rfq_auction_firms f on f.auction_id = p_id and f.vendor_id = sh.vendor_id
     where sh.auction_id = p_id and not exists (select 1 from rfq_quotes q where q.rfq_line_id = al.rfq_line_id and q.vendor_id = sh.vendor_id and q.round = nx);
  -- Several criteria: the terms the firm bid with are its terms in the RFQ from now on.
  if a.kind = 'criteria' then
    update rfq_vendors v set lead_days = coalesce((b.terms->>'lead')::int, v.lead_days), payment_terms = coalesce((b.terms->>'pay') || ' gün', v.payment_terms)
      from rfq_standing(p_id) s join rfq_bids b on b.id = s.bid_id where v.rfq_id = a.rfq_id and v.vendor_id = s.vendor_id and b.made_by <> 'start';
  end if;
  update rfq_vendors v set status = 'quoted', currency = f.currency from rfq_auction_firms f where f.auction_id = p_id and v.rfq_id = a.rfq_id and v.vendor_id = f.vendor_id and exists (select 1 from rfq_quotes q where q.rfq_id = a.rfq_id and q.vendor_id = f.vendor_id and q.round = nx);
  perform set_config('ime.auction', '', true), set_config('ime.may', coalesce(may, ''), true);
  update rfq_auctions set status = 'ended', ended_at = fin, end_note = p_note, paused_at = null, result_round = nx where id = p_id;
  perform rfq_auction_note(p_id, 'ended', jsonb_build_object('note', p_note, 'prices', n), null, null, fin);
  perform core_tell(a.org_id, u, 'rfq_auction', format('The auction %s is over', a.number), (select title from rfq where id = a.rfq_id), '/app/rfq/' || a.rfq_id || '?sekme=ihale', 'rfq-auction-end:' || a.id || ':' || u)
     from (select distinct x as u from unnest(array[a.manager, a.created_by, a.approved_by]) x where x is not null) t;
end $$;

-- ───────────── Bidding ─────────────

drop function public.rfq_bid_put(uuid, uuid, numeric, jsonb, boolean, numeric, text, text);
drop function public.sp_bid(uuid, numeric, jsonb, boolean, numeric);
drop function public.rfq_bid_for(uuid, uuid, numeric, jsonb, text, boolean, numeric);

-- p_terms: several criteria {pay, lead, warranty}; without it the last ones stand. p_qty: the quantity for the price of the clock.

create or replace function public.rfq_bid_put(p_item uuid, p_vendor uuid, p_amount numeric, p_units jsonb, p_sure boolean, p_saw numeric, p_by text, p_note text default null, p_terms jsonb default null, p_qty numeric default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare a rfq_auctions; i rfq_auction_items; f rfq_auction_firms; eng text; ph text; c record; t record; amt numeric; u jsonb; fac numeric; price numeric; kk int; own numeric; n bigint; later boolean := false; x record; tm jsonb; tf numeric := 1; low numeric;
begin
  select auction_id into a.id from rfq_auction_items where id = p_item;
  a := rfq_auction_lock(a.id);
  if a.id is null then raise exception 'The auction was not found' using errcode = 'P0002'; end if;
  if a.status = 'scheduled' and now() >= a.starts_at then perform rfq_auction_wake(a.id); select * into a from rfq_auctions where id = a.id; end if;
  select * into i from rfq_auction_items where id = p_item;
  select * into f from rfq_auction_firms where auction_id = a.id and vendor_id = p_vendor;
  eng := rfq_auction_engine(a.kind); ph := rfq_auction_phase(a); fac := f.rate * f.weight;
  if f.vendor_id is null or f.state = 'out' then return jsonb_build_object('state', 'no', 'why', 'out'); end if;
  if ph <> 'live' then return jsonb_build_object('state', 'no', 'why', ph); end if;
  if p_by = 'firm' and f.accepted_at is null then return jsonb_build_object('state', 'no', 'why', 'accept'); end if;
  if eng = 'turns' then
    select z.round into kk from rfq_auction_turn(a) z where z.vendor_id = p_vendor;
    if kk is null then return jsonb_build_object('state', 'no', 'why', 'turn'); end if;
  end if;

  if eng in ('english', 'sealed', 'turns') then
    if p_units is not null and a.kind <> 'rate' then
      amt := 0; u := '{}';
      for x in select l.id, l.qty, l.item_no, (p_units->>l.id::text)::numeric as p from rfq_auction_lines al join rfq_lines l on l.id = al.rfq_line_id where al.item_id = p_item order by l.item_no loop
        if x.p is null or x.p < 0 or x.p >= 1e12 then return jsonb_build_object('state', 'no', 'why', 'line', 'line', x.id, 'no', trim_scale(x.item_no)); end if;
        amt := amt + round(x.p, 4) * x.qty; u := u || jsonb_build_object(x.id, round(x.p, 4));
      end loop;
      amt := round(amt, 2);
    else amt := round(p_amount, 2); if amt > 0 and amt < 1e15 then u := rfq_units(p_item, p_vendor, amt); end if; end if;
    if u is null or coalesce(amt, 0) <= 0 then return jsonb_build_object('state', 'no', 'why', 'empty'); end if;
    select * into t from rfq_next_top(a, i, f);
    if a.kind = 'criteria' then
      tm := rfq_terms_clean(a, coalesce(p_terms, (select b.terms from rfq_standing(a.id) s join rfq_bids b on b.id = s.bid_id where s.item_id = p_item and s.vendor_id = p_vendor), rfq_terms_first(a, p_vendor)));
      if tm is null then return jsonb_build_object('state', 'no', 'why', 'terms'); end if;
      tf := rfq_terms_factor(a.criteria, tm); t.top := trunc(t.top / tf, 2);
    end if;
    -- A sale goes up: the price must reach the limit, and a large jump is asked about.
    if a.kind = 'sale' then
      if amt < t.top then return jsonb_strip_nulls(jsonb_build_object('state', 'no', 'why', case when t.lead then 'lead_up' else 'low' end, 'max', case when not t.lead or a.level >= 5 then t.top end)); end if;
      select s.amount into own from rfq_standing(a.id) s where s.item_id = p_item and s.place = 1;
      if own is not null and amt * fac > (select s.score from rfq_standing(a.id) s where s.item_id = p_item and s.place = 1) * (1 + a.big_drop / 100) and not coalesce(p_sure, false) then return jsonb_build_object('state', 'ask', 'from', t.top, 'to', amt, 'pct', round(100 * (amt / t.top - 1), 1)); end if;
      insert into rfq_bids(org_id, auction_id, item_id, vendor_id, stage, amount, score, units, made_by, user_id, note) values (a.org_id, a.id, p_item, p_vendor, 1, amt, round(amt * fac, 4), u, p_by, auth.uid(), p_note) returning id into n;
      perform rfq_auction_after(a.id, p_item);
      return jsonb_build_object('state', 'ok', 'id', n, 'amount', amt);
    end if;
    if amt > t.top then return jsonb_strip_nulls(jsonb_build_object('state', 'no', 'why', case when t.lead then 'lead' else 'high' end, 'max', case when not t.lead or a.level >= 5 then t.top end)); end if;
    select s.amount into own from rfq_standing(a.id, case when eng = 'sealed' then a.round - 1 end) s where s.item_id = p_item and s.vendor_id = p_vendor;
    if own is not null and amt < own * (1 - a.big_drop / 100) and not coalesce(p_sure, false) then return jsonb_build_object('state', 'ask', 'from', own, 'to', amt, 'pct', round(100 * (1 - amt / own), 1)); end if;
    insert into rfq_bids(org_id, auction_id, item_id, vendor_id, stage, amount, score, units, made_by, user_id, note, terms) values (a.org_id, a.id, p_item, p_vendor, case eng when 'sealed' then a.round when 'turns' then kk else 1 end, amt, round(amt * fac * tf, 4), u, p_by, auth.uid(), p_note, tm) returning id into n;
    if eng = 'english' then perform rfq_auction_after(a.id, p_item); end if;
  elsif eng in ('yankee', 'brazil') then return rfq_bid_qty(a, i, f, p_qty, p_saw, p_by, p_note);
  elsif eng = 'dutch' then
    select * into c from rfq_auction_clock(a) z where z.item_id = p_item;
    if c.over then return jsonb_build_object('state', 'no', 'why', 'over'); end if;
    kk := c.k; price := c.price;
    -- The price the person saw counts if it changed while the "yes" was on its way.
    if p_saw is not null and p_saw <> round(price / fac, 2) then
      if kk > 0 and p_saw = round((price - i.step) / fac, 2) and rfq_auction_run(a) - kk * a.interval_s <= 5 then kk := kk - 1; price := price - i.step;
      else return jsonb_build_object('state', 'no', 'why', 'price', 'price', round(price / fac, 2)); end if;
    end if;
    amt := round(price / fac, 2);
    insert into rfq_bids(org_id, auction_id, item_id, vendor_id, stage, amount, score, units, made_by, user_id, note) values (a.org_id, a.id, p_item, p_vendor, kk, amt, price, rfq_units(p_item, p_vendor, amt), p_by, auth.uid(), p_note) returning id into n;
    update rfq_auction_items set winner_id = p_vendor, win_bid = n, win_score = price, closed_at = now() where id = p_item;
    perform rfq_auction_note(a.id, 'won', '{}', p_vendor, p_item);
    if not exists (select 1 from rfq_auction_clock(a) z where not z.over) then perform rfq_auction_settle(a.id); end if;
  else
    select * into c from rfq_auction_clock(a) z where z.item_id = p_item;
    if c.over then return jsonb_build_object('state', 'no', 'why', 'over'); end if;
    if p_saw is not null and p_saw <> c.k then return jsonb_build_object('state', 'no', 'why', 'round', 'round', c.k, 'price', round(c.price / fac, 2)); end if;
    select coalesce(max(stage), 0) into kk from rfq_bids where auction_id = a.id and item_id = p_item and vendor_id = p_vendor and stage >= 1;
    if kk = c.k then return jsonb_build_object('state', 'ok', 'again', true); end if;
    if kk <> c.k - 1 then return jsonb_build_object('state', 'no', 'why', 'left'); end if;
    amt := round(c.price / fac, 2);
    insert into rfq_bids(org_id, auction_id, item_id, vendor_id, stage, amount, score, units, made_by, user_id, note) values (a.org_id, a.id, p_item, p_vendor, c.k, amt, c.price, rfq_units(p_item, p_vendor, amt), p_by, auth.uid(), p_note) returning id into n;
  end if;
  return jsonb_build_object('state', 'ok', 'id', n, 'amount', amt);
end $$;

create or replace function public.sp_bid(p_item uuid, p_amount numeric default null, p_units jsonb default null, p_sure boolean default false, p_saw numeric default null, p_terms jsonb default null, p_qty numeric default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare v uuid := sp_bidder((select auction_id from rfq_auction_items where id = p_item));
begin return rfq_bid_put(p_item, v, p_amount, p_units, p_sure, p_saw, 'firm', null, p_terms, p_qty) - 'id'; end $$;

create or replace function public.rfq_bid_for(p_item uuid, p_vendor uuid, p_amount numeric, p_units jsonb, p_note text, p_sure boolean default false, p_saw numeric default null, p_terms jsonb default null, p_qty numeric default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare a rfq_auctions; r rfq; o jsonb;
begin
  select x.* into a from rfq_auctions x join rfq_auction_items i on i.auction_id = x.id where i.id = p_item; r := rfq_own(a.rfq_id, 'procurement.auctions.change');
  if a.manager is distinct from auth.uid() and not has_perm(a.org_id, 'procurement.auctions.start', null, r.project_id) then raise exception 'Only the manager of this auction can do this' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'Write the reason'; end if;
  o := rfq_bid_put(p_item, p_vendor, p_amount, p_units, p_sure, p_saw, 'buyer', left(btrim(p_note), 500), p_terms, p_qty);
  if o->>'state' = 'ok' then perform rfq_auction_note(a.id, 'bid_for', jsonb_build_object('bid', o->'id', 'note', left(btrim(p_note), 500)), p_vendor, p_item); end if;
  return o;
end $$;

create or replace function public.rfq_auction_after(p_auction uuid, p_item uuid, p_time boolean default true) returns void language plpgsql security definer set search_path = public as $$
declare a rfq_auctions;
begin
  perform rfq_auction_duel(p_auction, p_item);
  select * into a from rfq_auctions where id = p_auction;
  if p_time and a.ext_s > 0 and a.ext_count < a.ext_max and a.ends_at - now() <= a.ext_window_s * interval '1 second' then
    update rfq_auctions set ends_at = ends_at + ext_s * interval '1 second', ext_count = ext_count + 1 where id = p_auction returning * into a;
    perform rfq_auction_note(p_auction, 'extended', jsonb_build_object('seconds', a.ext_s, 'no', a.ext_count));
  end if;
  if a.target_level > a.level and exists (select 1 from rfq_auction_items where auction_id = p_auction and target is not null)
     and not exists (select 1 from rfq_auction_items i left join rfq_standing(p_auction) s on s.item_id = i.id and s.place = 1 where i.auction_id = p_auction and i.target is not null and case when a.kind = 'sale' then coalesce(s.score, 0) < i.target else coalesce(s.score, 'infinity') > i.target end) then
    update rfq_auctions set level = target_level where id = p_auction;
    perform rfq_auction_note(p_auction, 'level', jsonb_build_object('from', a.level, 'to', a.target_level, 'why', 'target'));
  end if;
end $$;

-- ───────────── Preparing ─────────────

create or replace function public.rfq_auction_save(p_rfq uuid, p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare r rfq := rfq_own(p_rfq, 'procurement.auctions.change'); a rfq_auctions; n int; it jsonb; i rfq_auction_items; eng text; x record; no_ int := 0; cur text; was text; d int := case when coalesce(p->>'kind', (select z.kind from rfq_auctions z where z.rfq_id = p_rfq and z.status not in ('ended', 'cancelled') limit 1)) in ('yankee', 'brazil') then 4 else 2 end;
begin
  if r.status <> 'open' then raise exception 'An auction needs an open RFQ'; end if;
  perform core_lock('rfq-auction:' || p_rfq);
  select id into a.id from rfq_auctions where rfq_id = p_rfq and status not in ('ended', 'cancelled');
  if a.id is not null then a := rfq_auction_lock(a.id); end if;
  if a.status in ('live', 'between') or (a.status = 'scheduled' and a.starts_at <= now()) or a.parent_id is not null then raise exception 'The auction has started. Its rules cannot be changed any more.'; end if;
  if exists (select 1 from rfq_auctions where rfq_id = p_rfq and status = 'ended' and given_up_at is null and result_round is not null and exists (select 1 from rfq_auction_items z where z.auction_id = rfq_auctions.id and z.winner_id is not null)) then
    raise exception 'The last auction has decided this RFQ. A new one needs an approved give-up.';
  end if;
  if not exists (select 1 from rfq_lines where rfq_id = p_rfq) then raise exception 'Add the items first'; end if;
  cur := upper(coalesce(nullif(p->>'currency', ''), a.currency, r.currency, (select q.currency from rfq_quotes q where q.rfq_id = p_rfq and q.unit_price is not null and not rfq_is_sealed(p_rfq) group by 1 order by count(*) desc limit 1), 'TRY'));
  if cur <> 'TRY' and not exists (select 1 from v_fx_now where currency = cur) then raise exception 'There is no exchange rate for %', cur; end if;
  was := a.status;
  if a.id is null then
    select coalesce(max(no), 0) + 1 into n from rfq_auctions where rfq_id = p_rfq;
    insert into rfq_auctions(org_id, rfq_id, no, number, currency, manager) values (r.org_id, p_rfq, n, r.number || '-A' || n, cur, coalesce(r.buyer, auth.uid())) returning * into a;
  end if;
  update rfq_auctions set currency = cur, status = 'draft', asked_at = null, asked_by = null, approved_at = null, approved_by = null,
    kind = coalesce(p->>'kind', kind), scope = case coalesce(p->>'kind', kind) when 'criteria' then 'total' when 'yankee' then 'line' when 'brazil' then 'line' when 'package' then case when coalesce(p->>'scope', scope) = 'lot' then 'lot' else 'line' end else coalesce(p->>'scope', scope) end,
    criteria = case when coalesce(p->>'kind', kind) = 'criteria' then rfq_criteria_clean(coalesce(p->'criteria', criteria)) end, note = case when p ? 'note' then nullif(btrim(p->>'note'), '') else note end, manager = coalesce((p->>'manager')::uuid, manager),
    starts_at = case when p ? 'starts_at' then (nullif(p->>'starts_at', ''))::timestamptz else starts_at end, duration_s = coalesce((p->>'duration_s')::int, duration_s),
    ext_window_s = coalesce((p->>'ext_window_s')::int, ext_window_s), ext_s = coalesce((p->>'ext_s')::int, ext_s), ext_max = case when coalesce(p->>'kind', kind) = 'open_sealed' then 0 else coalesce((p->>'ext_max')::int, ext_max) end,
    step_kind = coalesce(p->>'step_kind', step_kind), step = coalesce((p->>'step')::numeric, step), big_drop = coalesce((p->>'big_drop')::numeric, big_drop),
    interval_s = coalesce((p->>'interval_s')::int, interval_s), rounds = case coalesce(p->>'kind', kind) when 'sealed_rounds' then coalesce((p->>'rounds')::int, greatest(rounds, 2)) when 'turns' then coalesce((p->>'rounds')::int, case when kind = 'turns' then rounds end, 3) else 1 end, until_none = coalesce((p->>'until_none')::boolean, until_none),
    keep = case when coalesce(p->>'kind', kind) in ('knockout', 'two_stage', 'open_sealed') then coalesce((p->>'keep')::int, keep, 3) end,
    gap_s = coalesce((p->>'gap_s')::int, gap_s), depth = case when coalesce(p->>'kind', kind) = 'two_stage' then coalesce((p->>'depth')::numeric, depth, 10) end,
    near = case when coalesce(p->>'kind', kind) = 'open_sealed' then coalesce((p->>'near')::numeric, near, 10) end, random_s = case when coalesce(p->>'kind', kind) = 'open_sealed' then coalesce((p->>'random_s')::int, random_s, 600) end,
    final_s = case when coalesce(p->>'kind', kind) = 'open_sealed' then coalesce((p->>'final_s')::int, final_s, 300) end,
    level = coalesce((p->>'level')::int, case coalesce(p->>'kind', kind) when 'english_price' then 5 when 'english_beat' then 5 when 'traffic_light' then 1 when 'sealed' then 0 when 'vickrey' then 0 when 'sealed_rounds' then 2 when 'two_envelope' then 0 when 'turns' then 6 when 'yankee' then 0 when 'brazil' then 0 when 'package' then 0 when 'sale' then 5 else 2 end),
    target_level = case when p ? 'target_level' then (nullif(p->>'target_level', ''))::int else target_level end, yellow = coalesce((p->>'yellow')::numeric, yellow), proxies = case when coalesce(p->>'kind', kind) in ('rate', 'criteria', 'sale') then false else coalesce((p->>'proxies')::boolean, proxies) end
   where id = a.id returning * into a;
  if not exists (select 1 from org_members where user_id = a.manager and org_id = a.org_id and status = 'active') then raise exception 'The auction manager must be a colleague with an active account'; end if;
  eng := rfq_auction_engine(a.kind);

  if p ? 'items' or was is null or not exists (select 1 from rfq_auction_items where auction_id = a.id) or (p->>'scope') is not null then
    delete from rfq_auction_items where auction_id = a.id;
    for it in select value from jsonb_array_elements(case
        when jsonb_array_length(coalesce(p->'items', '[]')) > 0 then p->'items'
        when a.scope = 'line' then (select jsonb_agg(jsonb_build_object('name', l.description, 'lines', jsonb_build_array(l.id)) order by l.item_no, l.id) from rfq_lines l where l.rfq_id = p_rfq)
        else jsonb_build_array(jsonb_build_object('name', r.title)) end) loop
      no_ := no_ + 1;
      insert into rfq_auction_items(org_id, auction_id, no, name, start_price, step, limit_price, target)
        values (a.org_id, a.id, no_, left(coalesce(nullif(btrim(it->>'name'), ''), r.title, r.number), 300), round((it->>'start')::numeric, d), round((it->>'step')::numeric, d), round((it->>'limit')::numeric, d), round((it->>'target')::numeric, d)) returning * into i;
      insert into rfq_auction_lines(auction_id, rfq_line_id, item_id, org_id)
        select a.id, l.id, i.id, a.org_id from rfq_lines l where l.rfq_id = p_rfq and (a.scope = 'total' or l.id::text in (select jsonb_array_elements_text(it->'lines')));
      if not found then raise exception 'Choose the items of %', i.name; end if;
      if a.kind = 'rate' then
        update rfq_auction_lines al set list_price = (it->'list'->>al.rfq_line_id::text)::numeric where al.item_id = i.id;
        update rfq_auction_items set start_price = (select round(sum(al.list_price * l.qty), 2) from rfq_auction_lines al join rfq_lines l on l.id = al.rfq_line_id where al.item_id = i.id) where id = i.id;
      end if;
      if a.scope = 'total' then exit; end if;
    end loop;
  end if;
  for i in select * from rfq_auction_items where auction_id = a.id order by no loop
    if a.kind = 'rate' and (i.start_price is null or exists (select 1 from rfq_auction_lines al where al.item_id = i.id and al.list_price is null)) then raise exception 'Enter the list price of every item'; end if;
    if eng in ('dutch', 'japanese', 'yankee', 'brazil') then
      if i.start_price is null or i.step is null then raise exception 'Enter the first price and the step of %', i.name; end if;
      if eng in ('dutch', 'yankee') and coalesce(i.limit_price, 0) < i.start_price then raise exception 'The highest price of % must be above the first price', i.name; end if;
      if eng in ('japanese', 'brazil') and i.limit_price > i.start_price then raise exception 'The lowest price of % must be below the first price', i.name; end if;
      if rfq_auction_steps(eng, i) > 2000 then raise exception 'The step of % is too small', i.name; end if;
    end if;
  end loop;

  if a.kind = 'package' and (select count(*) from rfq_auction_items where auction_id = a.id) not between 2 and 12 then raise exception 'Package bids need 2 to 12 items or lots'; end if;

  if p ? 'firms' or not exists (select 1 from rfq_auction_firms where auction_id = a.id) then
    delete from rfq_auction_firms where auction_id = a.id;
    insert into rfq_auction_firms(auction_id, vendor_id, org_id, weight)
      select a.id, v.vendor_id, a.org_id, coalesce(z.weight, 1) from rfq_vendors v left join jsonb_to_recordset(coalesce(p->'firms', '[]')) as z(vendor uuid, weight numeric) on z.vendor = v.vendor_id
       where v.rfq_id = p_rfq and case when p ? 'firms' then z.vendor is not null else v.status = 'quoted' or (v.status = 'invited' and not exists (select 1 from rfq_vendors q where q.rfq_id = p_rfq and q.status = 'quoted')) end
         and v.status <> 'declined' and v.tech_result is distinct from 'rejected';
  else update rfq_auction_firms set accepted_at = null, accepted_by = null where auction_id = a.id; end if;
  for x in select v.name from rfq_auction_firms f join vendors v on v.id = f.vendor_id join rfq_vendors rv on rv.rfq_id = p_rfq and rv.vendor_id = f.vendor_id
            where f.auction_id = a.id and r.tbe_required and a.kind <> 'two_envelope' and coalesce(rv.tech_result, 'pending') not in ('accepted', 'conditional') loop
    raise exception '% has not passed the technical evaluation yet', x.name;
  end loop;
  perform rfq_auction_note(a.id, case when was is null then 'created' else 'changed' end);
  return a.id;
end $$;

create or replace function public.rfq_auction_schedule(p_id uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare a rfq_auctions; eng text; longest numeric;
begin
  select * into a from rfq_auctions where id = p_id; eng := rfq_auction_engine(a.kind);
  if a.starts_at is null then raise exception 'Enter when the auction starts'; end if;
  if a.starts_at < now() - interval '1 minute' then raise exception 'The start of the auction is in the past'; end if;
  if rfq_is_sealed(a.rfq_id) and rfq_closes(a.rfq_id) > a.starts_at then raise exception 'The auction can start only after the closed quotes have been opened'; end if;
  if not exists (select 1 from rfq_auction_firms where auction_id = p_id and state = 'in') then raise exception 'Choose the firms of the auction'; end if;
  if a.kind = 'knockout' and (select count(*) from rfq_auction_firms where auction_id = p_id and state = 'in') <= a.keep then raise exception 'An elimination needs more firms than go on'; end if;
  select max(case when eng in ('dutch', 'yankee') then rfq_auction_steps(eng, i) + 1 when eng in ('japanese', 'brazil') then rfq_auction_steps(eng, i) end) * a.interval_s into longest from rfq_auction_items i where i.auction_id = p_id;
  if eng = 'turns' then select a.rounds * a.interval_s * count(*) into longest from rfq_auction_firms where auction_id = p_id and state = 'in'; end if;
  update rfq_auctions set status = 'scheduled', approved_at = now(), approved_by = auth.uid(), starts_at = greatest(starts_at, now()), ends_at = greatest(starts_at, now()) + coalesce(longest, duration_s) * interval '1 second',
         paused_at = null, paused_s = 0, ext_count = 0, round = 1, reminded_at = null where id = p_id returning * into a;
  update rfq_invites i set sent_at = coalesce(i.sent_at, now()), invited_by = coalesce(i.invited_by, auth.uid()) from rfq_auction_firms f where f.auction_id = p_id and f.state = 'in' and i.rfq_id = a.rfq_id and i.vendor_id = f.vendor_id;
  delete from rfq_auction_ends where auction_id = p_id;
  if a.kind = 'open_sealed' then insert into rfq_auction_ends(auction_id, org_id, extra_s) values (p_id, a.org_id, floor(random() * (a.random_s + 1))::int); end if;
  perform rfq_auction_note(p_id, 'scheduled', jsonb_build_object('starts_at', a.starts_at));
  return rfq_auction_mails(p_id);
end $$;

-- ───────────── What a firm sees ─────────────

create or replace function public.sp_auction(p_rfq uuid, p_as uuid default null) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare w record; a rfq_auctions; f rfq_auction_firms; eng text; ph text; lv int; fac numeric; upto int; items jsonb := '[]'; i rfq_auction_items; own record; best record; nxt record; c record; t record; o jsonb; px record; run boolean;
begin
  select * into w from sp_who(p_rfq, p_as);
  select x.* into a from rfq_auctions x join rfq_auction_firms y on y.auction_id = x.id and y.vendor_id = w.vendor where x.rfq_id = p_rfq and x.status not in ('draft', 'waiting') order by x.no desc limit 1;
  if a.id is null then return null; end if;
  select * into f from rfq_auction_firms where auction_id = a.id and vendor_id = w.vendor;
  eng := rfq_auction_engine(a.kind); ph := rfq_auction_phase(a); fac := f.rate * f.weight; upto := rfq_auction_upto(a); run := a.status in ('live', 'between', 'ended');
  lv := case when f.state = 'out' or not run then 0 when a.kind = 'two_envelope' and a.status <> 'ended' then 0 else a.level end;
  for i in select * from rfq_auction_items where auction_id = a.id order by no loop
    o := jsonb_build_object('id', i.id, 'no', i.no, 'name', i.name, 'lines', (select jsonb_agg(l.rfq_line_id) from rfq_auction_lines l where l.item_id = i.id));
    if run then select s.* into own from rfq_standing(a.id) s where s.item_id = i.id and s.vendor_id = w.vendor; else select null::bigint as bid_id, q.amount, q.units, 0 as stage into own from rfq_start_price(i.id, w.vendor) q; end if;
    if w.looking and own.bid_id is not null and upto is not null and own.stage > upto then own.amount := null; own.units := null; end if;
    o := o || jsonb_strip_nulls(jsonb_build_object('start', case when run then (select b.amount from rfq_bids b where b.auction_id = a.id and b.item_id = i.id and b.vendor_id = w.vendor and b.made_by = 'start') else own.amount end, 'last', own.amount, 'units', own.units,
      'bids', (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', b.n, 'at', b.at, 'amount', case when not (w.looking and upto is not null and b.stage > upto) then b.amount end, 'by', b.made_by, 'stage', b.stage, 'terms', b.terms, 'qty', trim_scale(b.qty), 'taken_back', case when s.accepted then 'yes' when s.accepted is null and s.bid_id is not null then 'asked' end)) order by b.id)
                 from (select x.*, row_number() over (order by x.id) as n from rfq_bids x where x.auction_id = a.id and x.vendor_id = w.vendor) b left join rfq_bid_strikes s on s.bid_id = b.id where b.item_id = i.id)));   -- n: the how-manieth price of this firm
    if f.state = 'in' and eng in ('english', 'sealed', 'turns') and ph in ('live', 'paused') then
      select * into t from rfq_next_top(a, i, f);
      if t.top is not null and (not t.lead or lv >= 5) then o := o || jsonb_build_object('max', t.top); end if;
    end if;
    if eng in ('dutch', 'japanese', 'yankee', 'brazil') then o := o || jsonb_build_object('by', round(i.step / fac, case when eng in ('yankee', 'brazil') then 4 else 2 end)); end if;   -- how far the price moves each time
    if a.kind = 'rate' then o := o || jsonb_build_object('list', round(i.start_price / f.rate, 2)); end if;
    if a.kind = 'criteria' then
      select b.terms, round(b.score / fac, 2) as v into px from rfq_bids b where b.id = own.bid_id;
      o := o || jsonb_strip_nulls(jsonb_build_object('terms', coalesce(px.terms, rfq_terms_first(a, w.vendor)), 'value', px.v));
    end if;
    if eng in ('yankee', 'brazil') then o := o || rfq_qty_view(a, i, f, run, lv);
    elsif eng in ('dutch', 'japanese') and run then
      select * into c from rfq_auction_clock(a) z where z.item_id = i.id;
      o := o || jsonb_strip_nulls(jsonb_build_object('step', c.k, 'price', round(c.price / fac, 2), 'next_in', c.next_in, 'over', c.over, 'last_step', case when eng = 'dutch' then c.k >= rfq_auction_steps(eng, i) end,
        'inside', case when eng = 'japanese' and lv >= 3 then c.inside end, 'confirmed', case when eng = 'japanese' then exists (select 1 from rfq_bids b where b.auction_id = a.id and b.item_id = i.id and b.vendor_id = w.vendor and b.stage = c.k and b.stage >= 1) end,
        'still_in', case when eng = 'japanese' then c.k = 1 or exists (select 1 from rfq_bids b where b.auction_id = a.id and b.item_id = i.id and b.vendor_id = w.vendor and b.stage = c.k - 1 and b.stage >= 1) end,
        'won', case when i.closed_at is not null then coalesce(i.winner_id = w.vendor, false) end));
    elsif lv > 0 then
      select s.* into own from rfq_standing(a.id, upto) s where s.item_id = i.id and s.vendor_id = w.vendor; select s.* into best from rfq_standing(a.id, upto) s where s.item_id = i.id and s.place = 1;
      if own.bid_id is not null then
        o := o || jsonb_build_object('lead', own.place = 1);
        if a.kind = 'traffic_light' then o := o || jsonb_build_object('light', case when own.place = 1 then 'green' when own.score <= best.score * (1 + a.yellow / 100) then 'yellow' else 'red' end); end if;
        if lv in (2, 3, 4, 6, 7) then o := o || jsonb_build_object('place', own.place); end if;
        if lv in (3, 7) then o := o || jsonb_build_object('firms', own.firms); end if;
        if lv = 4 and own.place > 1 then select s.score into nxt from rfq_standing(a.id, upto) s where s.item_id = i.id and s.place = own.place - 1; o := o || jsonb_build_object('gap', abs(round(own.score / fac, 2) - trunc(nxt.score / fac, 2))); end if;
        if i.target is not null and (case when a.kind = 'sale' then own.score >= i.target else own.score <= i.target end) then o := o || jsonb_build_object('target_met', true); end if;
      end if;
      if lv >= 5 and best.bid_id is not null then
        o := o || jsonb_build_object('best', round(best.score / fac, 2));
        if own.place is distinct from 1 and ph in ('live', 'paused') and eng = 'english' and a.kind = 'sale' then o := o || jsonb_build_object('first', (o->>'max')::numeric);
        elsif own.place is distinct from 1 and ph in ('live', 'paused') and eng = 'english' then o := o || jsonb_build_object('first', least((o->>'max')::numeric, trunc(best.score / fac, 2) - 0.01)); end if;
      end if;
      if lv = 7 then o := o || jsonb_build_object('all', (select jsonb_agg(jsonb_build_object('amount', round(s.score / fac, 2), 'mine', s.vendor_id = w.vendor) order by s.place) from rfq_standing(a.id, upto) s where s.item_id = i.id),
        'history', (select jsonb_agg(jsonb_build_object('at', b.at, 'amount', round(b.score / fac, 2)) order by b.id) from rfq_bids b where b.auction_id = a.id and b.item_id = i.id and (upto is null or b.stage <= upto))); end if;
      if a.status = 'ended' then o := o || jsonb_build_object('won', coalesce(i.winner_id = w.vendor, false)); end if;
    end if;
    if a.status = 'ended' and i.pay is not null and i.winner_id = w.vendor then o := o || jsonb_build_object('won', true, 'pay', i.pay); end if;
    if not w.looking then
      select p.lowest, p.set_at into px from rfq_auction_proxies p where p.item_id = i.id and p.vendor_id = w.vendor;
      if px.lowest is not null then o := o || jsonb_build_object('auto', px.lowest); end if;
    end if;
    items := items || o;
  end loop;
  return jsonb_strip_nulls(jsonb_build_object('id', a.id, 'number', a.number, 'kind', a.kind, 'engine', eng, 'scope', a.scope, 'phase', ph, 'now', clock_timestamp(), 'starts_at', a.starts_at, 'ends_at', a.ends_at, 'ended_at', a.ended_at, 'paused_at', a.paused_at,
    'left', case when a.status = 'live' and eng in ('english', 'sealed', 'turns') then greatest(extract(epoch from a.ends_at - coalesce(a.paused_at, now())), 0) end,
    'looking', w.looking, 'currency', coalesce(f.currency, (select q.currency from rfq_quotes q where q.rfq_id = p_rfq and q.vendor_id = w.vendor and q.unit_price is not null order by q.round desc limit 1), a.currency), 'weight', nullif(f.weight, 1), 'state', f.state, 'out_note', f.out_note, 'accepted_at', f.accepted_at, 'level', a.level,
    'due', a.status in ('scheduled', 'live') and ((a.status = 'scheduled' and ph <> 'soon') or ph = 'closing'),   -- the page then calls rfq_auction_tick()
    'rules', jsonb_build_object('duration_s', a.duration_s, 'ext_window_s', a.ext_window_s, 'ext_s', a.ext_s, 'ext_max', a.ext_max, 'ext_count', a.ext_count, 'step_kind', a.step_kind, 'step', case when a.step_kind = 'amount' then round(a.step / fac, 2) else a.step end, 'big_drop', a.big_drop, 'interval_s', a.interval_s, 'round', a.round, 'rounds', a.rounds, 'until_none', a.until_none, 'proxies', a.proxies and eng = 'english', 'criteria', a.criteria, 'keep', a.keep, 'depth', a.depth, 'near', a.near, 'random_s', a.random_s, 'final_s', a.final_s, 'gap_s', case when a.kind in ('two_stage', 'open_sealed') then a.gap_s end, 'note', a.note),
    'manager', (select btrim(concat_ws(' ', first_name, last_name)) from profiles where id = a.manager), 'end_note', case when a.status in ('ended', 'cancelled') then nullif(a.end_note, '') end, 'given_up', case when a.given_up_at is not null then true end, 'items', items,
    'packages', case when a.kind = 'package' and run and not (w.looking and a.status <> 'ended') then rfq_package_list(a.id, w.vendor) end,
    -- rounds in turn: is it this firm's turn, and if not, how long until it is (unknown once it has spoken in this round: the next order depends on the prices)
    'turn', case when eng = 'turns' and a.status = 'live' and f.state = 'in' then (select jsonb_strip_nulls(jsonb_build_object('round', z.round, 'mine', coalesce(z.vendor_id = w.vendor, false), 'next_in', z.next_in, 'n', z.n, 'pos', z.pos, 'my_pos', array_position(z.ord, w.vendor), 'over', z.over,
        'wait', case when array_position(z.ord, w.vendor) > z.pos then (array_position(z.ord, w.vendor) - z.pos - 1) * a.interval_s + z.next_in end)) from rfq_auction_turn(a) z) end,
    'stage', case when a.parent_id is not null then 2 end, 'parent', (select x.number from rfq_auctions x where x.id = a.parent_id),
    'next', (select jsonb_build_object('number', x.number, 'starts_at', x.starts_at) from rfq_auctions x where x.parent_id = a.id and x.status <> 'cancelled'),
    'said', (select jsonb_strip_nulls(jsonb_build_object('what', g.what, 'note', g.data->>'note', 'seconds', g.data->'seconds', 'at', g.at)) from rfq_auction_log g where g.auction_id = a.id
              and (g.what = 'paused' and ph = 'paused' or g.what = 'longer' and ph in ('soon', 'live') and g.at > now() - interval '15 minutes') order by g.id desc limit 1)));
end $$;

create or replace function public.sp_auction_brief(p_rfq uuid, p_vendor uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare a rfq_auctions; f rfq_auction_firms; ph text; eng text; upto int; n int; o record; lv int;
begin
  select x.* into a from rfq_auctions x join rfq_auction_firms y on y.auction_id = x.id and y.vendor_id = p_vendor where x.rfq_id = p_rfq and x.status not in ('draft', 'waiting') order by x.no desc limit 1;
  if a.id is null then return null; end if;
  select * into f from rfq_auction_firms where auction_id = a.id and vendor_id = p_vendor;
  ph := rfq_auction_phase(a); eng := rfq_auction_engine(a.kind); upto := case when eng in ('yankee', 'brazil') then 0 else rfq_auction_upto(a) end; lv := case when f.state = 'in' and eng in ('english', 'sealed', 'turns') then a.level else 0 end;
  select count(*) into n from rfq_auction_items where auction_id = a.id;
  select sum(s.amount) as last, max(s.place) as place, max(s.firms) as firms, count(*) filter (where s.place = 1) as leads into o from rfq_standing(a.id, upto) s where s.vendor_id = p_vendor;
  return jsonb_strip_nulls(jsonb_build_object('id', a.id, 'number', a.number, 'kind', a.kind, 'engine', eng, 'phase', ph, 'starts_at', a.starts_at, 'ends_at', a.ends_at, 'accepted', f.accepted_at is not null, 'state', f.state, 'items', n, 'currency', f.currency, 'last', o.last,
    'left', case when a.status = 'live' then case when eng in ('english', 'sealed', 'turns') then greatest(extract(epoch from a.ends_at - coalesce(a.paused_at, now())), 0) else (select min(c.next_in) from rfq_auction_clock(a) c where not c.over) end end,
    'place', case when n = 1 and lv in (2, 3, 4, 6, 7) then o.place end, 'firms', case when n = 1 and lv in (3, 7) then o.firms end, 'leads', case when lv > 0 then o.leads end,
    'won', case when a.status = 'ended' then (select count(*) from rfq_auction_items i where i.auction_id = a.id and (i.winner_id = p_vendor or exists (select 1 from rfq_auction_shares z where z.item_id = i.id and z.vendor_id = p_vendor))) end, 'decided', case when a.status = 'ended' then exists (select 1 from rfq_auction_items i where i.auction_id = a.id and i.winner_id is not null) end, 'given_up', case when a.given_up_at is not null then true end));
end $$;

-- ───────────── What the company sees ─────────────

create or replace function public.rfq_auction_board(p_id uuid, p_bid bigint default 0, p_log bigint default 0) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare a rfq_auctions; r record; eng text; upto int; ph text; live boolean; shut boolean;
begin
  select * into a from rfq_auctions where id = p_id; shut := rfq_is_sealed(a.rfq_id);
  if a.id is null or not coalesce(a.org_id = current_org(), false) or not is_active() or core_is_external() then raise exception 'The auction was not found' using errcode = 'P0002'; end if;
  if not can_see_price() then raise exception 'You may not see prices' using errcode = '42501'; end if;
  eng := rfq_auction_engine(a.kind); ph := rfq_auction_phase(a); upto := rfq_auction_upto(a); live := a.status <> 'ended';
  select q.number, q.title, q.status, q.project_id into r from rfq q where q.id = a.rfq_id;
  return jsonb_build_object('auction', to_jsonb(a) - 'org_id', 'engine', eng, 'phase', ph, 'now', clock_timestamp(), 'left', case when a.status = 'live' and eng in ('english', 'sealed', 'turns') then greatest(extract(epoch from a.ends_at - coalesce(a.paused_at, now())), 0) end, 'rfq', to_jsonb(r),
    'due', a.status in ('scheduled', 'live') and ((a.status = 'scheduled' and ph <> 'soon') or ph = 'closing'), 'hidden', upto is not null,
    'turn', case when eng = 'turns' and a.status = 'live' then (select jsonb_strip_nulls(jsonb_build_object('round', z.round, 'pos', z.pos, 'n', z.n, 'vendor', z.vendor_id, 'next_in', z.next_in, 'over', z.over, 'order', to_jsonb(z.ord))) from rfq_auction_turn(a) z) end, 'parent', (select x.number from rfq_auctions x where x.id = a.parent_id),
    'next', (select jsonb_build_object('id', x.id, 'number', x.number, 'starts_at', x.starts_at, 'status', x.status) from rfq_auctions x where x.parent_id = a.id and x.status <> 'cancelled'),
    'mine', a.manager = auth.uid() or has_perm(a.org_id, 'procurement.auctions.start', null, r.project_id), 'manager', (select btrim(concat_ws(' ', first_name, last_name)) from profiles where id = a.manager),
    'items', (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', i.id, 'no', i.no, 'name', i.name, 'lines', (select jsonb_agg(l.rfq_line_id) from rfq_auction_lines l where l.item_id = i.id), 'list', (select jsonb_object_agg(l.rfq_line_id, l.list_price) from rfq_auction_lines l where l.item_id = i.id and l.list_price is not null), 'start', i.start_price, 'step', i.step, 'limit', i.limit_price, 'target', i.target, 'need', case when eng in ('yankee', 'brazil') then rfq_qty_need(i.id) end, 'taken', case when eng in ('yankee', 'brazil') then rfq_qty_taken(a, i, c.k) end,
        'shares', (select jsonb_agg(jsonb_build_object('vendor', z.vendor_id, 'qty', z.qty, 'price', z.price, 'unit_price', z.unit_price) order by z.qty desc, z.vendor_id) from rfq_auction_shares z where z.item_id = i.id), 'winner', i.winner_id, 'win_score', i.win_score, 'pay', (select round(i.pay * f.rate * f.weight, 2) from rfq_auction_firms f where f.auction_id = a.id and f.vendor_id = i.winner_id),
        'first_best', (select case when a.kind = 'sale' then max(b.score) else min(b.score) end from rfq_bids b where b.auction_id = a.id and b.item_id = i.id and b.made_by = 'start'), 'k', c.k, 'price', c.price, 'next_in', c.next_in, 'over', c.over, 'inside', c.inside)) order by i.no)
       from rfq_auction_items i left join rfq_auction_clock(a) c on c.item_id = i.id where i.auction_id = a.id),
    'firms', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('vendor', f.vendor_id, 'name', v.name, 'sample', nullif(v.sample, false), 'tech', nullif(rv.tech_result, 'pending'), 'currency', coalesce(f.currency, case when not shut then (select q.currency from rfq_quotes q where q.rfq_id = a.rfq_id and q.vendor_id = f.vendor_id and q.unit_price is not null order by q.round desc limit 1) end),
        'first', case when a.status in ('draft', 'waiting', 'scheduled') and not shut then (select jsonb_object_agg(i.id, p.amount) from rfq_auction_items i cross join lateral rfq_start_price(i.id, f.vendor_id) p where i.auction_id = a.id and p.amount is not null) end, 'rate', f.rate, 'weight', f.weight, 'state', f.state, 'out_note', f.out_note, 'accepted_at', f.accepted_at, 'seen_at', n.seen_at, 'inside', coalesce(n.seen_at > now() - interval '45 seconds', false),
        'people', (select count(*) from sp_accounts x where x.vendor_id = v.id and x.status <> 'blocked'), 'left_at', (select min(g.at) from rfq_auction_log g where g.auction_id = a.id and g.vendor_id = f.vendor_id and g.what = 'left'),
        'items', (select jsonb_object_agg(s.item_id, jsonb_build_object('bid', s.bid_id, 'amount', s.amount, 'score', s.score, 'place', s.place, 'at', s.at, 'by', case when live and s.made_by = 'auto' then 'firm' else s.made_by end, 'stage', s.stage, 'terms', (select z.terms from rfq_bids z where z.id = s.bid_id), 'qty', (select z.qty from rfq_bids z where z.id = s.bid_id))) from rfq_standing(a.id, upto) s where s.vendor_id = f.vendor_id),
        'gave', case when upto is not null then exists (select 1 from rfq_bids b where b.auction_id = a.id and b.vendor_id = f.vendor_id and b.stage = a.round and b.made_by <> 'start') end)) order by v.name, v.id), '[]')
       from rfq_auction_firms f join vendors v on v.id = f.vendor_id left join rfq_vendors rv on rv.rfq_id = a.rfq_id and rv.vendor_id = f.vendor_id left join rfq_invites n on n.rfq_id = a.rfq_id and n.vendor_id = f.vendor_id where f.auction_id = a.id),
    'bids', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', b.id, 'item', b.item_id, 'vendor', b.vendor_id, 'at', b.at, 'stage', b.stage, 'amount', case when upto is null or b.stage <= upto then b.amount end, 'score', case when upto is null or b.stage <= upto then b.score end,
        'by', case when live and b.made_by = 'auto' then 'firm' else b.made_by end, 'note', b.note, 'terms', case when upto is null or b.stage <= upto then b.terms end, 'qty', b.qty)) order by b.id), '[]') from (select * from rfq_bids x where x.auction_id = a.id and x.id > p_bid order by x.id desc limit 3000) b),
    'packages', case when a.kind = 'package' then (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('vendor', z.vendor_id, 'items', case when upto is null then to_jsonb(z.items) end, 'amount', case when upto is null then z.amount end, 'score', case when upto is null then z.score end, 'won', z.won)) order by case when upto is null then z.score end, z.vendor_id, z.id), '[]') from rfq_package_bids z where z.auction_id = a.id and z.removed_at is null) end,
    'strikes', (select coalesce(jsonb_agg(jsonb_build_object('bid', s.bid_id, 'vendor', b.vendor_id, 'item', b.item_id, 'reason', s.reason, 'asked_at', s.asked_at, 'accepted', s.accepted) order by s.asked_at), '[]') from rfq_bid_strikes s join rfq_bids b on b.id = s.bid_id where s.auction_id = a.id),
    'log', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', g.id, 'at', g.at, 'what', g.what, 'vendor', g.vendor_id, 'item', g.item_id, 'who', (select btrim(concat_ws(' ', first_name, last_name)) from profiles where id = g.user_id and kind = 'staff'), 'data', g.data)) order by g.id), '[]') from (select * from rfq_auction_log x where x.auction_id = a.id and x.id > p_log order by x.id desc limit 1000) g));
end $$;

-- ───────────── The result binds ─────────────

create or replace function public.rfq_auction_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare v_no text; w record; a record;
begin
  if coalesce(current_setting('ime.auction', true), '') = 'yes' then return case when tg_op = 'DELETE' then old else new end; end if;
  if tg_table_name = 'rfq_awards' then
    select x.number, x.kind, i.winner_id, i.id as item into w from rfq_auctions x join rfq_auction_lines l on l.auction_id = x.id join rfq_auction_items i on i.id = l.item_id where l.rfq_line_id = new.rfq_line_id and x.status = 'ended' and x.given_up_at is null and i.winner_id is not null order by x.no desc limit 1;
    if w.kind = 'sale' then raise exception 'The auction % was a sale. Nothing is ordered from its result.', w.number; end if;
    if w.winner_id <> new.vendor_id and not exists (select 1 from rfq_auction_shares z where z.item_id = w.item and z.vendor_id = new.vendor_id) then raise exception 'The auction % was won by another firm. An award to somebody else needs an approved give-up.', w.number; end if;
  elsif tg_table_name = 'rfq_rounds' then
    v_no := rfq_hold(new.rfq_id);
    if v_no is not null then raise exception 'The auction % decides the price. There is no new price round.', v_no; end if;
  elsif tg_table_name = 'rfq_quotes' then
    if tg_op = 'UPDATE' then if (new.unit_price, new.currency, new.round, new.vendor_id) is not distinct from (old.unit_price, old.currency, old.round, old.vendor_id) then return new; end if; end if;
    v_no := rfq_hold(case when tg_op = 'DELETE' then old.rfq_id else new.rfq_id end);
    if v_no is not null and exists (select 1 from rfq where id = case when tg_op = 'DELETE' then old.rfq_id else new.rfq_id end) then raise exception 'The prices come from the auction %. They cannot be typed over.', v_no; end if;
  else -- rfq
    select x.number, x.status, x.starts_at into a from rfq_auctions x where x.rfq_id = new.id and x.status in ('waiting', 'scheduled', 'live', 'between') limit 1;
    if new.status is distinct from old.status and new.status <> 'awarded' and new.status <> 'open' then
      if a.number is not null then raise exception 'Cancel the auction % first', a.number; end if;
      v_no := rfq_hold(new.id);
      if v_no is not null and not exists (select 1 from rfq_auctions z where z.rfq_id = new.id and z.kind = 'sale' and z.status = 'ended' and z.given_up_at is null) and not exists (select 1 from rfq_awards x join rfq_lines l on l.id = x.rfq_line_id where l.rfq_id = new.id) then raise exception 'The result of the auction % is binding. Giving it up needs an approval.', v_no; end if;
    end if;
    if a.status = 'scheduled' and new.sealed_bid and coalesce(new.bid_close_at, rfq_day_end(new.due_date, new.time_zone)) > a.starts_at then raise exception 'The auction % starts before this closing time', a.number; end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

drop function public.rfq_auction_won(uuid);

-- Who won every line an auction of this RFQ has decided, and how much of it: one row per firm. Nothing from a result that was given up, and nothing from a sale, where nothing is bought.
create or replace function public.rfq_auction_won(p_rfq uuid) returns table(rfq_line_id uuid, vendor_id uuid, auction_id uuid, number text, qty numeric) language sql stable security definer set search_path = public as $$
  select w.line, coalesce(s.vendor_id, w.winner_id), w.id, w.number, coalesce(s.qty, r.qty) from (
    select distinct on (l.rfq_line_id) l.rfq_line_id as line, l.item_id, i.winner_id, a.id, a.number, a.kind
      from rfq_auctions a join rfq_auction_items i on i.auction_id = a.id and i.winner_id is not null join rfq_auction_lines l on l.item_id = i.id
     where a.rfq_id = p_rfq and a.status = 'ended' and a.given_up_at is null and a.org_id = current_org() and is_active() and not core_is_external()
       and not exists (select 1 from rfq_auctions c where c.parent_id = a.id and c.status in ('scheduled', 'live', 'between')) order by l.rfq_line_id, a.no desc) w
    join rfq_lines r on r.id = w.line left join rfq_auction_shares s on s.item_id = w.item_id where w.kind <> 'sale' order by 1, 5 desc, 2
$$;

create or replace function public.rfq_award_auction(p_rfq uuid, p_text jsonb) returns int language plpgsql set search_path = public as $$
declare rows jsonb; n int;
begin
  if not has_perm(current_org(), 'procurement.rfq.change') then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  if not exists (select 1 from rfq_auction_won(p_rfq)) then raise exception 'No auction of this RFQ has a result'; end if;
  select jsonb_agg(to_jsonb(z)) into rows from (
    select w.rfq_line_id, w.vendor_id, w.qty from rfq_auction_won(p_rfq) w where rfq_live_po(p_rfq, w.vendor_id) is null
    union all
    select x.rfq_line_id, x.vendor_id, x.qty from rfq_awards x join rfq_lines l on l.id = x.rfq_line_id and l.rfq_id = p_rfq
     where rfq_live_po(p_rfq, x.vendor_id) is null and not exists (select 1 from rfq_auction_won(p_rfq) w where w.rfq_line_id = x.rfq_line_id)) z;
  n := rfq_save_awards(p_rfq, coalesce(rows, '[]'));
  insert into rfq_award_decisions as d (rfq_id, vendor_id, outcome, reason_code, reason_text)
    select p_rfq, v.vendor_id, x.outcome, x.code, left(p_text->>x.say, 500)
      from rfq_vendors v cross join lateral (select
        case when exists (select 1 from rfq_auction_won(p_rfq) w where w.vendor_id = v.vendor_id) then 'won' when v.tech_result = 'rejected' then 'rejected'
             when exists (select 1 from rfq_quotes q join rfq_auctions a on a.rfq_id = q.rfq_id and a.result_round = q.round where q.rfq_id = p_rfq and q.vendor_id = v.vendor_id) then 'lost' else 'left' end as say) s
      cross join lateral (select s.say, case s.say when 'won' then 'selected' when 'rejected' then 'eliminated' else 'not_selected' end as outcome, case s.say when 'won' then 'lowest_compliant' when 'rejected' then 'tech_rejected' when 'lost' then 'higher_price' else 'other' end as code) x
     where v.rfq_id = p_rfq and v.status = 'quoted' and rfq_live_po(p_rfq, v.vendor_id) is null
       and (s.say = 'won' or not exists (select 1 from rfq_awards w join rfq_lines l on l.id = w.rfq_line_id where l.rfq_id = p_rfq and w.vendor_id = v.vendor_id))
    on conflict (rfq_id, vendor_id) do update set outcome = excluded.outcome, reason_code = excluded.reason_code, reason_text = excluded.reason_text;
  return n;
end $$;

create or replace function public.rfq_auction_facts(p_since timestamptz default null, p_rfqs uuid[] default null, p_vendor uuid default null)
returns table(id uuid, rfq_id uuid, rfq text, title text, rfq_status text, project_id uuid, category text, number text, kind text, phase text, starts_at timestamptz, ended_at timestamptz, given_up boolean, decided boolean, manager uuid, manager_name text,
  firms int, accepted int, bidding int, winners uuid[], currency text, usd numeric, value numeric, first_price numeric, last_price numeric, place int, won int)
language sql stable security definer set search_path = public as $$
  select a.id, r.id, r.number, r.title, r.status, r.project_id, r.category_code, a.number, a.kind, rfq_auction_phase(a), a.starts_at, a.ended_at, a.given_up_at is not null, w.n > 0, a.manager, (select btrim(concat_ws(' ', p.first_name, p.last_name)) from profiles p where p.id = a.manager),
         f.n, f.ok, (select count(distinct b.vendor_id)::int from rfq_bids b where b.auction_id = a.id and b.made_by <> 'start'), w.who, a.currency,
         case when s.money then rfq_usd(a.currency, coalesce(a.ended_at, now())::date) end, case when s.money then w.value end, case when s.money then w.before end, case when s.money then w.after end,
         case when s.money and p_vendor is not null and a.status = 'ended' then (select min(x.place) from rfq_standing(a.id) x where x.vendor_id = p_vendor) end, case when p_vendor is not null then w.own end
    from (select current_org() as org, can_see_price() as money where is_active() and not core_is_external()) s
    join rfq_auctions a on a.org_id = s.org join rfq r on r.id = a.rfq_id
    cross join lateral (select count(*)::int as n, count(*) filter (where x.accepted_at is not null and x.state = 'in')::int as ok from rfq_auction_firms x where x.auction_id = a.id) f
    cross join lateral (select count(*)::int as n, sum(case when a.kind in ('yankee', 'brazil') then z.value else i.win_score end) as value, sum(b.best) filter (where b.best is not null and a.kind not in ('yankee', 'brazil', 'sale')) as before, sum(i.win_score) filter (where b.best is not null and a.kind not in ('yankee', 'brazil', 'sale')) as after, (select array_agg(distinct y.v) from (select z.winner_id as v from rfq_auction_items z where z.auction_id = a.id and a.status = 'ended' and z.winner_id is not null union select z.vendor_id from rfq_auction_shares z where z.auction_id = a.id) y) as who, count(*) filter (where i.winner_id = p_vendor or exists (select 1 from rfq_auction_shares y where y.item_id = i.id and y.vendor_id = p_vendor))::int as own
                          from rfq_auction_items i cross join lateral (select min(x.score) as best from rfq_bids x where x.auction_id = a.id and x.item_id = i.id and x.made_by = 'start') b cross join lateral (select round(sum(y.qty * y.price), 2) as value from rfq_auction_shares y where y.item_id = i.id) z where i.auction_id = a.id and a.status = 'ended' and i.winner_id is not null) w
   where (p_rfqs is null or a.rfq_id = any(p_rfqs)) and (p_vendor is null or exists (select 1 from rfq_auction_firms x where x.auction_id = a.id and x.vendor_id = p_vendor))
     and (p_since is null or a.status not in ('ended', 'cancelled') or coalesce(a.ended_at, a.starts_at, a.created_at) >= p_since)
   order by coalesce(a.starts_at, a.created_at) desc, a.id
$$;

create or replace function public.rfq_auction_mails(p_id uuid, p_who text default 'all') returns jsonb language plpgsql security definer set search_path = public as $$
declare f record; o jsonb := '[]';
begin
  for f in select a.rfq_id, x.vendor_id from rfq_auctions a join rfq_auction_firms x on x.auction_id = a.id left join rfq_invites i on i.rfq_id = a.rfq_id and i.vendor_id = x.vendor_id
            where a.id = p_id and x.state = 'in' and (p_who <> 'open' or x.accepted_at is null) and (p_who <> 'won' or exists (select 1 from rfq_auction_items w where w.auction_id = a.id and w.winner_id = x.vendor_id) or exists (select 1 from rfq_auction_shares w where w.auction_id = a.id and w.vendor_id = x.vendor_id)) and (p_who <> 'away' or coalesce(i.seen_at, '-infinity') < now() - interval '2 minutes') order by x.vendor_id loop
    o := o || rfq_mail_rows(f.rfq_id, f.vendor_id, 'auction');
  end loop;
  return o;
end $$;

create or replace function public.rfq_invite_facts(p_since timestamptz, p_vendor uuid default null) returns table(vendor_id uuid, asked int, answered int, quoted int, hours numeric, auctions int, joined int, won int)
language sql stable security definer set search_path = public as $$
  with s as (select current_org() as org where is_active() and not core_is_external()),
  asked as (
    select v.vendor_id, count(*)::int as n, count(*) filter (where x.said)::int as said, count(*) filter (where x.priced)::int as priced, round((percentile_cont(0.5) within group (order by extract(epoch from least(i.answered_at, i.quoted_at) - i.sent_at) / 3600))::numeric, 1) as hours
      from s join rfq_vendors v on v.org_id = s.org join rfq r on r.id = v.rfq_id left join rfq_invites i on i.rfq_id = v.rfq_id and i.vendor_id = v.vendor_id
      cross join lateral (select v.status = 'quoted' or i.quoted_at is not null as priced, v.status = 'quoted' or i.quoted_at is not null or i.answer is not null or (v.status = 'declined' and v.no_bid_reason is distinct from 'no_response') as said) x
     where coalesce(i.sent_at, v.invited_at) >= p_since and (p_vendor is null or v.vendor_id = p_vendor) and r.status <> 'cancelled' and i.source is distinct from 'open'
       and (x.said or r.status <> 'open' or coalesce(r.bid_close_at, (r.due_date + 1)::timestamptz) < now())
     group by 1),
  ran as (
    select f.vendor_id, count(*)::int as n, count(*) filter (where f.accepted_at is not null)::int as joined, count(*) filter (where exists (select 1 from rfq_auction_items i where i.auction_id = a.id and i.winner_id = f.vendor_id) or exists (select 1 from rfq_auction_shares i where i.auction_id = a.id and i.vendor_id = f.vendor_id))::int as won
      from s join rfq_auctions a on a.org_id = s.org join rfq_auction_firms f on f.auction_id = a.id where a.status = 'ended' and a.given_up_at is null and a.ended_at >= p_since and (p_vendor is null or f.vendor_id = p_vendor) group by 1)
  select coalesce(q.vendor_id, n.vendor_id), coalesce(q.n, 0), coalesce(q.said, 0), coalesce(q.priced, 0), q.hours, coalesce(n.n, 0), coalesce(n.joined, 0), coalesce(n.won, 0) from asked q full join ran n on n.vendor_id = q.vendor_id order by 1
$$;

create or replace function public.rfq_auction_prices(p_since timestamptz) returns table(key text, rfq_id uuid, number text, on_day date, price numeric, before numeric, firms int)
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(btrim(l.stock_code), ''), nullif(btrim(ml.stock_code), ''), lower(btrim(l.description))) || '|' || coalesce(l.unit, ''), a.rfq_id, a.number, d.day, round(q.unit_price * rfq_usd(q.currency, d.day), 4), round(b.price, 4), n.firms
    from (select current_org() as org where is_active() and not core_is_external() and can_see_price()) s join rfq_auctions a on a.org_id = s.org and a.status = 'ended' and a.kind <> 'sale' and a.given_up_at is null and a.ended_at >= p_since
    cross join lateral (select (a.ended_at at time zone 'Europe/Istanbul')::date as day) d
    join rfq_auction_items i on i.auction_id = a.id and i.winner_id is not null join rfq_auction_lines x on x.item_id = i.id join rfq_lines l on l.id = x.rfq_line_id left join mr_lines ml on ml.id = l.mr_line_id
    join rfq_quotes q on q.rfq_line_id = l.id and q.vendor_id = i.winner_id and q.round = a.result_round and q.unit_price > 0
    cross join lateral (select min(y.unit_price * rfq_usd(y.currency, d.day)) as price from (select distinct on (z.vendor_id) z.unit_price, z.currency from rfq_quotes z where z.rfq_line_id = l.id and z.round < a.result_round and z.unit_price > 0 order by z.vendor_id, z.round desc) y) b
    cross join lateral (select count(*)::int as firms from rfq_quotes z where z.rfq_line_id = l.id and z.round = a.result_round and z.unit_price > 0) n
   order by a.ended_at desc, l.item_no
$$;

-- The result of a sale goes on to the register of scrap sales: one row per item, with the winner as buyer. Unit prices there are per ton.
create or replace function public.rfq_sale_record(p_auction uuid) returns int language plpgsql security definer set search_path = public as $$
declare a rfq_auctions; r rfq; n int; may text := current_setting('ime.may', true);
begin
  select * into a from rfq_auctions where id = p_auction; r := rfq_own(a.rfq_id, 'procurement.rfq.change');
  if a.kind <> 'sale' or a.status <> 'ended' or a.given_up_at is not null then raise exception 'This auction has no sale to record'; end if;
  perform core_lock('rfq-sale:' || a.id);
  if exists (select 1 from scrap_sales where org_id = a.org_id and notes like a.number || ' ·%') then raise exception 'The sale of % is already in the register', a.number; end if;
  perform set_config('ime.may', 'warehouse.stock_docs.change', true);
  insert into scrap_sales(org_id, project_id, number, sale_date, buyer_id, material, unit_price, currency, notes)
    select a.org_id, r.project_id, 'HRD-' || to_char(core_today(), 'YYYY') || '-' || lpad(i.no::text, 4, '0'), core_today(), i.winner_id, i.name, round(s.amount / nullif(t.tons, 0), 4), f.currency,
           concat_ws(' · ', a.number, t.what, to_char(s.amount, 'FM999999999999990.00') || ' ' || f.currency)
      from rfq_auction_items i join rfq_auction_firms f on f.auction_id = a.id and f.vendor_id = i.winner_id join rfq_standing(a.id) s on s.item_id = i.id and s.vendor_id = i.winner_id
      cross join lateral (select case when bool_and(lower(l.unit) in ('kg', 't', 'ton', 'mt')) then sum(l.qty * case when lower(l.unit) = 'kg' then 0.001 else 1 end) end as tons, string_agg(trim_scale(l.qty) || ' ' || coalesce(l.unit, ''), ', ' order by l.item_no) as what
                            from rfq_auction_lines al join rfq_lines l on l.id = al.rfq_line_id where al.item_id = i.id) t
     where i.auction_id = a.id and i.winner_id is not null order by i.no;
  get diagnostics n = row_count;
  perform set_config('ime.may', coalesce(may, ''), true);
  if n = 0 then raise exception 'This auction has no sale to record'; end if;
  perform rfq_auction_note(a.id, 'sale_recorded', jsonb_build_object('rows', n));
  return n;
end $$;

-- ───────────── Who may call what ─────────────
revoke all on function public.rfq_criteria_clean(jsonb), public.rfq_terms_factor(jsonb, jsonb), public.rfq_terms_clean(public.rfq_auctions, jsonb), public.rfq_terms_first(public.rfq_auctions, uuid), public.rfq_qty_need(uuid), public.rfq_qty_bids(uuid, int), public.rfq_qty_taken(public.rfq_auctions, public.rfq_auction_items, int),
  public.rfq_auction_qclock(public.rfq_auctions, public.rfq_auction_items, int, numeric), public.rfq_auction_share_out(public.rfq_auctions), public.rfq_bid_qty(public.rfq_auctions, public.rfq_auction_items, public.rfq_auction_firms, numeric, numeric, text, text), public.rfq_qty_view(public.rfq_auctions, public.rfq_auction_items, public.rfq_auction_firms, boolean, int),
  public.rfq_package_solve(uuid), public.rfq_package_list(uuid, uuid), public.rfq_bid_put(uuid, uuid, numeric, jsonb, boolean, numeric, text, text, jsonb, numeric) from public, anon, authenticated;
revoke all on function public.sp_bid(uuid, numeric, jsonb, boolean, numeric, jsonb, numeric), public.rfq_bid_for(uuid, uuid, numeric, jsonb, text, boolean, numeric, jsonb, numeric), public.sp_package(uuid, uuid[], numeric, boolean), public.rfq_auction_won(uuid), public.rfq_sale_record(uuid) from public, anon;
grant execute on function public.sp_bid(uuid, numeric, jsonb, boolean, numeric, jsonb, numeric), public.rfq_bid_for(uuid, uuid, numeric, jsonb, text, boolean, numeric, jsonb, numeric), public.sp_package(uuid, uuid[], numeric, boolean), public.rfq_auction_won(uuid), public.rfq_sale_record(uuid) to authenticated;
select public.core_tune_rules();

insert into ops.schema_versions(version) values ('0191_more_auctions') on conflict do nothing;
