-- 99: a busy company talks a lot. demo_feed.chat(day) writes the everyday messages of one day into the
-- messenger: about 60 short work conversations on every working site, about 15 in every head-office
-- department, and one or two lines about every requisition, order, shipment, invoice, inspection and
-- non-conformance the demo flow wrote that day. Together roughly 1,000 to 1,500 messages on a weekday,
-- half on Saturday, a few on Sunday. Times run from 07:30 to 20:00 Istanbul; the messenger shows a
-- message only once its time has come (read rule of msg_messages), so a whole day can be written at once.
-- Authors are the people working there, chosen by job title. The AI-written chat of the day comes on top.
-- A cron job writes each new day at 05:20 UTC; demo_feed.chat_back(from, to) fills past days in portions.

create table if not exists demo_feed.chat_days (run_day date primary key, n int not null);

create or replace function demo_feed.h(p text) returns int language sql immutable as
$$ select (hashtext(p)::bigint & 2147483647)::int $$;

create or replace function demo_feed.pick(a text[], k text) returns text language sql immutable as
$$ select a[1 + demo_feed.h(k) % array_length(a, 1)] $$;

-- Job titles of the people who speak in a conversation, by role letter.
create or replace function demo_feed.role_re(r text) returns text language sql immutable as $$
  select case r
    when 'S' then '(Şantiye Şefi|Saha Mühendisi|Proje Müdürü|Şantiye Müdürü)'
    when 'F' then '(Formen|Ustabaşı)'
    when 'P' then '(Satın Alma)'
    when 'L' then '(Lojistik|Ambar|Depo)'
    when 'Q' then '(Kalite)'
    when 'H' then '(İSG|İşyeri Hekimi)'
    when 'M' then '(Maliyet|Planlama)'
    when 'T' then '(Teknik Ofis|Tasarım|Doküman|Harita)'
    when 'K' then '(Kamp|Aşçı)'
    when 'A' then '(Puantaj|İdari|İnsan Kaynak)'
    when 'E' then '(Makine|Operatör|Atölye)'
    when 'C' then '(Hakediş|Metraj|Muhasebe)'
    when 'D' then '(Devreye Alma|Bilgi Teknoloj)'
    else '.' end $$;

-- Site conversations: lines separated by '|', each line "<role>><text>".
create or replace function demo_feed.site_threads() returns text[] language sql immutable as $$ select array[
 'S>Günaydın arkadaşlar, bugün {zone} tarafında kalıp sökümü var. Formenler 07:45''te konteynerin önünde toplansın.|F>Tamam şefim, ekip hazır.|S>İSG''den de biri gelsin lütfen.',
 'F>{zone} için {n} kişi daha lazım, demirciler yetişmiyor.|S>{name} Bey, yarın taşeron ekibinden {n} kişi kaydırıyorum.|F>Sağ olun.',
 'S>Beton {t}''de geliyor, pompa yerinde mi?|E>Pompa kuruldu, bomu açtık.|Q>Numune küpleri hazır, slump''ı ben alacağım.|S>Süper, kolay gelsin.',
 'H>{zone} iskelesinde korkuluk eksik, fotoğrafı attım. Çalışmayı durdurdum.|S>Haklısın, hemen tamamlatıyorum.|F>15 dakikaya bitiyor.|H>Kontrol edip tekrar açacağım.',
 'Q>{zone} döşeme donatısı kontrol edildi, iki yerde paspayı eksik. Düzeltilince beton onayı vereceğim.|F>Takozlar geliyor, yarım saate tamam.|Q>Tamam, beklerim.',
 'L>{mat} sevkiyatı kapıda, {qty} ton. Boşaltma için forklift lazım.|E>Forklift {t}''de orada.|L>Teşekkürler {name}.',
 'K>Bu akşam yemekte etli nohut, pilav, cacık var. Gece vardiyası için kumanya 23:00''te hazır.|A>Gece vardiyası {n} kişi, listeyi gönderdim.|K>Aldım, ona göre hazırlıyoruz.',
 'A>Puantaj listeleri {t}''e kadar bende olsun lütfen. Eksik imza kalmasın.|F>Bizim ekibin listesi tamam, getiriyorum.|A>Sağ olun.',
 'M>Bu haftanın imalat miktarlarını cuma öğlene kadar girelim, haftalık rapor çıkacak.|S>Tamam, {zone} metrajını {name} hazırlıyor.|C>Metrajı bugün akşam gönderiyorum.',
 'T>{zone} revizyon C çizimleri sahaya çıktı, eski paftaları toplayalım lütfen.|S>Formenlere duyurdum.|F>Eskileri teknik ofise bırakıyorum.',
 'E>Ekskavatör {n} numaranın hidrolik hortumu patladı, servis çağırdım.|S>Ne kadar sürer?|E>Öğleden sonra çalışır, yedek makineyi {zone}''a aldım.|S>Tamam, iyi.',
 'S>Yarın sabah müşteri teknik ekibi geliyor, {zone} ziyaret edilecek. Saha temiz olsun.|H>Ziyaretçi KKD''leri hazır.|F>Akşam temizlik yapıyoruz.',
 'P>{mat} için üç teklif geldi, en iyi fiyat ile termin uyumlu. Yarın siparişe çeviriyorum.|S>Termin önemli, {d} gibi sahada olmalı.|P>Tedarikçiye yazılı teyit aldırıyorum.',
 'F>Kaynak makinesi {n} arızalı, atölyeye gönderiyorum.|E>Bugün bakarız, yerine {n} numarayı al.|F>Tamam.',
 'H>Sabah toolbox konusu: yüksekte çalışma ve emniyet kemeri. Katılım {n} kişi.|S>Teşekkürler. Bu hafta bir de tatbikat yapalım.|H>Perşembe {t} planlıyorum.',
 'Q>Dünkü küplerin 7 günlük sonuçları geldi, hepsi şartnameye uygun.|S>Güzel haber, teşekkürler.',
 'L>Depoda {mat} stoğu kritik seviyeye indi, {n} gün yeter.|P>Açık sipariş var, {d}''de geliyor. Acil gerekirse yerel tedarikçiden alırız.|S>Acil değil, bekleyelim.',
 'S>Hava tahmini yarın için kuvvetli rüzgar diyor. Vinç çalışmalarını sabaha çekelim.|E>Kule vinç 11:00''den sonra durur, saatte kontrol ediyorum.|H>Rüzgar ölçeri kontrol ettim, çalışıyor.',
 'D>Saha ofisinde internet kesik, operatöre arıza kaydı açtım.|S>Ne zaman gelir?|D>Yedek hat açık, yavaş ama çalışıyor. Tamir öğleden sonra.',
 'C>Taşeron {name} firmasının bu ayki hakediş metrajı geldi, {zone} kısmında farklılık var.|S>Birlikte bakalım, {t}''de ofisteyim.|C>Geliyorum.',
 'S>{zone} işleri programa göre {n} gün gerideyiz. Cumartesi tam gün çalışalım.|M>Planı güncelliyorum, ilave ekip maliyetini de çıkarırım.|A>Cumartesi mesai listesini hazırlıyorum.',
 'F>{zone} kazısında eski bir boru hattına denk geldik.|S>Durdurun, haritacı gelsin.|T>Altyapı paftasında görünmüyor, kayda alıyorum.|S>Müşteriye de bilgi verelim.',
 'K>Kampta {n} numaralı konteynerin kliması çalışmıyor.|D>Teknisyeni gönderiyorum.|K>Teşekkürler.',
 'H>Bugün ramak kala bildirimi: {zone}''da malzeme düşmesi, yaralanan yok. Bölge kordona alındı.|S>Kök nedeni öğleden sonra konuşalım.|F>Ekibe tekrar anlatıyorum.',
 'S>Arkadaşlar bugün {n} metreküp beton döktük, hepinizin eline sağlık.|F>Sağ olun şefim.|E>Pompa temizlendi, yarına hazır.',
 'P>Taşeron {name} için iş ekipmanı kiralama talebi geldi, onaylıyor musunuz?|S>Bir hafta için onay, uzarsa haber versinler.|P>Tamam.',
 'Q>{zone} su yalıtımı testi yarın {t}''de, müşteri temsilcisi de katılacak.|S>Hazırlık tamam mı?|F>Tamam, havuz doldu.',
 'A>Yeni gelen {n} işçinin işe giriş eğitimi bugün {t}''de toplantı odasında.|H>Ben anlatıyorum, KKD''leri de dağıtacağız.|A>Kayıtları sisteme girdim.',
 'L>{mat} tırı yolda kaldı, sürücü lastik patladı diyor. {t} gibi gelir.|S>Tamam, ekibi önce {zone}''a kaydıralım.|F>Kaydırdım.',
 'M>Bu ayın maliyet raporunda {mat} kalemi bütçeyi yüzde {n} aşmış görünüyor.|P>Fiyat artışı var, yeni sözleşme fiyatını paylaşırım.|S>Gelecek haftaki toplantıya getirelim.',
 'T>{zone} için müşteriden RFI cevabı geldi, detay değişiyor.|S>Sahaya ne zaman çıkar?|T>Yarın revize pafta sizde.',
 'S>Jeneratör yakıtı {n} saat yetiyor, tanker ne zaman?|L>Yarın sabah {t}''de geliyor.|S>Tamam.',
 'E>Kule vincin periyodik kontrolü yarın, sabah iki saat çalışmayacak.|S>Plana işledim.|F>Malzemeleri bugün yukarı alıyoruz.',
 'F>Su kesik, beton yıkama yapamıyoruz.|K>Kampta da yok, belediyeye sorduk, {t}''de gelecek.|S>Tankerle su getirelim.|L>Tanker çağırdım.',
 'H>{n} kişinin sağlık raporu süresi doluyor, listeyi puantaja gönderdim.|A>Randevuları ayarlıyorum.',
 'S>Bugün öğleden sonra {zone}''da müşteri ile ortak kontrol var, katılabilecek mühendisler yazsın.|T>Ben varım.|Q>Ben de geliyorum.',
 'D>Tabletlerde günlük rapor uygulaması güncellendi, sorun olursa yazın.|F>Bende açılmıyor.|D>Geliyorum, beş dakika.',
 'C>Ay sonu kapanışı için fatura ve irsaliyeleri cuma akşamına kadar muhasebeye iletelim.|L>Depo irsaliyeleri tamam.|P>Siparişler eşleşti.',
 'K>Yarın kampta ilaçlama var, {t}-{t2} arası odalar boş olsun.|A>Duyurdum.',
 'F>Ekipte {n} kişi bugün raporlu, işi yetiştirmek zor.|S>Komşu ekipten iki kişi alalım.|F>Tamam, konuştum.',
 'Q>{mat} malzemesinin sertifikaları eksik geldi, kabul etmiyoruz.|L>Tedarikçiyi aradım, yarın gönderiyor.|P>Siparişe not düştüm.',
 'S>Gece {zone}''da aydınlatma yetersiz, iki projektör daha lazım.|E>Depoda var, akşam kurarız.|H>Kablo güzergahına dikkat.',
 'M>Haftalık ilerleme yüzde {n}, plan yüzde {n2}. Fark {zone} kaynaklı.|S>Ekip artırdık, gelecek hafta kapanır.',
 'L>Depo sayımı cumartesi, o gün malzeme çıkışı {t}''e kadar.|F>Önceden alacaklarımızı cuma alıyoruz.',
 'S>Bayram öncesi son beton dökümünü perşembe yapıyoruz, hazırlıkları ona göre planlayalım.|F>Tamam.|Q>Laboratuvara haber verdim.',
 'H>Yangın tüpleri kontrol edildi, {n} tanesinin dolumu gerekiyor.|L>Firmaya gönderiyorum, yedekleri yerleştirdim.',
 'P>{mat} tedarikçisi fiyatı yüzde {n} artırmak istiyor.|M>Sözleşmede fiyat sabit, kabul etmeyelim.|P>Yazılı cevap veriyorum.',
 'S>{name}, öğleden sonra {zone} için ek bir pompa ayarlayabilir misin?|E>Bakıyorum... {t}''de orada olur.',
 'T>As-built çizimleri için {zone} ölçüleri lazım.|S>Haritacı yarın ölçüyor.',
 'F>Merdiven kalıpları bitti, yenileri ne zaman?|L>Atölyeden yarın çıkıyor.|E>{n} takım hazır, akşam yükleriz.'
] $$;

-- Head-office department conversations (no project), by unit number (a0000000-0000-4000-8000-0000000000NN).
create or replace function demo_feed.hq_threads(u int) returns text[] language sql immutable as $$ select case u
 when 12 then array['Projelerden gelen {n} talep bekliyor, bugün dağıtımı yapalım.|Ben {job} ve çelik işlerini alıyorum.|Tamam, kalanlar bende.',
   'Yeni tedarikçi değerlendirme formu ekte, bu haftadan itibaren kullanalım.|Anlaşıldı.',
   '{mat} piyasasında fiyatlar bu hafta yüzde {n} arttı, açık tekliflere süre vermeyelim.|Tamam, cuma kapatıyorum.',
   'Çerçeve sözleşmelerin yenileme listesi hazır, {n} sözleşme ay sonunda bitiyor.|Toplantı {t}''de.']
 when 13 then array['{job} için gümrük evrakı tamam, araç yarın sınırda.|Sürücüye bilgi verdim.',
   'Bu hafta {n} sevkiyat planlı, iki tır eksik.|Anlaşmalı firmadan ek araç istiyorum.',
   'Liman gecikmesi var, konteyner {n} gün geç çıkacak.|Projelere haber veriyorum.']
 when 14 then array['Ay sonu kapanışı için {n} şantiyenin faturaları bekleniyor.|Hatırlatma attım.',
   'Bu haftanın ödeme listesi hazır, onaya sundum.|Nakit durumu uygun, {t}''de onaylarım.',
   'Kur farkı değerlemesi tamamlandı.|Raporu yönetime gönderiyorum.']
 when 15 then array['Bu ay {n} yeni işe giriş, {n2} çıkış var.|Bordroya işledim.',
   'Yıllık izin planlarını ay sonuna kadar toplayalım.|Şantiyelere yazdım.',
   'Eğitim takvimi güncellendi, ilk yardım eğitimi {d}''de.|Katılımcı listesini çıkarıyorum.']
 when 16 then array['{job} için revizyon paketi müşteriye gitti.|Onay süresi {n} gün.',
   'Yeni CAD lisansları geldi.|Kurulumları bu hafta yapalım.']
 when 17 then array['Konsolide ilerleme raporu {t}''e kadar hazır olacak.|{job} verisi eksik, istiyorum.',
   'Bütçe revizyonu için projelerden tahminler geldi.|İki proje hâlâ eksik.',
   'Nakit akış tahmini güncellendi, gelecek ay {n} milyon açık görünüyor.|Finansmana iletiyorum.']
 when 18 then array['Bu ay {n} uygunsuzluk açıldı, {n2} tanesi kapandı.|Kök neden analizlerini istedim.',
   'Tedarikçi denetimi {d}''de, kontrol listesi hazır.|Ben katılıyorum.']
 when 19 then array['Geçen haftanın İSG istatistikleri: kayıp günlü kaza yok, {n} ramak kala.|Güzel, paylaşıyorum.',
   'Yeni KKD siparişi onaylandı.|Dağıtım listesini şantiyelere gönderiyorum.']
 when 20 then array['Sunucu bakımı cumartesi {t}''de, sistem bir saat kapalı.|Duyuruyu yaptım.',
   '{n} yeni dizüstü bilgisayar şantiyelere gidiyor.|Kurulumlar tamam.']
 when 21 then array['{job} sözleşme ekinin taslağı hazır.|Müşteri yorumlarını bekliyoruz.',
   'Taşeron sözleşmesi için teminat mektubu geldi.|Kontrol ettim, uygun.']
 when 22 then array['Yeni ihale dokümanı geldi, teklif son günü {d}.|Keşif ekibini planlıyorum.',
   'Teklif maliyet analizi tamam, kâr marjı yüzde {n}.|Yönetime sunalım.']
 when 11 then array['Haftalık koordinasyon toplantısı {t}''de.|Gündem ekte.',
   'Projelerin aylık sunumları hazır mı?|{n} proje gönderdi, kalanlar bugün.']
 else array['Günaydın, bugünkü işler listesi ekte.|Teşekkürler.', 'Toplantı {t}''de, katılım lütfen.|Tamam.'] end $$;

-- First letter upper case (Turkish i becomes İ).
create or replace function demo_feed.cap(s text) returns text language sql immutable as
$$ select case when left(s, 1) = 'i' then 'İ' else upper(left(s, 1)) end || substr(s, 2) $$;

create or replace function demo_feed.fill(p text, k text, p_job text, p_site text, p_name text) returns text language sql stable as $$
  select replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(p,
    '{job}', coalesce(p_job, '')), '{site}', coalesce(p_site, '')), '{name}', coalesce(p_name, '')),
    '{zone}', demo_feed.pick(array['A Blok','B Blok','C Blok','kuzey cephe','güney cephe','1. kat','2. kat','3. kat','bodrum','çatı','temel','istinat duvarı','ana bina','depo binası','idari bina','pompa istasyonu','kazan dairesi','trafo binası','boru köprüsü','tank sahası'], k||'z')),
    '{mat}', demo_feed.pick(array['inşaat demiri','hazır beton','çimento','kum','mıcır','kalıp kontrplağı','iskele borusu','kablo','PVC boru','çelik profil','izolasyon malzemesi','tuğla','alçı levha','vana','flanş','kaynak teli','boya','cıvata','elektrik panosu','HDPE boru'], k||'m')),
    '{qty}', (5 + demo_feed.h(k||'q') % 40)::text), '{n2}', (2 + demo_feed.h(k||'n2') % 30)::text), '{n}', (2 + demo_feed.h(k||'n') % 25)::text),
    '{t2}', lpad((14 + demo_feed.h(k||'t2') % 4)::text, 2, '0')||':00'),
    '{t}', lpad((8 + demo_feed.h(k||'t') % 9)::text, 2, '0')||':'||(array['00','15','30','45'])[1 + demo_feed.h(k||'tm') % 4]),
    '{d}', to_char(current_date + 1 + demo_feed.h(k||'d') % 20, 'DD.MM')), '{', '') $$;

-- Writes one day of messages. Returns the number written; a day that was written already is skipped.
create or replace function demo_feed.chat(p_day date) returns int language plpgsql security definer set search_path = public as $$
declare
  org constant uuid := '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2';
  dow int := extract(isodow from p_day);
  site record; ev record; th text[]; ln text; parts text[];
  pool jsonb; ids uuid[]; who uuid; prev uuid; mid uuid; ch uuid; at timestamptz; k text;
  nthreads int; i int; j int; cnt int := 0; firsts text[];
  day0 timestamptz := (p_day::timestamp + interval '4 hours 30 minutes') at time zone 'UTC';
begin
  if exists (select 1 from demo_feed.chat_days where run_day = p_day) then return 0; end if;
  create temp table if not exists chat_out (id uuid, channel_id uuid, author uuid, body text, reply_to uuid, t_at timestamptz) on commit drop;
  truncate chat_out;

  -- 1. Conversations on every working site (people on the timesheet in the last week).
  for site in
    select p.id, p.job_no, p.name, (select c.id from msg_channels c where c.org_id = org and c.code = 'unit:'||coalesce(p.unit_id, 'a0000000-0000-4000-8000-000000000002'::uuid)) as ch
    from projects p where p.org_id = org and p.is_active
      and exists (select 1 from hr_employees e where e.project_id = p.id and (e.end_date is null or e.end_date >= p_day))
  loop
    if site.ch is null then continue; end if;
    pool := (select jsonb_object_agg(x.r, x.pp) from (select r, (select coalesce(array_agg(e.id), '{}') from hr_employees e
               where e.project_id = site.id and e.title ~* demo_feed.role_re(r) and (e.start_date is null or e.start_date <= p_day) and (e.end_date is null or e.end_date >= p_day)) pp
             from unnest(array['S','F','P','L','Q','H','M','T','K','A','E','C','D']) r) x);
    nthreads := case when dow <= 5 then 22 + demo_feed.h(site.id||p_day::text) % 12 when dow = 6 then 8 + demo_feed.h(site.id||p_day::text) % 5
                     else demo_feed.h(site.id||p_day::text) % 3 end;
    -- tender-stage projects talk less
    if not exists (select 1 from timesheets t where t.project_id = site.id and t.work_date between p_day - 7 and p_day) then nthreads := nthreads / 3; end if;
    for i in 1 .. nthreads loop
      k := site.id||p_day::text||i;
      th := string_to_array(demo_feed.pick(demo_feed.site_threads(), k), '|');
      at := day0 + (demo_feed.h(k||'at') % 720) * interval '1 minute';
      prev := null; firsts := '{}';
      for j in 1 .. array_length(th, 1) loop
        parts := regexp_match(th[j], '^(.)>(.*)$');
        ids := array(select jsonb_array_elements_text(coalesce(pool -> parts[1], '[]'))::uuid);
        if coalesce(array_length(ids, 1), 0) = 0 then ids := array(select jsonb_array_elements_text(pool -> 'S')::uuid); end if;
        if coalesce(array_length(ids, 1), 0) = 0 then exit; end if;
        who := ids[1 + demo_feed.h(k||parts[1]) % array_length(ids, 1)];
        mid := gen_random_uuid();
        insert into chat_out values (mid, site.ch, who,
          case when j = 1 then site.job_no||' · ' else '' end || demo_feed.cap(demo_feed.fill(parts[2], k, site.job_no, site.name,
            (select e.first_name from hr_employees e where e.id = coalesce(prev, ids[1 + demo_feed.h(k||'o') % array_length(ids, 1)])))),
          prev, at);
        prev := mid; at := at + (2 + demo_feed.h(k||j) % 25) * interval '1 minute';
      end loop;
    end loop;
  end loop;

  -- 2. Head-office departments.
  for site in
    select c.id as ch, c.unit_id, substring(c.unit_id::text from 25)::int as u from msg_channels c
    where c.org_id = org and c.kind = 'unit' and c.unit_id::text like 'a0000000-0000-4000-8000-0000000000__'
      and substring(c.unit_id::text from 25)::int between 11 and 22
  loop
    ids := array(select e.id from hr_employees e where e.unit_id = site.unit_id and e.project_id is null and (e.end_date is null or e.end_date >= p_day) and e.org_id = org);
    if coalesce(array_length(ids, 1), 0) < 2 or dow = 7 then continue; end if;
    nthreads := case when dow <= 5 then 6 + demo_feed.h(site.ch||p_day::text) % 6 else 2 end;
    for i in 1 .. nthreads loop
      k := site.ch||p_day::text||i;
      th := string_to_array(demo_feed.pick(demo_feed.hq_threads(site.u), k), '|');
      at := day0 + interval '30 minutes' + (demo_feed.h(k||'at') % 600) * interval '1 minute';
      prev := null;
      for j in 1 .. array_length(th, 1) loop
        who := ids[1 + demo_feed.h(k||j) % array_length(ids, 1)];
        mid := gen_random_uuid();
        insert into chat_out values (mid, site.ch, who,
          demo_feed.fill(th[j], k, (select p.job_no from projects p where p.org_id = org and p.is_active order by md5(p.id||k) limit 1), null,
            (select e.first_name from hr_employees e where e.id = ids[1 + demo_feed.h(k||'o') % array_length(ids, 1)])), prev, at);
        prev := mid; at := at + (3 + demo_feed.h(k||j) % 40) * interval '1 minute';
      end loop;
    end loop;
  end loop;

  -- 3. One or two lines about every record the demo flow wrote that day.
  for ev in
    select l.table_name, l.row_id, l.project_id, p.job_no, p.name,
      case l.table_name
        when 'mr' then (select coalesce(m.number, '')||' '||coalesce(m.title, '') from mr m where m.id = l.row_id)
        when 'po' then (select coalesce(x.number, '')||' '||coalesce(x.title, '')||' ('||coalesce((select v.name from vendors v where v.id = x.vendor_id), '')||')' from po x where x.id = l.row_id)
        when 'rfq' then (select coalesce(x.number, '')||' '||coalesce(x.title, '') from rfq x where x.id = l.row_id)
        when 'ncr' then (select coalesce(x.number, '')||' '||coalesce(x.title, '') from ncr x where x.id = l.row_id)
        when 'qc_inspections' then (select coalesce(x.number, '')||' '||coalesce(x.title, '') from qc_inspections x where x.id = l.row_id)
        when 'shipments' then (select coalesce(x.description, '') from shipments x where x.id = l.row_id)
        when 'invoices' then (select coalesce(x.invoice_no, '')||' ('||coalesce((select v.name from vendors v where v.id = x.vendor_id), '')||')' from invoices x where x.id = l.row_id)
        when 'stock_docs' then (select coalesce(x.number, '') from stock_docs x where x.id = l.row_id)
        when 'concrete_orders' then (select coalesce(x.number, '')||', '||coalesce(x.qty_ordered::text, '')||' m³' from concrete_orders x where x.id = l.row_id)
        when 'work_permits' then 'iş izni'
        when 'daily_reports' then 'günlük rapor'
        else null end as what
    from demo_feed.log l join projects p on p.id = l.project_id
    where l.run_day = p_day and l.table_name in ('mr','po','rfq','ncr','qc_inspections','shipments','invoices','stock_docs','concrete_orders','work_permits','daily_reports')
  loop
    if ev.what is null then continue; end if;
    k := ev.row_id::text;
    th := string_to_array(case ev.table_name
      when 'mr' then demo_feed.pick(array['F>{what} talebini açtım, {job} için acil.|P>Aldım, bugün teklife çıkıyorum.','S>{what} için talep sisteme girildi, onayınızı rica ederim.|M>Bütçe uygun, onayladım.','F>Yeni talep: {what}.|P>Tamam, tedarikçilere soruyorum.'], k)
      when 'po' then demo_feed.pick(array['P>{what} siparişi verildi.|L>Sevkiyatı takibe aldım.','P>Sipariş onaylandı: {what}. Teslim tarihi sistemde.|S>Teşekkürler, plana işliyorum.'], k)
      when 'rfq' then demo_feed.pick(array['P>{what} için teklif istendi, son gün sistemde.','P>Teklif talebi gönderildi: {what}.|S>Termin önemli, tedarikçilere vurgulayalım.'], k)
      when 'ncr' then demo_feed.pick(array['Q>Uygunsuzluk açıldı: {what}. Düzeltici faaliyet bekleniyor.|S>Ekiple bakıyoruz, yarın dönüş yaparım.','Q>{what} için uygunsuzluk raporu yazdım, fotoğraflar ekte.|F>Düzeltmeye başladık.'], k)
      when 'qc_inspections' then demo_feed.pick(array['Q>Kontrol talebi: {what}.|F>Hazırız, gelebilirsiniz.','Q>{what} muayenesi tamamlandı.|S>Teşekkürler.'], k)
      when 'shipments' then demo_feed.pick(array['L>Sevkiyat yola çıktı: {what}.|S>Boşaltma ekibini ayarlıyorum.','L>{what} sevkiyatı planlandı.'], k)
      when 'invoices' then demo_feed.pick(array['C>Fatura geldi: {what}. İrsaliye eşleşmesi yapılıyor.','C>{what} faturası muhasebeye iletildi.|P>Sipariş kontrolü tamam.'], k)
      when 'stock_docs' then demo_feed.pick(array['L>Depo fişi kesildi: {what}.','L>{what} numaralı giriş yapıldı, malzeme rafta.|F>Teşekkürler, alıyorum.'], k)
      when 'concrete_orders' then demo_feed.pick(array['S>Beton siparişi: {what}.|Q>Numune için laboratuvara haber verdim.'], k)
      when 'work_permits' then demo_feed.pick(array['H>Bugünkü sıcak iş izni onaylandı.|F>Yangın gözcüsü yerinde.','H>Yüksekte çalışma izni verildi, kontrol listesi tamam.'], k)
      else demo_feed.pick(array['S>Bugünün günlük raporu sisteme girildi.','S>Günlük rapor tamamlandı, hava ve ekip bilgileri işlendi.'], k) end, '|');
    ch := (select c.id from msg_channels c join projects p on p.id = ev.project_id where c.org_id = org and c.code = 'unit:'||coalesce(p.unit_id, 'a0000000-0000-4000-8000-000000000002'::uuid));
    if ch is null then continue; end if;
    at := day0 + (demo_feed.h(k||'at') % 690) * interval '1 minute'; prev := null;
    for j in 1 .. array_length(th, 1) loop
      parts := regexp_match(th[j], '^(.)>(.*)$');
      who := (select e.id from hr_employees e where e.project_id = ev.project_id and e.title ~* demo_feed.role_re(parts[1])
                and (e.end_date is null or e.end_date >= p_day) order by md5(e.id::text||k) limit 1);
      if who is null then who := (select e.id from hr_employees e where e.project_id = ev.project_id and (e.end_date is null or e.end_date >= p_day) order by md5(e.id::text||k) limit 1); end if;
      if who is null then exit; end if;
      mid := gen_random_uuid();
      insert into chat_out values (mid, ch, who, case when j = 1 then ev.job_no||' · ' else '' end || demo_feed.cap(demo_feed.fill(replace(parts[2], '{what}', trim(ev.what)), k, ev.job_no, ev.name, null)), prev, at);
      prev := mid; at := at + (5 + demo_feed.h(k||j) % 50) * interval '1 minute';
    end loop;
  end loop;

  insert into msg_messages(id, org_id, channel_id, author_employee_id, body, reply_to, source, created_at)
  select c.id, org, c.channel_id, c.author, c.body, c.reply_to, 'demo', c.t_at from chat_out c order by c.t_at;
  get diagnostics cnt = row_count;
  insert into demo_feed.chat_days values (p_day, cnt);
  return cnt;
end $$;

-- Past days in portions (a cron job that ends itself): demo_feed.chat_back(from, to).
create table if not exists demo_feed.chat_back_state (id int primary key default 1, next_day date, last_day date);
create or replace function demo_feed.chat_back_next() returns void language plpgsql security definer set search_path = public as $$
declare s record; d date;
begin
  select * into s from demo_feed.chat_back_state where id = 1;
  if s is null or s.next_day > s.last_day then perform cron.unschedule('demo-chat-back'); return; end if;
  for d in select generate_series(s.next_day, least(s.last_day, s.next_day + 1), interval '1 day')::date loop
    perform demo_feed.chat(d);
  end loop;
  update demo_feed.chat_back_state set next_day = least(s.last_day, s.next_day + 1) + 1 where id = 1;
end $$;
create or replace function demo_feed.chat_back(p_from date, p_to date) returns void language plpgsql security definer set search_path = public as $$
begin
  insert into demo_feed.chat_back_state values (1, p_from, p_to) on conflict (id) do update set next_day = p_from, last_day = p_to;
  perform cron.schedule('demo-chat-back', '* * * * *', 'select demo_feed.chat_back_next()');
end $$;

select cron.schedule('demo-chat', '20 5 * * *', 'select demo_feed.chat(core_today())');
