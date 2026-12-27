-- 104: the materials the demo play may ask for, from the codes that malzemekodu.com gave (see materials/load.js).
-- demo_feed.ask is filled in the SQL editor from materials/lines.txt; running this file again takes in the codes that came since.
create table if not exists demo_feed.ask (line text primary key, c int not null, price_try numeric not null, qty_lo numeric not null, qty_hi numeric not null);

insert into demo_feed.mat (code, c, price_try, qty_lo, qty_hi)
select s.code, a.c, a.price_try, a.qty_lo, a.qty_hi
  from public.stock_codes s join demo_feed.ask a on a.line = s.attributes->>'asked'
 where s.status = 'approved' and s.attributes->>'source' = 'malzemekodu.com'
on conflict (code) do update set c = excluded.c, price_try = excluded.price_try, qty_lo = excluded.qty_lo, qty_hi = excluded.qty_hi;
