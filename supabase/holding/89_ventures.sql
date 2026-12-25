-- Joint ventures and insurance damages (0165): the river bridge and the hospital are built with partners, the power station as a consortium; the terms of the insurances, and the damages of 2026.
-- Fictitious demo data, team accounts only (docs/organizasyon/EKIP.md); partner firms and insurers are invented and carry "Örnek" in their name.
-- Run after supabase/demo_daily_feed.sql: the working days are played with its functions, which carry everything on from tomorrow. Running it again adds nothing.
begin;
create function pg_temp.o() returns uuid language sql immutable as $$ select '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'::uuid $$;
create function pg_temp.w(p text) returns uuid language sql stable as $$ select user_id from hr_employees where position_code = p and org_id = pg_temp.o() $$;

insert into member_profiles(org_id, member_id, profile_id)
select a.org_id, m.id, a.id from access_profiles a join org_members m on m.org_id = a.org_id and m.user_id in (pg_temp.w('GMY-MAL'), pg_temp.w('IQ-MD'), pg_temp.w('INS-PM1'), pg_temp.w('HK-01'))
 where a.org_id = pg_temp.o() and a.code = 'ventures_staff' and not exists (select 1 from member_profiles x where x.member_id = m.id and x.profile_id = a.id);

do $$
declare r record; d date; v_today date := core_today(); v_fin uuid := pg_temp.w('GMY-MAL'); v_paper uuid;
begin
  if exists (select 1 from jv_ventures where org_id = pg_temp.o()) then return; end if;

  -- Site insurances that are not in the list yet. The one of the bridge does not pay for floods, and that is meant to be seen
  for r in select w.*, p.id as project_id from (values ('20005', 'İnşaat tüm riskler sigortası', 'Fırat Örnek Sigorta', 'ALR-25-3118', date '2025-04-01', date '2027-10-31', 412000, 'USD', 'IQ-MD', 'Şantiyedeki her hasarı kendimiz öderiz'),
        ('20007', 'Şantiye sigortası (Berlin)', 'Nord Örnek Sigorta', 'BL-25-2207', '2025-09-01', '2028-12-31', 688000, 'EUR', 'DE-MD', 'Belediye şantiyeyi durdurur'), ('20008', 'Şantiye sigortası (Volgograd)', 'Volga Örnek Sigorta', 'KZ-25-902', '2025-02-01', '2028-01-31', 530000, 'USD', 'RU-MD', 'İşveren sahaya giriş izni vermez'),
        ('20011', 'İnşaat tüm riskler sigortası', 'Örnek Sigorta', 'ALR-26-4410', '2026-11-01', '2029-03-31', 21700000, 'TRY', 'MI-03', 'Banka hakediş ödemesini durdurur')) w(job, title, issuer, ref_no, f, u, amount, cur, who, stops) join projects p on p.job_no = w.job and p.org_id = pg_temp.o()
      where not exists (select 1 from ct_papers x where x.ref_no = w.ref_no) loop
    insert into ct_papers(org_id, kind, title, project_id, issuer, ref_no, issued_on, expires_on, remind_days, amount, currency, consequence, owner_id, created_by, created_at)
      values (pg_temp.o(), 'insurance', r.title, r.project_id, r.issuer, r.ref_no, r.f, r.u, 45, r.amount, r.cur, r.stops, pg_temp.w(r.who), pg_temp.w(r.who), r.f + time '10:00');
  end loop;
  insert into ct_policies(org_id, paper_id, covers, tell_days, excess, excess_pct, lapse_months, tell_who, updated_by, updated_at)
    select pg_temp.o(), x.id, w.covers, w.days, w.excess, w.pct, 24, w.who, x.owner_id, x.created_at from (values
      ('ALR-25-1180', array['works', 'fire', 'water', 'theft'], 5, 250000::numeric, null::numeric, 'Örnek Sigorta hasar hattı, 0212 000 00 11'), ('ALR-25-2044', array['works', 'fire', 'water'], 5, 300000, 10, 'Acente: Körfez Örnek, 0216 000 00 24'), ('ALR-24-3301', array['works', 'fire', 'water', 'theft'], 5, 250000, null, 'Örnek Sigorta hasar hattı, 0212 000 00 11'),
      ('ALR-26-4410', array['works', 'fire', 'water', 'theft'], 5, 200000, null, 'Örnek Sigorta hasar hattı, 0212 000 00 11'), ('ALR-25-3118', array['works', 'fire', 'theft'], 7, 5000, null, 'Fırat Örnek, Erbil bürosu'), ('MTR-24-0212', array['works', 'fire', 'water', 'theft'], 5, 7500, null, 'Örnek Sigorta mühendislik hasarları, 0212 000 00 15'),
      ('KZ-25-771', array['works', 'fire', 'water'], 3, 4000, null, 'Volga Örnek, Kazan bürosu'), ('KZ-25-902', array['works', 'fire', 'water', 'theft'], 3, 5000, null, 'Volga Örnek, Volgograd bürosu'), ('BL-25-2207', array['works', 'fire', 'water'], 7, 2500, null, 'Nord Örnek, Berlin'),
      ('NAK-26-0032', array['cargo'], 5, null, 1, 'Körfez Örnek nakliyat hasarları, 0216 000 00 27'), ('MKN-26-0145', array['machine'], 5, null, 10, 'Örnek Sigorta makine hasarları, 0212 000 00 18'), ('UCS-26-0007', array['third'], 5, 25000, null, 'Örnek Sigorta sorumluluk hasarları, 0212 000 00 19'),
      ('ISV-26-0011', array['person'], 5, null, null, 'Körfez Örnek sorumluluk hasarları, 0216 000 00 29')) w(ref_no, covers, days, excess, pct, who) join ct_papers x on x.ref_no = w.ref_no and x.org_id = pg_temp.o() on conflict do nothing;

  -- The three ventures with their agreements. Each agreement leaves something else open
  perform demo_feed.act_as(v_fin);
  for r in select w.*, p.id as project_id from (values
      ('20005', 'İmece Dicle İş Ortaklığı', 'joint', 'USD', date '2025-04-01', 15, 12::numeric, 250000::numeric, 14, 'Firma yöneticileri on gün içinde görüşür, sonuç çıkmazsa hakem karar verir.', 'Proje müdürünün değişmesi, işverene karşı hak talebi, kredi kullanımı', 'IQ-MD',
        '[{"name": "İmece İnşaat", "share": 60, "ours": true, "lead": true, "does": "Kazıklar, ayaklar ve çelik üst yapı", "person": "Haydar Al-Ubeydi"}, {"name": "Dicle Örnek Köprü İnşaat", "share": 40, "does": "Yaklaşım dolguları, döşeme ve bağlantı yolları", "person": "Nizar H.", "contact": "dicle@example.com"}]'::jsonb),
      ('20006', 'İmece Anka Medi İş Ortaklığı', 'joint', 'TRY', '2024-11-01', 15, null, 5000000, null, 'Yönetim kurulu çoğunlukla karar verir, eşitlikte pilot ortağın oyu geçerlidir.', 'Taşeron değişikliği, kredi kullanımı', 'INS-PM1',
        '[{"name": "İmece İnşaat", "share": 50, "ours": true, "lead": true, "does": "Kaba iş, cephe ve genel koordinasyon", "person": "Serkan Topaloğlu"}, {"name": "Anka Örnek Yapı", "share": 30, "does": "İnce işler ve kule vinçler", "person": "Selim A.", "contact": "anka@example.com"}, {"name": "Medi Örnek Tesisat", "share": 20, "does": "Mekanik tesisat ve medikal gaz", "person": "Derya K.", "contact": "medi@example.com"}]'),
      ('20002', 'İmece Volt Konsorsiyumu', 'consortium', 'USD', '2024-09-02', 21, 9, 300000, 21, null, 'İki iş bölümünü birden etkileyen her değişiklik', 'GMY-MAL',
        '[{"name": "İmece İnşaat", "share": 55, "ours": true, "lead": true, "does": "İnşaat işleri, borulama ve montaj", "person": "Cengiz Ulusoy"}, {"name": "Volt Örnek Elektromekanik", "share": 45, "does": "Elektrik, kumanda ve şalt sahası", "person": "Aylin T.", "contact": "volt@example.com"}]')) w(job, name, form, cur, signed, days, pct, over, quiet, rule, whom, who, ps)
      join projects p on p.job_no = w.job and p.org_id = pg_temp.o() loop
    perform jv_save(jsonb_build_object('project_id', r.project_id, 'name', r.name, 'form', r.form, 'currency', r.cur, 'signed_on', r.signed, 'call_days', r.days, 'late_pct', r.pct, 'both_over', r.over, 'quiet_days', r.quiet, 'split_rule', r.rule, 'both_for', r.whom, 'owner_id', pg_temp.w(r.who), 'partners', r.ps));
  end loop;
  perform demo_feed.act_as(null);

  for d in select g::date from generate_series(date '2024-09-02', v_today, '1 day') g where extract(isodow from g) < 6 and not demo_feed.holiday(g::date) order by 1 loop
    perform demo_feed.ventures(d);
    if d >= '2026-01-05' then perform demo_feed.damages(d); end if;
    -- Three fresh ones, so that the list of papers and a late notice can be seen
    if d = '2026-12-08' then perform demo_feed.new_damage(d, '20001', 'loader', 14); elsif d = '2026-12-14' then perform demo_feed.new_damage(d, '20003', 'pit', 12); end if;
  end loop;
  perform demo_feed.new_damage('2026-12-18', '20006', 'weld', 10);

  -- The play above wrote everything today; the records carry the day they stand for
  update jv_ventures set created_at = signed_on + time '10:00', updated_at = null, updated_by = null where org_id = pg_temp.o();
  update jv_calls set created_at = asked_on + time '10:15' where org_id = pg_temp.o();
  update jv_moves set created_at = on_day + time '11:20', updated_at = agreed_on + time '14:00' where org_id = pg_temp.o();
  update jv_matters set created_at = asked_on + time '09:40' where org_id = pg_temp.o();
  update jv_votes set at = on_day + time '15:30' where org_id = pg_temp.o();
  update ct_damages set created_at = on_day + time '16:10' where org_id = pg_temp.o();
  update ct_damage_steps set at = on_day + time '13:45' + (at - date_trunc('day', at)) / 1000 where org_id = pg_temp.o();
  delete from notifications n using ct_damages x where n.dedupe_key like 'ctdamage:' || x.id || ':%' and x.on_day < v_today - 3;
end $$;

commit;
