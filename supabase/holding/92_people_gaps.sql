-- People (0168): the plans of a week, which job needs which paper, trainings, journeys home from the sites abroad, severance in the books, the gate books and lists of the subcontractors, and six method statements that people had to read.
-- Fictitious demo data, team accounts only (docs/organizasyon/EKIP.md). Everything hangs on the people, crews and documents that are already there.
-- Run after supabase/demo_daily_feed.sql: its functions carry all of this on from tomorrow. Running it again adds nothing.
begin;
create function pg_temp.o() returns uuid language sql immutable as $$ select '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'::uuid $$;
create function pg_temp.w(p text) returns uuid language sql stable as $$ select user_id from hr_employees where position_code = p and org_id = pg_temp.o() $$;

-- ───────────── Leave used before the records began ─────────────
-- Leave is on record since January 2022; whoever was here earlier brought a few days into that year, not all of them.
update hr_employees e set leave_before = greatest(0, floor(hr_leave_earned(e.start_date, v.birth_date, date '2021-12-31', e.annual_leave_days) - demo_feed.pct(e.id::text || 'devir') % 13))
  from (select e.id, p.birth_date from hr_employees e left join hr_employee_private p on p.employee_id = e.id where e.org_id = pg_temp.o()) v
 where v.id = e.id and e.start_date < date '2021-01-01' and e.leave_before = 0;

-- ───────────── Who needs which paper ─────────────
insert into hr_papers(org_id, name, kind, months, lead_days, scope, titles, created_by, created_at)
select pg_temp.o(), x.name, x.kind, x.months, x.lead, x.scope, x.titles, pg_temp.w('IK-MD'), timestamptz '2026-12-14 07:10+00' + x.n * interval '4 minutes'
  from (values (1, 'İSG temel eğitimi', 'training', 12, 30, 'all', '{}'::text[]), (2, 'Mesleki yeterlilik belgesi', 'training', 60, 60, 'titles', array['Betoncu', 'Demirci Ustası', 'Düz İşçi', 'Kalıpçı Ustası', 'Tesisatçı', 'İskele Ustası']),
    (3, 'İlk yardımcı sertifikası', 'training', 36, 60, 'titles', array['Formen', 'Harita Teknikeri', 'Saha Mühendisi']), (4, 'Elektrik yetki belgesi', 'training', 60, 60, 'titles', array['Elektrik Teknisyeni', 'Elektrik Mühendisi']),
    (5, 'Operatör / sürücü belgesi', 'training', 60, 60, 'titles', array['Operatör', 'Şoför']), (6, 'Kaynakçı sertifikası', 'training', 36, 60, 'titles', array['Kaynakçı']),
    (7, 'İş güvenliği uzmanlık belgesi', 'office', 60, 90, 'titles', array['İSG Uzmanı']), (8, 'Çalışma izni ve vize', 'office', 12, 60, 'holders', '{}'::text[])) x(n, name, kind, months, lead, scope, titles)
 where not exists (select 1 from hr_papers p where p.org_id = pg_temp.o()) on conflict do nothing;

-- ───────────── Journeys home ─────────────
insert into hr_rotations(project_id, org_id, weeks_on, days_home, who, ticket_days, permit_days, updated_by)
select p.id, pg_temp.o(), x.w, x.d, 'permit', 21, 60, pg_temp.w('IK-MD') from (values ('20002', 26, 21), ('20004', 26, 21), ('20005', 26, 21), ('20007', 20, 14), ('20008', 26, 21)) x(job, w, d) join projects p on p.job_no = x.job and p.org_id = pg_temp.o() on conflict do nothing;

do $$
declare t record; r record; v uuid; k int; d date; v_today date := core_today(); v_out date; v_back date; v_cover uuid; course record; v_who uuid := pg_temp.w('IK-02'); v_docs uuid[]; i int; v_opening uuid;
begin
  if not exists (select 1 from hr_trips where org_id = pg_temp.o()) then
    -- where everybody stands in the rhythm: one in twenty is overdue, one in thirty is at home just now, a few should have been back
    create temp table rhythm on commit drop as
      select e.id, e.project_id, e.title, e.start_date, q.weeks_on * 7 as stay, q.days_home as home, demo_feed.pct(e.id::text || 'ritim') as a, demo_feed.pct(e.id::text || 'sapma') as b, demo_feed.pct(e.id::text || 'yer') as u, null::date as back
        from hr_employees e join hr_rotations q on q.project_id = e.project_id join hr_papers p on p.org_id = e.org_id and p.scope = 'holders'
       where e.org_id = pg_temp.o() and e.exit_completed_at is null and (e.end_date is null or e.end_date >= v_today) and exists (select 1 from hr_certificates c where c.employee_id = e.id and lower(btrim(c.name)) = lower(btrim(p.name)));
    insert into hr_trips(org_id, employee_id, project_id, out_on, back_on, ticket_out, ticket_back, note, created_by, created_at)
      select pg_temp.o(), y.id, y.project_id, y.out_on, y.out_on + y.home + y.b % 3, 'IM' || lpad((y.b * 91 + 1009)::text, 4, '0'), 'IM' || lpad((y.u * 89 + 1013)::text, 4, '0'), case when y.a = 96 then 'Aile sebebiyle iki gün geç dönecek, haber verdi' end, v_who, (y.out_on - 32)::timestamp + interval '8 hours'
        from (select s.*, case when s.a = 96 then v_today - s.home - 4 - s.b % 3 else v_today - 1 - s.b % (s.home - 2) end as out_on from rhythm s where s.a between 93 and 96) y where y.out_on > y.start_date + 60;
    update rhythm s set back = case when s.a between 93 and 96 then (select h.out_on from hr_trips h where h.employee_id = s.id) - s.stay + s.b % 12 when s.a < 5 then v_today - s.stay - 2 - s.b % 24 else v_today - 2 - (s.u * (s.stay - 6) / 100) end;
    -- whoever came in the meantime has not been home yet, or once
    update rhythm s set back = case when v_today - s.start_date > s.stay - 8 then s.start_date + 100 + s.b % 30 + s.home end where s.back - s.home < s.start_date + 60 and s.a not between 93 and 96;
    for i in 0..1 loop
      insert into hr_trips(org_id, employee_id, project_id, out_on, back_on, ticket_out, ticket_back, returned_on, created_by, created_at)
        select pg_temp.o(), y.id, y.project_id, y.ret - y.home - y.late, y.ret - y.late, 'IM' || lpad((y.b * 83 + 1021 + i)::text, 4, '0'), 'IM' || lpad((y.a * 79 + 1031 + i)::text, 4, '0'), y.ret, v_who, (y.ret - y.home - y.late - 30)::timestamp + interval '9 hours'
          from (select s.*, s.back - i * (s.stay + s.home + s.b % 7) as ret, case when (s.b + i) % 14 = 0 then 3 else 0 end as late from rhythm s where s.back is not null) y where y.ret - y.home - y.late > y.start_date + 45 and y.ret < v_today;
    end loop;
    -- the next weeks: most journeys stand, most tickets are bought
    perform demo_feed.act_as(v_who);
    for r in select h.*, e.title, q.days_home from hr__rotation(pg_temp.o()) h join hr_employees e on e.id = h.employee_id join hr_rotations q on q.project_id = h.project_id where h.trip_id is null and (h.state = 'due' and h.due_on <= v_today + 36 or h.state = 'over') order by h.due_on, h.employee_id loop
      k := demo_feed.pct(r.employee_id::text || 'plan'); continue when k >= case when r.state = 'over' then 25 else 74 end;
      v_out := greatest(v_today + 2 + k % 7, r.due_on + k % 9 - 5); v_back := v_out + r.days_home + k % 3;
      select e.id into v_cover from hr_employees e where e.project_id = r.project_id and e.title = r.title and e.id <> r.employee_id and e.exit_completed_at is null and not exists (select 1 from hr_trips y where y.employee_id = e.id and y.returned_on is null and y.dropped_on is null) order by demo_feed.pct(e.id::text || r.employee_id::text), e.id limit 1;
      v := hr_trip_save(jsonb_build_object('employee', r.employee_id, 'out', v_out, 'back', v_back, 'cover', case when k % 5 < 3 then v_cover end, 'ticket_out', case when v_out <= v_today + 24 and k % 8 > 0 then 'IM' || lpad((k * 97 + 1003)::text, 4, '0') end, 'ticket_back', case when v_out <= v_today + 24 and k % 8 > 1 then 'IM' || lpad((k * 71 + 1207)::text, 4, '0') end));
      update hr_trips set created_at = (v_today - 6 - k % 12)::timestamp + interval '10 hours' where id = v;
    end loop;
    -- permits at the office, a few of them overdue
    for r in select h.employee_id, h.permit_id, p.country, p.job_no from hr__rotation(pg_temp.o()) h join projects p on p.id = h.project_id where h.permit_id is not null and h.asked_on is null and h.permit_until < v_today + 70 order by h.permit_until, h.employee_id loop
      k := demo_feed.pct(r.employee_id::text || 'başvuru'); continue when k >= 58;
      perform hr_renewal_save(jsonb_build_object('employee', r.employee_id, 'paper', r.permit_id, 'asked', v_today - 4 - k % 33, 'expected', v_today - 4 - k % 33 + 30 + k % 14,
        'office', case r.country when 'IQ' then 'Çalışma dairesi, Erbil' when 'RU' then 'Göç idaresi, Kazan' when 'DE' then 'Yabancılar dairesi, Frankfurt' else 'Yabancılar şubesi' end, 'ref', 'DEMO-' || r.job_no || '-' || lpad((demo_feed.pct(r.employee_id::text) * 9 + 101)::text, 4, '0')));
    end loop;
    perform demo_feed.act_as(null);
  end if;

  -- ───────────── Trainings ─────────────
  if not exists (select 1 from hr_trainings where org_id = pg_temp.o()) then
    perform demo_feed.act_as(v_who);
    for course in select * from (values ('20001', 'İSG temel eğitimi', -13, true, 'Erdem Coşar'), ('20006', 'Mesleki yeterlilik belgesi', -6, true, 'Meslek eğitim merkezi'), ('20003', 'İSG temel eğitimi', -1, false, 'Hatice Yörük'), ('20002', 'İSG temel eğitimi', 4, false, 'Erdem Coşar'), ('20008', 'Kaynakçı sertifikası', 6, false, 'Meslek eğitim merkezi'),
        ('20004', 'Mesleki yeterlilik belgesi', 8, false, 'Meslek eğitim merkezi'), ('20006', 'İSG temel eğitimi', 5, false, 'Hatice Yörük')) z(job, paper, off, held, trainer) loop
      d := v_today + course.off; if extract(isodow from d) = 7 then d := d + case when course.off < 0 then -1 else 1 end; end if;
      select jsonb_build_object('paper', b.id, 'project', p.id, 'day', d, 'seats', 25, 'place', 'Şantiye eğitim odası', 'trainer', course.trainer, 'people', (select jsonb_agg(y.employee_id) from (select s.employee_id from hr__paper_state(pg_temp.o()) s where s.project_id = p.id and s.paper_id = b.id and s.booked_on is null and s.state in ('expired', 'missing', 'soon') order by s.until nulls first, s.employee_id limit 22) y)) as j
        into r from hr_papers b, projects p where b.org_id = pg_temp.o() and b.name = course.paper and p.job_no = course.job and p.org_id = pg_temp.o();
      continue when r.j is null or r.j->'people' = 'null'::jsonb;
      v := hr_training_save(r.j);
      update hr_trainings set created_at = (least(v_today, d) - 9)::timestamp + interval '8 hours' where id = v;
      if course.held then perform hr_training_held(v, d, (select array_agg(q.employee_id) from hr_training_people q where q.training_id = v and demo_feed.pct(q.employee_id::text || v) < 92)); end if;
    end loop;
    -- two people who do not need the paper for the time being
    for r in select distinct on (b.id) s.employee_id, s.paper_id, b.name from hr__paper_state(pg_temp.o()) s join hr_papers b on b.id = s.paper_id where b.name in ('Mesleki yeterlilik belgesi', 'İlk yardımcı sertifikası') and s.state in ('expired', 'missing') and s.booked_on is null and s.project_id is not null order by b.id, s.until nulls first, s.employee_id loop
      perform hr_exempt_save(r.employee_id, r.paper_id, case r.name when 'Mesleki yeterlilik belgesi' then 'Ambarda çalışıyor, sahaya çıkmıyor' else 'Şubatta emekli olacak, yerine gelen kişi belgeli' end, v_today + 62);
    end loop;
    perform demo_feed.act_as(null);
  end if;

  -- ───────────── Severance in the books ─────────────
  -- What was earned until the end of last year belongs to the years before; this year's part is booked with the last day of November.
  if not exists (select 1 from acc_journal_lines l join acc_accounts a on a.id = l.account_id where l.org_id = pg_temp.o() and split_part(a.code, '.', 1) = '472') then
    select demo_feed.je(date '2026-01-02', '2025 sonuna kadar kazanılan kıdem tazminatı', (select jsonb_agg(z.j) from (
        select jsonb_build_object('code', '472', 'amount', -round(sum(b.severance), 2), 'project', b.project_id) as j from pr__burden(pg_temp.o(), date '2025-12-31') b where b.severance > 0 group by b.project_id
        union all select jsonb_build_object('code', '580', 'amount', sum(q.s)) from (select round(sum(b.severance), 2) as s from pr__burden(pg_temp.o(), date '2025-12-31') b where b.severance > 0 group by b.project_id) q) z)) into v_opening;
    perform demo_feed.provision(demo_feed.office_day(date '2026-12-01', 3));
  end if;

  -- ───────────── Plans of the last week and of tomorrow ─────────────
  if not exists (select 1 from st_day_plans where org_id = pg_temp.o()) then
    for d in select g.d::date from generate_series(v_today - 8, v_today, interval '1 day') g(d) loop perform demo_feed.tomorrow(d); end loop;
    update st_day_plans set sent_at = (day - 1) + time '14:40', sent_by = created_by where org_id = pg_temp.o() and sent_at is null and day < v_today and demo_feed.pct(id::text || 'akşam') < 75;
  end if;

  -- ───────────── Gate books and lists of the firms ─────────────
  if not exists (select 1 from st_gate_days where org_id = pg_temp.o()) then
    perform demo_feed.gate(v_today, date '2026-10-01');
    perform demo_feed.firm_lists(date '2026-11-30', true);
    perform demo_feed.firm_lists(v_today, true);
    perform demo_feed.meals(v_today);
  end if;

  -- ───────────── Six method statements that people had to read ─────────────
  if not exists (select 1 from dc_read_rules where org_id = pg_temp.o()) then
    i := 0;
    for r in select distinct on (z.project_id) z.id, z.job_no, z.site_done from (select v.id, v.project_id, v.site_done, p.job_no from v_en_documents v join projects p on p.id = v.project_id and p.is_active where v.org_id = pg_temp.o() and v.doc_type = 'MS' and v.stage >= 2 and v.site_done >= v_today - 150 and p.job_no in ('20001', '20002', '20003', '20004', '20006', '20008')) z order by z.project_id, z.site_done desc, z.id loop
      i := i + 1; k := (array[26, 19, 12, 8, 5, 2])[i];
      perform demo_feed.act_as(pg_temp.w('MT-03'));
      perform demo_feed.ask_readers(v_today, r.id, (array['Kaldırma planı değişti: 4. sayfadaki yeni yaklaşma mesafesine bakın.', null, 'Sıcak çalışma için yangın nöbetçisi şartı eklendi.', 'Kat döşemesinde geçici destek sırası değişti.', null, 'Basınç testi öncesi kontrol listesi yenilendi.'])[i]);
      perform demo_feed.act_as(null);
      update dc_reads x set asked_on = x.asked_on - k, due_on = x.due_on - k where x.document_id = r.id;
      update dc_read_rules set created_at = (v_today - k)::timestamp + interval '7 hours' where document_id = r.id;
      update notifications n set created_at = (v_today - k)::timestamp + interval '7 hours' where n.dedupe_key in (select 'read:' || x.revision_id || ':' || x.user_id from dc_reads x where x.document_id = r.id);
      -- whoever read it opened it first
      for t in select x.* from dc_reads x where x.document_id = r.id and x.user_id is not null and 1 + demo_feed.pct(x.id::text || 'gün') % 9 < k and demo_feed.pct(x.id::text || 'unutan') >= 6 loop
        v_out := v_today - k + 1 + demo_feed.pct(t.id::text || 'gün') % 9;
        insert into dc_doc_events(document_id, revision_id, event, actor, at) values (t.document_id, t.revision_id, 'viewed', t.user_id, v_out + time '06:20' + demo_feed.pct(t.id::text) * interval '1 minute');
        update dc_reads set done_at = v_out + time '06:32' + demo_feed.pct(t.id::text) * interval '1 minute', done_by = t.user_id, how = 'screen' where id = t.id;
      end loop;
      for t in select x.*, (select sum(q.headcount)::int from timesheets q where q.project_id = (select project_id from dc_documents where id = r.id) and q.crew = x.crew and q.work_date = (select max(y.work_date) from timesheets y where y.project_id = q.project_id and y.work_date <= v_today)) as heads from dc_reads x where x.document_id = r.id and x.crew is not null and 3 + demo_feed.pct(x.crew || r.job_no) % 8 < k loop
        update dc_reads set done_at = (v_today - k + 3 + demo_feed.pct(t.crew || r.job_no) % 8) + time '05:10', done_by = pg_temp.w('MT-03'), how = 'paper', people = greatest(3, coalesce(t.heads, 12) - demo_feed.pct(t.id::text) % 3), note = case when demo_feed.pct(t.id::text || 'not') < 35 then 'İmza föyü iş başı konuşmasında toplandı' end where id = t.id;
      end loop;
    end loop;
  end if;
end $$;
commit;
