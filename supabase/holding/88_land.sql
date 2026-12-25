-- Land and neighbours, papers before the occupancy permits, machines abroad on a customs permit (0164): the open 38 km of the motorway with its parcels and three crews, five buildings on the way to their permit,
-- and the machines of the sites abroad. Fictitious demo data, team accounts only (docs/organizasyon/EKIP.md); land owners and neighbours are invented and carry a first name and one letter.
-- Run after supabase/demo_daily_feed.sql: the working days since June are played with its functions, which carry everything on from tomorrow. Running it again adds nothing.
begin;
create function pg_temp.o() returns uuid language sql immutable as $$ select '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'::uuid $$;
create function pg_temp.w(p text) returns uuid language sql stable as $$ select user_id from hr_employees where position_code = p and org_id = pg_temp.o() $$;

insert into member_profiles(org_id, member_id, profile_id)
select a.org_id, m.id, a.id from access_profiles a join org_members m on m.org_id = a.org_id and m.user_id in (pg_temp.w('HK-01'), pg_temp.w('ALT-PM1'), pg_temp.w('ALT-SS1'), pg_temp.w('INS-PM1'), pg_temp.w('INS-SS1'), pg_temp.w('DE-MD'))
 where a.org_id = pg_temp.o() and a.code = 'land_staff' and not exists (select 1 from member_profiles x where x.member_id = m.id and x.profile_id = a.id);

do $$
declare v_road uuid := (select id from projects where job_no = '20003' and org_id = pg_temp.o()); d date; v_today date := core_today(); v_law uuid := pg_temp.w('HK-01'); v_customs uuid := pg_temp.w('LJ-02'); km numeric := 24; t numeric; i int := 0; h int; j int; nm text; vil text; v_id uuid; v_how text; v_use text; v_state text; v_on date; v_side text; r record; a record; n int;
        people text[] := array['Hasan K.', 'Ayşe T.', 'Mustafa Ç.', 'Emine S.', 'İbrahim D.', 'Zeynep A.', 'Halil U.', 'Fatma B.', 'Osman G.', 'Hatice Y.', 'Yusuf E.', 'Meryem K.', 'Ramazan T.', 'Sultan P.', 'Kadir A.', 'Döndü S.'];
begin
  if v_road is null or exists (select 1 from la_parcels where org_id = pg_temp.o()) then return; end if;

  -- The parcels of the route from km 24 to km 62
  while km < 62 loop
    i := i + 1; h := demo_feed.pct('parcel' || i); t := least(62, km + round((220 + h * 4.6) / 1000.0, 3)); if 62 - t < 0.2 then t := 62; end if;
    vil := case when km < 32 then 'Akpınar' when km < 41 then 'Yeşilova' when km < 51 then 'Karadere' else 'Çamlık' end;
    for j in 1..case when h % 4 = 0 then 2 else 1 end loop
      nm := (case vil when 'Akpınar' then 101 when 'Yeşilova' then 118 when 'Karadere' then 134 else 152 end + i % 9) || '/' || (i * 2 + j); h := demo_feed.pct(nm);
      v_use := case when h < 58 then 'field' when h < 74 then 'orchard' when h < 80 then 'yard' when h < 89 then 'public' when h < 96 then 'forest' else 'building' end;
      v_how := case when v_use in ('public', 'forest') then 'permit' when h % 10 < 5 then 'expropriate' when h % 10 < 8 then 'buy' else 'rent' end; v_side := case when demo_feed.pct('parcel' || i) % 4 = 0 then case j when 1 then 'left' else 'right' end else 'both' end;
      -- On 21 September the crews enter at both ends: there the land is free, in the middle it is not
      v_state := case when km < 33.4 or km > 57 then 'free' when v_how = 'permit' then case when h % 2 = 0 then 'new' else 'talks' end when h % 7 < 2 then 'new' when h % 7 < 5 then 'talks' when h % 7 = 5 then 'agreed' when v_how = 'expropriate' then 'court' else 'talks' end;
      v_on := case v_state when 'free' then date '2026-05-04' + h end;
      insert into la_parcels(org_id, project_id, name, place, km_from, km_to, side, area_m2, used_as, how, state, expected_on, free_on, until_on, created_by, created_at)
        values (pg_temp.o(), v_road, nm, vil, km, t, v_side, round((t - km) * 1000 * case when v_side = 'both' then 48 else 24 end * (0.8 + h / 250.0)), v_use, v_how, v_state, case v_state when 'talks' then date '2026-10-20' + h when 'agreed' then date '2026-10-01' + h % 30 when 'court' then date '2026-11-20' + h end, v_on, case when v_how = 'rent' then date '2028-05-31' end, v_law, timestamptz '2026-03-16 09:00+03') returning id into v_id;
      if v_how <> 'permit' then
        n := 1 + (h % 10 > 5)::int + (h % 13 > 9)::int;
        insert into la_owners(org_id, parcel_id, name, phone, share, signed_on) select pg_temp.o(), v_id, people[1 + (h + q * 5) % 16], '0500 000 ' || lpad(((h + q * 11) % 90 + 10)::text, 2, '0') || ' ' || lpad(((h * q) % 90 + 10)::text, 2, '0'), case when n > 1 then '1/' || n end, case when v_state in ('free', 'agreed') then coalesce(v_on, date '2026-09-14') - 12 end from generate_series(1, n) q;
      end if;
      if v_state <> 'new' then
        insert into la_talks(org_id, parcel_id, on_day, kind, mood, note, state, by_user, created_at) select pg_temp.o(), v_id, q.d, case when v_how = 'permit' then 'letter' else 'visit' end, 'good', q.t, q.s, v_law, q.d + time '15:00' from (values
          (coalesce(v_on, date '2026-09-10') - 40 - h % 20, case when v_how = 'permit' then 'İzin dosyası verildi, kurum yerinde inceleme yapacak.' else 'Tapu ve sınırlar yerinde gösterildi, teklifi düşünecek.' end, 'talks'),
          (case when v_state in ('free', 'agreed') and v_how <> 'permit' then coalesce(v_on, date '2026-09-14') - 12 end, 'Anlaşma imzalandı, teslim günü kararlaştırıldı.', 'agreed'), (case when v_state = 'court' then date '2026-09-01' + h % 12 end, 'Anlaşma olmadı, bedel tespiti davası açıldı.', 'court'),
          (v_on, case when v_how = 'permit' then 'Kurum izni geldi, yer teslimi yapıldı.' else 'Arazi teslim alındı, sınır kazıkları çakıldı.' end, 'free')) q(d, t, s) where q.d is not null;
      end if;
    end loop;
    km := t;
  end loop;
  -- Beside the route: a yard, a spoil area and an access road. The spoil area goes back at the end of January
  insert into la_parcels(org_id, project_id, name, place, area_m2, used_as, how, state, free_on, until_on, note, created_by, created_at) select pg_temp.o(), v_road, w.name, w.place, w.area, w.used, 'rent', 'free', w.f, w.u, w.note, v_law, w.f::timestamptz
    from (values ('121/40', 'Yeşilova', 14200, 'yard', date '2025-08-01', date '2028-05-31', 'Şantiye stok sahası'), ('137/12', 'Karadere', 22600, 'field', '2026-01-15', '2027-01-31', 'Kazı fazlası toprak döküm alanı'), ('104/9', 'Akpınar', 3100, 'field', '2025-09-10', '2027-09-30', 'Kum ocağına giden servis yolu')) w(name, place, area, used, f, u, note);
  insert into la_owners(org_id, parcel_id, name, phone, signed_on) select pg_temp.o(), p.id, w.who, w.phone, p.free_on - 8 from (values ('121/40', 'Kadir A.', '0500 000 24 18'), ('137/12', 'Sultan P.', '0500 000 61 35'), ('104/9', 'Yusuf E.', '0500 000 47 52')) w(name, who, phone) join la_parcels p on p.name = w.name and p.project_id = v_road;
  insert into la_promises(org_id, project_id, parcel_id, kind, what, amount, currency, due_on, who, created_by, created_at) select pg_temp.o(), v_road, p.id, w.kind, w.what, w.amount, case when w.amount is not null then 'TRY' end, w.due, pg_temp.w(w.who), v_law, p.free_on::timestamptz
    from (values ('137/12', 'restore', 'Üst toprak geri serilecek, sınır taşları yerine konacak', null::numeric, date '2027-01-31', 'ALT-SS1'), ('121/40', 'pay', 'Kira bedelinin ikinci yarısı ödenecek', 420000, '2027-01-08', 'HK-01'), ('104/9', 'notice', 'Girmeden bir gün önce telefonla haber verilecek', null, null, 'ALT-SS1')) w(name, kind, what, amount, due, who) join la_parcels p on p.name = w.name and p.project_id = v_road;
  insert into la_fronts(org_id, project_id, name, km_from, km_to, per_day, begins_on, note, created_by, created_at) values
    (pg_temp.o(), v_road, 'Toprak işleri, 1. ekip', 24, 44, 105, '2026-09-21', 'Ekskavatör 3, kamyon 9, greyder 2', pg_temp.w('ALT-SS1'), '2026-09-18 10:00+03'),
    (pg_temp.o(), v_road, 'Toprak işleri, 2. ekip', 62, 44, 85, '2026-10-12', 'Ekskavatör 2, kamyon 6, greyder 1', pg_temp.w('ALT-SS1'), '2026-10-09 10:00+03'),
    (pg_temp.o(), v_road, 'Menfez ve drenaj ekibi', 24, 62, 90, '2026-10-19', 'Borular önden seriliyor', pg_temp.w('ALT-SS1'), '2026-10-16 10:00+03');

  -- Machines abroad: one permit for each kind of machine of a site; a few machines are left without one
  for r in select w.*, p.id as project_id from (values ('20002', 1, array['HEAVY'], 'İş makineleri', 'İbrahim Halil', date '2026-02-10', date '2027-02-05', 84000), ('20002', 2, array['LIFT'], 'Vinç ve kaldırma araçları', 'İbrahim Halil', '2026-06-20', '2027-06-15', 126000), ('20002', 3, array['POWER'], 'Jeneratör ve kompresörler', 'İbrahim Halil', '2025-12-26', '2026-12-21', 21500),
             ('20002', 4, array['TOOL', 'TRANSPORT'], 'Araçlar ve ölçü aletleri', 'İbrahim Halil', '2026-09-01', '2027-03-01', 18000), ('20004', 1, array['HEAVY'], 'İş makineleri', 'Verkhny Lars', '2026-04-12', '2027-04-10', 97000), ('20004', 2, array['LIFT'], 'Vinç ve kaldırma araçları', 'Verkhny Lars', '2026-07-14', '2027-01-08', 110000),
             ('20004', 3, array['POWER', 'TOOL'], 'Jeneratör, kompresör ve ölçü aletleri', 'Verkhny Lars', '2026-10-05', '2027-10-01', 26000), ('20005', 1, array['HEAVY'], 'İş makineleri', 'İbrahim Halil', '2026-03-18', '2027-03-15', 92000), ('20005', 2, array['LIFT', 'POWER'], 'Kule vinç ve jeneratörler', 'İbrahim Halil', '2026-05-25', '2027-05-20', 148000),
             ('20007', 1, array['HEAVY', 'LIFT'], 'İş makineleri ve vinçler', 'Kapıkule', '2026-09-10', '2027-09-08', 165000), ('20007', 2, array['POWER'], 'Jeneratör ve kompresörler', 'Kapıkule', '2026-01-20', '2027-01-19', 24000), ('20008', 1, array['LIFT'], 'Vinç ve kaldırma araçları', 'Verkhny Lars', '2025-07-07', '2027-01-02', 131000),
             ('20008', 2, array['HEAVY', 'POWER'], 'İş makineleri ve jeneratörler', 'Verkhny Lars', '2026-08-14', '2027-02-12', 88000)) w(job, n, grps, title, point, i, u, dep) join projects p on p.job_no = w.job and p.org_id = pg_temp.o() loop
    insert into lg_stays(org_id, project_id, number, title, point, in_on, until_on, deposit, currency, owner_id, created_by, created_at) values (pg_temp.o(), r.project_id, 'DEMO-GI-' || r.job || '-0' || r.n, r.title, r.point, r.i, r.u, r.dep, case when r.job = '20007' then 'EUR' else 'USD' end, v_customs, v_customs, r.i + time '10:30') returning id into v_id;
    insert into lg_stay_items(org_id, stay_id, asset_id) select pg_temp.o(), v_id, e.id from eq_assets e join eq_classes c on c.code = e.class_code where e.project_id = r.project_id and e.ownership = 'OWN' and c.grp = any(r.grps);
    if not found then insert into lg_stay_items(org_id, stay_id, what) values (pg_temp.o(), v_id, 'Ölçüm seti'); end if;
  end loop;
  insert into lg_stays(org_id, project_id, number, title, point, in_on, until_on, deposit, currency, owner_id, created_by, created_at) select pg_temp.o(), p.id, 'DEMO-GI-20008-03', 'Kalıp panoları ve destek dikmeleri', 'Verkhny Lars', '2025-06-10', '2026-12-01', 34000, 'USD', v_customs, v_customs, '2025-06-10 10:30+03' from projects p where p.job_no = '20008' and p.org_id = pg_temp.o() returning id into v_id;
  insert into lg_stay_items(org_id, stay_id, what) values (pg_temp.o(), v_id, 'Kalıp panosu, 240 adet'), (pg_temp.o(), v_id, 'Destek dikmesi, 600 adet');
  perform demo_feed.act_as(v_customs);
  perform lg_stay_step(v_id, jsonb_build_object('kind', 'out', 'on', '2026-11-20', 'ref_no', 'DEMO-CK-2611-118', 'items', (select jsonb_agg(q.id) from lg_stay_items q where q.stay_id = v_id)));
  perform demo_feed.act_as(null);

  for d in select g::date from generate_series(date '2026-06-22', v_today, '1 day') g where extract(isodow from g) < 7 and not demo_feed.holiday(g::date) order by 1 loop
    perform demo_feed.permits(d);
    if d >= '2026-09-21' then perform demo_feed.land(d); end if;
    if d >= '2026-11-16' then perform demo_feed.stays(d); end if;
  end loop;
end $$;

commit;
