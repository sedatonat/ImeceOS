-- 79 · Project risks with the looks of six months, boards with their meetings and decisions, a month of data health, two finished projects on their way to the archive.
-- Needs 0151 and the current supabase/demo_daily_feed.sql (risks, boards and project_end go on with it every day). Team accounts only. Can be run again: the rows have fixed ids.
-- Part 1: who does it, the reserve of each project, the risks.
begin;
create or replace function pg_temp.o() returns uuid language sql stable as $$ select org_id from hr_employees where position_code = 'GM-01' limit 1 $$;
create or replace function pg_temp.p(k text) returns uuid language sql stable as $$ select id from projects where job_no = k and org_id = pg_temp.o() $$;
create or replace function pg_temp.i(k text) returns uuid language sql immutable as $$ select md5('79:' || k)::uuid $$;
create or replace function pg_temp.day() returns date language sql stable as $$ select coalesce((select max(run_day) from demo_feed.days), (now() at time zone 'Europe/Istanbul')::date) $$;

insert into member_profiles(org_id, member_id, profile_id)
select pg_temp.o(), m.id, a.id from (values ('risk_staff', 'PL-MD'), ('risk_staff', 'PL-02'), ('risk_staff', 'GMY-PRJ'), ('risk_staff', 'GMY-MAL'), ('risk_staff', 'GM-01'), ('risk_staff', 'INS-PM1'), ('risk_staff', 'ALT-PM1'), ('risk_staff', 'RU-MD'),
  ('risk_staff', 'IQ-MD'), ('risk_staff', 'DE-MD'), ('board_staff', 'YON-01'), ('data_staff', 'BT-MD'), ('data_staff', 'BT-02'), ('data_staff', 'SA-03')) x(code, pos)
join hr_employees e on e.position_code = x.pos and e.org_id = pg_temp.o() join org_members m on m.user_id = e.user_id and m.org_id = e.org_id join access_profiles a on a.code = x.code and a.org_id = e.org_id
where not exists (select 1 from member_profiles z where z.member_id = m.id and z.profile_id = a.id);

-- The reserve stood on the work code of the site overheads, where orders are booked every day. It gets a code of its own, filled from what buying saved on finishing works and electrical works.
insert into wps_nodes(org_id, code, name) select pg_temp.o(), '99', 'Beklenmeyen giderler' where not exists (select 1 from wps_nodes where code = '99');
create temp table _r on commit drop as
  select p.id as project, pg_temp.i('yedek' || p.job_no) as id, round(sum(b.original_amount) * 0.03, 1 - floor(log(sum(b.original_amount) * 0.03))::int) as v,
         'BCH-' || lpad(((select coalesce(max(substring(h.number from '(\d+)$')::int), 0) from fin_budget_changes h where h.project_id = p.id) + 1)::text, 4, '0') as number
    from projects p join budget_lines b on b.project_id = p.id join fin_settings s on s.project_id = p.id and s.contingency_wps = '01' where p.org_id = pg_temp.o() and p.is_active group by p.id, p.job_no;
insert into fin_budget_changes(org_id, id, project_id, number, title, kind, reason, status, created_by, created_at, approved_by, approved_at)
  select pg_temp.o(), r.id, r.project, r.number, 'Alım kazancının beklenmeyen giderlere aktarımı', 'transfer', 'Yedek para, genel giderden ayrı izlenecek', 'approved', demo_feed.who('PL-02'), '2026-11-17 09:20+03', demo_feed.who('GMY-MAL'), '2026-11-20 15:05+03' from _r r on conflict do nothing;
insert into fin_budget_change_lines(org_id, change_id, wps_code, cost_type, amount, note)
  select pg_temp.o(), r.id, x.code, x.type, r.v * x.part, 'Yedek paraya aktarım' from _r r cross join (values ('04', 'MAT', -0.6), ('07.01', 'MAT', -0.4), ('99', null, 1)) x(code, type, part) where not exists (select 1 from fin_budget_change_lines l where l.change_id = r.id);
update fin_settings s set contingency_wps = '99' from _r r where s.project_id = r.project;

-- The risks. path: day, chance, money in millions, days, what was seen; the looks in between, with nothing new, are filled in below. late: days since the look that was due.
create temp table _k(n int, job text, kind text, title text, cause text, sign text, response text, action text, act_due date, act_done date, own text, who text, cur text, path jsonb, ended text, ended_on date, end_note text, real_amount numeric, real_days int, late int default 0) on commit drop;
insert into _k(n, job, kind, title, cause, sign, response, action, act_due, act_done, own, who, cur, path) values
(1, '20003', 'permit', 'Viyadük ayaklarının yeri geç teslim edilebilir', 'Üç parselin bedel davası sürüyor.', 'Bilirkişi raporu ertelenirse', 'reduce', 'İmalat sırasını değiştir, P10 ayağından başla', '2026-08-31', '2026-08-26', 'ALT-PM1', 'ALT-PM1', 'TRY',
  '[["2026-06-10",4,140,60,null],["2026-07-08",4,140,60,"Duruşma eylüle kaldı."],["2026-08-26",4,140,60,"P10 ve P11 ayaklarında çalışma başladı."],["2026-09-23",3,110,45,"Bir parsel teslim alındı."],["2026-11-18",3,96,40,"İkinci parsel de teslim alındı, biri kaldı."],["2026-12-16",3,96,40,"Karar ocak sonunda bekleniyor."]]'),
(2, '20003', 'money', 'Akaryakıt zammı makine giderini artırabilir', 'Yakıt, makine giderinin üçte biri.', null, 'transfer', 'Fiyat farkı maddesine yakıt endeksini ekle', '2026-07-31', '2026-07-28', 'PL-02', 'ALT-PM1', 'TRY',
  '[["2026-06-10",3,35,null,null],["2026-08-12",4,35,null,"Pompa fiyatı bir ayda iki kez arttı."]]'),
(3, '20007', 'ground', 'Kazıda zemin suyu beklenenden yüksek çıkabilir', 'Kazı, nehre 300 metre uzaklıkta.', 'Gözlem kuyularında su yükselirse', 'reduce', 'Ek pompa ve kuyu hazır tut', '2026-07-15', '2026-07-10', 'DE-MD', 'DE-MD', 'EUR',
  '[["2026-06-17",3,1.1,20,null],["2026-07-15",4,1.1,20,"Gözlem kuyusunda su 40 cm yükseldi."]]'),
(4, '20002', 'ground', 'Yaz sıcağında öğle çalışması durabilir', 'Temmuz ve ağustosta gölgede 50 derece görülüyor.', null, 'reduce', 'Vardiyayı geceye al', '2026-06-30', '2026-06-28', 'ISG-01', 'IQ-MD', 'USD',
  '[["2026-06-17",4,0.6,14,null],["2026-07-22",3,0.4,8,"Gece vardiyası düzene girdi."]]'),
(5, '20006', 'permit', 'Medikal gaz projesi bakanlıktan geç dönebilir', 'Benzer bir hastanede onay dört ay sürdü.', null, 'reduce', 'Ön incelemeyi ocakta iste', '2027-01-22', null, 'MT-02', 'INS-PM1', 'TRY',
  '[["2026-07-01",3,36,30,null],["2026-10-21",3,36,30,"Proje bitti, dosya hazırlanıyor."]]'),
(6, '20006', 'design', 'Cihaz listesi değişirse oda planları yeniden çizilir', 'İşveren görüntüleme cihazlarını henüz seçmedi.', 'Listeye yeni bir marka eklenirse', 'transfer', 'Her değişikliği ilave iş olarak bildir', '2026-09-30', '2026-09-18', 'MT-MD', 'INS-PM1', 'TRY',
  '[["2026-07-01",3,40,30,null],["2026-08-26",4,60,45,"İşveren iki tomografi cihazını değiştirmek istiyor."],["2026-11-25",4,60,45,"Liste için son gün 15 Ocak olarak yazıldı."]]'),
(7, '20009', 'other', 'Garanti süresinde derzlerden su sızabilir', 'İki derzde yaz sıcağında açılma görüldü.', null, 'accept', null, null, null, 'ALT-SS1', 'ALT-SS1', 'TRY',
  '[["2026-07-15",3,4.5,null,null],["2026-10-07",2,4.5,null,"Yağmurdan sonra bakıldı, sızıntı yok."]]'),
(8, '20010', 'contract', 'Kesin hesapta ilave iş bedeli kabul edilmeyebilir', '14 ataşmanda işveren imzası yok.', null, 'reduce', 'Ataşmanları işverenle ortak tutanağa bağla', '2026-10-31', '2026-10-27', 'HK-MD', 'IQ-MD', 'USD',
  '[["2026-07-15",3,1.6,null,null],["2026-10-27",2,1.1,null,"Dokuz ataşman imzalandı, beşi kaldı."]]'),
(9, '20002', 'supply', 'Basra limanında gümrük beklemesi uzayabilir', 'Ağustosta ortalama bekleme 9 günden 16 güne çıktı.', 'Limanda bekleyen gemi sayısı 20 olursa', 'reduce', 'Evrakı gemi kalkmadan gümrük müşavirine ver', '2026-09-15', '2026-09-11', 'LJ-MD', 'IQ-MD', 'USD',
  '[["2026-08-12",4,3.2,25,null],["2026-09-23",3,3.2,25,"Evrak artık gemiden önce varıyor."],["2026-12-02",3,2.6,18,"Son üç gemi ortalama 11 günde çıktı."]]'),
(10, null, 'other', 'Ana sunucu uzun süre durabilir', 'Yedek sunucu aynı binada.', null, 'reduce', 'Yedeği ikinci veri merkezine taşı', '2026-10-31', '2026-10-30', 'BT-MD', 'BT-MD', 'TRY',
  '[["2026-08-12",2,2.5,3,null],["2026-09-16",2,2.5,3,"Taşıma için kurul kararı çıktı."]]'),
(11, '20001', 'ground', 'Komşu bina, çatlak için tazminat isteyebilir', 'Kazı sırasında komşu iki daire sahibi başvurdu.', 'Çatlak ölçerde 2 mm açılma', 'transfer', 'Sigortaya bildir, çatlak ölçer tak', '2026-09-18', '2026-09-15', 'INS-PM1', 'INS-PM1', 'TRY',
  '[["2026-09-09",3,12,null,null],["2026-10-07",3,12,null,"Ölçümlerde yeni açılma yok."],["2026-12-02",2,12,null,"Sigorta eksperi binayı gezdi."]]'),
(12, '20004', 'ground', 'Rüzgâr kule vinci sık durdurabilir', 'Kazan''da kasım ile mart arasında rüzgâr sınıra yakın eser.', null, 'reduce', 'Rüzgârlı günler için iç mekân işi hazırla', '2026-10-31', '2026-10-22', 'RU-MD', 'RU-MD', 'EUR',
  '[["2026-09-09",4,0.9,18,null],["2026-11-18",4,0.9,18,"Kasımda vinç dört gün durdu."],["2026-12-16",3,0.7,14,"Rüzgârlı günlerde iç duvarlara geçiliyor."]]'),
(13, '20008', 'people', 'Belgeli kaynakçı bulunamayabilir', 'Aynı bölgede iki büyük tesis daha kaynakçı arıyor.', null, 'reduce', 'Samara''da kaynakçı kursu aç', '2026-12-20', null, 'IK-MD', 'RU-MD', 'USD',
  '[["2026-09-23",3,1.1,20,null],["2026-11-25",3,1.1,20,"Kurs yeri bulundu, hoca aranıyor."]]'),
(14, null, 'people', 'Deneyimli iki alıcı aynı anda ayrılabilir', 'Piyasada satın alma uzmanı aranıyor.', null, 'reduce', 'Her kategoriye ikinci bir alıcı yetiştir', '2027-02-28', null, 'SA-MD', 'IK-MD', 'TRY',
  '[["2026-09-23",2,6,null,null]]'),
(15, '20001', 'money', 'Asgari ücret artışı taşeron fiyatlarını yükseltir', 'Taşeron bedelinin yarıdan fazlası işçilik.', null, 'transfer', 'Fiyat farkı maddesini taşeronlarla konuş', '2026-12-28', null, 'PL-02', 'PL-02', 'TRY',
  '[["2026-10-07",4,80,null,null],["2026-11-04",5,95,null,"Altı taşeron şimdiden fark istedi."]]'),
(16, '20003', 'ground', 'Soğukta dökülen beton dayanımını almayabilir', 'Konya ovasında gece sıcaklık eksi 12 dereceye iniyor.', null, 'reduce', 'Isıtmalı örtü ve katkılı karışım kullan', '2026-11-15', '2026-11-13', 'KL-MD', 'KL-MD', 'TRY',
  '[["2026-10-07",3,22,15,null],["2026-12-02",2,22,15,"Son 14 numunenin hepsi dayanımı tuttu."]]'),
(17, '20004', 'money', 'Ruble tahsilatı bankada bekleyebilir', 'Aracı banka ödemeyi üç haftada gönderiyor.', null, 'reduce', 'İkinci bankada hesap aç', '2027-01-15', null, 'GMY-MAL', 'MI-MD', 'EUR',
  '[["2026-10-21",3,0.09,null,null],["2026-11-18",4,0.14,null,"Kasım ödemesi 24 gün bekledi."]]'),
(18, '20005', 'supply', 'Köprü halatı tek üreticiden geliyor', 'Onaylı ikinci üretici yok.', null, 'reduce', 'İkinci üreticiyi teknik onaya gönder', '2027-01-20', null, 'SA-02', 'IQ-MD', 'USD',
  '[["2026-10-21",2,2.1,30,null],["2026-12-02",2,2.1,30,"İkinci üreticiden örnek istendi."]]'),
(19, '20005', 'ground', 'Dicle taşkını geçici yolu basabilir', 'Şubat ile nisan arasında debi üç katına çıkıyor.', 'Baraj çıkışı saniyede 2.500 m³ olursa', 'reduce', 'Geçici seddeyi bir metre yükselt', '2026-12-15', null, 'IQ-MD', 'IQ-MD', 'USD',
  '[["2026-11-04",3,4.8,45,null],["2026-12-02",3,4.8,45,"Seddenin yarısı yükseltildi, dolgu malzemesi bekleniyor."]]'),
(20, '20001', 'supply', 'Cephe panelleri geç gelebilir', 'Üretici kapasitesini başka bir işe ayırdı.', null, 'reduce', 'İkinci üreticiden 4.000 m² için teklif al', '2026-12-18', null, 'SA-01', 'INS-PM1', 'TRY',
  '[["2026-11-04",3,32,14,null],["2026-12-09",4,48,21,"İlk parti üç hafta kaydı."]]'),
(21, '20011', 'ground', 'Zemin iyileştirme miktarı artabilir', 'Üç blokta kil tabakası projeden kalın çıktı.', null, 'transfer', 'On iki ek sondaj yaptır', '2026-11-30', '2026-11-27', 'INS-PM1', 'INS-PM1', 'TRY',
  '[["2026-11-04",3,40,20,null],["2026-12-02",4,58,30,"Ek sondajlar iki blokta daha kalın kil gösterdi."]]'),
(22, '20011', 'money', 'Demir fiyatı yılın ilk yarısında yükselebilir', null, null, 'reduce', 'Altı aylık demir için fiyat sabitle', '2027-01-08', null, 'SA-MD', 'SA-MD', 'TRY',
  '[["2026-11-18",3,44,null,null]]'),
(23, '20007', 'permit', 'Cephe sistemi için yapı onayı gecikebilir', 'Almanya''da bu sistem ayrı bir onay istiyor.', null, 'reduce', 'Örnek cephe deneyini şubata al', '2027-02-12', null, 'DE-MD', 'DE-MD', 'EUR',
  '[["2026-11-18",3,3.5,40,null]]'),
(24, null, 'money', 'Kur farkı yıl başında büyüyebilir', 'Alacağımız ruble ve lira, borcumuz avro.', null, 'reduce', 'Açık tutarın yarısını vadeli işlemle kapat', '2027-01-15', null, 'GMY-MAL', 'MI-MD', 'EUR',
  '[["2026-11-18",4,3,null,null]]'),
(25, '20002', 'money', 'İşveren yıl sonu ödemesini ocağa bırakabilir', 'Geçen yıl aralık hakedişi 38 gün gecikti, aradaki faizi biz ödedik.', null, 'reduce', 'Kasım hakedişini aralık başında onaylat', '2026-12-10', '2026-12-09', 'IQ-MD', 'MI-MD', 'USD',
  '[["2026-12-02",4,0.18,null,null],["2026-12-16",3,0.18,null,"Kasım hakedişi onaylandı."]]'),
(26, '20012', 'contract', 'Ruhsat çıkmadan imza atılırsa süre aleyhimize işler', 'Belediye incelemesi en az altı hafta sürüyor.', null, 'avoid', 'Sözleşmeye ruhsat şartını koydur', '2027-01-22', null, 'HK-MD', 'DE-MD', 'EUR',
  '[["2026-12-02",3,1.2,30,null]]'),
(27, '20008', 'supply', 'Türbin ilk nehir seferine yetişmeyebilir', 'Nehir aralıkta kapandı, ilk sefer nisan sonunda.', null, 'reduce', 'İlk sefer için şimdiden yer ayırt', '2027-01-20', null, 'LJ-MD', 'RU-MD', 'USD',
  '[["2026-12-02",3,5.2,40,null]]');
update _k k set ended = x.how, ended_on = x.on_day::date, end_note = x.note, real_amount = x.amount, real_days = x.days from (values
  (2, 'happened', '2026-10-16', 'Ekim zammıyla gider arttı. Farkın yarısı fiyat farkından geri alınıyor.', 41, null::int),
  (3, 'happened', '2026-08-18', 'Su geldi, hazır pompalarla 12 günde indirildi.', 0.74, 12),
  (4, 'closed', '2026-09-22', 'Yaz bitti, gece vardiyasıyla iş günü kaybı olmadı.', null, null),
  (10, 'closed', '2026-11-05', 'Yedek ikinci merkezde çalışıyor, deneme geçti.', null, null)) x(n, how, on_day, note, amount, days) where k.n = x.n;
update _k set late = case n when 7 then 6 else 4 end where n in (7, 14);

-- What the records said on their own was taken into the list on 16 December: the money and the days are those of the records (of unpaid certificates only the interest is lost).
select demo_feed.act_as(demo_feed.who('GMY-PRJ'));
create temp table _s on commit drop as
  select row_number() over (order by z.n)::int + 27 as n, z.own, x.e->>'key' as key, x.e->>'kind' as kind, (x.e->>'project_id')::uuid as project, x.e->'a' as a, round((x.e->>'amount')::numeric * case when z.k = 'unpaid:' then 0.03 else 1 end, -3) as amount, coalesce(x.e->>'cur', 'TRY') as cur, (x.e->>'days')::int as days, x.e->>'href' as href
    from jsonb_array_elements(rk_signals()) x(e) join (values (1, 'late:', '20003', 'ALT-PM1'), (2, 'late:', '20005', 'IQ-MD'), (3, 'over:', '20005', 'PL-02'), (4, 'unpaid:', '20005', 'IQ-MD')) z(n, k, job, own) on x.e->>'key' like z.k || pg_temp.p(z.job) || '%';
select demo_feed.act_as(null);

do $$
declare k record; x record; v uuid; v_org uuid := pg_temp.o(); v_day date := pg_temp.day(); v_stop date; v_step int; d date; r record; v_own uuid;
  v_same text[] := array['Değişen bir şey yok.', 'Durum aynı, izleniyor.', 'Yeni bilgi yok.', null];
begin
  create temp table _l(on_day date, status text, chance int, amount numeric, days int, note text) on commit drop;
  for k in select * from _k order by n loop
    v := pg_temp.i('risk' || k.n); v_own := demo_feed.who(k.own);
    continue when exists (select 1 from rk_risks where id = v);
    delete from _l;
    insert into _l select (p->>0)::date, 'open', (p->>1)::int, (p->>2)::numeric * 1000000, (p->>3)::int, p->>4 from jsonb_array_elements(k.path) p;
    v_stop := coalesce(k.ended_on - 5, v_day - k.late);
    for x in select l.*, coalesce(lead(l.on_day) over (order by l.on_day), v_stop + 6) as till from _l l order by l.on_day loop
      v_step := case when x.chance >= 4 then 14 else 28 end; d := x.on_day + v_step;
      while d <= x.till - 6 loop
        insert into _l values (d, 'open', x.chance, x.amount, x.days, v_same[1 + demo_feed.pct(k.n || 'bak' || d) % 4]); d := d + v_step;
      end loop;
    end loop;
    if k.late > 0 then delete from _l where on_day > v_day - 28; end if;
    select * into r from _l order by on_day desc limit 1;
    insert into rk_risks(id, org_id, project_id, number, title, kind, cause, sign, chance, amount, currency, days, response, action, action_due, action_done, owner_id, review_on, reviewed_on, status, ended_on, end_note, real_amount, real_days, created_by, created_at)
      values (v, v_org, pg_temp.p(k.job), 'R-' || lpad(k.n::text, 4, '0'), k.title, k.kind, k.cause, k.sign, r.chance, r.amount, k.cur, r.days, k.response, k.action, k.act_due, k.act_done, v_own, case when k.late > 0 then v_day - k.late else r.on_day + case when r.chance >= 4 then 14 else 28 end end, r.on_day,
        coalesce(k.ended, 'open'), k.ended_on, k.end_note, k.real_amount * 1000000, k.real_days, demo_feed.who(k.who), (select min(on_day) from _l) + time '10:15');
    if k.ended is not null then insert into _l values (k.ended_on, k.ended, r.chance, coalesce(k.real_amount * 1000000, r.amount), coalesce(k.real_days, r.days), k.end_note); end if;
    insert into rk_notes(org_id, risk_id, on_day, status, chance, amount, currency, days, note, created_by, created_at) select v_org, v, l.on_day, l.status, l.chance, l.amount, k.cur, l.days, l.note, v_own, l.on_day + time '10:15' + make_interval(mins => demo_feed.pct(k.n::text || l.on_day) * 4) from _l l;
  end loop;
  for x in select * from _s order by n loop
    v := pg_temp.i('risk' || x.n); v_own := demo_feed.who(x.own);
    continue when exists (select 1 from rk_risks where id = v);
    insert into rk_risks(id, org_id, project_id, number, title, kind, cause, chance, amount, currency, days, response, action, action_due, owner_id, review_on, reviewed_on, source, link, created_by, created_at)
      values (v, v_org, x.project, 'R-' || lpad(x.n::text, 4, '0'),
        case split_part(x.key, ':', 1) when 'late' then format('İş, sözleşme tarihinden %s gün sonra bitebilir', x.a->>'n') when 'over' then format('Maliyet bütçeyi %%%s aşabilir', replace(x.a->>'pct', '.', ',')) else format('%s hakediş ödenmedi', x.a->>'n') end, x.kind,
        case split_part(x.key, ':', 1) when 'late' then format('Program %s, sözleşme %s tarihinde bitiyor.', to_char((x.a->>'finish')::date, 'DD.MM.YYYY'), to_char((x.a->>'end')::date, 'DD.MM.YYYY')) when 'over' then 'Son aylık tahmin bunu gösteriyor.' else format('En eskisi %s gün gecikti.', x.a->>'days') end,
        case when x.key like 'unpaid%' then 3 else 4 end, x.amount, x.cur, x.days, 'reduce',
        case split_part(x.key, ':', 1) when 'late' then 'Kritik işler için ikinci vardiyayı hesapla' when 'over' then 'Kalan alımlarda en pahalı on kalemi yeniden pazarla' else 'İşverenle ödeme takvimi yap' end,
        date '2027-01-15', v_own, v_day + 6 + x.n % 5, '2026-12-16', x.key, x.href, demo_feed.who('GMY-PRJ'), timestamptz '2026-12-16 11:00+03' + make_interval(mins => x.n));
    insert into rk_notes(org_id, risk_id, on_day, status, chance, amount, currency, days, created_by, created_at) select v_org, v, '2026-12-16', 'open', case when x.key like 'unpaid%' then 3 else 4 end, x.amount, x.cur, x.days, demo_feed.who('GMY-PRJ'), timestamptz '2026-12-16 11:00+03' + make_interval(mins => x.n);
  end loop;
end $$;
commit;

-- Part 2: the boards, their meetings, what they decided and what waits for them.
begin;
create or replace function pg_temp.o() returns uuid language sql stable as $$ select org_id from hr_employees where position_code = 'GM-01' limit 1 $$;
create or replace function pg_temp.p(k text) returns uuid language sql stable as $$ select id from projects where job_no = k and org_id = pg_temp.o() $$;
create or replace function pg_temp.i(k text) returns uuid language sql immutable as $$ select md5('79:' || k)::uuid $$;
create or replace function pg_temp.day() returns date language sql stable as $$ select coalesce((select max(run_day) from demo_feed.days), (now() at time zone 'Europe/Istanbul')::date) $$;
create temp table _b(short text, name text, kind text, job text, every int, chair text, members text[], secretary text, place text, minutes text) on commit drop;
insert into _b values
('YK', 'Yönetim Kurulu', 'board', null, 35, 'YK-01', '{YK-02,YK-03,YK-04,YK-05}', 'YON-01', 'Merkez, büyük toplantı salonu', 'Şantiye raporları ve nakit durumu görüşüldü. Önceki kararların durumu tek tek okundu.'),
('DK', 'Denetim Komitesi', 'committee', null, 92, 'YK-05', '{YK-03,YK-04}', 'YON-01', 'Merkez, küçük toplantı salonu', 'Denetim bulguları tek tek ele alındı.'),
('IRK', 'İhale ve Risk Komitesi', 'committee', null, 14, 'GM-01', '{GMY-PRJ,GMY-TIC,GMY-MAL,PL-MD,TK-MD}', 'HK-01', 'Merkez, küçük toplantı salonu', 'Açık riskler ve yaklaşan ihaleler görüşüldü.');
insert into _b select 'ISG-' || x.job, 'İSG Kurulu · ' || x.job, 'safety', x.job, 31, x.chair, x.members, x.secretary, 'Şantiye ofisi', 'Ayın kazaları, ramak kalalar ve saha denetimi görüşüldü.' from (values
  ('20001', 'INS-PM1', '{INS-SS1,ISG-MD,IK-01,INS-DP1}'::text[], 'ISG-01'), ('20002', 'IQ-MD', '{INS-SS1,ISG-MD,IK-02}', 'ISG-02'), ('20003', 'ALT-PM1', '{ALT-SS1,ISG-MD,IK-01}', 'ISG-01'), ('20004', 'RU-MD', '{INS-SS1,ISG-MD,IK-02}', 'ISG-02'), ('20005', 'IQ-MD', '{ALT-SS1,ISG-MD,IK-02}', 'ISG-02'),
  ('20006', 'INS-PM1', '{INS-SS1,ISG-MD,IK-01,KL-02}', 'ISG-01'), ('20007', 'DE-MD', '{INS-SS1,ISG-MD,IK-02}', 'ISG-01'), ('20008', 'RU-MD', '{INS-SS1,ISG-MD,IK-02}', 'ISG-02'), ('20011', 'INS-PM1', '{INS-SS1,ISG-MD,IK-01}', 'ISG-01')) x(job, chair, members, secretary);
insert into bd_boards(id, org_id, name, kind, short, project_id, every_days, note, created_by, created_at)
  select pg_temp.i('kurul' || b.short), pg_temp.o(), b.name, b.kind, b.short, pg_temp.p(b.job), b.every, null, demo_feed.who('YON-01'), case when b.short in ('YK', 'DK') then timestamptz '2026-01-05 09:00+03' else timestamptz '2026-06-15 09:00+03' end from _b b on conflict do nothing;
insert into bd_members(board_id, person_id, org_id, duty, sort)
  select pg_temp.i('kurul' || b.short), demo_feed.who(m.pos), pg_temp.o(), m.duty, m.n from _b b cross join lateral (select b.chair as pos, 'chair' as duty, 1 as n union all select x, 'member', 1 + i::int from unnest(b.members) with ordinality t(x, i) union all select b.secretary, 'secretary', 20) m on conflict do nothing;

create temp table _m(short text, on_day date, absent text) on commit drop;
insert into _m select 'YK', d::date, a from (values ('2026-01-15', null), ('2026-02-12', null), ('2026-03-12', 'YK-04'), ('2026-04-16', null), ('2026-05-14', null), ('2026-06-11', 'YK-03'), ('2026-07-09', null), ('2026-08-13', 'YK-05'), ('2026-09-10', null), ('2026-10-15', null), ('2026-11-12', null), ('2026-12-10', null), ('2027-01-14', null)) x(d, a);
insert into _m select 'DK', d::date, null from unnest(array['2026-02-26', '2026-05-28', '2026-08-27', '2026-11-26', '2027-02-25']) d;
insert into _m select 'IRK', d::date, case when demo_feed.pct(d::date || 'yok') < 40 then (array['GMY-TIC', 'GMY-MAL', 'PL-MD'])[1 + demo_feed.pct('k' || d::date) % 3] end from generate_series(timestamp '2026-06-17', pg_temp.day() + 13, interval '14 days') d;
insert into _m select 'ISG-' || x.job, q.d + case extract(isodow from q.d)::int when 6 then 2 when 7 then 1 else 0 end, case when demo_feed.pct(x.job || q.d) < 25 then 'ISG-MD' end
  from (values ('20001', 7), ('20002', 9), ('20003', 14), ('20004', 6), ('20005', 16), ('20006', 21), ('20007', 22), ('20008', 10), ('20011', 15)) x(job, at) cross join generate_series(timestamp '2026-07-01', timestamp '2027-01-01', interval '1 month') m cross join lateral (select m::date + x.at - 1 as d) q
 where not (x.job = '20004' and m >= '2026-12-01');
insert into bd_meetings(id, org_id, board_id, on_day, place, held, present, minutes, created_by, created_at)
  select pg_temp.i('toplanti' || m.short || m.on_day), pg_temp.o(), pg_temp.i('kurul' || m.short), m.on_day, b.place, m.on_day <= pg_temp.day(),
         case when m.on_day <= pg_temp.day() then (select array_agg(z.person_id order by z.sort) from bd_members z where z.board_id = pg_temp.i('kurul' || m.short) and z.person_id is distinct from demo_feed.who(m.absent)) else '{}' end,
         case when m.on_day <= pg_temp.day() then b.minutes end, demo_feed.who(b.secretary), least(m.on_day - 7, pg_temp.day()) + time '09:30'
    from _m m join _b b on b.short = m.short on conflict do nothing;

-- n: the order in the book. m = decided in a meeting, c = by circulation. state: done, decided, rejected.
create temp table _d(n int, short text, on_day date, way text, title text, reason text, body text, asked_by text, job text, amount numeric, cur text, own text, due date, state text, done_on date, done_note text, registry text, risk int) on commit drop;
insert into _d values
(1, 'YK', '2026-01-15', 'm', '2026 yılı bütçesi', null, '2026 yılı bütçesi sunulan haliyle onaylandı.', 'GMY-MAL', null, null, null, 'GMY-MAL', '2026-01-30', 'done', '2026-01-28', 'Bütçe projelere dağıtıldı.', 'none', null),
(2, 'YK', '2026-01-15', 'm', 'İmza yetkileri', 'İki yönetici değişti.', 'Yeni imza sirküleri kabul edildi.', 'HK-MD', null, null, null, 'HK-MD', '2026-02-15', 'done', '2026-02-09', 'Notere onaylatıldı, ticaret siciline verildi.', 'done', null),
(3, 'YK', '2026-02-12', 'm', 'Basra projesi için işletme kredisi', 'İlk altı ayda alımlar tahsilattan önde gidiyor.', '15 milyon dolara kadar kredi kullanılacak.', 'GMY-MAL', '20002', 15000000, 'USD', 'GMY-MAL', '2026-03-31', 'done', '2026-03-24', 'Sözleşme imzalandı, ilk dilim geldi.', 'none', null),
(4, 'YK', '2026-03-12', 'm', 'Genel kurul çağrısı', null, 'Genel kurul 28 Nisan''da toplanacak.', 'YON-01', null, null, null, 'HK-MD', '2026-04-06', 'done', '2026-04-02', 'Çağrı ilan edildi, ortaklara yazıldı.', 'done', null),
(5, 'YK', '2026-03-12', 'm', 'Bağımsız denetçi önerisi', null, 'Önerilen denetim firması genel kurula sunulacak.', 'GMY-MAL', null, null, null, 'GMY-MAL', '2026-04-28', 'done', '2026-04-28', 'Genel kurul seçti.', 'none', null),
(6, 'YK', '2026-04-16', 'm', 'İki kule vinç alımı', 'Kira bedeli 26 ayda satın alma bedelini geçiyor.', 'İki kule vincin satın alınması onaylandı.', 'MAK-GM', null, 1450000, 'EUR', 'MAK-GM', '2026-06-30', 'done', '2026-06-22', 'Vinçler teslim alındı, bakım takvimine girdi.', 'none', null),
(7, 'YK', '2026-04-16', 'm', 'Konya''da ikinci beton santrali', null, 'Kiralama reddedildi. Önce mevcut santralin vardiyası artırılacak.', 'ALT-PM1', '20003', 64000000, 'TRY', null, null, 'rejected', null, null, 'none', null),
(8, 'YK', '2026-05-14', 'm', 'Kâr payı ödeme günleri', null, 'Genel kurulun ayırdığı kâr payı haziran ve eylülde iki taksitle ödenecek.', 'GMY-MAL', null, 120000000, 'TRY', 'MI-MD', '2026-09-30', 'done', '2026-09-28', 'İkinci taksit ödendi.', 'none', null),
(9, 'YK', '2026-05-14', 'm', 'Frankfurt şube müdürünün yetkisi', 'Yetki süresi haziranda doluyor.', 'Şube müdürünün temsil yetkisi üç yıl uzatıldı.', 'HK-MD', null, null, null, 'HK-MD', '2026-06-30', 'done', '2026-06-19', 'Sicile işlendi.', 'done', null),
(10, 'YK', '2026-06-11', 'm', 'İhale ve Risk Komitesi', 'Risklerin tek bir yerden izlenmesi istendi.', 'Komite kuruldu, iki haftada bir toplanacak.', 'YK-05', null, null, null, 'GM-01', '2026-06-30', 'done', '2026-06-17', 'İlk toplantı yapıldı.', 'none', null),
(11, 'YK', '2026-06-11', 'm', 'Samara''da gece vardiyası', 'Program 75 gün geride.', 'Altı ay için gece vardiyası açılacak.', 'RU-MD', '20008', 900000, 'USD', 'RU-MD', '2026-07-15', 'done', '2026-07-13', 'Vardiya başladı, 140 kişi çalışıyor.', 'none', null),
(12, 'YK', '2026-07-09', 'm', 'Hastane projesi için kredi', null, '250 milyon liralık kredi sözleşmesi onaylandı.', 'GMY-MAL', '20006', 250000000, 'TRY', 'GMY-MAL', '2026-08-15', 'done', '2026-08-11', 'Kredi kullanıldı.', 'none', null),
(13, 'YK', '2026-07-24', 'c', 'Musul köprüsü için ek teminat mektubu', 'İşveren mektubu ay sonuna kadar istiyor.', 'Ek teminat mektubu verilecek.', 'IQ-MD', '20005', 2200000, 'USD', 'MI-03', '2026-07-31', 'done', '2026-07-30', 'Mektup işverene teslim edildi.', 'none', null),
(14, 'YK', '2026-08-13', 'm', 'Konut satış fiyatları', null, 'Satış fiyatları eylülden itibaren yüzde 6 artırılacak.', 'GYK-GM', null, null, null, 'GYK-GM', '2026-09-01', 'done', '2026-09-01', 'Yeni fiyat listesi yayımlandı.', 'none', null),
(15, 'YK', '2026-09-10', 'm', 'Veri merkezinin taşınması', 'Yedek sunucu ana sunucuyla aynı binada.', 'Yedek sunucular ikinci bir merkeze taşınacak.', 'BT-MD', null, 8400000, 'TRY', 'BT-MD', '2026-10-31', 'done', '2026-10-30', 'Taşındı, deneme geçti.', 'none', 10),
(16, 'YK', '2026-09-10', 'm', 'Kazan için ek teminat', null, 'Ek teminat mektubu verilecek.', 'RU-MD', '20004', 3000000, 'EUR', 'MI-03', '2026-09-30', 'done', '2026-09-25', 'Mektup işverene teslim edildi.', 'none', null),
(17, 'YK', '2026-10-15', 'm', 'Basra için ikinci gümrük müşaviri', 'Tek müşavir hastalanınca iki gemi bekledi.', 'İkinci bir müşavirle bir yıllık anlaşma yapılacak.', 'LJ-MD', '20002', null, null, 'LJ-MD', '2026-11-30', 'decided', null, null, 'none', 9),
(18, 'YK', '2026-10-15', 'm', 'Şirket araçlarının yenilenmesi', null, 'Bu yıl alım yapılmayacak. Konu 2027 bütçesinde ele alınacak.', 'GMY-KUR', null, 38000000, 'TRY', null, null, 'rejected', null, null, 'none', null),
(19, 'YK', '2026-11-12', 'm', 'Frankfurt cephesi için tek kaynaktan alım', 'Onaylı sistemi yalnız bir üretici yapıyor.', 'Tek üreticiyle pazarlık yapılmasına izin verildi.', 'SA-MD', '20007', 6800000, 'EUR', 'SA-MD', '2027-01-31', 'decided', null, null, 'none', 23),
(20, 'YK', '2026-11-12', 'm', 'Kur riski için işlem sınırı', null, '10 milyon avroya kadar vadeli işlem yapılabilecek.', 'GMY-MAL', null, 10000000, 'EUR', 'GMY-MAL', '2026-12-15', 'decided', null, null, 'none', 24),
(21, 'YK', '2026-11-12', 'm', 'Duisburg işi için imza yetkisi', null, 'Şube müdürüne Duisburg işi için imza yetkisi verildi.', 'DE-MD', '20012', null, null, 'HK-MD', '2027-01-08', 'decided', null, null, 'needed', null),
(22, 'YK', '2026-12-10', 'm', 'Türbin nakliyesi için avans', 'Nakliyeci ilk sefer için avans istiyor.', 'Nakliyeciye yüzde 20 avans verilecek.', 'LJ-MD', '20008', 1100000, 'USD', 'MI-MD', '2027-01-15', 'decided', null, null, 'none', 27),
(23, 'YK', '2026-12-10', 'm', 'Yıl sonu sayımı', null, 'Bütün depolarda 2 Ocak''a kadar sayım yapılacak.', 'GMY-MAL', null, null, null, 'INS-DP1', '2027-01-02', 'decided', null, null, 'none', null),
(24, 'YK', '2026-12-18', 'c', 'Vadesi gelen kredinin uzatılması', 'Vade 31 Aralık''ta doluyor, toplantı ocakta.', 'Kredi altı ay uzatılacak.', 'GMY-MAL', null, 180000000, 'TRY', 'GMY-MAL', '2026-12-30', 'decided', null, null, 'none', null),
(25, 'DK', '2026-02-26', 'm', 'Stok sayım farkları', null, 'Basra ve Kazan depolarındaki farkların nedeni araştırılacak.', 'YK-05', null, null, null, 'SA-MD', '2026-04-30', 'done', '2026-04-21', 'İki depoda giriş fişleri eksikmiş, tamamlandı.', 'none', null),
(26, 'DK', '2026-05-28', 'm', 'Onay sınırları', null, 'Satın alma onay sınırları yeniden belirlenecek.', 'YK-05', null, null, null, 'SA-MD', '2026-07-31', 'done', '2026-07-22', 'Yeni sınırlar uygulanıyor.', 'none', null),
(27, 'DK', '2026-08-27', 'm', 'Çıkar çatışması beyanları', null, 'Bütün alıcı ve yöneticilerden yıllık beyan alınacak.', 'YK-05', null, null, null, 'HK-MD', '2026-10-31', 'done', '2026-10-26', 'Beyanların tamamı toplandı.', 'none', null),
(28, 'DK', '2026-11-26', 'm', 'Banka bakiyelerinin yazılı teyidi', null, '31 Aralık bakiyeleri için bütün bankalardan yazı istenecek.', 'YK-05', null, null, null, 'MI-MD', '2027-01-20', 'decided', null, null, 'none', null),
(29, 'DK', '2026-11-26', 'm', 'Eski iş avansları', null, '90 günü geçen iş avansları yıl sonuna kadar kapatılacak.', 'YK-05', null, null, null, 'MI-01', '2026-12-31', 'decided', null, null, 'none', null),
(30, 'IRK', '2026-06-17', 'm', 'Sosyal konut ihalesi', null, 'Gaziantep sosyal konut ihalesine teklif verilecek.', 'TK-MD', null, null, null, 'TK-MD', '2026-08-03', 'done', '2026-08-03', 'Teklif verildi, iş alındı.', 'none', null),
(31, 'IRK', '2026-07-01', 'm', 'Risk listesinin düzeni', null, 'Her projenin riskleri ayda en az bir kez gözden geçirilecek.', 'PL-MD', null, null, null, 'PL-MD', '2026-07-31', 'done', '2026-07-24', 'Liste açıldı, sorumlular belirlendi.', 'none', null),
(32, 'IRK', '2026-08-12', 'm', 'Üniversite kampüsü ihalesi', null, 'Teklif verilecek. Kâr oranı yüzde 9''un altına inmeyecek.', 'TK-01', null, null, null, 'TK-01', '2026-10-30', 'done', '2026-10-29', 'Teklif verildi.', 'none', null),
(33, 'IRK', '2026-08-26', 'm', 'Atık su arıtma tesisi ihalesi', null, 'Yerli bir ortakla teklif verilecek.', 'TK-MD', null, null, null, 'TK-MD', '2026-11-15', 'done', '2026-11-13', 'Teklif ortakla birlikte verildi.', 'none', null),
(34, 'IRK', '2026-09-09', 'm', 'Duisburg lojistik merkezi ihalesi', null, 'Teklif verilecek. Ruhsat riski fiyata eklenecek.', 'TK-01', null, null, null, 'TK-01', '2026-11-03', 'done', '2026-11-02', 'Teklif verildi, iş alındı.', 'none', null),
(35, 'IRK', '2026-09-23', 'm', 'Baraj onarım ihalesi', null, 'Katılınmayacak. Teminat oranı ve süre bize uygun değil.', 'TK-MD', null, null, null, null, null, 'rejected', null, null, 'none', null),
(36, 'IRK', '2026-10-07', 'm', 'Asgari ücret artışına hazırlık', null, 'Taşeron sözleşmelerine fiyat farkı maddesi eklenecek.', 'PL-02', '20001', null, null, 'HK-01', '2026-12-31', 'decided', null, null, 'none', 15),
(37, 'IRK', '2026-10-21', 'm', 'Köprü halatı için ikinci üretici', null, 'İkinci bir üretici bulunup teknik onaya gönderilecek.', 'IQ-MD', '20005', null, null, 'SA-02', '2027-01-20', 'decided', null, null, 'none', 18),
(38, 'IRK', '2026-11-04', 'm', 'Dicle kıyısındaki sedde', 'Taşkın dönemi şubatta başlıyor.', 'Geçici sedde bir metre yükseltilecek.', 'IQ-MD', '20005', 260000, 'USD', 'IQ-MD', '2026-12-15', 'decided', null, null, 'none', 19),
(39, 'IRK', '2026-11-18', 'm', 'Metro depo sahası ihalesi', null, 'Teklif hazırlanacak, keşif ocak ortasında komiteye gelecek.', 'TK-MD', null, null, null, 'TK-02', '2027-01-13', 'decided', null, null, 'none', null),
(40, 'IRK', '2026-12-02', 'm', 'Duisburg sözleşmesinin imzası', null, 'Ruhsat şartı yazılmadan imza atılmayacak.', 'HK-MD', '20012', null, null, 'HK-MD', '2027-01-22', 'decided', null, null, 'none', 26),
(41, 'IRK', '2026-12-16', 'm', 'Demir fiyatının sabitlenmesi', null, 'Gaziantep için altı aylık demir fiyatı sabitlenecek.', 'SA-MD', '20011', 310000000, 'TRY', 'SA-MD', '2027-01-08', 'decided', null, null, 'none', 22),
(42, 'ISG-20001', '2026-07-07', 'm', 'Merdiven başlarına korkuluk', null, 'Bütün katlarda merdiven başları korkulukla kapatılacak.', 'ISG-01', '20001', null, null, 'INS-SS1', '2026-07-21', 'done', '2026-07-18', '12 katta tamamlandı.', 'none', null),
(43, 'ISG-20002', '2026-07-09', 'm', 'Gölgelik ve su noktası', null, 'Her 200 metrede bir gölgelik ve soğuk su olacak.', 'ISG-02', '20002', null, null, 'INS-SS1', '2026-07-20', 'done', '2026-07-17', '18 nokta kuruldu.', 'none', null),
(44, 'ISG-20003', '2026-08-14', 'm', 'Gece çalışmasında yansıtıcı yelek', null, 'Gece vardiyasına yansıtıcı yeleksiz kimse alınmayacak.', 'ISG-01', '20003', null, null, 'ALT-SS1', '2026-08-24', 'done', '2026-08-21', 'Yelekler dağıtıldı.', 'none', null),
(45, 'ISG-20004', '2026-09-07', 'm', 'Vinç altında geçiş', null, 'Kule vincin çalıştığı alan şeritle kapatılacak.', 'ISG-02', '20004', null, null, 'INS-SS1', '2026-09-14', 'done', '2026-09-11', 'Alan kapatıldı, işaretçi görevlendirildi.', 'none', null),
(46, 'ISG-20005', '2026-09-16', 'm', 'Su üstünde can yeleği', null, 'Su üstündeki işlerde can yeleği zorunlu olacak.', 'ISG-02', '20005', null, null, 'ALT-SS1', '2026-09-28', 'done', '2026-09-24', '60 can yeleği dağıtıldı.', 'none', null),
(47, 'ISG-20006', '2026-08-21', 'm', 'Şaft kapakları', null, 'Açık şaftlara kilitli kapak takılacak.', 'ISG-01', '20006', null, null, 'INS-SS1', '2026-09-04', 'done', '2026-09-08', '34 kapak takıldı.', 'none', null),
(48, 'ISG-20007', '2026-10-22', 'm', 'Kesim işlerinde toz', null, 'Kesim yapılan yerlere toz emici konacak.', 'ISG-01', '20007', null, null, 'INS-SS1', '2026-11-06', 'done', '2026-11-04', 'Dört cihaz kondu, ölçüm sınırın altında.', 'none', null),
(49, 'ISG-20008', '2026-10-12', 'm', 'Sıcak iş izni', null, 'İzin yazılmadan kaynak yapılmayacak.', 'ISG-02', '20008', null, null, 'INS-SS1', '2026-10-20', 'done', '2026-10-19', 'İzin formu bütün ekiplere anlatıldı.', 'none', null),
(50, 'ISG-20011', '2026-11-16', 'm', 'Kazı kenarı', null, 'Kazı kenarına iki metre geriden bariyer çekilecek.', 'ISG-01', '20011', null, null, 'INS-SS1', '2026-11-27', 'done', '2026-11-25', 'Bariyer çekildi.', 'none', null),
(51, 'ISG-20001', '2026-12-07', 'm', 'Vinç operatörlerinin nöbeti', 'Son ramak kalada operatör 11 saattir çalışıyordu.', 'Operatörler altı saatte bir değişecek.', 'ISG-01', '20001', null, null, 'MAK-01', '2026-12-28', 'decided', null, null, 'none', null),
(52, 'ISG-20005', '2026-12-16', 'm', 'Nehir kenarında gece ışığı', null, 'Nehir kenarına altı ışık kulesi konacak.', 'ISG-02', '20005', null, null, 'ALT-SS1', '2026-12-21', 'decided', null, null, 'none', null),
(53, 'ISG-20006', '2026-12-21', 'm', 'İskele kontrol kartı', null, 'Her iskeleye haftalık kontrol kartı asılacak.', 'KL-02', '20006', null, null, 'INS-SS1', '2027-01-08', 'decided', null, null, 'none', null);
insert into bd_decisions(id, org_id, board_id, project_id, title, reason, needed_on, amount, currency, link, asked_by, asked_on, status, number, way, meeting_id, decided_on, body, owner_id, due_on, done_on, done_note, registry, registry_on, created_by, created_at)
  select pg_temp.i('karar' || d.n), pg_temp.o(), pg_temp.i('kurul' || d.short), pg_temp.p(d.job), d.title, d.reason, null, d.amount, d.cur, case when d.risk is not null then '/app/reports/risks?id=' || pg_temp.i('risk' || d.risk) end, demo_feed.who(d.asked_by), d.on_day - 4 - d.n % 6,
         d.state, d.short || '-2026/' || lpad(row_number() over (partition by d.short order by d.n)::text, 2, '0'), case d.way when 'm' then 'meeting' else 'circulation' end, case d.way when 'm' then pg_temp.i('toplanti' || d.short || d.on_day) end, d.on_day, d.body, demo_feed.who(d.own), d.due, d.done_on, d.done_note,
         d.registry, case when d.registry = 'done' then d.done_on end, demo_feed.who(d.asked_by), d.on_day - 4 - d.n % 6 + time '11:00' from _d d on conflict do nothing;
-- The signatures: most within a week; one member has been abroad since November, the last two rounds are still open.
insert into bd_signs(decision_id, person_id, org_id, vote, signed_on)
  select q.id, q.person_id, pg_temp.o(), case when d.n in (11, 32) and q.person_id in (demo_feed.who('YK-05'), demo_feed.who('GMY-MAL')) then 'against' else 'for' end, case when q.on_day <= pg_temp.day() and not q.away then q.on_day end
    from _d d join lateral (
      select z.id, x.person_id, z.decided_on + 1 + demo_feed.pct(z.id::text || x.person_id) % 6 as on_day, (d.on_day = '2026-11-12' and x.person_id = demo_feed.who('YK-04')) or (d.on_day = '2026-12-10' and x.person_id in (demo_feed.who('YK-04'), demo_feed.who('YK-03'))) or (d.n = 24 and x.person_id in (demo_feed.who('YK-04'), demo_feed.who('YK-05'))) as away
        from bd_decisions z join bd_members x on x.board_id = z.board_id and x.duty <> 'secretary' left join bd_meetings m on m.id = z.meeting_id where z.id = pg_temp.i('karar' || d.n) and (z.meeting_id is null or x.person_id = any(m.present))) q on true on conflict do nothing;

-- Topics that wait for a board.
insert into bd_decisions(id, org_id, board_id, project_id, title, reason, needed_on, amount, currency, asked_by, asked_on, moved, status, link, created_by, created_at)
  select pg_temp.i('konu' || x.n), pg_temp.o(), pg_temp.i('kurul' || x.short), pg_temp.p(x.job), x.title, x.reason, x.needed::date, x.amount, x.cur, demo_feed.who(x.who), x.on_day::date, x.moved, x.status, case when x.risk is not null then '/app/reports/risks?id=' || pg_temp.i('risk' || x.risk) end, demo_feed.who(x.who), x.on_day::date + time '14:00' from (values
    (1, 'YK', null, '2027 yılı bütçesi', 'Aralık toplantısında Irak gelirlerinin yeniden hesaplanması istendi.', '2026-12-31', null::numeric, null, 'GMY-MAL', '2026-11-30', 1, 'waiting', null::int),
    (2, 'YK', '20003', 'Viyadük parselleri için erken ödeme', 'Ödeme öne alınırsa son parselin sahibi davadan çekiliyor.', '2026-12-22', 45000000, 'TRY', 'ALT-PM1', '2026-12-08', 1, 'waiting', 1),
    (3, 'YK', null, 'Tuzla''da depo arsası', 'Bugünkü deponun kirası haziranda bitiyor.', '2027-01-20', 96000000, 'TRY', 'LJ-MD', '2026-12-14', 0, 'waiting', null),
    (4, 'IRK', null, 'Liman genişletme ihalesi', 'Şartname alındı, teklif için altı hafta var.', '2027-01-08', null, null, 'TK-MD', '2026-12-18', 0, 'waiting', null),
    (5, 'IRK', null, 'Veri merkezi ihalesi için ortaklık', 'Tek başımıza iş deneyimi şartını karşılamıyoruz.', '2027-01-29', null, null, 'TK-01', '2026-12-21', 0, 'waiting', null),
    (6, 'ISG-20008', '20008', 'Buzlu yolda kum ve zincir', 'Aralıkta iki kamyon yoldan kaydı.', null, null, null, 'ISG-02', '2026-12-17', 0, 'waiting', null),
    (7, 'YK', null, 'Ofis katının genişletilmesi', null, null, 14000000, 'TRY', 'GMY-KUR', '2026-09-28', 0, 'withdrawn', null)) x(n, short, job, title, reason, needed, amount, cur, who, on_day, moved, status, risk) on conflict do nothing;
commit;

-- Part 3: the data health of the last month and the closing of the two finished projects.
begin;
create or replace function pg_temp.o() returns uuid language sql stable as $$ select org_id from hr_employees where position_code = 'GM-01' limit 1 $$;
create or replace function pg_temp.i(k text) returns uuid language sql immutable as $$ select md5('79:' || k)::uuid $$;
create or replace function pg_temp.day() returns date language sql stable as $$ select coalesce((select max(run_day) from demo_feed.days), (now() at time zone 'Europe/Istanbul')::date) $$;
insert into dh_skips(org_id, key, ref, note, created_by) select pg_temp.o(), f.key, f.ref, 'Kurucu başkanın bağlı olduğu bir yönetici yok.', demo_feed.who('BT-02') from dh_find(pg_temp.o()) f join hr_employees e on e.id::text = f.ref and e.position_code = 'YK-01' where f.key = 'no_boss' on conflict do nothing;
insert into dh_counts(org_id, day, key, n)
  select pg_temp.o(), d::date, k.key, greatest(1, round(k.n * (1 + k.f * (pg_temp.day() - d::date) / 30.0)))::int
    from (select f.key, count(*) as n, case f.key when 'asset_card' then 0 when 'month_open' then 0 when 'vendor_twin' then -0.15 when 'code_twin' then -0.2 when 'order_code' then -0.3 when 'stock_minus' then -0.25 when 'no_right' then 0.8 when 'role_empty' then 2 when 'vendor_iban' then 0.45 else 0.3 end as f
            from dh_find(pg_temp.o()) f where not exists (select 1 from dh_skips s where s.org_id = pg_temp.o() and s.key = f.key and s.ref = f.ref) group by 1) k
   cross join generate_series(pg_temp.day() - 30, pg_temp.day() - 1, interval '1 day') d on conflict do nothing;

update projects set closing_since = case job_no when '20009' then date '2026-02-02' else date '2025-08-04' end where job_no in ('20009', '20010') and org_id = pg_temp.o() and closing_since is null;
insert into pc_steps(id, org_id, project_id, key, title, sort, owner_id, due_on, status, done_on, note, created_by, created_at)
  select pg_temp.i('adim' || x.job || x.key), pg_temp.o(), p.id, x.key, x.title, x.sort, demo_feed.who(x.own), x.due::date, case when x.done is not null then 'done' when x.skip then 'skipped' else 'open' end, x.done::date, x.note, demo_feed.who('GMY-PRJ'), p.closing_since + time '10:00' from (values
    ('20009', 'taking_over', 'Geçici kabul', 10, 'ALT-PM1', '2026-02-27', '2026-02-20', 'Tutanak imzalı, 11 eksik yazıldı.', false),
    ('20009', 'site', 'Sahanın teslimi', 20, 'ALT-SS1', '2026-03-15', '2026-03-12', null, false),
    ('20009', 'utilities', 'Elektrik, su ve internet abonelikleri', 30, 'ALT-SS1', '2026-03-31', '2026-04-08', null, false),
    ('20009', 'insurance', 'Sigorta poliçelerinin sonu', 40, 'MI-02', '2026-04-30', '2026-04-27', 'Kalan primin bir kısmı iade alındı.', false),
    ('20009', 'account', 'Kesin hesap', 50, 'PL-02', '2026-08-31', '2026-10-14', 'İşverenle mutabık kalındı.', false),
    ('20009', 'sgk', 'SGK ilişiksizlik yazısı', 60, 'IK-01', '2026-06-30', '2026-07-21', 'Asgari işçilik farkı ödendi.', false),
    ('20009', 'retention', 'Teminat kesintisinin tahsili', 70, 'MI-MD', '2026-12-15', null, 'İşverene yazı gönderildi, ödeme bekleniyor.', false),
    ('20009', 'release', 'İşverenle ibra', 80, 'HK-MD', '2027-01-31', null, null, false),
    ('20009', 'archive', 'Arşivin toplanması', 90, 'MT-03', '2026-11-30', null, 'Üç klasör eksik.', false),
    ('20009', 'bank', 'Proje banka hesabı', 100, 'MI-03', '2027-02-28', null, null, false),
    ('20009', 'final', 'Kesin kabul', 110, 'ALT-PM1', '2027-12-31', null, null, false),
    ('20010', 'taking_over', 'Geçici kabul', 10, 'IQ-MD', '2025-08-31', '2025-08-22', 'Tutanak imzalı, 11 eksik yazıldı.', false),
    ('20010', 'site', 'Sahanın teslimi', 20, 'INS-SS1', '2025-09-15', '2025-09-10', null, false),
    ('20010', 'utilities', 'Elektrik, su ve internet abonelikleri', 30, 'INS-SS1', '2025-09-30', '2025-09-26', null, false),
    ('20010', 'insurance', 'Sigorta poliçelerinin sonu', 40, 'MI-02', '2025-10-31', '2025-10-20', null, false),
    ('20010', 'account', 'Kesin hesap', 50, 'PL-02', '2026-10-31', null, 'Beş ataşman imza bekliyor.', false),
    ('20010', 'sgk', 'SGK ilişiksizlik yazısı', 60, 'IK-01', null, null, 'Irak''ta bu yazı aranmıyor.', true),
    ('20010', 'retention', 'Teminat kesintisinin tahsili', 70, 'MI-MD', '2027-01-31', null, null, false),
    ('20010', 'release', 'İşverenle ibra', 80, 'HK-MD', '2027-02-28', null, null, false),
    ('20010', 'archive', 'Arşivin toplanması', 90, 'MT-03', '2026-03-31', '2026-03-20', null, false),
    ('20010', 'bank', 'Proje banka hesabı', 100, 'MI-03', '2027-03-31', null, null, false),
    ('20010', 'final', 'Kesin kabul', 110, 'IQ-MD', '2027-06-30', null, null, false)) x(job, key, title, sort, own, due, done, note, skip) join projects p on p.job_no = x.job and p.org_id = pg_temp.o() on conflict do nothing;
select (select count(*) from rk_risks) as risks, (select count(*) from rk_notes) as looks, (select count(*) from bd_meetings) as meetings, (select count(*) from bd_decisions) as decisions, (select count(*) from bd_signs where signed_on is null) as unsigned,
  (select count(*) from dh_counts) as counts, (select count(*) from pc_steps) as steps;
commit;
