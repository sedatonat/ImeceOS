-- 0190: the electronic auction of an RFQ. There is no auction page of its own: an open RFQ goes on as an auction and its last prices come back to the RFQ as a new quote round.
--   sealed         one closed price, all opened together          english_price  falling price, the best price is shown
--   sealed_rounds  closed prices in several rounds               english_rank   falling price, only the own place is shown
--   two_envelope   technical result first, then the price        english_beat   every new price has to beat the best one
--   dutch          the price rises by itself, first "yes" wins    traffic_light  falling price, only green, yellow or red is shown
--   japanese       the price falls by itself, who stays wins
-- Kinds for special cases, on the same clocks:
--   vickrey        one closed price; the lowest wins and is paid the second lowest
--   knockout       English, but only the firms with the lowest first prices take part
--   two_stage      English, then the best firms in a Dutch second stage that starts below the best price
--   open_sealed    English with an end nobody knows, then one last closed price from the best firm and those near it
--   turns          rounds in which the firms bid one after the other; who has the lowest price speaks last
--   rate           English on a discount: the buyer gives list prices, the firms compete with their discount on them
-- The clock of the database decides. Dutch and Japanese prices are worked out from the clock, so nothing has to run in the background: reading never writes, and the first write after the end records the result.
-- A bid is never changed or deleted; a wrong one is struck out at the request of its firm. Order: lower price first, equal prices by time.
-- The result is binding: another winner, or no order at all, needs an approved give-up.

insert into public.permissions(key, module, name_en, name_tr) values
  ('procurement.auctions.change',  'procurement', 'E-auction: prepare and run', 'E-ihale: hazırla ve yönet'),
  ('procurement.auctions.start',   'procurement', 'E-auction: allow the start', 'E-ihale: başlamasına izin ver'),
  ('procurement.auctions.give_up', 'procurement', 'E-auction: allow giving up the result', 'E-ihale: sonuçtan vazgeçmeye izin ver')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, k.key from public.access_profiles p cross join (values ('procurement.auctions.change'), ('procurement.auctions.start'), ('procurement.auctions.give_up')) k(key)
  where p.code = case when k.key = 'procurement.auctions.change' then 'standard' else 'purchasing_lead' end or (p.is_system and p.code = 'org_admin')
on conflict do nothing;
do $do$ declare d text := pg_get_functiondef('public.core_purchasing_profile(uuid)'::regprocedure); n text; begin
  n := replace(d, '''procurement.po_reserves.attach'')', '''procurement.po_reserves.attach'', ''procurement.auctions.start'', ''procurement.auctions.give_up'')');
  if n = d then raise exception '0190: core_purchasing_profile not changed'; end if;
  execute n;
end $do$;

alter table public.rfq_rounds drop constraint rfq_rounds_reason_code_check;
alter table public.rfq_rounds add constraint rfq_rounds_reason_code_check check (reason_code in ('initial', 'price_reduction', 'mr_revision', 'clarification', 'bafo', 'other', 'auction'));

-- ───────────── Tables ─────────────
create table public.rfq_auctions (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations(id),
  rfq_id        uuid not null references public.rfq(id) on delete cascade,
  no            int not null check (no >= 1),
  number        text not null,                                -- goes on to the order
  kind          text not null default 'english_rank' check (kind in ('sealed', 'sealed_rounds', 'two_envelope', 'english_price', 'english_rank', 'english_beat', 'traffic_light', 'dutch', 'japanese', 'vickrey', 'knockout', 'two_stage', 'open_sealed', 'turns', 'rate')),
  scope         text not null default 'total' check (scope in ('total', 'line', 'lot')),
  status        text not null default 'draft' check (status in ('draft', 'waiting', 'scheduled', 'live', 'between', 'ended', 'cancelled')),   -- between: closed rounds only, the manager decides what comes next
  manager       uuid references auth.users(id) on delete set null,
  currency      text not null check (currency ~ '^[A-Z]{3}$'),     -- prices are compared in this one
  note          text check (length(note) <= 2000),
  starts_at     timestamptz,
  duration_s    int not null default 1800 check (duration_s between 60 and 1209600),
  ends_at       timestamptz,                                  -- Dutch and Japanese: the latest possible end
  paused_at     timestamptz,
  paused_s      numeric not null default 0,
  ext_window_s  int not null default 120 check (ext_window_s between 0 and 3600),   -- a bid in the last 2 minutes
  ext_s         int not null default 180 check (ext_s between 0 and 3600),          -- adds 3 minutes
  ext_max       int not null default 5 check (ext_max between 0 and 100),
  ext_count     int not null default 0,
  step_kind     text not null default 'pct' check (step_kind in ('pct', 'amount')),
  step          numeric not null default 1 check (step >= 0 and (step_kind = 'amount' or step <= 50)),   -- smallest decrease
  big_drop      numeric not null default 20 check (big_drop > 0 and big_drop <= 100),                    -- a larger one asks "are you sure"
  interval_s    int not null default 60 check (interval_s between 5 and 86400),                          -- Dutch and Japanese
  rounds        int not null default 1 check (rounds between 1 and 20),
  round         int not null default 1 check (round >= 1),
  until_none    boolean not null default false,               -- Japanese: goes on with the last firm until it stops too
  level         int not null default 2 check (level between 0 and 7),       -- what a firm sees; the manager changes it at any moment
  target_level  int check (target_level between 0 and 7),     -- the level once the target is reached
  yellow        numeric not null default 3 check (yellow > 0 and yellow <= 50),
  proxies       boolean not null default true,                -- a firm may leave its lowest price to the system
  keep          int check (keep between 2 and 50),            -- elimination: so many firms with the lowest first prices take part. Two stages: so many go on to the second one
  parent_id     uuid references public.rfq_auctions(id) on delete cascade,   -- the second stage of this auction; it is put on the calendar by the end of the first
  gap_s         int not null default 120 check (gap_s between 0 and 3600),   -- pause between the two stages
  depth         numeric check (depth between 1 and 50),       -- English, then Dutch: the Dutch price starts so many percent below the best price
  near          numeric check (near between 0 and 50),        -- open, then closed: firms within so many percent of the best price give a last closed price
  random_s      int check (random_s between 60 and 7200),     -- open, then closed: the open part ends at a moment nobody knows, at most so long after the time on the clock
  final_s       int check (final_s between 60 and 86400),     -- open, then closed: time for the last closed price
  asked_at      timestamptz, asked_by uuid references auth.users(id) on delete set null,
  approved_at   timestamptz, approved_by uuid references auth.users(id) on delete set null,
  reminded_at   timestamptz,                                  -- the firms were reminded of the start
  ended_at      timestamptz, end_note text,
  result_round  int,
  give_up_asked_at timestamptz, give_up_asked_by uuid references auth.users(id) on delete set null, give_up_note text,
  given_up_at   timestamptz, given_up_by uuid references auth.users(id) on delete set null,
  created_by    uuid default auth.uid() references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  unique (rfq_id, no)
);
create unique index rfq_auctions_one on public.rfq_auctions(rfq_id) where status in ('draft', 'waiting', 'scheduled', 'live', 'between');
create index rfq_auctions_due on public.rfq_auctions(starts_at) where status in ('scheduled', 'live');

create table public.rfq_auction_items (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id),
  auction_id  uuid not null references public.rfq_auctions(id) on delete cascade,
  no          int not null,
  name        text not null check (length(name) <= 300),
  start_price numeric(18,2) check (start_price > 0),         -- Dutch and Japanese: the first price. Otherwise the highest price a firm without an RFQ price may give
  step        numeric(18,2) check (step > 0),                -- Dutch and Japanese: change per step
  limit_price numeric(18,2) check (limit_price > 0),         -- Dutch: the highest price, Japanese: the lowest one
  target      numeric(18,2) check (target > 0),              -- for the buyer only
  winner_id   uuid references public.vendors(id),
  win_bid     bigint,
  win_score   numeric(18,4),
  pay         numeric(18,2),                                 -- Vickrey: the second lowest price, which the winner is paid, in its own currency
  closed_at   timestamptz,
  unique (auction_id, no)
);
create table public.rfq_auction_lines (
  auction_id  uuid not null references public.rfq_auctions(id) on delete cascade,
  rfq_line_id uuid not null references public.rfq_lines(id) on delete cascade,
  item_id     uuid not null references public.rfq_auction_items(id) on delete cascade,
  org_id      uuid not null references public.organizations(id),
  list_price  numeric(18,4) check (list_price > 0),          -- rate auction: the list price of one unit, in the currency of the auction
  primary key (auction_id, rfq_line_id)
);
create table public.rfq_auction_firms (
  auction_id  uuid not null references public.rfq_auctions(id) on delete cascade,
  vendor_id   uuid not null references public.vendors(id),
  org_id      uuid not null references public.organizations(id),
  currency    text,                                          -- the firm bids in its own currency; the rate is frozen at the start
  rate        numeric not null default 1 check (rate > 0),
  weight      numeric not null default 1 check (weight between 0.5 and 2),   -- price x weight is compared; the firm is told its own
  state       text not null default 'in' check (state in ('in', 'out')),
  out_note    text,
  accepted_at timestamptz, accepted_by uuid references auth.users(id) on delete set null,
  primary key (auction_id, vendor_id)
);
create table public.rfq_bids (
  id          bigint generated always as identity primary key,
  org_id      uuid not null references public.organizations(id),
  auction_id  uuid not null references public.rfq_auctions(id) on delete cascade,
  item_id     uuid not null references public.rfq_auction_items(id) on delete cascade,
  vendor_id   uuid not null references public.vendors(id),
  stage       int not null default 1 check (stage >= 0),     -- closed round, Dutch step or Japanese round; 0 with made_by = 'start'
  amount      numeric(18,2) not null check (amount > 0),     -- in the currency of the firm
  score       numeric(18,4) not null check (score > 0),      -- what is compared
  units       jsonb not null,                                -- {line: unit price}
  made_by     text not null default 'firm' check (made_by in ('start', 'firm', 'auto', 'buyer')),
  user_id     uuid references auth.users(id) on delete set null,
  note        text,
  at          timestamptz not null default now()             -- arrival, not the moment the lock was free
);
create index rfq_bids_standing on public.rfq_bids(auction_id, item_id, vendor_id, stage desc, id desc);
create table public.rfq_bid_strikes (
  bid_id      bigint primary key references public.rfq_bids(id) on delete cascade,
  auction_id  uuid not null references public.rfq_auctions(id) on delete cascade,
  org_id      uuid not null references public.organizations(id),
  reason      text not null, asked_at timestamptz not null default now(), asked_by uuid references auth.users(id) on delete set null,
  accepted    boolean, decided_at timestamptz, decided_by uuid references auth.users(id) on delete set null
);
-- The lowest price a firm has left to the system. Nobody else learns it, the buyer neither.
create table public.rfq_auction_proxies (
  item_id     uuid not null references public.rfq_auction_items(id) on delete cascade,
  vendor_id   uuid not null references public.vendors(id),
  auction_id  uuid not null references public.rfq_auctions(id) on delete cascade,
  org_id      uuid not null references public.organizations(id),
  lowest      numeric(18,2) not null check (lowest > 0),
  set_at      timestamptz not null default now(), set_by uuid references auth.users(id) on delete set null,
  primary key (item_id, vendor_id)
);
create table public.rfq_auction_log (
  id          bigint generated always as identity primary key,
  org_id      uuid not null references public.organizations(id),
  auction_id  uuid not null references public.rfq_auctions(id) on delete cascade,
  at          timestamptz not null default now(),
  what        text not null,
  vendor_id   uuid references public.vendors(id),
  item_id     uuid references public.rfq_auction_items(id) on delete cascade,
  user_id     uuid references auth.users(id) on delete set null,
  data        jsonb not null default '{}'
);
create index rfq_auction_log_auction on public.rfq_auction_log(auction_id, id);
-- How long after the time on the clock an open part really ends. Nobody reads this: not the firms, not the buyer.
create table public.rfq_auction_ends (
  auction_id  uuid primary key references public.rfq_auctions(id) on delete cascade,
  org_id      uuid not null references public.organizations(id),
  extra_s     int not null check (extra_s >= 0)
);
select public.core_setup_table('rfq_auction_ends', null, null);
revoke all on public.rfq_auction_ends from anon, authenticated;

select public.core_setup_table(t, null, null) from unnest(array['rfq_auctions', 'rfq_auction_items', 'rfq_auction_lines', 'rfq_auction_firms', 'rfq_bids', 'rfq_bid_strikes', 'rfq_auction_proxies', 'rfq_auction_log']) t;
revoke insert, update, delete, truncate on public.rfq_auctions from anon, authenticated;
-- Prices are read only through rfq_auction_board() and sp_auction(), which know what may be shown to whom.
revoke all on public.rfq_auction_items, public.rfq_auction_lines, public.rfq_auction_firms, public.rfq_bids, public.rfq_bid_strikes, public.rfq_auction_proxies, public.rfq_auction_log from anon, authenticated;

create or replace function public.rfq_bid_keep() returns trigger language plpgsql set search_path = public as $$ begin raise exception 'A bid cannot be changed or deleted'; end $$;
create trigger aa_keep before update or delete on public.rfq_bids for each row execute function public.rfq_bid_keep();

-- People of a company who hold a permission (for notices).
create or replace function public.core_people_who(p_org uuid, p_key text, p_project uuid default null) returns setof uuid language sql stable security definer set search_path = public as $$
  select m.user_id from org_members m where m.org_id = p_org and m.status = 'active' and (_decide(m.user_id, p_org, p_key, null, p_project)).allowed
$$;

-- ───────────── Clock ─────────────
create or replace function public.rfq_auction_engine(p_kind text) returns text language sql immutable set search_path = public as $$
  select case when p_kind like 'english%' or p_kind in ('traffic_light', 'knockout', 'two_stage', 'open_sealed', 'rate') then 'english' when p_kind in ('dutch', 'japanese', 'turns') then p_kind else 'sealed' end
$$;
-- Seconds the auction has run, without the pauses.
create or replace function public.rfq_auction_run(a public.rfq_auctions) returns numeric language sql stable set search_path = public as $$
  select greatest(extract(epoch from coalesce(a.paused_at, a.ended_at, now()) - a.starts_at)::numeric - a.paused_s, 0)
$$;
-- When an English or closed auction really ends: the time on the clock, and for an open part with a random end what was drawn for it.
create or replace function public.rfq_auction_end(a public.rfq_auctions) returns timestamptz language sql stable security definer set search_path = public as $$
  select a.ends_at + coalesce((select e.extra_s from rfq_auction_ends e where e.auction_id = a.id), 0) * interval '1 second'
$$;
-- Steps a Dutch price can rise, rounds a Japanese one can fall.
create or replace function public.rfq_auction_steps(p_engine text, i public.rfq_auction_items) returns int language sql immutable set search_path = public as $$
  select case p_engine when 'dutch' then floor((i.limit_price - i.start_price) / i.step)::int when 'japanese' then floor((i.start_price - coalesce(i.limit_price, i.step)) / i.step)::int + 1 end
$$;

-- Dutch and Japanese: where every item stands now.
--   k        Dutch step (from 0) or Japanese round (from 1)      next_in  seconds until the price changes (or the item ends)
--   winner   who has won, or would win if it ended now           inside   Japanese: firms still in
create or replace function public.rfq_auction_clock(a public.rfq_auctions) returns table(item_id uuid, k int, price numeric, next_in numeric, over boolean, winner uuid, bid bigint, won_price numeric, inside int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare run numeric := rfq_auction_run(a); eng text := rfq_auction_engine(a.kind); i rfq_auction_items; m int; done int; e int;
begin
  if eng not in ('dutch', 'japanese') then return; end if;
  for i in select * from rfq_auction_items x where x.auction_id = a.id order by x.no loop
    item_id := i.id; winner := i.winner_id; bid := i.win_bid; won_price := i.win_score; over := i.closed_at is not null; inside := null; m := rfq_auction_steps(eng, i);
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

-- Rounds in turn: who may bid now. Every firm has `interval_s` in each round. The order of a round comes from the prices after the round before:
-- the highest price goes first, the lowest last, and of two equal prices the earlier one, which is ahead, speaks later.
--   pos   place of the running turn in its round      ord   the firms of the running round in their order
create or replace function public.rfq_auction_turn(a public.rfq_auctions) returns table(round int, pos int, vendor_id uuid, next_in numeric, over boolean, n int, ord uuid[])
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare run numeric := rfq_auction_run(a); slot int;
begin
  if rfq_auction_engine(a.kind) <> 'turns' then return; end if;
  select count(*)::int into n from rfq_auction_firms f where f.auction_id = a.id and f.state = 'in';
  slot := floor(run / a.interval_s)::int; over := n = 0 or slot >= a.rounds * n or a.status in ('ended', 'cancelled');
  round := least(slot / greatest(n, 1) + 1, a.rounds); pos := case when not over then slot % n + 1 end;
  select array_agg(f.vendor_id order by s.total desc nulls first, s.at desc nulls first, f.vendor_id) into ord
    from rfq_auction_firms f left join lateral (select sum(x.score) as total, max(x.at) as at from rfq_standing(a.id, round - 1) x where x.vendor_id = f.vendor_id) s on true
   where f.auction_id = a.id and f.state = 'in';
  vendor_id := case when not over then ord[pos] end; next_in := case when not over then (slot + 1) * a.interval_s - run end;
  return next;
end $$;

-- draft, waiting, soon, live, paused, closing (over, not yet recorded), between, ended, cancelled
create or replace function public.rfq_auction_phase(a public.rfq_auctions) returns text language plpgsql stable security definer set search_path = public as $$
begin
  if a.status not in ('scheduled', 'live') then return a.status; end if;
  if now() < a.starts_at then return 'soon'; end if;
  if a.paused_at is not null then return 'paused'; end if;
  if rfq_auction_engine(a.kind) in ('english', 'sealed') then return case when now() >= rfq_auction_end(a) then 'closing' else 'live' end; end if;
  if rfq_auction_engine(a.kind) = 'turns' then return case when (select t.over from rfq_auction_turn(a) t) then 'closing' else 'live' end; end if;
  return case when exists (select 1 from rfq_auction_clock(a) c where not c.over) then 'live' else 'closing' end;
end $$;

-- The price of every firm for every item, in order. p_upto leaves later closed rounds out.
create or replace function public.rfq_standing(p_auction uuid, p_upto int default null) returns table(item_id uuid, vendor_id uuid, bid_id bigint, amount numeric, score numeric, units jsonb, at timestamptz, made_by text, stage int, place int, firms int)
language sql stable security definer set search_path = public as $$
  select x.item_id, x.vendor_id, x.id, x.amount, x.score, x.units, x.at, x.made_by, x.stage, (row_number() over (partition by x.item_id order by x.score, x.at, x.id))::int, (count(*) over (partition by x.item_id))::int
    from (select distinct on (b.item_id, b.vendor_id) b.* from rfq_bids b join rfq_auction_firms f on f.auction_id = b.auction_id and f.vendor_id = b.vendor_id and f.state = 'in'
           where b.auction_id = p_auction and (p_upto is null or b.stage <= p_upto) and not exists (select 1 from rfq_bid_strikes s where s.bid_id = b.id and s.accepted)
           order by b.item_id, b.vendor_id, b.stage desc, b.id desc) x
$$;
-- Closed prices nobody may see yet: the running round, and with two envelopes everything before the opening.
create or replace function public.rfq_auction_upto(a public.rfq_auctions) returns int language sql stable set search_path = public as $$
  select case when a.kind = 'two_envelope' and a.status <> 'ended' then 0 when rfq_auction_engine(a.kind) = 'sealed' and a.status in ('scheduled', 'live') then a.round - 1 end
$$;

-- ───────────── Prices ─────────────
-- The price of a firm in the RFQ for all lines of an item (nothing, if a line has no price).
create or replace function public.rfq_start_price(p_item uuid, p_vendor uuid, out amount numeric, out units jsonb) language sql stable security definer set search_path = public as $$
  select case when bool_and(q.unit_price is not null) then round(sum(q.unit_price * l.qty), 2) end, jsonb_object_agg(l.id, q.unit_price)
    from rfq_auction_lines al join rfq_lines l on l.id = al.rfq_line_id
    left join lateral (select x.unit_price from rfq_quotes x where x.rfq_line_id = l.id and x.vendor_id = p_vendor order by x.round desc limit 1) q on true where al.item_id = p_item
$$;
-- Unit prices that make up a total: each line falls by the same share. What rounding leaves over goes to the line with the smallest quantity.
create or replace function public.rfq_units(p_item uuid, p_vendor uuid, p_amount numeric) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare base jsonb; o jsonb := '{}'; t numeric; l record; rest numeric := p_amount; small record; u numeric;
begin
  -- A discount is the same for every line: the unit prices keep the proportions of the list prices.
  select jsonb_object_agg(al.rfq_line_id, al.list_price) into base from rfq_auction_lines al join rfq_auction_items i on i.id = al.item_id join rfq_auctions a on a.id = i.auction_id where al.item_id = p_item and a.kind = 'rate';
  if base is null then select s.units into base from rfq_standing((select auction_id from rfq_auction_items where id = p_item)) s where s.item_id = p_item and s.vendor_id = p_vendor; end if;
  if base is null then select x.units into base from rfq_start_price(p_item, p_vendor) x where x.amount > 0; end if;
  select sum(coalesce((base->>r.id::text)::numeric, case when base is null then 1 else 0 end) * r.qty) into t from rfq_auction_lines al join rfq_lines r on r.id = al.rfq_line_id where al.item_id = p_item;
  if coalesce(t, 0) <= 0 then return null; end if;
  for l in select r.id, r.qty from rfq_auction_lines al join rfq_lines r on r.id = al.rfq_line_id where al.item_id = p_item order by r.qty desc, r.id loop
    u := round(coalesce((base->>l.id::text)::numeric, case when base is null then 1 else 0 end) * p_amount / t, 4);
    o := o || jsonb_build_object(l.id, u); rest := rest - u * l.qty;
    if u > 0 and l.qty > 0 then small := l; end if;
  end loop;
  if small is not null and (o->>small.id::text)::numeric + round(rest / small.qty, 4) > 0 then o := o || jsonb_build_object(small.id, (o->>small.id::text)::numeric + round(rest / small.qty, 4)); end if;
  return o;
end $$;
-- The highest price a firm may give next, in its own currency; null: any. `lead` tells that the best price is what limits it.
create or replace function public.rfq_next_top(a public.rfq_auctions, i public.rfq_auction_items, f public.rfq_auction_firms, out top numeric, out lead boolean) language plpgsql stable security definer set search_path = public as $$
declare own record; best record; c numeric := f.rate * f.weight; x numeric;
begin
  lead := false;
  select s.amount, s.place into own from rfq_standing(a.id, case when rfq_auction_engine(a.kind) = 'sealed' then a.round - 1 end) s where s.item_id = i.id and s.vendor_id = f.vendor_id;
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
-- One at a time: whoever writes to an auction waits here for the one before. What it reads afterwards is the newest state.
create or replace function public.rfq_auction_lock(p_id uuid) returns public.rfq_auctions language plpgsql security definer set search_path = public as $$
declare a rfq_auctions;
begin
  perform core_lock('rfq-auction-run:' || p_id);
  select * into a from rfq_auctions where id = p_id for update;
  return a;
end $$;
create or replace function public.rfq_auction_note(p_auction uuid, p_what text, p_data jsonb default '{}', p_vendor uuid default null, p_item uuid default null, p_at timestamptz default now()) returns void language sql security definer set search_path = public as $$
  insert into rfq_auction_log(org_id, auction_id, at, what, vendor_id, item_id, user_id, data) select org_id, id, p_at, p_what, p_vendor, p_item, auth.uid(), jsonb_strip_nulls(p_data) from rfq_auctions where id = p_auction
$$;

-- The start has come: currencies and rates are frozen, and every firm stands with its own RFQ price. The caller holds the row.
create or replace function public.rfq_auction_wake(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare a rfq_auctions; f record; i record; q record; base numeric; r numeric; cur text;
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
    for i in select id from rfq_auction_items where auction_id = p_id order by no loop
      select * into q from rfq_start_price(i.id, f.vendor_id);
      -- rate auction: an RFQ price above the list price is no discount, so such a firm starts without a price
      if q.amount > 0 and (a.kind <> 'rate' or q.amount * r <= (select z.start_price from rfq_auction_items z where z.id = i.id)) then
        insert into rfq_bids(org_id, auction_id, item_id, vendor_id, stage, amount, score, units, made_by, at) values (a.org_id, p_id, i.id, f.vendor_id, 0, q.amount, round(q.amount * r * f.weight, 4), case when a.kind = 'rate' then rfq_units(i.id, f.vendor_id, q.amount) else q.units end, 'start', a.starts_at);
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

-- Records the end: winner of each item, and the last prices as a new quote round of the RFQ. The caller holds the row.
create or replace function public.rfq_auction_settle(p_id uuid, p_note text default null) returns void language plpgsql security definer set search_path = public as $$
declare a rfq_auctions; eng text; nx int; may text := current_setting('ime.may', true); n int; fin timestamptz;
begin
  select * into a from rfq_auctions where id = p_id; eng := rfq_auction_engine(a.kind);
  if eng in ('english', 'sealed', 'turns') then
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
    select a.rfq_id, l.id, s.vendor_id, a.org_id, nx, (coalesce(pu.units, s.units)->>l.id::text)::numeric, f.currency, o.lead_days, coalesce(o.compliant, true), o.remarks, case when s.made_by = 'start' then o.round end
      from rfq_standing(p_id) s join rfq_auction_firms f on f.auction_id = p_id and f.vendor_id = s.vendor_id join rfq_auction_lines al on al.item_id = s.item_id join rfq_lines l on l.id = al.rfq_line_id
      join rfq_vendors rv on rv.rfq_id = a.rfq_id and rv.vendor_id = s.vendor_id and rv.tech_result is distinct from 'rejected'
      left join lateral (select rfq_units(i.id, i.winner_id, i.pay) as units from rfq_auction_items i where i.id = s.item_id and i.winner_id = s.vendor_id and i.pay is not null and i.pay <> s.amount) pu on true
      left join lateral (select x.lead_days, x.compliant, x.remarks, x.round from rfq_quotes x where x.rfq_line_id = l.id and x.vendor_id = s.vendor_id and x.round < nx order by x.round desc limit 1) o on true
     where s.units ? l.id::text;
  get diagnostics n = row_count;
  update rfq_vendors v set status = 'quoted', currency = f.currency from rfq_auction_firms f where f.auction_id = p_id and v.rfq_id = a.rfq_id and v.vendor_id = f.vendor_id and exists (select 1 from rfq_quotes q where q.rfq_id = a.rfq_id and q.vendor_id = f.vendor_id and q.round = nx);
  perform set_config('ime.auction', '', true), set_config('ime.may', coalesce(may, ''), true);
  update rfq_auctions set status = 'ended', ended_at = fin, end_note = p_note, paused_at = null, result_round = nx where id = p_id;
  perform rfq_auction_note(p_id, 'ended', jsonb_build_object('note', p_note, 'prices', n), null, null, fin);
  perform core_tell(a.org_id, u, 'rfq_auction', format('The auction %s is over', a.number), (select title from rfq where id = a.rfq_id), '/app/rfq/' || a.rfq_id || '?sekme=ihale', 'rfq-auction-end:' || a.id || ':' || u)
     from (select distinct x as u from unnest(array[a.manager, a.created_by, a.approved_by]) x where x is not null) t;
end $$;

-- Two stages: the end of the open part puts the second stage on the calendar. The firms accepted both at the start, so nobody is asked again.
--   two_stage    the best `keep` firms, Dutch: the price starts `depth` percent below the best price and rises in nine steps to just below it
--   open_sealed  the best firm and those within `near` percent of it, `keep` at least: one last closed price
-- Nothing follows with fewer than two firms, or when the manager ended the first stage by hand.
create or replace function public.rfq_auction_next(p_id uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare a rfq_auctions; c rfq_auctions; n int; i record; st numeric; it uuid; longest numeric;
begin
  select * into a from rfq_auctions where id = p_id;
  if a.kind not in ('two_stage', 'open_sealed') or a.status <> 'ended' or a.end_note is not null or exists (select 1 from rfq_auctions where parent_id = p_id) then return null; end if;
  if (select count(distinct s.vendor_id) from rfq_standing(p_id) s) < 2 then return null; end if;
  select coalesce(max(no), 0) + 1 into n from rfq_auctions where rfq_id = a.rfq_id;
  insert into rfq_auctions(org_id, rfq_id, no, number, kind, scope, status, manager, currency, note, starts_at, duration_s, interval_s, level, rounds, ext_max, proxies, step_kind, step, big_drop, parent_id, asked_at, asked_by, approved_at, approved_by, created_by)
    values (a.org_id, a.rfq_id, n, a.number || '-2', case a.kind when 'two_stage' then 'dutch' else 'sealed' end, a.scope, 'scheduled', a.manager, a.currency, a.note, now() + a.gap_s * interval '1 second', coalesce(a.final_s, 300), a.interval_s, 0, 1, 0, false,
            a.step_kind, a.step, a.big_drop, a.id, a.asked_at, a.asked_by, a.approved_at, a.approved_by, a.created_by) returning * into c;
  for i in select x.*, s.score as best from rfq_auction_items x join rfq_standing(p_id) s on s.item_id = x.id and s.place = 1 where x.auction_id = p_id order by x.no loop
    st := greatest(round(i.best * a.depth / 1000, 2), 0.01);
    insert into rfq_auction_items(org_id, auction_id, no, name, target, start_price, step, limit_price)
      values (a.org_id, c.id, i.no, i.name, i.target, case when c.kind = 'dutch' then round(i.best, 2) - 10 * st end, case when c.kind = 'dutch' then st end, case when c.kind = 'dutch' then round(i.best, 2) - st end) returning id into it;
    insert into rfq_auction_lines(auction_id, rfq_line_id, item_id, org_id) select c.id, l.rfq_line_id, it, a.org_id from rfq_auction_lines l where l.item_id = i.id;
  end loop;
  insert into rfq_auction_firms(auction_id, vendor_id, org_id, weight, accepted_at, accepted_by)
    select c.id, f.vendor_id, a.org_id, f.weight, f.accepted_at, f.accepted_by from rfq_auction_firms f
     where f.auction_id = p_id and f.state = 'in' and exists (select 1 from rfq_standing(p_id) s left join rfq_standing(p_id) b on b.item_id = s.item_id and b.place = 1
                    where s.vendor_id = f.vendor_id and (s.place <= coalesce(a.keep, 3) or (a.kind = 'open_sealed' and s.score <= b.score * (1 + coalesce(a.near, 10) / 100))));
  select max(rfq_auction_steps('dutch', x) + 1) * c.interval_s into longest from rfq_auction_items x where x.auction_id = c.id and c.kind = 'dutch';
  update rfq_auctions set ends_at = starts_at + coalesce(longest, duration_s) * interval '1 second' where id = c.id;
  perform rfq_auction_note(p_id, 'next_stage', jsonb_build_object('number', c.number, 'starts_at', c.starts_at));
  perform rfq_auction_note(c.id, 'scheduled', jsonb_build_object('starts_at', c.starts_at, 'stage', 2));
  return c.id;
end $$;

-- Writes down what the clock has already decided. Anybody may call it; it can only do what is due.
-- A few seconds pass before the end is recorded: a bid that arrived in time may still be waiting for its turn.
create or replace function public.rfq_auction_tick(p_id uuid) returns text language plpgsql security definer set search_path = public as $$
declare a rfq_auctions; eng text;
begin
  select * into a from rfq_auctions where id = p_id and status in ('scheduled', 'live') and starts_at <= now() for update skip locked;
  if a.id is null then return null; end if;
  if a.status = 'scheduled' then perform rfq_auction_wake(p_id); select * into a from rfq_auctions where id = p_id; end if;
  eng := rfq_auction_engine(a.kind);
  if a.paused_at is null and rfq_auction_phase(a) = 'closing' and (eng not in ('english', 'sealed') or now() >= rfq_auction_end(a) + interval '3 seconds') then
    if a.kind = 'two_envelope' or (a.kind = 'sealed_rounds' and a.round < a.rounds) then
      update rfq_auctions set status = 'between' where id = p_id; perform rfq_auction_note(p_id, 'round_over', jsonb_build_object('round', a.round), null, null, a.ends_at);
      perform core_tell(a.org_id, a.manager, 'rfq_auction', format('Round %s of the auction %s is over', a.round, a.number), (select title from rfq where id = a.rfq_id), '/app/rfq/' || a.rfq_id || '?sekme=ihale', 'rfq-auction-round:' || a.id || ':' || a.round);
    else perform rfq_auction_settle(p_id); perform rfq_auction_next(p_id); end if;
  end if;
  return (select status from rfq_auctions where id = p_id);
end $$;
create or replace function public.rfq_auction_due() returns int language plpgsql security definer set search_path = public as $$
declare i uuid; n int := 0;
begin
  for i in select id from rfq_auctions where status in ('scheduled', 'live') and starts_at <= now() loop perform rfq_auction_tick(i); n := n + 1; end loop;
  return n;
end $$;

-- ───────────── Bidding ─────────────
-- Firms that left their lowest price to the system go on by themselves until only one is left. Worked out in one go: the others end at their lowest price, the last one just below the next.
create or replace function public.rfq_auction_duel(p_auction uuid, p_item uuid) returns int language plpgsql security definer set search_path = public as $$
declare a rfq_auctions; i rfq_auction_items; d jsonb; x record; w record; lead_at numeric; second numeric; amt numeric; n int := 0;
begin
  select * into a from rfq_auctions where id = p_auction; select * into i from rfq_auction_items where id = p_item;
  if not a.proxies or not exists (select 1 from rfq_auction_proxies where item_id = p_item) then return 0; end if;
  -- reserve: how low a firm would go. For those without an automatic bid it is the price they have given.
  select jsonb_agg(to_jsonb(q)) into d from (
    select f.vendor_id as vendor, o.auto, case when o.auto then p.lowest * f.rate * f.weight else s.score end as reserve, p.lowest, t.top, f.rate * f.weight as factor, p.set_at, coalesce(s.place = 1, false) as leads, s.score as stands
      from rfq_auction_firms f left join rfq_standing(p_auction) s on s.item_id = p_item and s.vendor_id = f.vendor_id left join rfq_auction_proxies p on p.item_id = p_item and p.vendor_id = f.vendor_id
      cross join lateral rfq_next_top(a, i, f) t cross join lateral (select p.lowest is not null and p.lowest <= coalesce(t.top, 'infinity') as auto) o
     where f.auction_id = p_auction and f.state = 'in' and (s.score is not null or p.lowest is not null)) q;
  select coalesce(min(z.stands), 'infinity') into lead_at from jsonb_to_recordset(d) as z(stands numeric, leads boolean) where z.leads;
  -- Nobody but the leader is willing to go below the best price: nothing happens.
  if not exists (select 1 from jsonb_to_recordset(d) as z(auto boolean, leads boolean, reserve numeric) where z.auto and not z.leads and z.reserve < lead_at) then return 0; end if;
  select * into w from jsonb_to_recordset(d) as z(vendor uuid, auto boolean, reserve numeric, lowest numeric, top numeric, factor numeric, set_at timestamptz, leads boolean, stands numeric) where z.reserve is not null order by z.reserve, z.auto desc, z.set_at, z.vendor limit 1;
  select min(z.reserve) into second from jsonb_to_recordset(d) as z(vendor uuid, reserve numeric) where z.vendor <> w.vendor;
  amt := greatest(w.lowest, least(w.top, trunc(case when second is null then w.top * w.factor when a.step_kind = 'pct' then second * (1 - a.step / 100) else second - a.step end / w.factor - case when a.step = 0 then 0.01 else 0 end, 2)));
  for x in select * from jsonb_to_recordset(d) as z(vendor uuid, auto boolean, reserve numeric, lowest numeric, factor numeric, set_at timestamptz, leads boolean, stands numeric)
            where z.auto and (z.vendor = w.vendor or z.leads or z.reserve < lead_at) order by case when z.reserve = w.reserve then z.set_at end nulls first, z.vendor = w.vendor, z.reserve desc, z.vendor loop
    if x.vendor = w.vendor and w.leads and w.stands < coalesce(second, 'infinity') then continue; end if;   -- already ahead of what anybody else would give
    insert into rfq_bids(org_id, auction_id, item_id, vendor_id, stage, amount, score, units, made_by)
      select a.org_id, a.id, i.id, x.vendor, 1, v, round(v * x.factor, 4), rfq_units(i.id, x.vendor, v), 'auto' from (select case when x.vendor = w.vendor then amt else x.lowest end as v) q;
    n := n + 1;
  end loop;
  return n;
end $$;

-- One bid. The caller has checked who bids; this looks at the clock and the rules. Answer: {state: ok | ask | no}; a refusal is no error, the page explains it with `why`.
-- p_saw: the Dutch price or the Japanese round the person had on the screen.
create or replace function public.rfq_bid_put(p_item uuid, p_vendor uuid, p_amount numeric, p_units jsonb, p_sure boolean, p_saw numeric, p_by text, p_note text default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare a rfq_auctions; i rfq_auction_items; f rfq_auction_firms; eng text; ph text; c record; t record; amt numeric; u jsonb; fac numeric; price numeric; kk int; own numeric; n bigint; later boolean := false; x record;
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
    if amt > t.top then return jsonb_strip_nulls(jsonb_build_object('state', 'no', 'why', case when t.lead then 'lead' else 'high' end, 'max', case when not t.lead or a.level >= 5 then t.top end)); end if;
    select s.amount into own from rfq_standing(a.id, case when eng = 'sealed' then a.round - 1 end) s where s.item_id = p_item and s.vendor_id = p_vendor;
    if own is not null and amt < own * (1 - a.big_drop / 100) and not coalesce(p_sure, false) then return jsonb_build_object('state', 'ask', 'from', own, 'to', amt, 'pct', round(100 * (1 - amt / own), 1)); end if;
    insert into rfq_bids(org_id, auction_id, item_id, vendor_id, stage, amount, score, units, made_by, user_id, note) values (a.org_id, a.id, p_item, p_vendor, case eng when 'sealed' then a.round when 'turns' then kk else 1 end, amt, round(amt * fac, 4), u, p_by, auth.uid(), p_note) returning id into n;
    if eng = 'english' then perform rfq_auction_after(a.id, p_item); end if;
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

-- After a price has changed in a falling auction: automatic bids, more time, the level at the target.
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
     and not exists (select 1 from rfq_auction_items i left join rfq_standing(p_auction) s on s.item_id = i.id and s.place = 1 where i.auction_id = p_auction and i.target is not null and coalesce(s.score, 'infinity') > i.target) then
    update rfq_auctions set level = target_level where id = p_auction;
    perform rfq_auction_note(p_auction, 'level', jsonb_build_object('from', a.level, 'to', a.target_level, 'why', 'target'));
  end if;
end $$;

-- The firm of the caller in an auction it takes part in.
create or replace function public.sp_bidder(p_auction uuid) returns uuid language plpgsql stable security definer set search_path = public as $$
declare v uuid;
begin
  v := sp_mine((select rfq_id from rfq_auctions where id = p_auction));
  if not exists (select 1 from rfq_auctions a join rfq_auction_firms f on f.auction_id = a.id and f.vendor_id = v where a.id = p_auction and a.status not in ('draft', 'waiting')) then raise exception 'The auction was not found' using errcode = 'P0002'; end if;
  return v;
end $$;
create or replace function public.sp_bid(p_item uuid, p_amount numeric default null, p_units jsonb default null, p_sure boolean default false, p_saw numeric default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare v uuid := sp_bidder((select auction_id from rfq_auction_items where id = p_item));
begin return rfq_bid_put(p_item, v, p_amount, p_units, p_sure, p_saw, 'firm') - 'id'; end $$;   -- the number of the row stays here: its gaps would tell how often the others bid

-- "I take part and accept the rules", or not.
create or replace function public.sp_auction_accept(p_auction uuid, p_yes boolean default true) returns void language plpgsql security definer set search_path = public as $$
declare v uuid := sp_bidder(p_auction); a record; nm text;
begin
  select id, rfq_id, number, status, org_id, manager into a from rfq_auctions where id = p_auction;
  if a.status not in ('scheduled', 'live', 'between') then raise exception 'The auction is over'; end if;
  update rfq_auction_firms set accepted_at = case when p_yes then coalesce(accepted_at, now()) end, accepted_by = case when p_yes then coalesce(accepted_by, auth.uid()) end where auction_id = p_auction and vendor_id = v;
  if p_yes then update rfq_invites set answer = 'yes', answered_at = coalesce(answered_at, now()), answered_by = coalesce(answered_by, auth.uid()), terms_at = coalesce(terms_at, now()), terms_by = coalesce(terms_by, auth.uid()) where rfq_id = a.rfq_id and vendor_id = v; end if;
  perform rfq_auction_note(p_auction, case when p_yes then 'joined' else 'declined' end, '{}', v);
  select name into nm from vendors where id = v;
  perform core_tell(a.org_id, a.manager, 'rfq_auction', case when p_yes then format('%s takes part in the auction', nm) else format('%s does not take part in the auction', nm) end, a.number, '/app/rfq/' || a.rfq_id || '?sekme=ihale', 'rfq-auction-join:' || p_auction || ':' || v || ':' || p_yes);
end $$;

-- The lowest price the system may go down to for the firm; null switches it off.
create or replace function public.sp_auto(p_item uuid, p_lowest numeric) returns jsonb language plpgsql security definer set search_path = public as $$
declare a rfq_auctions; i rfq_auction_items; f rfq_auction_firms; v uuid; t record;
begin
  select * into i from rfq_auction_items where id = p_item; v := sp_bidder(i.auction_id);
  a := rfq_auction_lock(i.auction_id);
  if rfq_auction_engine(a.kind) <> 'english' or not a.proxies then raise exception 'This auction has no automatic bidding'; end if;
  if p_lowest is null then delete from rfq_auction_proxies where item_id = p_item and vendor_id = v; return jsonb_build_object('state', 'ok'); end if;
  if a.status = 'scheduled' and now() >= a.starts_at then perform rfq_auction_wake(a.id); select * into a from rfq_auctions where id = a.id; end if;
  select * into f from rfq_auction_firms where auction_id = a.id and vendor_id = v;
  if rfq_auction_phase(a) <> 'live' then return jsonb_build_object('state', 'no', 'why', rfq_auction_phase(a)); end if;
  if f.state = 'out' then return jsonb_build_object('state', 'no', 'why', 'out'); end if;
  if f.accepted_at is null then return jsonb_build_object('state', 'no', 'why', 'accept'); end if;
  select * into t from rfq_next_top(a, i, f);
  if p_lowest <= 0 or (not t.lead and p_lowest > t.top) then return jsonb_build_object('state', 'no', 'why', 'high', 'max', t.top); end if;
  insert into rfq_auction_proxies(item_id, vendor_id, auction_id, org_id, lowest, set_by) values (p_item, v, a.id, a.org_id, round(p_lowest, 2), auth.uid())
    on conflict (item_id, vendor_id) do update set lowest = excluded.lowest, set_at = now(), set_by = excluded.set_by;
  perform rfq_auction_after(a.id, p_item, exists (select 1 from rfq_auction_duel(a.id, p_item) d where d > 0));
  return jsonb_build_object('state', 'ok');
end $$;

-- "I typed it wrong": the manager decides. Until then the bid counts.
create or replace function public.sp_take_back(p_auction uuid, p_no int, p_reason text) returns void language plpgsql security definer set search_path = public as $$
declare b record; a rfq_auctions; v uuid := sp_bidder(p_auction); nm text;
begin
  a := rfq_auction_lock(p_auction);
  select q.* into b from (select x.id, x.item_id, x.made_by, row_number() over (order by x.id) as n from rfq_bids x where x.auction_id = p_auction and x.vendor_id = v) q where q.n = p_no;
  if b.id is null or b.made_by = 'start' then raise exception 'The bid was not found' using errcode = 'P0002'; end if;
  if a.status not in ('live', 'between') or rfq_auction_engine(a.kind) not in ('english', 'sealed', 'turns') then raise exception 'This bid can no longer be taken back'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'Write the reason'; end if;
  insert into rfq_bid_strikes(bid_id, auction_id, org_id, reason, asked_by) values (b.id, a.id, a.org_id, left(btrim(p_reason), 500), auth.uid()) on conflict do nothing;
  if not found then return; end if;
  delete from rfq_auction_proxies where item_id = b.item_id and vendor_id = v;   -- the limit may be the same slip
  perform rfq_auction_note(a.id, 'strike_asked', jsonb_build_object('bid', b.id, 'reason', left(btrim(p_reason), 500)), v, b.item_id);
  select name into nm from vendors where id = v;
  perform core_tell(a.org_id, a.manager, 'rfq_auction', format('%s asks to take a bid back', nm), left(btrim(p_reason), 200), '/app/rfq/' || a.rfq_id || '?sekme=ihale', 'rfq-strike:' || b.id);
end $$;
-- Japanese: "we stop here". Not confirming has the same effect; this only tells the manager earlier.
create or replace function public.sp_leave(p_item uuid) returns void language plpgsql security definer set search_path = public as $$
declare aid uuid := (select auction_id from rfq_auction_items where id = p_item); v uuid := sp_bidder(aid);
begin
  if not exists (select 1 from rfq_auction_log where auction_id = aid and item_id = p_item and vendor_id = v and what = 'left') then perform rfq_auction_note(aid, 'left', '{}', v, p_item); end if;
end $$;

-- ───────────── Preparing ─────────────
-- Saves the plan. p: {kind, scope, currency, manager, note, starts_at, duration_s, ..., items: [{name, lines: [], start, step, limit, target}], firms: [{vendor, weight}]}.
-- A plan that was already approved goes back to draft: the rules a firm has accepted are not changed behind its back.
create or replace function public.rfq_auction_save(p_rfq uuid, p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare r rfq := rfq_own(p_rfq, 'procurement.auctions.change'); a rfq_auctions; n int; it jsonb; i rfq_auction_items; eng text; x record; no_ int := 0; cur text; was text;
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
    kind = coalesce(p->>'kind', kind), scope = coalesce(p->>'scope', scope), note = case when p ? 'note' then nullif(btrim(p->>'note'), '') else note end, manager = coalesce((p->>'manager')::uuid, manager),
    starts_at = case when p ? 'starts_at' then (nullif(p->>'starts_at', ''))::timestamptz else starts_at end, duration_s = coalesce((p->>'duration_s')::int, duration_s),
    ext_window_s = coalesce((p->>'ext_window_s')::int, ext_window_s), ext_s = coalesce((p->>'ext_s')::int, ext_s), ext_max = case when coalesce(p->>'kind', kind) = 'open_sealed' then 0 else coalesce((p->>'ext_max')::int, ext_max) end,
    step_kind = coalesce(p->>'step_kind', step_kind), step = coalesce((p->>'step')::numeric, step), big_drop = coalesce((p->>'big_drop')::numeric, big_drop),
    interval_s = coalesce((p->>'interval_s')::int, interval_s), rounds = case coalesce(p->>'kind', kind) when 'sealed_rounds' then coalesce((p->>'rounds')::int, greatest(rounds, 2)) when 'turns' then coalesce((p->>'rounds')::int, case when kind = 'turns' then rounds end, 3) else 1 end, until_none = coalesce((p->>'until_none')::boolean, until_none),
    keep = case when coalesce(p->>'kind', kind) in ('knockout', 'two_stage', 'open_sealed') then coalesce((p->>'keep')::int, keep, 3) end,
    gap_s = coalesce((p->>'gap_s')::int, gap_s), depth = case when coalesce(p->>'kind', kind) = 'two_stage' then coalesce((p->>'depth')::numeric, depth, 10) end,
    near = case when coalesce(p->>'kind', kind) = 'open_sealed' then coalesce((p->>'near')::numeric, near, 10) end, random_s = case when coalesce(p->>'kind', kind) = 'open_sealed' then coalesce((p->>'random_s')::int, random_s, 600) end,
    final_s = case when coalesce(p->>'kind', kind) = 'open_sealed' then coalesce((p->>'final_s')::int, final_s, 300) end,
    level = coalesce((p->>'level')::int, case coalesce(p->>'kind', kind) when 'english_price' then 5 when 'english_beat' then 5 when 'traffic_light' then 1 when 'sealed' then 0 when 'vickrey' then 0 when 'sealed_rounds' then 2 when 'two_envelope' then 0 when 'turns' then 6 else 2 end),
    target_level = case when p ? 'target_level' then (nullif(p->>'target_level', ''))::int else target_level end, yellow = coalesce((p->>'yellow')::numeric, yellow), proxies = case when coalesce(p->>'kind', kind) = 'rate' then false else coalesce((p->>'proxies')::boolean, proxies) end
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
        values (a.org_id, a.id, no_, left(coalesce(nullif(btrim(it->>'name'), ''), r.title, r.number), 300), (it->>'start')::numeric, (it->>'step')::numeric, (it->>'limit')::numeric, (it->>'target')::numeric) returning * into i;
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
    if eng in ('dutch', 'japanese') then
      if i.start_price is null or i.step is null then raise exception 'Enter the first price and the step of %', i.name; end if;
      if eng = 'dutch' and coalesce(i.limit_price, 0) < i.start_price then raise exception 'The highest price of % must be above the first price', i.name; end if;
      if eng = 'japanese' and i.limit_price > i.start_price then raise exception 'The lowest price of % must be below the first price', i.name; end if;
      if rfq_auction_steps(eng, i) > 2000 then raise exception 'The step of % is too small', i.name; end if;
    end if;
  end loop;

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

-- Mails to the firms of an auction. p_who: all · open (has not accepted the rules) · away (is not on the page now) · won
create or replace function public.rfq_auction_mails(p_id uuid, p_who text default 'all') returns jsonb language plpgsql security definer set search_path = public as $$
declare f record; o jsonb := '[]';
begin
  for f in select a.rfq_id, x.vendor_id from rfq_auctions a join rfq_auction_firms x on x.auction_id = a.id left join rfq_invites i on i.rfq_id = a.rfq_id and i.vendor_id = x.vendor_id
            where a.id = p_id and x.state = 'in' and (p_who <> 'open' or x.accepted_at is null) and (p_who <> 'won' or exists (select 1 from rfq_auction_items w where w.auction_id = a.id and w.winner_id = x.vendor_id)) and (p_who <> 'away' or coalesce(i.seen_at, '-infinity') < now() - interval '2 minutes') order by x.vendor_id loop
    o := o || rfq_mail_rows(f.rfq_id, f.vendor_id, 'auction');
  end loop;
  return o;
end $$;

-- Puts an approved plan on the calendar and tells the firms. The caller holds the row.
create or replace function public.rfq_auction_schedule(p_id uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare a rfq_auctions; eng text; longest numeric;
begin
  select * into a from rfq_auctions where id = p_id; eng := rfq_auction_engine(a.kind);
  if a.starts_at is null then raise exception 'Enter when the auction starts'; end if;
  if a.starts_at < now() - interval '1 minute' then raise exception 'The start of the auction is in the past'; end if;
  if rfq_is_sealed(a.rfq_id) and rfq_closes(a.rfq_id) > a.starts_at then raise exception 'The auction can start only after the closed quotes have been opened'; end if;
  if not exists (select 1 from rfq_auction_firms where auction_id = p_id and state = 'in') then raise exception 'Choose the firms of the auction'; end if;
  if a.kind = 'knockout' and (select count(*) from rfq_auction_firms where auction_id = p_id and state = 'in') <= a.keep then raise exception 'An elimination needs more firms than go on'; end if;
  select max(case eng when 'dutch' then rfq_auction_steps(eng, i) + 1 when 'japanese' then rfq_auction_steps(eng, i) end) * a.interval_s into longest from rfq_auction_items i where i.auction_id = p_id;
  if eng = 'turns' then select a.rounds * a.interval_s * count(*) into longest from rfq_auction_firms where auction_id = p_id and state = 'in'; end if;
  update rfq_auctions set status = 'scheduled', approved_at = now(), approved_by = auth.uid(), starts_at = greatest(starts_at, now()), ends_at = greatest(starts_at, now()) + coalesce(longest, duration_s) * interval '1 second',
         paused_at = null, paused_s = 0, ext_count = 0, round = 1, reminded_at = null where id = p_id returning * into a;
  update rfq_invites i set sent_at = coalesce(i.sent_at, now()), invited_by = coalesce(i.invited_by, auth.uid()) from rfq_auction_firms f where f.auction_id = p_id and f.state = 'in' and i.rfq_id = a.rfq_id and i.vendor_id = f.vendor_id;
  delete from rfq_auction_ends where auction_id = p_id;
  if a.kind = 'open_sealed' then insert into rfq_auction_ends(auction_id, org_id, extra_s) values (p_id, a.org_id, floor(random() * (a.random_s + 1))::int); end if;
  perform rfq_auction_note(p_id, 'scheduled', jsonb_build_object('starts_at', a.starts_at));
  return rfq_auction_mails(p_id);
end $$;

-- The plan is ready: on the calendar at once if the person may decide that, otherwise it waits for somebody who may. `again`: the firms knew an earlier plan and have to accept this one.
create or replace function public.rfq_auction_ask(p_id uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare a rfq_auctions; r rfq; u uuid; again boolean := exists (select 1 from rfq_auction_log where auction_id = p_id and what = 'scheduled');
begin
  a := rfq_auction_lock(p_id); r := rfq_own(a.rfq_id, 'procurement.auctions.change');
  if a.status <> 'draft' then raise exception 'This auction is not a draft any more'; end if;
  if has_perm(a.org_id, 'procurement.auctions.start', null, r.project_id) then return jsonb_build_object('state', 'scheduled', 'again', again, 'mails', rfq_auction_schedule(p_id)); end if;
  if a.starts_at is null then raise exception 'Enter when the auction starts'; end if;
  if not exists (select 1 from rfq_auction_firms where auction_id = p_id and state = 'in') then raise exception 'Choose the firms of the auction'; end if;
  update rfq_auctions set status = 'waiting', asked_at = now(), asked_by = auth.uid() where id = p_id;
  perform rfq_auction_note(p_id, 'asked');
  for u in select core_people_who(a.org_id, 'procurement.auctions.start', r.project_id) loop
    perform core_tell(a.org_id, u, 'rfq_auction', format('The auction %s waits for your permission to start', a.number), r.title, '/app/rfq/' || r.id || '?sekme=ihale', 'rfq-auction-ask:' || p_id || ':' || u || ':' || extract(epoch from now())::bigint);
  end loop;
  return jsonb_build_object('state', 'waiting', 'mails', '[]'::jsonb);
end $$;
create or replace function public.rfq_auction_approve(p_id uuid, p_yes boolean, p_note text default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare a rfq_auctions; r rfq; mails jsonb := '[]'; again boolean := exists (select 1 from rfq_auction_log where auction_id = p_id and what = 'scheduled');
begin
  a := rfq_auction_lock(p_id); r := rfq_own(a.rfq_id, 'procurement.auctions.start');
  if a.status <> 'waiting' then raise exception 'This auction does not wait for a permission'; end if;
  if p_yes then mails := rfq_auction_schedule(p_id);
  else
    if length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'Write the reason'; end if;
    update rfq_auctions set status = 'draft', asked_at = null, asked_by = null where id = p_id; perform rfq_auction_note(p_id, 'refused', jsonb_build_object('note', left(btrim(p_note), 500)));
  end if;
  perform core_tell(a.org_id, a.asked_by, 'rfq_auction', case when p_yes then format('The auction %s may start', a.number) else format('The auction %s may not start yet', a.number) end, coalesce(nullif(btrim(p_note), ''), r.title), '/app/rfq/' || r.id || '?sekme=ihale', 'rfq-auction-answer:' || p_id || ':' || extract(epoch from now())::bigint);
  return jsonb_build_object('state', (select status from rfq_auctions where id = p_id), 'again', again, 'mails', mails);
end $$;

-- Colleagues who may run an auction of this RFQ.
create or replace function public.rfq_auction_people(p_rfq uuid) returns table(id uuid, name text) language plpgsql stable security definer set search_path = public as $$
declare r rfq := rfq_own(p_rfq, 'procurement.auctions.change');
begin
  return query select p.id, coalesce(nullif(btrim(concat_ws(' ', p.first_name, p.last_name)), ''), p.email) from core_people_who(r.org_id, 'procurement.auctions.change', r.project_id) u join profiles p on p.id = u where p.kind = 'staff' order by 2, 1;
end $$;

-- Before the start: firms that have not accepted the rules hear of them once more.
create or replace function public.rfq_auction_remind(p_id uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare a rfq_auctions; n int;
begin
  a := rfq_auction_lock(p_id); perform rfq_own(a.rfq_id, 'procurement.auctions.change');
  if a.status <> 'scheduled' or a.starts_at <= now() then raise exception 'The auction has already started'; end if;
  if greatest(a.approved_at, a.reminded_at) > now() - interval '1 hour' then raise exception 'The firms were told less than an hour ago'; end if;
  select count(*) into n from rfq_auction_firms where auction_id = p_id and state = 'in' and accepted_at is null;
  update rfq_auctions set reminded_at = now() where id = p_id; perform rfq_auction_note(p_id, 'reminded', jsonb_build_object('firms', n));
  return jsonb_build_object('firms', n, 'starts', a.starts_at, 'mails', rfq_auction_mails(p_id, 'open'));
end $$;
-- The morning job of the site (service key): auctions of the next day and a half. With one run a day the firms hear of it the day before and on the same morning.
create or replace function public.rfq_auction_remind_due() returns jsonb language plpgsql security definer set search_path = public as $$
declare a rfq_auctions; m jsonb; o jsonb := '[]';
begin
  for a in select * from rfq_auctions where status = 'scheduled' and starts_at > now() and starts_at <= now() + interval '36 hours' and greatest(approved_at, reminded_at) < now() - interval '12 hours' order by starts_at, id limit 200 for update skip locked loop
    update rfq_auctions set reminded_at = now() where id = a.id; m := rfq_auction_mails(a.id);
    perform core_tell(a.org_id, a.manager, 'rfq_auction', format('The auction %s starts on %s', a.number, to_char(a.starts_at at time zone coalesce(r.time_zone, 'Europe/Istanbul'), 'DD.MM. HH24:MI')), r.title, '/app/rfq/' || r.id || '?sekme=ihale', 'rfq-auction-soon:' || a.id || ':' || core_today()) from rfq r where r.id = a.rfq_id;
    if jsonb_array_length(m) > 0 then o := o || jsonb_build_object('facts', rfq_facts(a.rfq_id), 'starts', a.starts_at, 'mails', m); end if;
  end loop;
  return o;
end $$;

-- ───────────── Running it ─────────────
-- level {level} · pause {note} · resume · longer {seconds, note} · end {note} · cancel {note} · start_now · out {vendor, note} · back {vendor} · manager {user} · strike {bid, ok} · next_round {seconds, keep: []} · open
create or replace function public.rfq_auction_act(p_id uuid, p_act text, p jsonb default '{}') returns jsonb language plpgsql security definer set search_path = public as $$
declare a rfq_auctions; r rfq; eng text; why text := left(nullif(btrim(p->>'note'), ''), 500); v uuid; b record; s int; lead_bid bigint; mails jsonb := '[]';
begin
  a := rfq_auction_lock(p_id); r := rfq_own(a.rfq_id, 'procurement.auctions.change');
  if a.manager is distinct from auth.uid() and not has_perm(a.org_id, 'procurement.auctions.start', null, r.project_id) then raise exception 'Only the manager of this auction can do this' using errcode = '42501'; end if;
  if a.status = 'scheduled' and now() >= a.starts_at then perform rfq_auction_wake(p_id); select * into a from rfq_auctions where id = p_id; end if;
  eng := rfq_auction_engine(a.kind);
  if a.status in ('ended', 'cancelled') then raise exception 'The auction is over'; end if;
  if p_act in ('pause', 'longer', 'end', 'cancel', 'out') and length(coalesce(why, '')) < 3 then raise exception 'Write the reason'; end if;

  if p_act = 'level' then
    if (p->>'level')::int is null or (p->>'level')::int not between 0 and 7 then raise exception 'Unknown value'; end if;
    if (p->>'level')::int = a.level then return '{}'; end if;
    update rfq_auctions set level = (p->>'level')::int where id = p_id; perform rfq_auction_note(p_id, 'level', jsonb_build_object('from', a.level, 'to', (p->>'level')::int));
  elsif p_act = 'manager' then
    v := (p->>'user')::uuid;
    if not exists (select 1 from core_people_who(a.org_id, 'procurement.auctions.change', r.project_id) u where u = v) then raise exception 'The auction manager must be a colleague with an active account'; end if;
    update rfq_auctions set manager = v where id = p_id; perform rfq_auction_note(p_id, 'manager', jsonb_build_object('to', v));
    perform core_tell(a.org_id, v, 'rfq_auction', format('You manage the auction %s', a.number), r.title, '/app/rfq/' || r.id || '?sekme=ihale');
  elsif p_act = 'start_now' then
    if a.status <> 'scheduled' then raise exception 'The auction has already started'; end if;
    if rfq_is_sealed(a.rfq_id) then raise exception 'The auction can start only after the closed quotes have been opened'; end if;
    update rfq_auctions set ends_at = ends_at - (starts_at - now()), starts_at = now() where id = p_id; perform rfq_auction_note(p_id, 'start_now'); perform rfq_auction_wake(p_id);
  elsif p_act = 'pause' then
    if a.status <> 'live' or a.paused_at is not null or rfq_auction_phase(a) <> 'live' then raise exception 'The auction is not running'; end if;
    update rfq_auctions set paused_at = now() where id = p_id; perform rfq_auction_note(p_id, 'paused', jsonb_build_object('note', why));
  elsif p_act = 'resume' then
    if a.paused_at is null then raise exception 'The auction is not paused'; end if;
    update rfq_auctions set ends_at = ends_at + (now() - paused_at), paused_s = paused_s + extract(epoch from now() - paused_at)::numeric, paused_at = null where id = p_id; perform rfq_auction_note(p_id, 'resumed');
  elsif p_act = 'longer' then
    s := (p->>'seconds')::int;
    if eng not in ('english', 'sealed') or a.status not in ('scheduled', 'live') or rfq_auction_phase(a) = 'closing' then raise exception 'The time of this auction cannot be extended'; end if;
    if s is null or s not between 60 and 1209600 then raise exception 'Unknown value'; end if;
    update rfq_auctions set ends_at = ends_at + s * interval '1 second', duration_s = least(duration_s + s, 1209600) where id = p_id; perform rfq_auction_note(p_id, 'longer', jsonb_build_object('seconds', s, 'note', why));
  elsif p_act = 'cancel' then
    if a.status not in ('draft', 'waiting') then mails := rfq_auction_mails(p_id); end if;
    update rfq_auctions set status = 'cancelled', ended_at = now(), end_note = why, paused_at = null where id = p_id; perform rfq_auction_note(p_id, 'cancelled', jsonb_build_object('note', why));
  elsif p_act in ('out', 'back') then
    v := (p->>'vendor')::uuid;
    update rfq_auction_firms set state = case when p_act = 'out' then 'out' else 'in' end, out_note = case when p_act = 'out' then why end where auction_id = p_id and vendor_id = v and state <> case when p_act = 'out' then 'out' else 'in' end;
    if not found then raise exception 'Supplier not found' using errcode = 'P0002'; end if;
    if p_act = 'out' then delete from rfq_auction_proxies where auction_id = p_id and vendor_id = v; end if;
    perform rfq_auction_note(p_id, p_act, jsonb_build_object('note', why), v);
  elsif p_act = 'strike' then
    select x.*, t.bid_id, t.accepted into b from rfq_bids x join rfq_bid_strikes t on t.bid_id = x.id where x.id = (p->>'bid')::bigint and x.auction_id = p_id;
    if b.bid_id is null or b.accepted is not null then raise exception 'There is no open request for this bid'; end if;
    select st.bid_id into lead_bid from rfq_standing(p_id) st where st.item_id = b.item_id and st.place = 1;
    update rfq_bid_strikes set accepted = coalesce((p->>'ok')::boolean, false), decided_at = now(), decided_by = auth.uid() where bid_id = b.id;
    perform rfq_auction_note(p_id, case when coalesce((p->>'ok')::boolean, false) then 'struck' else 'strike_refused' end, jsonb_build_object('bid', b.id), b.vendor_id, b.item_id);
    -- The leading price is gone shortly before the end: the others get time to answer.
    if coalesce((p->>'ok')::boolean, false) and eng = 'english' and a.status = 'live' and a.paused_at is null then perform rfq_auction_after(p_id, b.item_id, lead_bid = b.id); end if;
  elsif p_act = 'next_round' then
    if a.status <> 'between' or a.kind <> 'sealed_rounds' or a.round >= a.rounds then raise exception 'There is no further round'; end if;
    if jsonb_array_length(coalesce(p->'keep', '[]')) > 0 then
      for v in select vendor_id from rfq_auction_firms where auction_id = p_id and state = 'in' and vendor_id::text not in (select jsonb_array_elements_text(p->'keep')) loop
        update rfq_auction_firms set state = 'out', out_note = 'round' where auction_id = p_id and vendor_id = v; perform rfq_auction_note(p_id, 'out', jsonb_build_object('why', 'round', 'round', a.round), v);
      end loop;
    end if;
    if not exists (select 1 from rfq_auction_firms where auction_id = p_id and state = 'in') then raise exception 'Choose the firms of the auction'; end if;
    update rfq_auctions set status = 'live', round = round + 1, ends_at = now() + coalesce((p->>'seconds')::int, duration_s) * interval '1 second' where id = p_id; perform rfq_auction_note(p_id, 'round', jsonb_build_object('round', a.round + 1)); mails := rfq_auction_mails(p_id, 'away');
  elsif p_act in ('end', 'open') then
    if a.status not in ('live', 'between') then raise exception 'The auction is not running'; end if;
    if a.kind = 'two_envelope' then
      if p_act = 'end' and a.status = 'live' then
        update rfq_auctions set status = 'between', ends_at = least(ends_at, now()), paused_at = null where id = p_id; perform rfq_auction_note(p_id, 'round_over', jsonb_build_object('round', a.round, 'note', why)); return '{}';
      end if;
      if a.status <> 'between' then raise exception 'The prices are opened after the end of the auction'; end if;
      select x.name into b from rfq_bids q join vendors x on x.id = q.vendor_id join rfq_vendors rv on rv.rfq_id = a.rfq_id and rv.vendor_id = q.vendor_id where q.auction_id = p_id and q.stage >= 1 and coalesce(rv.tech_result, 'pending') = 'pending' limit 1;
      if b.name is not null then raise exception '% has not passed the technical evaluation yet', b.name; end if;
      update rfq_auction_firms f set state = 'out', out_note = 'technical' from rfq_vendors rv where f.auction_id = p_id and rv.rfq_id = a.rfq_id and rv.vendor_id = f.vendor_id and coalesce(rv.tech_result, 'pending') not in ('accepted', 'conditional');
    elsif p_act = 'open' then raise exception 'Unknown value'; end if;
    perform rfq_auction_settle(p_id, coalesce(why, ''));
  else raise exception 'Unknown value'; end if;
  return jsonb_build_object('status', (select status from rfq_auctions where id = p_id), 'mails', mails);
end $$;

-- The buyer types a price for a firm whose connection is gone. It carries a stamp, and the reason.
create or replace function public.rfq_bid_for(p_item uuid, p_vendor uuid, p_amount numeric, p_units jsonb, p_note text, p_sure boolean default false, p_saw numeric default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare a rfq_auctions; r rfq; o jsonb;
begin
  select x.* into a from rfq_auctions x join rfq_auction_items i on i.auction_id = x.id where i.id = p_item; r := rfq_own(a.rfq_id, 'procurement.auctions.change');
  if a.manager is distinct from auth.uid() and not has_perm(a.org_id, 'procurement.auctions.start', null, r.project_id) then raise exception 'Only the manager of this auction can do this' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'Write the reason'; end if;
  o := rfq_bid_put(p_item, p_vendor, p_amount, p_units, p_sure, p_saw, 'buyer', left(btrim(p_note), 500));
  if o->>'state' = 'ok' then perform rfq_auction_note(a.id, 'bid_for', jsonb_build_object('bid', o->'id', 'note', left(btrim(p_note), 500)), p_vendor, p_item); end if;
  return o;
end $$;

-- Giving up a binding result: the buyer asks with a reason, somebody with the right decides. p_yes null: ask, or decide at once if the person may. Answers {state: asked | given_up | stands, mails to the winners}.
create or replace function public.rfq_auction_give_up(p_id uuid, p_note text, p_yes boolean default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare a rfq_auctions; r rfq; may boolean; u uuid;
begin
  a := rfq_auction_lock(p_id); r := rfq_own(a.rfq_id, 'procurement.auctions.change');
  may := has_perm(a.org_id, 'procurement.auctions.give_up', null, r.project_id);
  if a.status <> 'ended' or a.given_up_at is not null then raise exception 'There is no result to give up'; end if;
  if rfq_live_po(r.id, null) is not null then raise exception 'An order already exists for this result: %', rfq_live_po(r.id, null); end if;
  if p_yes is not null and not may then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  if p_yes is false then
    if a.give_up_asked_at is null then raise exception 'There is no result to give up'; end if;
    update rfq_auctions set give_up_asked_at = null where id = p_id; perform rfq_auction_note(p_id, 'give_up_refused', jsonb_build_object('note', p_note));
    perform core_tell(a.org_id, a.give_up_asked_by, 'rfq_auction', format('The result of the auction %s stands', a.number), nullif(btrim(p_note), ''), '/app/rfq/' || r.id || '?sekme=ihale', 'rfq-give-up-no:' || p_id || ':' || extract(epoch from now())::bigint);
    return jsonb_build_object('state', 'stands');
  end if;
  if length(btrim(coalesce(p_note, a.give_up_note, ''))) < 10 then raise exception 'Write the reason in at least 10 letters'; end if;
  if may then
    update rfq_auctions set given_up_at = now(), given_up_by = auth.uid(), give_up_note = left(btrim(coalesce(nullif(btrim(p_note), ''), give_up_note)), 1000) where id = p_id; perform rfq_auction_note(p_id, 'given_up', jsonb_build_object('note', p_note));
    -- the two stages of one auction stand or fall together
    update rfq_auctions set given_up_at = now(), given_up_by = auth.uid(), give_up_note = left(btrim(coalesce(nullif(btrim(p_note), ''), a.give_up_note)), 1000) where (id = a.parent_id or parent_id = p_id) and status = 'ended' and given_up_at is null;
    perform core_tell(a.org_id, coalesce(a.give_up_asked_by, a.manager), 'rfq_auction', format('The result of the auction %s has been given up', a.number), r.title, '/app/rfq/' || r.id || '?sekme=ihale', 'rfq-give-up-yes:' || p_id);
    return jsonb_build_object('state', 'given_up', 'mails', rfq_auction_mails(p_id, 'won'));
  end if;
  update rfq_auctions set give_up_asked_at = now(), give_up_asked_by = auth.uid(), give_up_note = left(btrim(p_note), 1000) where id = p_id; perform rfq_auction_note(p_id, 'give_up_asked', jsonb_build_object('note', p_note));
  for u in select core_people_who(a.org_id, 'procurement.auctions.give_up', r.project_id) loop
    perform core_tell(a.org_id, u, 'rfq_auction', format('Giving up the result of the auction %s waits for you', a.number), left(btrim(p_note), 200), '/app/rfq/' || r.id || '?sekme=ihale', 'rfq-give-up:' || p_id || ':' || u || ':' || extract(epoch from now())::bigint);
  end loop;
  return jsonb_build_object('state', 'asked');
end $$;

-- ───────────── What a firm sees ─────────────
--   0 only its own price · 1 leading or not · 2 its place · 3 place and number of firms · 4 distance to the one before · 5 the best price · 6 best price and place · 7 all prices without names
-- Amounts of others are given in the currency and with the weight of the reader. Nothing above the level leaves the database.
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
      'bids', (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', b.n, 'at', b.at, 'amount', case when not (w.looking and upto is not null and b.stage > upto) then b.amount end, 'by', b.made_by, 'stage', b.stage, 'taken_back', case when s.accepted then 'yes' when s.accepted is null and s.bid_id is not null then 'asked' end)) order by b.id)
                 from (select x.*, row_number() over (order by x.id) as n from rfq_bids x where x.auction_id = a.id and x.vendor_id = w.vendor) b left join rfq_bid_strikes s on s.bid_id = b.id where b.item_id = i.id)));   -- n: the how-manieth price of this firm
    if f.state = 'in' and eng in ('english', 'sealed', 'turns') and ph in ('live', 'paused') then
      select * into t from rfq_next_top(a, i, f);
      if t.top is not null and (not t.lead or lv >= 5) then o := o || jsonb_build_object('max', t.top); end if;
    end if;
    if eng in ('dutch', 'japanese') then o := o || jsonb_build_object('by', round(i.step / fac, 2)); end if;   -- how far the price moves each time
    if a.kind = 'rate' then o := o || jsonb_build_object('list', round(i.start_price / f.rate, 2)); end if;
    if eng in ('dutch', 'japanese') and run then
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
        if lv = 4 and own.place > 1 then select s.score into nxt from rfq_standing(a.id, upto) s where s.item_id = i.id and s.place = own.place - 1; o := o || jsonb_build_object('gap', greatest(own.amount - trunc(nxt.score / fac, 2), 0)); end if;
        if i.target is not null and own.score <= i.target then o := o || jsonb_build_object('target_met', true); end if;
      end if;
      if lv >= 5 and best.bid_id is not null then
        o := o || jsonb_build_object('best', round(best.score / fac, 2));
        if own.place is distinct from 1 and ph in ('live', 'paused') and eng = 'english' then o := o || jsonb_build_object('first', least((o->>'max')::numeric, trunc(best.score / fac, 2) - 0.01)); end if;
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
    'rules', jsonb_build_object('duration_s', a.duration_s, 'ext_window_s', a.ext_window_s, 'ext_s', a.ext_s, 'ext_max', a.ext_max, 'ext_count', a.ext_count, 'step_kind', a.step_kind, 'step', case when a.step_kind = 'amount' then round(a.step / fac, 2) else a.step end, 'big_drop', a.big_drop, 'interval_s', a.interval_s, 'round', a.round, 'rounds', a.rounds, 'until_none', a.until_none, 'proxies', a.proxies and eng = 'english', 'keep', a.keep, 'depth', a.depth, 'near', a.near, 'random_s', a.random_s, 'final_s', a.final_s, 'gap_s', case when a.kind in ('two_stage', 'open_sealed') then a.gap_s end, 'note', a.note),
    'manager', (select btrim(concat_ws(' ', first_name, last_name)) from profiles where id = a.manager), 'end_note', case when a.status in ('ended', 'cancelled') then nullif(a.end_note, '') end, 'given_up', case when a.given_up_at is not null then true end, 'items', items,
    -- rounds in turn: is it this firm's turn, and if not, how long until it is (unknown once it has spoken in this round: the next order depends on the prices)
    'turn', case when eng = 'turns' and a.status = 'live' and f.state = 'in' then (select jsonb_strip_nulls(jsonb_build_object('round', z.round, 'mine', coalesce(z.vendor_id = w.vendor, false), 'next_in', z.next_in, 'n', z.n, 'pos', z.pos, 'my_pos', array_position(z.ord, w.vendor), 'over', z.over,
        'wait', case when array_position(z.ord, w.vendor) > z.pos then (array_position(z.ord, w.vendor) - z.pos - 1) * a.interval_s + z.next_in end)) from rfq_auction_turn(a) z) end,
    'stage', case when a.parent_id is not null then 2 end, 'parent', (select x.number from rfq_auctions x where x.id = a.parent_id),
    'next', (select jsonb_build_object('number', x.number, 'starts_at', x.starts_at) from rfq_auctions x where x.parent_id = a.id and x.status <> 'cancelled'),
    'said', (select jsonb_strip_nulls(jsonb_build_object('what', g.what, 'note', g.data->>'note', 'seconds', g.data->'seconds', 'at', g.at)) from rfq_auction_log g where g.auction_id = a.id
              and (g.what = 'paused' and ph = 'paused' or g.what = 'longer' and ph in ('soon', 'live') and g.at > now() - interval '15 minutes') order by g.id desc limit 1)));
end $$;

-- One line about the auction for the lists of a firm: when, its own last price, and its place as far as the level allows.
create or replace function public.sp_auction_brief(p_rfq uuid, p_vendor uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare a rfq_auctions; f rfq_auction_firms; ph text; eng text; upto int; n int; o record; lv int;
begin
  select x.* into a from rfq_auctions x join rfq_auction_firms y on y.auction_id = x.id and y.vendor_id = p_vendor where x.rfq_id = p_rfq and x.status not in ('draft', 'waiting') order by x.no desc limit 1;
  if a.id is null then return null; end if;
  select * into f from rfq_auction_firms where auction_id = a.id and vendor_id = p_vendor;
  ph := rfq_auction_phase(a); eng := rfq_auction_engine(a.kind); upto := rfq_auction_upto(a); lv := case when f.state = 'in' and eng in ('english', 'sealed', 'turns') then a.level else 0 end;
  select count(*) into n from rfq_auction_items where auction_id = a.id;
  select sum(s.amount) as last, max(s.place) as place, max(s.firms) as firms, count(*) filter (where s.place = 1) as leads into o from rfq_standing(a.id, upto) s where s.vendor_id = p_vendor;
  return jsonb_strip_nulls(jsonb_build_object('id', a.id, 'number', a.number, 'kind', a.kind, 'engine', eng, 'phase', ph, 'starts_at', a.starts_at, 'ends_at', a.ends_at, 'accepted', f.accepted_at is not null, 'state', f.state, 'items', n, 'currency', f.currency, 'last', o.last,
    'left', case when a.status = 'live' then case when eng in ('english', 'sealed', 'turns') then greatest(extract(epoch from a.ends_at - coalesce(a.paused_at, now())), 0) else (select min(c.next_in) from rfq_auction_clock(a) c where not c.over) end end,
    'place', case when n = 1 and lv in (2, 3, 4, 6, 7) then o.place end, 'firms', case when n = 1 and lv in (3, 7) then o.firms end, 'leads', case when lv > 0 then o.leads end,
    'won', case when a.status = 'ended' then (select count(*) from rfq_auction_items i where i.auction_id = a.id and i.winner_id = p_vendor) end, 'decided', case when a.status = 'ended' then exists (select 1 from rfq_auction_items i where i.auction_id = a.id and i.winner_id is not null) end, 'given_up', case when a.given_up_at is not null then true end));
end $$;

-- Why no price can be sent or typed in the RFQ itself: an auction is running, or has decided.
create or replace function public.rfq_hold(p_rfq uuid) returns text language sql stable security definer set search_path = public as $$
  select a.number from rfq_auctions a where a.rfq_id = p_rfq and a.given_up_at is null
     and (a.status in ('live', 'between') or (a.status = 'scheduled' and a.starts_at <= now()) or (a.status = 'ended' and exists (select 1 from rfq_auction_items i where i.auction_id = a.id and i.winner_id is not null))) order by a.no desc limit 1
$$;

-- ───────────── What the company sees ─────────────
-- Everything about one auction for the people who may see prices. Closed prices stay hidden until their round is over, and nobody is told that a bid came from the system while the auction runs.
-- p_after: only bids and events after these numbers, for the page that asks every few seconds.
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
    'items', (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', i.id, 'no', i.no, 'name', i.name, 'lines', (select jsonb_agg(l.rfq_line_id) from rfq_auction_lines l where l.item_id = i.id), 'list', (select jsonb_object_agg(l.rfq_line_id, l.list_price) from rfq_auction_lines l where l.item_id = i.id and l.list_price is not null), 'start', i.start_price, 'step', i.step, 'limit', i.limit_price, 'target', i.target, 'winner', i.winner_id, 'win_score', i.win_score, 'pay', (select round(i.pay * f.rate * f.weight, 2) from rfq_auction_firms f where f.auction_id = a.id and f.vendor_id = i.winner_id),
        'first_best', (select min(b.score) from rfq_bids b where b.auction_id = a.id and b.item_id = i.id and b.made_by = 'start'), 'k', c.k, 'price', c.price, 'next_in', c.next_in, 'over', c.over, 'inside', c.inside)) order by i.no)
       from rfq_auction_items i left join rfq_auction_clock(a) c on c.item_id = i.id where i.auction_id = a.id),
    'firms', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('vendor', f.vendor_id, 'name', v.name, 'sample', nullif(v.sample, false), 'tech', nullif(rv.tech_result, 'pending'), 'currency', coalesce(f.currency, case when not shut then (select q.currency from rfq_quotes q where q.rfq_id = a.rfq_id and q.vendor_id = f.vendor_id and q.unit_price is not null order by q.round desc limit 1) end),
        'first', case when a.status in ('draft', 'waiting', 'scheduled') and not shut then (select jsonb_object_agg(i.id, p.amount) from rfq_auction_items i cross join lateral rfq_start_price(i.id, f.vendor_id) p where i.auction_id = a.id and p.amount is not null) end, 'rate', f.rate, 'weight', f.weight, 'state', f.state, 'out_note', f.out_note, 'accepted_at', f.accepted_at, 'seen_at', n.seen_at, 'inside', coalesce(n.seen_at > now() - interval '45 seconds', false),
        'people', (select count(*) from sp_accounts x where x.vendor_id = v.id and x.status <> 'blocked'), 'left_at', (select min(g.at) from rfq_auction_log g where g.auction_id = a.id and g.vendor_id = f.vendor_id and g.what = 'left'),
        'items', (select jsonb_object_agg(s.item_id, jsonb_build_object('bid', s.bid_id, 'amount', s.amount, 'score', s.score, 'place', s.place, 'at', s.at, 'by', case when live and s.made_by = 'auto' then 'firm' else s.made_by end, 'stage', s.stage)) from rfq_standing(a.id, upto) s where s.vendor_id = f.vendor_id),
        'gave', case when upto is not null then exists (select 1 from rfq_bids b where b.auction_id = a.id and b.vendor_id = f.vendor_id and b.stage = a.round and b.made_by <> 'start') end)) order by v.name, v.id), '[]')
       from rfq_auction_firms f join vendors v on v.id = f.vendor_id left join rfq_vendors rv on rv.rfq_id = a.rfq_id and rv.vendor_id = f.vendor_id left join rfq_invites n on n.rfq_id = a.rfq_id and n.vendor_id = f.vendor_id where f.auction_id = a.id),
    'bids', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', b.id, 'item', b.item_id, 'vendor', b.vendor_id, 'at', b.at, 'stage', b.stage, 'amount', case when upto is null or b.stage <= upto then b.amount end, 'score', case when upto is null or b.stage <= upto then b.score end,
        'by', case when live and b.made_by = 'auto' then 'firm' else b.made_by end, 'note', b.note)) order by b.id), '[]') from (select * from rfq_bids x where x.auction_id = a.id and x.id > p_bid order by x.id desc limit 3000) b),
    'strikes', (select coalesce(jsonb_agg(jsonb_build_object('bid', s.bid_id, 'vendor', b.vendor_id, 'item', b.item_id, 'reason', s.reason, 'asked_at', s.asked_at, 'accepted', s.accepted) order by s.asked_at), '[]') from rfq_bid_strikes s join rfq_bids b on b.id = s.bid_id where s.auction_id = a.id),
    'log', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', g.id, 'at', g.at, 'what', g.what, 'vendor', g.vendor_id, 'item', g.item_id, 'who', (select btrim(concat_ws(' ', first_name, last_name)) from profiles where id = g.user_id and kind = 'staff'), 'data', g.data)) order by g.id), '[]') from (select * from rfq_auction_log x where x.auction_id = a.id and x.id > p_log order by x.id desc limit 1000) g));
end $$;

-- ───────────── The result binds ─────────────
create or replace function public.rfq_auction_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare v_no text; w record; a record;
begin
  if coalesce(current_setting('ime.auction', true), '') = 'yes' then return case when tg_op = 'DELETE' then old else new end; end if;
  if tg_table_name = 'rfq_awards' then
    select x.number, i.winner_id into w from rfq_auctions x join rfq_auction_lines l on l.auction_id = x.id join rfq_auction_items i on i.id = l.item_id where l.rfq_line_id = new.rfq_line_id and x.status = 'ended' and x.given_up_at is null and i.winner_id is not null order by x.no desc limit 1;
    if w.winner_id <> new.vendor_id then raise exception 'The auction % was won by another firm. An award to somebody else needs an approved give-up.', w.number; end if;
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
      if v_no is not null and not exists (select 1 from rfq_awards x join rfq_lines l on l.id = x.rfq_line_id where l.rfq_id = new.id) then raise exception 'The result of the auction % is binding. Giving it up needs an approval.', v_no; end if;
    end if;
    if a.status = 'scheduled' and new.sealed_bid and coalesce(new.bid_close_at, rfq_day_end(new.due_date, new.time_zone)) > a.starts_at then raise exception 'The auction % starts before this closing time', a.number; end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger w6_auction before insert or update on public.rfq_awards for each row execute function public.rfq_auction_guard();
create trigger w6_auction before insert on public.rfq_rounds for each row execute function public.rfq_auction_guard();
create trigger w6_auction before insert or update or delete on public.rfq_quotes for each row execute function public.rfq_auction_guard();
create trigger w6_auction before update of status, bid_close_at, due_date, sealed_bid on public.rfq for each row execute function public.rfq_auction_guard();

-- The winner of every line an auction of this RFQ has decided, with the number of the auction. Nothing from a result that was given up.
create or replace function public.rfq_auction_won(p_rfq uuid) returns table(rfq_line_id uuid, vendor_id uuid, auction_id uuid, number text) language sql stable security definer set search_path = public as $$
  select distinct on (l.rfq_line_id) l.rfq_line_id, i.winner_id, a.id, a.number
    from rfq_auctions a join rfq_auction_items i on i.auction_id = a.id and i.winner_id is not null join rfq_auction_lines l on l.item_id = i.id
   where a.rfq_id = p_rfq and a.status = 'ended' and a.given_up_at is null and a.org_id = current_org() and is_active() and not core_is_external()
     and not exists (select 1 from rfq_auctions c where c.parent_id = a.id and c.status in ('scheduled', 'live', 'between')) order by l.rfq_line_id, a.no desc
$$;

-- From the result to the award in one step: every line goes to the winner of its auction, lines without an auction keep their award, and every firm that quoted gets its decision with the reason.
-- p_text: the reasons in the language of the buyer {won, lost, left, rejected}. Firms with an order stay as they are.
create or replace function public.rfq_award_auction(p_rfq uuid, p_text jsonb) returns int language plpgsql set search_path = public as $$
declare rows jsonb; n int;
begin
  if not has_perm(current_org(), 'procurement.rfq.change') then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  if not exists (select 1 from rfq_auction_won(p_rfq)) then raise exception 'No auction of this RFQ has a result'; end if;
  select jsonb_agg(to_jsonb(z)) into rows from (
    select w.rfq_line_id, w.vendor_id, l.qty from rfq_auction_won(p_rfq) w join rfq_lines l on l.id = w.rfq_line_id where rfq_live_po(p_rfq, w.vendor_id) is null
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

-- The RFQ report had an empty column for the number of the auction (0111).
do $do$ declare v text := pg_get_viewdef('public.rp_rfq'::regclass); k text := 'NULL::text AS eauction_no'; begin
  if position(k in v) = 0 then raise exception 'rp_rfq has changed: the number of the auction has no place'; end if;
  execute 'create or replace view public.rp_rfq with (security_invoker = true) as ' || replace(v, k, '(select string_agg(e.number, '', '' order by e.no) from public.rfq_auctions e where e.rfq_id = r.id and e.status = ''ended'') as eauction_no');
end $do$;

-- ───────────── What the other Supply Chain screens read ─────────────
-- What one unit of a currency was worth in USD on a day.
create or replace function public.rfq_usd(p_currency text, p_day date) returns numeric language sql stable security definer set search_path = public as $$
  select case p_currency when 'USD' then 1 else
    (case p_currency when 'TRY' then 1 else (select e.rate_try from exchange_rates e where e.currency = p_currency and e.rate_date <= p_day and (e.org_id is null or e.org_id = current_org()) order by e.rate_date desc, e.org_id nulls last limit 1) end)
    / nullif((select e.rate_try from exchange_rates e where e.currency = 'USD' and e.rate_date <= p_day and (e.org_id is null or e.org_id = current_org()) order by e.rate_date desc, e.org_id nulls last limit 1), 0) end
$$;
-- One row per auction of the own company, newest first. Money only for people who may see prices, and only of a result: what is still closed stays closed.
--   value        what the winners asked for            first_price, last_price  best price before and after, of the items that have both
--   usd          worth of one unit of the currency     place, won               of the firm in p_vendor; without it empty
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
    cross join lateral (select count(*)::int as n, sum(i.win_score) as value, sum(b.best) filter (where b.best is not null) as before, sum(i.win_score) filter (where b.best is not null) as after, array_agg(distinct i.winner_id) as who, count(*) filter (where i.winner_id = p_vendor)::int as own
                          from rfq_auction_items i cross join lateral (select min(x.score) as best from rfq_bids x where x.auction_id = a.id and x.item_id = i.id and x.made_by = 'start') b where i.auction_id = a.id and a.status = 'ended' and i.winner_id is not null) w
   where (p_rfqs is null or a.rfq_id = any(p_rfqs)) and (p_vendor is null or exists (select 1 from rfq_auction_firms x where x.auction_id = a.id and x.vendor_id = p_vendor))
     and (p_since is null or a.status not in ('ended', 'cancelled') or coalesce(a.ended_at, a.starts_at, a.created_at) >= p_since)
   order by coalesce(a.starts_at, a.created_at) desc, a.id
$$;
-- How the firms answer, one row per firm: asked, answered, quoted, the middle value of the hours until the first answer, and the auctions. An invitation counts once it is answered or its time is over.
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
    select f.vendor_id, count(*)::int as n, count(*) filter (where f.accepted_at is not null)::int as joined, count(*) filter (where exists (select 1 from rfq_auction_items i where i.auction_id = a.id and i.winner_id = f.vendor_id))::int as won
      from s join rfq_auctions a on a.org_id = s.org join rfq_auction_firms f on f.auction_id = a.id where a.status = 'ended' and a.given_up_at is null and a.ended_at >= p_since and (p_vendor is null or f.vendor_id = p_vendor) group by 1)
  select coalesce(q.vendor_id, n.vendor_id), coalesce(q.n, 0), coalesce(q.said, 0), coalesce(q.priced, 0), q.hours, coalesce(n.n, 0), coalesce(n.joined, 0), coalesce(n.won, 0) from asked q full join ran n on n.vendor_id = q.vendor_id order by 1
$$;
-- Open RFQs with what is still to do: firms asked, inside, with a price, silent since the invitation, and messages of firms the buyer has not read.
create or replace function public.rfq_work() returns table(rfq_id uuid, number text, title text, status text, project_id uuid, buyer uuid, closes_at timestamptz, asked int, inside int, quoted int, silent int, unread int)
language sql stable security definer set search_path = public as $$
  select r.id, r.number, r.title, r.status, r.project_id, o.buyer, rfq_closes(r.id), f.n, f.inside, f.quoted, f.silent, m.n
    from (select current_org() as org where is_active() and not core_is_external()) s join rfq r on r.org_id = s.org cross join lateral (select coalesce(r.buyer, r.originator, r.created_by) as buyer) o
    cross join lateral (select count(*)::int as n, count(*) filter (where v.status = 'quoted' or i.entered_at is not null or i.answer = 'yes')::int as inside, count(*) filter (where v.status = 'quoted')::int as quoted, count(*) filter (where v.status = 'invited' and i.sent_at is not null and i.answer is null and i.quoted_at is null)::int as silent
                          from rfq_vendors v left join rfq_invites i on i.rfq_id = v.rfq_id and i.vendor_id = v.vendor_id where v.rfq_id = r.id) f
    cross join lateral (select count(*)::int as n from rfq_messages g join sp_accounts x on x.user_id = g.author and x.org_id = g.org_id left join rfq_reads k on k.rfq_id = g.rfq_id and k.vendor_id = g.vendor_id and k.user_id = o.buyer where g.rfq_id = r.id and g.kind in ('chat', 'question') and g.created_at > coalesce(k.read_at, '-infinity')) m
   where r.status = 'open' or (r.status = 'awarded' and r.status_changed_at > now() - interval '60 days' and m.n > 0) order by rfq_closes(r.id) nulls last, r.id
$$;
-- What the market asked: the unit price an auction ended with and the best one before it, per material (named as in procurement_prices), in USD.
create or replace function public.rfq_auction_prices(p_since timestamptz) returns table(key text, rfq_id uuid, number text, on_day date, price numeric, before numeric, firms int)
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(btrim(l.stock_code), ''), nullif(btrim(ml.stock_code), ''), lower(btrim(l.description))) || '|' || coalesce(l.unit, ''), a.rfq_id, a.number, d.day, round(q.unit_price * rfq_usd(q.currency, d.day), 4), round(b.price, 4), n.firms
    from (select current_org() as org where is_active() and not core_is_external() and can_see_price()) s join rfq_auctions a on a.org_id = s.org and a.status = 'ended' and a.given_up_at is null and a.ended_at >= p_since
    cross join lateral (select (a.ended_at at time zone 'Europe/Istanbul')::date as day) d
    join rfq_auction_items i on i.auction_id = a.id and i.winner_id is not null join rfq_auction_lines x on x.item_id = i.id join rfq_lines l on l.id = x.rfq_line_id left join mr_lines ml on ml.id = l.mr_line_id
    join rfq_quotes q on q.rfq_line_id = l.id and q.vendor_id = i.winner_id and q.round = a.result_round and q.unit_price > 0
    cross join lateral (select min(y.unit_price * rfq_usd(y.currency, d.day)) as price from (select distinct on (z.vendor_id) z.unit_price, z.currency from rfq_quotes z where z.rfq_line_id = l.id and z.round < a.result_round and z.unit_price > 0 order by z.vendor_id, z.round desc) y) b
    cross join lateral (select count(*)::int as firms from rfq_quotes z where z.rfq_line_id = l.id and z.round = a.result_round and z.unit_price > 0) n
   order by a.ended_at desc, l.item_no
$$;
-- Orders since a day: how much of the money was given through an auction, and the largest orders that were not.
create or replace function public.rfq_auction_share(p_since timestamptz) returns jsonb language sql stable security definer set search_path = public as $$
  with o as (
    select o.id, o.number, o.title, o.bidding_type = 'e_auction' as won, sum(p.qty * p.unit_price) * rfq_usd(coalesce(o.currency, 'USD'), o.created_at::date) as usd
      from (select current_org() as org where is_active() and not core_is_external() and can_see_price()) s join po o on o.org_id = s.org and o.status in ('approved', 'closed') and o.created_at >= p_since join po_lines_r p on p.po_id = o.id and not p.deleted group by o.id)
  select jsonb_build_object('n', count(*), 'auctions', count(*) filter (where o.won), 'usd', round(sum(o.usd)), 'auction_usd', round(coalesce(sum(o.usd) filter (where o.won), 0)),
    'large', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'number', x.number, 'title', x.title, 'usd', round(x.usd)) order by x.usd desc), '[]') from (select * from o where not o.won and o.usd > 0 order by o.usd desc limit 8) x)) from o
$$;

-- The list of the RFQs tells how far the auction is.
do $do$ declare v text := pg_get_viewdef('public.v_rfq_list'::regclass); k text := 'r.price_validity'; begin
  if position(k in v) = 0 then raise exception 'v_rfq_list has changed: the auction has no place'; end if;
  execute 'create or replace view public.v_rfq_list with (security_invoker = true) as ' || replace(v, k, k || ',
    (select case when a.status in (''scheduled'', ''live'') then case when a.starts_at > now() then ''soon'' when a.ends_at <= now() and a.paused_at is null then ''closing'' else ''live'' end when a.given_up_at is not null then ''given_up'' else a.status end from public.rfq_auctions a where a.rfq_id = r.id and a.status <> ''cancelled'' order by a.no desc limit 1) as auction,
    (select a.starts_at from public.rfq_auctions a where a.rfq_id = r.id and a.status <> ''cancelled'' order by a.no desc limit 1) as auction_at');
end $do$;

-- From the award to a blanket agreement: a draft with the lines and the last prices of one winner.
alter table public.ba add column rfq_id uuid references public.rfq(id) on delete set null;
create index ba_rfq on public.ba(rfq_id) where rfq_id is not null;
drop trigger aa_fill_org on public.ba;
create trigger aa_fill_org before insert or update on public.ba for each row execute function public.core_fill_wall('org_id', 'project_id:projects:id', 'vendor_id:vendors:id', 'rfq_id:rfq:id');
create or replace function public.ba_from_award(p_rfq uuid, p_vendor uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('procurement.ba.create'); r record; b record; v uuid;
begin
  if not has_perm(o, 'procurement.ba_items.create') or not can_see_price() then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  select * into r from rfq q where q.id = p_rfq and q.org_id = o for update;
  if r.id is null then raise exception 'RFQ not found' using errcode = 'P0002'; end if;
  if not exists (select 1 from rfq_awards w join rfq_lines l on l.id = w.rfq_line_id where l.rfq_id = p_rfq and w.vendor_id = p_vendor) then raise exception 'Record the award first'; end if;
  select a.number into b from ba a where a.rfq_id = p_rfq and a.vendor_id = p_vendor and a.status <> 'declined' limit 1;
  if b.number is not null then raise exception 'The agreement % was already opened from this award', b.number; end if;
  select x.currency, x.payment_terms into b from rfq_vendors x where x.rfq_id = p_rfq and x.vendor_id = p_vendor;
  insert into ba(org_id, project_id, vendor_id, rfq_id, title, commodity, originator, incoterm_code, country, city, delivery_address, start_date, currency, payment_terms, created_by)
    values (o, r.project_id, p_vendor, p_rfq, r.title, r.commodity, auth.uid(), r.incoterm_code, r.country, r.city, r.delivery_address, core_today(), coalesce(b.currency, r.currency, 'TRY'), coalesce(b.payment_terms, r.payment_terms), auth.uid()) returning id into v;
  insert into ba_items(org_id, ba_id, item_no, description, qty, unit, unit_price, category_code, material_type, stock_code, third_party_code, brand, model)
    select o, v, row_number() over (order by l.item_no, l.id), l.description, w.qty, l.unit, q.unit_price, l.category_code, l.material_type, coalesce(l.stock_code, m.stock_code), l.third_party_code, l.brand, l.model
      from rfq_awards w join rfq_lines l on l.id = w.rfq_line_id left join mr_lines m on m.id = l.mr_line_id
      left join lateral (select x.unit_price from rfq_quotes x where x.rfq_line_id = l.id and x.vendor_id = p_vendor and x.unit_price is not null order by x.round desc limit 1) q on true where l.rfq_id = p_rfq and w.vendor_id = p_vendor;
  return v;
end $$;

-- The price of a transport is asked like any other: one RFQ for a shipment, or for all shipments of a voyage.
create or replace function public.rfq_for_freight(p_voyage uuid, p_shipment uuid, p_title text, p_due date) returns uuid language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('procurement.rfq.create'); s uuid[]; prj uuid; was text; v uuid; g record;
begin
  if nullif(btrim(p_title), '') is null then raise exception 'Enter a title'; end if;
  if p_due is not null and p_due < core_today() then raise exception 'The closing day lies in the past'; end if;
  if num_nonnulls(p_voyage, p_shipment) <> 1 then raise exception 'Choose a voyage or a shipment'; end if;
  select array_agg(x.id) into s from shipments x where x.org_id = o and (x.id = p_shipment or x.voyage_id = p_voyage);
  if s is null then raise exception 'There is no shipment to ask a price for'; end if;
  select q.number into was from rfq q where q.org_id = o and q.status = 'open' and (q.voyage_id = p_voyage or q.shipment_id = p_shipment) limit 1;
  if was is not null then raise exception 'The price of this transport is already asked in %', was; end if;
  select x.origin_city, x.origin_country, x.dest_city, x.dest_country, x.name into g from voyages x where x.org_id = o and x.id = coalesce(p_voyage, (select y.voyage_id from shipments y where y.id = p_shipment));
  select x.project_id into prj from shipments x where x.id = any(s) group by 1 order by count(*) desc, 1 limit 1;
  insert into rfq(org_id, title, project_id, buyer, originator, due_date, created_by, tbe_required, voyage_id, shipment_id) values (o, left(btrim(p_title), 200), prj, auth.uid(), auth.uid(), p_due, auth.uid(), false, p_voyage, p_shipment) returning id into v;
  insert into rfq_lines(org_id, rfq_id, item_no, description, qty, unit, size_info)
    select o, v, row_number() over (order by x.scn, x.id), left(x.scn || ' · ' || x.description || coalesce(' · ' || nullif(concat_ws(' → ', nullif(concat_ws(', ', g.origin_city, g.origin_country), ''), nullif(concat_ws(', ', g.dest_city, g.dest_country), '')), ''), ''), 500), 1, 'LOT',
           nullif(concat_ws(' · ', case when p.n > 0 then p.n || ' pcs' end, case when coalesce(nullif(p.kg, 0), x.gross_weight) > 0 then trim_scale(coalesce(nullif(p.kg, 0), x.gross_weight)) || ' kg' end, case when p.m3 > 0 then trim_scale(p.m3) || ' m³' end), '')
      from shipments x cross join lateral (select count(*) as n, sum(k.gross_weight) as kg, sum(k.volume_m3) as m3 from packs k where k.shipment_id = x.id) p where x.id = any(s);
  return v;
end $$;

-- ───────────── Who may call what ─────────────
revoke all on function public.rfq_bid_keep(), public.core_people_who(uuid, text, uuid), public.rfq_auction_engine(text), public.rfq_auction_run(public.rfq_auctions), public.rfq_auction_steps(text, public.rfq_auction_items), public.rfq_auction_end(public.rfq_auctions), public.rfq_auction_next(uuid), public.rfq_auction_turn(public.rfq_auctions), public.rfq_auction_clock(public.rfq_auctions), public.rfq_auction_phase(public.rfq_auctions),
  public.rfq_standing(uuid, int), public.rfq_auction_upto(public.rfq_auctions), public.rfq_start_price(uuid, uuid), public.rfq_units(uuid, uuid, numeric), public.rfq_next_top(public.rfq_auctions, public.rfq_auction_items, public.rfq_auction_firms), public.rfq_auction_note(uuid, text, jsonb, uuid, uuid, timestamptz), public.rfq_auction_lock(uuid), public.rfq_auction_wake(uuid),
  public.rfq_auction_settle(uuid, text), public.rfq_auction_due(), public.rfq_auction_duel(uuid, uuid), public.rfq_bid_put(uuid, uuid, numeric, jsonb, boolean, numeric, text, text), public.rfq_auction_after(uuid, uuid, boolean), public.sp_bidder(uuid), public.rfq_auction_schedule(uuid), public.rfq_auction_mails(uuid, text), public.rfq_auction_remind_due(), public.sp_auction_brief(uuid, uuid), public.rfq_hold(uuid), public.rfq_auction_guard(), public.rfq_usd(text, date) from public, anon, authenticated;
revoke all on function public.rfq_auction_tick(uuid), public.sp_bid(uuid, numeric, jsonb, boolean, numeric), public.sp_auction_accept(uuid, boolean), public.sp_auto(uuid, numeric), public.sp_take_back(uuid, int, text), public.sp_leave(uuid), public.rfq_auction_save(uuid, jsonb), public.rfq_auction_ask(uuid), public.rfq_auction_approve(uuid, boolean, text),
  public.rfq_auction_act(uuid, text, jsonb), public.rfq_bid_for(uuid, uuid, numeric, jsonb, text, boolean, numeric), public.rfq_auction_give_up(uuid, text, boolean), public.rfq_auction_people(uuid), public.rfq_auction_remind(uuid), public.sp_auction(uuid, uuid), public.rfq_auction_board(uuid, bigint, bigint), public.rfq_auction_won(uuid), public.rfq_award_auction(uuid, jsonb) from public, anon;
grant execute on function public.rfq_auction_tick(uuid), public.sp_bid(uuid, numeric, jsonb, boolean, numeric), public.sp_auction_accept(uuid, boolean), public.sp_auto(uuid, numeric), public.sp_take_back(uuid, int, text), public.sp_leave(uuid), public.rfq_auction_save(uuid, jsonb), public.rfq_auction_ask(uuid), public.rfq_auction_approve(uuid, boolean, text),
  public.rfq_auction_act(uuid, text, jsonb), public.rfq_bid_for(uuid, uuid, numeric, jsonb, text, boolean, numeric), public.rfq_auction_give_up(uuid, text, boolean), public.rfq_auction_people(uuid), public.rfq_auction_remind(uuid), public.sp_auction(uuid, uuid), public.rfq_auction_board(uuid, bigint, bigint), public.rfq_auction_won(uuid), public.rfq_award_auction(uuid, jsonb) to authenticated;
grant execute on function public.rfq_auction_remind_due() to service_role;
revoke all on function public.rfq_auction_facts(timestamptz, uuid[], uuid), public.rfq_invite_facts(timestamptz, uuid), public.rfq_work(), public.rfq_auction_prices(timestamptz), public.rfq_auction_share(timestamptz), public.ba_from_award(uuid, uuid), public.rfq_for_freight(uuid, uuid, text, date) from public, anon;
grant execute on function public.rfq_auction_facts(timestamptz, uuid[], uuid), public.rfq_invite_facts(timestamptz, uuid), public.rfq_work(), public.rfq_auction_prices(timestamptz), public.rfq_auction_share(timestamptz), public.ba_from_award(uuid, uuid), public.rfq_for_freight(uuid, uuid, text, date) to authenticated;

do $do$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('rfq-auctions', '* * * * *', 'select public.rfq_auction_due()');
  end if;
end $do$;
select public.core_tune_rules();

insert into ops.schema_versions(version) values ('0190_rfq_auctions') on conflict do nothing;
