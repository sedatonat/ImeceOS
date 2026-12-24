-- The logistics trips had stood still since the day they were written (24 November and 14 December): late on every list, although most of them would be long unloaded.
-- 1. The roads of the AH-TRP trips had two points only, and Hamburg and Mersin lay in Istanbul. They get their real towns, borders and ferries.
-- 2. Plays the days since then, one by one, with the daily flow's own functions: most vehicles arrive, some lose days at a border or on the road, a few still wait, unloaded ones take their next load.
-- Needs supabase/demo_daily_feed.sql. Runs again without harm: roads with more than two points and days that are already played stay as they are.
do $$
declare d date; f demo_feed.flow; t record; v_path text[]; v_km int; v_today date := (now() at time zone 'Europe/Istanbul')::date;
begin
  create temp table _pt on commit drop as select * from (values
    ('İstanbul', 41.00, 28.95, null), ('Hamburg', 53.55, 9.99, null), ('Mersin', 36.80, 34.64, null), ('Bolu', 40.73, 31.61, null), ('Eskişehir', 39.78, 30.52, null), ('Ankara', 39.93, 32.86, null), ('Adana', 37.00, 35.32, null), ('Pozantı', 37.42, 34.87, null),
    ('Gaziantep', 37.07, 37.38, null), ('Kayseri', 38.72, 35.49, null), ('Habur Sınır Kapısı', 37.14, 42.57, 'TR/IQ'), ('Musul', 36.34, 43.13, null), ('Bağdat', 33.31, 44.37, null), ('Samsun Limanı', 41.30, 36.34, null), ('Samsun – Novorossiysk feribotu', 43.00, 37.10, 'FERRY'),
    ('Novorossiysk Gümrüğü', 44.72, 37.77, 'TR/RU'), ('Volgograd', 48.71, 44.51, null), ('Samara', 53.20, 50.15, null), ('Kapıkule Sınır Kapısı', 41.72, 26.36, 'BG/TR'), ('Sofya', 42.70, 23.32, null), ('Belgrad', 44.79, 20.45, null), ('Budapeşte', 47.50, 19.04, null), ('Viyana', 48.21, 16.37, null), ('Prag', 50.08, 14.44, null),
    ('Varşova', 52.23, 21.01, null), ('Kukuryki Sınır Kapısı', 52.11, 23.62, 'PL/BY'), ('Minsk', 53.90, 27.57, null), ('Moskova', 55.75, 37.62, null), ('Kassel', 51.31, 9.49, null)) v(name, lat, lng, border);
  for t in select k.code, k.origin, k.destination, k.status, k.org_id, k.route_km from lg_trip k where k.code like 'AH-TRP-%' and k.origin in ('İstanbul', 'Hamburg', 'Mersin') and (select count(*) from lg_trip_leg l where l.trip_code = k.code) = 2 loop
    v_path := case
      when t.origin = 'Hamburg' and t.destination in ('Samara', 'Kazan') then array['Varşova', 'Kukuryki Sınır Kapısı', 'Minsk', 'Moskova']
      when t.origin = 'Hamburg' and t.destination = 'Frankfurt' then array['Kassel']
      when t.destination = 'Frankfurt' then array['Kapıkule Sınır Kapısı', 'Sofya', 'Belgrad', 'Budapeşte', 'Viyana']
      when t.destination in ('Samara', 'Kazan') then array['Samsun Limanı', 'Samsun – Novorossiysk feribotu', 'Novorossiysk Gümrüğü', 'Volgograd'] || case when t.destination = 'Kazan' then array['Samara'] else '{}' end
      when t.origin = 'Mersin' and t.destination in ('Basra', 'Musul') then array['Gaziantep', 'Habur Sınır Kapısı'] || case when t.destination = 'Basra' then array['Musul', 'Bağdat'] else '{}' end
      when t.origin = 'Mersin' and t.destination in ('Ankara', 'Konya') then array['Pozantı']
      else case when t.origin = 'Hamburg' then array['Prag', 'Budapeşte', 'Belgrad', 'Kapıkule Sınır Kapısı'] else '{}' end
        || case when t.origin = 'Hamburg' and t.destination <> 'İstanbul şantiye' then array['İstanbul'] else '{}' end
        || case t.destination when 'Ankara' then array['Bolu'] when 'Konya' then array['Eskişehir'] when 'Musul' then array['Ankara', 'Adana', 'Habur Sınır Kapısı'] when 'Basra' then array['Ankara', 'Adana', 'Habur Sınır Kapısı', 'Musul', 'Bağdat'] else '{}' end end;
    if t.origin = 'Mersin' and t.destination in ('Samara', 'Kazan') then v_path := array['Kayseri'] || v_path; end if;
    if t.origin = 'Mersin' and t.destination = 'Frankfurt' then v_path := array['Ankara', 'İstanbul'] || v_path; end if;
    update lg_trip_leg l set seq = array_length(v_path, 1) + 2 where l.trip_code = t.code and l.seq = 2 and array_length(v_path, 1) > 0;
    update lg_trip_leg l set lat = p.lat, lng = p.lng from _pt p where l.trip_code = t.code and l.seq = 1 and p.name = t.origin;
    insert into lg_trip_leg (trip_code, seq, name, lat, lng, border_point, org_id) select t.code, w.n + 1, p.name, p.lat, p.lng, p.border, t.org_id from unnest(v_path) with ordinality w(name, n) join _pt p on p.name = w.name;
    -- the length of the road, for the trips that are still open; the price per kilometre stays
    v_km := case when t.status = 'UNLOADED' then null when t.origin = 'Hamburg' then case t.destination when 'Basra' then 5100 when 'Musul' then 4200 when 'Konya' then 3060 when 'Ankara' then 2850 when 'İstanbul şantiye' then 2400 when 'Frankfurt' then 490 end
                 when t.origin = 'Mersin' then case t.destination when 'Basra' then 1790 when 'Musul' then 880 when 'Konya' then 350 when 'Ankara' then 490 end end;
    if v_km is not null then update lg_trip set route_km = v_km, km_done = round(km_done * v_km / route_km::numeric), freight_eur = round(freight_eur * v_km / route_km) where code = t.code; end if;
  end loop;

  update lg_trip k set documents = demo_feed.trip_docs(k.code) where k.code like 'AH-TRP-%' and k.status <> 'UNLOADED' and k.documents is null;

  for d in select g::date from generate_series(coalesce((select min(last_ping)::date + 1 from lg_trip where (code like 'TRP-%' or code like 'AH-TRP-%') and status <> 'UNLOADED'), v_today), v_today, interval '1 day') g loop
    perform demo_feed.trips(d);
    continue when extract(isodow from d) = 7 or demo_feed.holiday(d);
    -- goods of older orders that came with these vehicles: receipt, inspection, invoice
    for f in select w.* from demo_feed.flow w where w.shipment_id in (select h.id from shipments h join lg_consignment c on c.shipment_code = h.scn where c.trip_code like 'AH-TRP-%') and w.due <= d order by w.due, w.id loop
      begin perform demo_feed.advance(d, f);
      exception when others then insert into demo_feed.errors(run_day, project_id, table_name, message) values (d, f.project_id, f.stage, sqlerrm); end;
    end loop;
  end loop;
  perform demo_feed.pings();
end $$;
select status, count(*) as trips, min(eta_system)::date as first, max(eta_system)::date as last from lg_trip where code like 'TRP-%' or code like 'AH-TRP-%' group by 1 order by 1;
