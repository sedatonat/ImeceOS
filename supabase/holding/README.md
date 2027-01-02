# Ankatepe Holding demo senaryosu (kurgusal) · komisyonun ortak kaynağı
Tarih: bugün 2026-12-14. Holding 2006'da kuruldu, merkez İstanbul (500 kişi). Ülkeler: TR, RU, IQ, DE. EPC; taşeron da kullanır. İştirakler: İnşaat, Altyapı, Makina Ekipman, Gayrimenkul kiralama. Proje süreleri 2-4 yıl, proje personeli 200-500, Türk + yerel.
org_id = 417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2 · created_by vb. = e646b180-f105-490f-95d4-8504ff78e46f
id kalıbı: org_units a0000000-0000-4000-8000-0000000000NN, projects b0000000-…NN, warehouses c0000000-…NN (bkz. 00_core.sql).
Diğer dosyalar kendi önekini kullanır: tedarik d*, finans e*, saha f*, İK 1a*.

| NN | iş no | proje | ülke | para | sözleşme | başlangıç-bitiş | ilerleme | personel |
|1|20001|İstanbul konut|TR|TRY|4,2 mlr TRY|2025-03 → 2027-09|%55|320|
|2|20002|Basra çevrim santrali|IQ|USD|620 M USD|2024-09 → 2027-12|%62|500|
|3|20003|Konya otoyol|TR|TRY|6,8 mlr TRY|2025-06 → 2028-05|%38|380|
|4|20004|Kazan AVM|RU|EUR|145 M EUR|2025-01 → 2027-06|%70|350|
|5|20005|Musul köprü|IQ|USD|98 M USD|2025-04 → 2027-10|%48|260|
|6|20006|Ankara hastane|TR|TRY|7,5 mlr TRY|2024-11 → 2027-11|%58|480|
|7|20007|Frankfurt kule|DE|EUR|210 M EUR|2025-09 → 2028-12|%22|220|
|8|20008|Samara santral|RU|USD|380 M USD|2025-02 → 2028-01|%45|420|
|9|20009|İzmir viyadük|TR|TRY|1,9 mlr TRY|2023-02 → 2025-12|%100 bitti|0|
|10|20010|Erbil AVM|IQ|USD|85 M USD|2022-05 → 2025-06|%100 bitti|0|
|11|20011|Gaziantep sosyal konut|TR|TRY|3,1 mlr TRY|2026-11 → 2029-03|%3|210|
|12|20012|Duisburg lojistik|DE|EUR|64 M EUR|2027-02 → 2029-02|%0, ambar yok|0|

## Kurallar
- Yalnız INSERT (on conflict do nothing, sabit id ya da doğal anahtar). UPDATE/DELETE/TRUNCATE/DROP yok. Mevcut 10001/10002 verisine dokunma.
- Depo herkese açık: gerçek firma, kişi, e-posta, telefon yok. Kişi adları genel ad+soyad birleşimleri, e-posta yok.
- Dosya kısa olsun (tercihen < 25 KB): satırları generate_series ile üret. Veritabanı ücretsiz planda (500 MB, şu an 58 MB): toplam < 150 MB.
- Her dosya begin; … commit; . Sınarken commit yerine rollback.

## Ekip (60_team.sql)
Kodlu çekirdek ekip (aile, yönetim kurulu, genel müdür, yardımcılar, departman müdürleri, uzmanlar) `docs/organizasyon/EKIP.md` dosyasındadır. `60_team.sql` bu kodları mevcut çalışanlara verir ve ad/unvanlarını günceller (0114 sonrası).

## Kayıt sahipleri (61_record_owners.sql)
Ekibin her kişisi giriş yapamayan bir hesapla temsil edilir (e-posta `<kod>@imece-ekip.invalid`, şifresiz, süresiz engelli; `hr_employees.user_id` = hesap). `61_record_owners.sql`, demoyu yükleyen ilk yöneticinin üstündeki talep, teklif, sipariş, onay, takip ve depo kayıtlarını bu kişilere dağıtır: talepler projenin şantiye/proje müdürüne, satın alma işleri SA-01..03'e, onaylar rolüne göre (PL-02, proje müdürü, SA-MD, GM-01), takip LJ-01/02'ye, depo fişleri INS-DP1'e. Kişinin işe giriş tarihinden önceki kayıtlar uzun süredir çalışan bir meslektaşa gider.
`62_ncr_owners.sql`: uygunsuzlukları (NCR) Kalite ekibine bağlar; açan KL-01 ya da KL-02, doğrulayan öteki, karar ve onay KL-MD.
`63_managers.sql`: kimin kime bağlı olduğu (EKIP.md, "Bağlı" sütunu); 0119 gerekir.
`64_task_owners.sql`: demo görevleri, yorumlarını, tekrarları ve alan sorumlularını ekibe verir; konuya göre MT-01..03, SA-01..03, LJ-01/02 ya da şantiye. Elle açılan kartlara dokunmaz. Onaydaki kartlar gönderenin yöneticisine düşer.
`65_task_fields.sql`: bölüm alanlarının kart kategorileri; tekrarlanan işlere kategori, süre sınıfı, zorluk, etki ve rutin kodu (R-001…). 0123 gerekir. Yalnız boş alanları doldurur.
`72_site_day.sql`: ekiplerin firması ve işi, saat maliyeti, puantaj ve günlük raporların düzeltilmesi, ek iş fişleri, işbaşı konuşmaları. 0147 ve `../demo_daily_feed.sql` gerekir.
`73_roles.sql`: onay rolleri ve departman profilleri pozisyon sahiplerine (maliyet kontrol PL-02, satın alma SA-MD, bütçe ve proje INS-PM1/ALT-PM1, …). Yeni bir rol eklerken buraya da yaz.
`74_trips.sql`: eski TRP ve AH-TRP seferlerini günlük akışın kurallarıyla bugüne kadar oynatır (çoğu varır, azı sebebiyle bekler). `../demo_daily_feed.sql` gerekir; yarıda kesilirse yeniden çalıştırılabilir.
`75_rent_labour.sql`: çalışanların şantiyesi, taşeron ekiplerinin doğru firması, kiralık makinelerin fişleri ve kira faturaları, asgari işçilik kayıtları ve aylık SGK bildirgeleri. 0148 ve `../demo_daily_feed.sql` gerekir. Üç ayrı parçadır; her parça tek başına ve yeniden çalıştırılabilir.
Sıra: 0147 → `demo_daily_feed.sql` → 72 → 73 → 74 → 0148 → `demo_daily_feed.sql` → 75 → 0149 → `demo_daily_feed.sql` → 76 → 0150 → `demo_daily_feed.sql` → 77 → 78 → 0151 → `demo_daily_feed.sql` → 79.
`76_cash_desk.sql`: banka ve kasa hareketleri, çekler, vergi ödemeleri, taşeron hakedişlerinin muhasebe kaydı, gelen e-faturalar. 0149 gerekir.
`77_supply_gaps.sql`: navlun, gümrük ve sigorta giderleri, konteyner hareketleri, şantiyeler arası malzeme istekleri, yurt dışı siparişlerin para birimi. 0150 gerekir.
`78_card_owners.sql`: sahipsiz demo kartlarını ve rutinleri konusuna göre ekibe verir; geçmişte kalanları gününde yapılmış sayar (on ikide biri kaçmış). Eski hâl `demo_feed.card_backup` tablosunda, geri alma satırları dosyanın sonunda. 0150 ve `../demo_daily_feed.sql` gerekir. Günlük akış bundan sonra rutinleri gün içinde kapatır, geciken kartları sırayla bitirir.
`79_oversight.sql`: proje riskleri ve altı aylık değerlendirmeleri, kurullar, toplantılar ve kararlar, bir aylık veri sağlığı sayımı, iki biten projenin kapatma adımları, projelerin yedek parası için ayrı bütçe kodu (99). 0151 ve `../demo_daily_feed.sql` gerekir. Üç ayrı parçadır; yeniden çalıştırılabilir.
80–93: her dosyanın ne yaptığı ve hangi göçü istediği kendi ilk satırlarında yazar; sıra, dosya numarasıdır.
`94_figures_of_the_past.sql`: iki eski hatayı düzelten işlevleri getirir, kendisi hiçbir kaydı değiştirmez. `select demo_feed.material_once();` iki kez yazılmış malzeme maliyetini (977 kayıt) kaldırır, `select demo_feed.fuel_as_worked();` her makinenin yakıtını saatine göre yazar. Eski hâl `demo_feed.figures_backup` tablosunda; geri almak için `select demo_feed.give_back_figures('material');` ya da `('fuel')`.

## 96_busier_past.sql (2026-12-26)
The last six months as busy as the daily play is from 2026-12-26 on (two to six requisitions a day per site, a finding every third day per site). Plays the purchase chain day by day from 2026-06-26 in portions through a cron job (`demo-busier-past`) that ends itself; stops at 470 MB. Applied on live on 2026-12-26.

## 100_material_codes.sql (2026-12-27)
The demo's own stock codes (ST-…, CAB.…) become the codes of malzemekodu.com in requisitions, orders, minimum stock, reserves, price requests, transfer asks and consignments. Load the new codes in Master data > Stock codes first; the script stops if one is missing. Needs `20_supply.sql`; run `../demo_daily_feed.sql` again afterwards. The old code stays in `stock_codes.attributes.old_codes`. Applied on live 2026-12-28 (34,995 rows).

## 101_approved_codes.sql (2026-12-28)
Only codes that malzemekodu.com has approved stay in the demo. The 13 materials whose code still waited there (lifts, air handling unit, chiller, boards…) and the 33 `MK-…` codes of the first logistics trips (325 consignments) become approved ones; where the site has no such material another one is chosen and its name changes in every record. Quantities, prices, weights and sizes stay. Load the codes of its second list in Master data > Stock codes first. Applied on live 2026-12-28.

## 104_directory_vendors.sql (2026-12-28)
The invented vendors of the demo company become firms of the TradeArtery directory. Sync with TradeArtery first. The firms are chosen by rule (kind of work, country, contact details), so no real name is written in this repository. Ids stay, names are replaced everywhere; invented contact persons, e-mails and bank accounts are emptied, and no firm is left blacklisted. Run `../demo_daily_feed.sql` afterwards: its new vendor of every second Monday now comes from the directory too.

## 103_material_variety.sql, 105_materials.sql, 106_materials_in_cost_and_planning.sql (2026-12-28)
More than 10,000 approved stock codes in the demo. `materials/lines.txt` holds descriptions with a price and usual quantities; they are asked at malzemekodu.com through `/api/stock-codes`, 105 joins the answers to the play, and from then on (103) a new requisition takes 10 to 45 lines, first the materials its site has not asked for yet. `96_busier_past.sql` plays the past with them. Run 106 afterwards: details of the budget (its total stays), packages of the procurement plan and minimum stock.

## 107_no_demo_scores.sql (2026-12-30)
After 104 and migration 0188. The demo vendors with real firm names are not scored; their invented ratings are kept in `demo_feed.*_before_107`.

## 108_auctions.sql (2027-01-02)
After migrations 0189 and 0190 and after running `../demo_daily_feed.sql` again. The demo vendors are marked as sample records (`vendors.sample`: no e-mail ever goes to them) and get a desk nobody can sign in with. Invitations, talks and results of the half year are filled in, five past requests a week become auctions whose winner and price are those of the order (the first prices are raised by 4 to 12 per cent for that), and up to five requests that wait for a decision become auctions of the next working day. The file holds no firm names and can be run again.
From then on the sample firms play by themselves: `demo_feed.bidding()` runs every minute, bids in running auctions, and answers a request that a person opened by hand within about an hour.
