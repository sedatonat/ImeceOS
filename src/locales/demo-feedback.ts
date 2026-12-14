// English for the demo texts of the feedback / roadmap list (feedback.title, body, release_note).
// Exact whole values only, no patterns: what a user types that is not listed here stays as typed.
// One pair per line, "Turkish|English". The English sides are unique, so saving can put the Turkish text back.

export const FEEDBACK_EN = `
"Acil değilse sonraya bırakalım": acil gerekçesi iş programına bağlanmıyor.|"If it is not urgent, leave it for later": the urgency reason is not tied to the work programme.
"Durum güncellemesi iste" ayrı sayaç; son güncelleme tarihini değiştirmez. 7+ gün durgun kart uyarı merkezine düşer.|"Ask for a status update" has its own counter; it does not change the last update date. A card idle for 7+ days goes to the alert centre.
"Durum güncellemesi lütfen" yorumları ayrı sayılsın|Count "status update please" comments separately
"Grubun kendi inisiyatifi" tek kaynak alımlar: gerekçe listesi ve PM onayı|Single-source purchases on "the group's own initiative": reason list and PM approval
"Şirket ekleri" ve "teklifçi ekleri" ayrımı|Separate "company attachments" from "bidder attachments"
0 fiyat ile "teklif yok" karışıyor|A price of 0 gets confused with "no quote"
0 ve negatif fiyat doğrulaması.|Validation of zero and negative prices.
10 m³ ile 1000 m³ aynı tartılmamalı.|10 m³ and 1000 m³ should not carry the same weight.
11 gerçek aşama; plan ve gerçekleşen tek ekranda; riskli noktalar grafikle bir bakışta; Excel dışında.|11 real stages; plan and actual on one screen; risk points visible at a glance on a chart; no Excel.
15 günlük / aylık faturalar fiş tablosuyla elle karşılaştırılıyordu.|Fortnightly / monthly invoices were compared by hand with the table of slips.
30 günde gelecek malzeme 10 günde söz verilip 20 günde gelince "2 kat gecikme" sayılıyor: ilk söz ile gerçekleşen ayrı ölçülmeli.|Material due in 30 days, promised in 10 and delivered in 20, counts as "twice as late": the first promise and the actual must be measured separately.
600+ önerilen firmada hata; toplu kaldırma silmiyor.|Error with 600+ suggested companies; bulk removal does not delete.
Acil getirilen malzeme sahada bekliyor|Urgently delivered material is waiting on site
Acil MR'da RFQ açıldıktan sonra birim değiştirilememeli|On an urgent MR the unit should not be changeable once the RFQ is open
Açıklama ayrı tabloda tutuluyordu.|The explanation was kept in a separate spreadsheet.
Admin → Onay matrisi: belge türü ve tutara göre adımlar.|Admin → Approval matrix: steps by document type and amount.
Alan (space), görev anahtarı, iş akışı motoru, pano, liste, onay, tekrar eden görev, toplantı aksiyonları. Eski koordinasyon panosu, rutinler ve toplantı aksiyonları aktarıldı.|Spaces, task keys, workflow engine, board, list, approval, recurring tasks, meeting actions. The old coordination board, routines and meeting actions were moved over.
Ambar → Minimum stok: kurallar, yeniden sipariş noktası, kalan gün, politika, maliyet onayı (tanımlayan onaylayamaz), seçililerden gruplu MR.|Warehouse → Minimum stock: rules, reorder point, days of cover, policy, cost approval (whoever defines cannot approve), grouped MR from the selected lines.
Ambar belgesi → MRR onay akışı (ambar → sorumlu birim → satın alma → kalite), ekler belgede.|Warehouse document → MRR approval flow (warehouse → responsible unit → procurement → quality), attachments on the document.
Ambar giriş tarihi ile evrak tarihi karşılaştırması|Compare the warehouse entry date with the document date
Araç geliş ve içeri alınma saati mesaj grubundan çıkarılıyordu.|Vehicle arrival and admission times were dug out of the messaging group.
Araç talebi ve malzeme girişinde kapıya geliş / içeri alınma saati; ücretsiz süreyi aşan bekleme uyarı merkezinde ve "Kapıda araç bekleme" raporunda.|Gate arrival / admission time on vehicle requests and goods receipts; waiting beyond the free time shows in the alert centre and the "Vehicle waiting at the gate" report.
Arşivdeki kartların ~%95'i "1 - Daily - …" tekrar kartıydı; günlük kart açma, klonlama, akşam arşive taşıma otomasyonları ve "yapıldı/yapılmadı" yorumları bunun için vardı.|~95% of archived cards were repeating "1 - Daily - …" cards; the automations that created, cloned and archived them each evening, and the "done/not done" comments, existed for this.
Art arda teklif vermeyen firmalar öneride işaretlensin|Flag companies in suggestions that repeatedly fail to quote
Atık çıkış fişleri ve dönem sonu fatura karşılaştırması|Waste removal slips and end-of-period invoice comparison
Atık çıkışları defteri + mutabakat raporu.|Waste removal register + reconciliation report.
Avans ve ödeme durumu ayrı dosyadan izleniyordu.|Advance and payment status was tracked in a separate file.
Aynı belge iki raporda farklı numara biçimiyle görünüyor.|The same document appears with different number formats in two reports.
Aynı iş (örn. epoksi) her yerde aynı alt kodla izlenmeli; toplam metraj tek sorguyla çıkmalı.|The same work (e.g. epoxy) should be tracked under the same sub-code everywhere; the total quantity should come from a single query.
Aynı konu hem e-postadan hem karttan yürüyor; mükerrer kart açılıyor|The same topic runs by both e-mail and card; duplicate cards get opened
Aynı MR için birden fazla kart açılmış, "mükerrer" diye kapatılmıştı.|Several cards had been opened for the same MR and closed as "duplicate".
Aynı revizyonda aynı kalem için iki farklı tanım|Two different descriptions for the same item in the same revision
Aynı ürün m² / m³ / takım olarak açılınca birim fiyat analizi bozuluyor.|Unit price analysis breaks when the same product is set up as m² / m³ / set.
Bağımsız modüller ve modül seçim ekranı|Independent modules and a module selection screen
Bekleyen taraf yorumlara gömülüydü.|The party being waited on was buried in the comments.
Belge adlandırma standardı (belge türü + numara) otomatik|Automatic document naming standard (document type + number)
Belge numarası tek yerde üretilir; ekranda ve CSV'de aynı.|Document numbers are generated in one place; the same on screen and in CSV.
Beton gibi alımlarda iki kazanan; ikinci kazanandan da alım yapılabilmeli; şimdilik elle BA açılıp e-ihale no not ediliyor.|Two winners for purchases such as concrete; it should be possible to buy from the second winner too; for now a BA is opened by hand and the e-tender number noted.
Beton siparişi → irsaliye → sipariş → fatura mutabakatı|Reconciliation of concrete order → delivery note → purchase order → invoice
Beton siparişleri defteri + beton mutabakatı raporu.|Concrete order register + concrete reconciliation report.
Beton talepleri mesaj grubundan, takip ayrı tablodan yapılıyordu.|Concrete requests went through the messaging group and follow-up through a separate spreadsheet.
Birim adları okunmuyor ("a" = yıl)|Unit names are unreadable ("a" = year)
Birim ana verisi finans sisteminden geliyor.|Unit master data comes from the finance system.
Birim değişince teklifler anlamsızlaşıyor.|Quotes become meaningless when the unit changes.
Birimler ana veri tablosunda Türkçe adla.|Units are listed by their Turkish names in the master data table.
BOQ'da alt kademeler ve proje genelinde ortak kod|Sub-levels in the BOQ and a common code across the project
Boş = teklif yok; 0 yalnız "bedelsiz" işaretliyse.|Blank = no quote; 0 only when marked "free of charge".
Bu pano: bilet no, modül, oylama, durum, sürüm notu.|This board: ticket number, module, voting, status, release note.
Bütçe, teklif tablosu ve artı/eksi ek dosya olarak değil, onay sırasında çıkan ve sonradan yalnız yetkilinin açabileceği tek rapor olsun.|Budget, bid table and pros/cons should not be attachments but one report that appears at approval time and can later be opened only by authorised people.
Butonlar arası mesafe|Spacing between buttons
Cevap bekleniyor durumunda kimden beklendiği yazılsın; Hold aşaması tüm panolarda olsun|State who is being waited on in "awaiting reply"; have a Hold stage on every board
Çok dövizli RFQ'da kur güncelliği|Up-to-date exchange rates in multi-currency RFQs
Çok sayıda önerilen firmada ekleme hatası, toplu kaldırma pasife alıyor|Error when adding many suggested companies; bulk removal deactivates them
Çoklu satır silme RFQ ve PO'da|Multi-line delete in RFQs and POs
Davetiyeden sonra tarayıcı kilitleniyor|The browser freezes after sending invitations
Değişiklik onayları e-postayla alınıyordu.|Change approvals were obtained by e-mail.
Denetim kontrol listesi: MR ↔ PO proje, bölüm, emtia, alıcı tutarlılığı|Audit checklist: MR ↔ PO consistency of project, section, commodity and buyer
Denetim öncesi elle hazırlanıyordu.|It was prepared by hand before each audit.
Departman maliyet analizi (adam-saat, genel gider, ekipman) → katma değer maliyeti|Department cost analysis (man-hours, overheads, equipment) → value-added cost
Depo sıcaklık/nem kaydı mesaj grubunda fotoğrafla tutuluyordu|Warehouse temperature/humidity was logged with photos in the messaging group
Dersler e-posta ve kartlarda kayboluyor.|Lessons get lost in e-mails and cards.
Devir notları serbest metinle kartlara yazılıyordu; hangi rutin, hangi açık iş devredildi belli değildi.|Handover notes were written on cards as free text; it was unclear which routines and open work had been handed over.
Devre dışı firmalar değerlendirme raporlarında olmasın|Leave disabled companies out of evaluation reports
Devre dışı ve birleştirilmiş firmalar listede gizli.|Disabled and merged companies are hidden in the list.
Dışa aktarım ekrandaki tüm sütunları içermeli.|Exports should include every column on screen.
Dışa aktarımda belge numarası öneki eksik|Document number prefix is missing in exports
Düşük öncelik.|Low priority.
E-ihale özet tablosu e-posta gövdesinde|E-tender summary table in the e-mail body
Ek dosya düğmesi belirgin|A clearly visible attachment button
Ek sekmeleri: fatura & irsaliye başta, genel sonda; teklif tablosu kısıtlı|Attachment tabs: invoice & delivery note first, general last; bid table restricted
Ek yüklemeyen tedarikçiye uyarı|Warn suppliers who upload no attachment
Ekipman Saha'dan ayrıldı: filo, talep-tahsis, günlük kullanım, iç kira (WPS + maliyet kodu), bakım, muayene, belge kilidi, operatör, alet zimmeti, dış kiralama.|Equipment was split from Site: fleet, request and allocation, daily usage, internal rental (WPS + cost code), maintenance, inspection, document lock, operators, tool custody, external rental.
Envanter arama ve QR etiket (PO + kalem) yayında; lokasyon filtresi ve mobil sayım ekranı geliştiriliyor.|Inventory search and QR labels (PO + item) are live; location filter and mobile count screen are in development.
Erken söz verip geç getiren tedarikçi|Suppliers who promise early and deliver late
Eski sisteme özgü hata.|A fault specific to the old system.
Etiketsiz palet karşı depoda tanınmıyor.|Unlabelled pallets are not recognised at the receiving warehouse.
Evrak eksik diye girişi yapılamayan malzeme "gelmemiş" görünüyordu.|Material that could not be booked in for missing paperwork looked as if it had "not arrived".
Excel dışa aktarımında tedarikçi parça no yok|Supplier part number is missing from the Excel export
Faturalar her siparişe eklendiği için ilk sekme; "genel" bir tür "diğer" klasörü olduğu için en sonda; proforma ile irsaliye ayrı tür; teklif tablosu (bid tab) yalnız RFQ görüntüleme yetkisi olana.|Invoices are attached to every order, so they get the first tab; "general" is a kind of "other" folder, so it comes last; pro forma and delivery note are separate types; the bid table is only for those who may view RFQs.
Firmanın genel e-postası değil; kişi seçme/ekleme; tüm iletişim RFQ içinde.|Not the company's general e-mail; select or add contacts; all communication inside the RFQ.
Fiyat korunsun.|Keep the price.
Form ortak klasördeki şablondan elle doldurulup imzalatılıyordu.|The form was filled in by hand from a template in the shared folder and then signed.
Geri alınınca teklif korunur.|The quote is kept when restored.
Geri bildirimler e-postada kayboluyor; "sıra gelmedi" cevabı; yıllık roadmap ayrı dosyada.|Feedback gets lost in e-mail; the answer is "its turn has not come"; the annual roadmap is in a separate file.
Geriye tarihli / gecikmeli girişler.|Backdated / late entries.
Görev tamamlama kanıtla yapılmalı (fotoğraf, ekran görüntüsü, bağlantı)|Completing a task should require evidence (photo, screenshot, link)
Görevlerin bitiş tarihi ikiye ayrılmalı: ilk termin (yalnız açan) ve revize termin (sorumlu)|Split task due dates in two: original due date (creator only) and revised due date (assignee)
Gözlem / öneri / kapanış serbest metindi.|Observation / recommendation / closure were free text.
Grafik üzerinde ay notu (KPI neden düştü?)|A monthly note on the chart (why did the KPI drop?)
Gümrüklü araç boşaltma (TUP) defteri: imzalar, fark → UOS&D.|Bonded vehicle unloading (TUP) register: signatures, discrepancy → UOS&D.
Gümrüklü araç boşaltma tutanağı|Bonded vehicle unloading record
Günlük duyurular mesajlaşma gruplarında yapılıyor.|Daily announcements are made in messaging groups.
Günlük raporlar sabah 7'den önce|Daily reports before 7 a.m.
Günlük raporların e-posta ile dağıtımı ve listeye kişi ekleme|E-mail distribution of daily reports and adding people to the list
Haftalık 40 örneklem sayım: miktar, raf no, PO + kalem no etiketi. Excel raporu yerine rafta telefondan anlık arama.|Weekly count of 40 samples: quantity, shelf number, PO + item number label. Instant search by phone at the shelf instead of an Excel report.
Haftalık toplantı raporu: iki tarih arası yeni / devreden / kapanan / gecikmiş otomatik.|Weekly meeting report: new / carried over / closed / overdue between two dates, automatically.
Haftalık toplantı raporunda devreden ve yeni konular ayrılsın|Separate carried-over and new topics in the weekly meeting report
Her gün aynı işi yeni kart olarak açmak yerine rutin şablonu|A routine template instead of opening a new card for the same job every day
Her seferinde "RFQ'su var mı" diye bakılıyor.|Every time someone has to check "is there an RFQ for it".
Her seferinde eki açmamak için.|So that the attachment need not be opened every time.
Her toplantı için sorgu elle düzenleniyordu.|The query was edited by hand for every meeting.
Hizmet ikiye ayrılsın: resmî girişli / girişsiz|Split services in two: with / without formal goods receipt
HSE, QA/QC, Task Management, Tedarik Zinciri ayrı modüller; girişte modül seçilir, her modülün kendi menüsü olur.|HSE, QA/QC, Task Management and Supply Chain as separate modules; the module is chosen at sign-in and each has its own menu.
Hurda satışında boş/dolu tartım ve fotoğraf kanıtı; birim ton|Empty/loaded weighing and photo evidence for scrap sales; unit in tonnes
Hurda satışları defteri: net kg otomatik, fotoğraf ve irsaliye eksiği raporda.|Scrap sales register: net kg calculated automatically, missing photos and delivery notes shown in the report.
İhale tipi "saha grubunun kendi girişimi" ayrı; tek kaynak/işveren atamalı/saha girişiminde gerekçe listesinden seçim zorunlu ve onaycı özetinde görünür; KPI'da izlenebilirliği düşürür.|A separate tender type "site team's own initiative"; for single source / client-nominated / site initiative a reason from the list is mandatory and shown in the approver summary; it lowers traceability in the KPI.
İkinci göz: yapan kendi işini onaylamasın|Second pair of eyes: nobody approves their own work
İş devri: tarih aralığında devredenin rutinleri devralanın listesine düşer; devir listesi rutinlerden ve açık kartlardan otomatik çıkar.|Work handover: within the date range the routines of the person handing over appear in the list of the person taking over; the handover list is built automatically from routines and open cards.
İş takibi → Rutin görevler: şablon + dönem kaydı; "yapılmadı" gerekçe ister; uyum oranı kişi ve şablon bazında.|Task tracking → Routine tasks: template + period record; "not done" requires a reason; compliance rate per person and template.
İskele ve ekipman kiralamalarında süre takibi|Duration tracking for scaffold and equipment rentals
İşverene malzeme teslimi (BOQ paketi) takibi|Tracking material handover to the client (BOQ package)
Izgara filtreleri sunucuda.|Grid filters run on the server.
Izgara sayfa boyutu 20–500.|Grid page size 20–500.
Izgaralarda CSV tüm sütunlarla iner.|CSV from grids downloads with all columns.
İzne giden personelin iş devri yapılandırılmalı|Work handover of staff going on leave should be structured
Jira mantığında görev yönetimi|Jira-style task management
Kâğıt çıkış fişi, tarama ve arşivleme yükü kalksın; talep onaylanınca stoktan düşsün.|Get rid of the work of paper issue slips, scanning and filing; deduct from stock when the request is approved.
Kalem bazında iki firmaya bölünmüş ihaleden çerçeve anlaşma|Framework agreements from a tender split line by line between two companies
Kalem karşılaştırmada Kiril karakterler "?"|Cyrillic characters show as "?" in line comparison
Kalemlerin yaklaşık %27'sinde birim uyumsuzluğu vardı.|About 27% of items had a unit mismatch.
Kalite toplantı maddeleri görev kartı olarak açılıp kayboluyordu.|Quality meeting items were opened as task cards and got lost.
Kalıcı malzeme kabulünde teslim fotoğrafı zorunlu|Delivery photo mandatory when accepting permanent materials
Kanıt alanı tanımlı rutinde kanıtsız "yapıldı" kaydedilmez; kontrol listesi eksikse kaydedilmez.|In a routine with an evidence field, "done" cannot be saved without evidence; nor with an incomplete checklist.
Kapıda bekleyen araç için bekleme süresi (demuraj riski)|Waiting time for vehicles held at the gate (demurrage risk)
Kart açarken referans numarası açık bir kartta varsa uyarır; MR/RFQ/PO numarası kartı belgeye bağlar.|When opening a card, warns if the reference number is already on an open card; the MR/RFQ/PO number links the card to the document.
Kart ve liste farklı değer gösteriyor|Card and list show different values
Kartlar her açılışta sunucudan okunur; önbellek yok.|Cards are read from the server on every opening; no cache.
Kartların çoğunda en sık yorum durum sormaktı; bu, güncelleme yapılmış gibi görünüyordu.|On most cards the most frequent comment was asking for the status, which made it look as if there had been an update.
Kategori kodu talep ve karar akışı|Request and decision flow for category codes
Kategori sahibi karar verir; aynı firmalar satıyorsa ayrılmaz.|The category owner decides; if the same companies sell it, it is not split.
Kaydırma çubuğu hep görünsün|Keep the scroll bar always visible
Kayıtta mükerrer kontrolü.|Duplicate check on saving.
Kg/ton karışıklığı düzeltme gerektirmişti.|A kg/tonne mix-up had required a correction.
Kira süresi kaçıyor; iade edilmeyen ekipman için ödeme devam ediyor.|Rental periods are missed; payment continues for equipment not returned.
Kişi başına günlük rutin süresi görünmüyordu.|Daily routine time per person was not visible.
Klima montajı, ilaçlama, kiralık araç ≠ işçilik taşeronu, montaj; raporlarda karışıyor.|Air conditioner installation, pest control, rented vehicles ≠ labour subcontractor, installation; they get mixed up in reports.
Kod aynı değil ama ürün aynı.|The code differs but the product is the same.
Koordinasyon kartı terminsiz açılmaz.|A coordination card cannot be opened without a due date.
Koordinasyon kartı: ilk termin yalnız açan tarafından değişir; revize termin sorumluya açık; her değişiklik gerekçeli iz bırakır.|Coordination card: only the creator changes the original due date; the revised date is open to the assignee; every change leaves a trace with a reason.
Koordinasyon kartında ilk termin sabit; OTD raporu ROS'a göre.|The original due date on a coordination card is fixed; the OTD report is measured against ROS.
Koordinasyon panosu: "Cevap bekleniyor" bekleyen taraf seçimi, "Beklemede" gerekçe ister; pano bekleyen tarafa göre süzülür.|Coordination board: "Awaiting reply" asks for the party awaited, "On hold" asks for a reason; the board can be filtered by awaited party.
KPI merkezi canlı (proje başından / ay); RFQ ekranında canlı skor; dondurma ve fark listesi.|Live KPI centre (project to date / month); live score on the RFQ screen; freeze and difference list.
KPI merkezi ve Dashboard proje adıyla.|KPI centre and Dashboard show the project name.
KPI merkezi: ay notu / itiraz kaydı (v0.2) — grafikte gösterim yol haritasında.|KPI centre: monthly note / dispute record (v0.2) — showing it on the chart is on the roadmap.
KPI raporunda proje kodu yanında proje adı|Project name next to the project code in the KPI report
Kullanıcı rolleri hangi modüle girip ne yapabileceğini ve her modüldeki alanları (gör / yaz) belirlemeli; kullanıcılar ekranında roller görünüp değiştirilebilmeli.|User roles should set which modules can be entered, what can be done and which fields (view / edit) in each; roles should be visible and changeable on the users screen.
Kurlar ana verisi ve TRY çevrimi yayında; RFQ kuru sabitleme geliştiriliyor.|Exchange rate master data and TRY conversion are live; fixing the RFQ rate is in development.
Liste gelmeyen taşeron ve uyuşmayan çıkışlar izlenemiyordu.|Subcontractors who sent no list and mismatched exits could not be tracked.
Liste güncel, kart eski (önbellek); minimum stok 0 yapılınca da aynı.|The list is current but the card is stale (cache); same when minimum stock is set to 0.
Makina Ekipman ayrı departman ve modül|Plant and Equipment as a separate department and module
Maliyet → Ortak iş kalemleri: alt kademeli kod kataloğu; bütçe, talep ve sipariş satırı aynı kodu taşır; üst kademe altlarının toplamı. "Ortak iş kalemi toplamları" raporu.|Cost → Common work items: code catalogue with sub-levels; budget, request and order lines carry the same code; a parent is the sum of its children. "Common work item totals" report.
Malzeme çıkış ve zimmet talebi sistem içinden|Material issue and custody requests from within the system
Malzeme geldi ama evrak eksik: geliş ve evrak göstergeleri ayrı olsun|Material arrived but paperwork is missing: separate indicators for arrival and documents
Malzeme girişine ek yüklenir (teslim fotoğrafı, irsaliye kopyası, imzalı tarama); kalıcı malzemede fotoğraf yoksa MRR onaya çıkmaz.|Attachments are uploaded to the goods receipt (delivery photo, copy of delivery note, signed scan); for permanent materials the MRR cannot be sent for approval without a photo.
Malzeme kabul raporu (MRR) onayı sistem içinde, ekleriyle|Material receiving report (MRR) approval inside the system, with attachments
Menü / tuşu ve düğmeyle açılıp kapanır.|The menu opens and closes with the / key and a button.
Merkez depoya giden malzemede etiket (şantiye, PO, kalem, miktar)|Labels on material going to the central warehouse (site, PO, item, quantity)
Merkez rapor alıcı kırılımı vermiyordu.|The head office report gave no breakdown by buyer.
Merkezî çerçeve anlaşma duyurusu: katalog, geçerlilik, bağlantılar|Announcement of central framework agreements: catalogue, validity, links
Merkezin açtığı sabit fiyat anlaşmaları katalog ve geçerlilik tarihiyle tüm projelere duyurulsun; talep açmadan önce "bunun RFQ'su / BA'sı var mı?" görülsün.|Announce fixed-price agreements set up by head office to all projects with catalogue and validity date; before raising a request show "is there an RFQ / BA for this?".
Mesaj görülmeyebilir, konunun bitip bitmediği belli olmaz, görev yönetimi yapılamaz.|A message may go unseen, it is unclear whether the matter is closed, and tasks cannot be managed.
Mesajlaşma botu (bildirim ve hızlı kayıt)|Messaging bot (notifications and quick entry)
Mesajlaşma grubu yerine iş kaydı|A work record instead of a messaging group
Minimum stok 0, kart eski değer.|Minimum stock 0, card shows the old value.
Minimum stok listesinde mükerrer ürün (aynı ürün farklı kod)|Duplicate products in the minimum stock list (same product, different codes)
Minimum stok modülü: yeniden sipariş noktası, politika, maliyet onayı, otomatik MR|Minimum stock module: reorder point, policy, cost approval, automatic MR
MR blokajında not zorunlu.|A note is mandatory when an MR is blocked.
MR bloklamada not zorunlu|Mandatory note when blocking an MR
MR kalem notu RFQ'ya geçsin; iç not ≠ tedarikçi notu|Carry the MR line note into the RFQ; internal note ≠ supplier note
MR kalemi: stok kodu seçilince birim ve tanım gelir; kapalı kod ve birim uyumsuzluğu engellenir.|MR line: choosing the stock code fills in unit and description; closed codes and unit mismatches are blocked.
MR kalemleri ızgarasında RFQ miktarı (iptal hariç).|RFQ quantity in the MR lines grid (excluding cancelled).
MR kalemlerinde RFQ miktarı sütunu|RFQ quantity column on MR lines
MR sahibi, bütçe kalemi sahibi, tasarım, vekil, saha mühendisi; e-postayı bitirmek için şart.|MR owner, budget line owner, design, deputy, site engineer; essential for getting rid of e-mail.
MR-RFQ-PO gibi MRR de sistemde onaylansın; girişe ek dosya eklenebilsin; doküman sisteminde arama derdi bitsin.|Approve the MRR in the system like MR-RFQ-PO; allow attachments on the receipt; end the hunt through the document system.
Mükerrer tedarikçi tespiti ve birleştirme|Detecting and merging duplicate suppliers
Numara yeniden atanınca silinmiş kaydın ekleri yeni kayıtta çıkıyordu.|When a number was reassigned, the deleted record's attachments appeared on the new record.
Öğrenilmiş dersler defteri; haftalık ambar günlüğü rutini derslere kaynak.|Lessons learned register; the weekly warehouse log routine feeds the lessons.
Öğrenilmiş dersler sistemin içinde birikmeli (nasihatname)|Lessons learned should build up inside the system (a book of advice)
Onay adımı eklenebilsin (ör. satın alma müdürü)|Allow adding an approval step (e.g. procurement manager)
Onay aşamaları şef ve müdür olarak ayrılmıştı.|Approval stages were split into chief and manager.
Onaydan sonra tarih değiştirilebildiği için güvenlik açığı.|A security hole, since the date could be changed after approval.
Onaylanmamış / girişi yapılmamış transferler gözönünde olsun|Keep unapproved / unreceived transfers in plain sight
Onaylı RFQ'da soru-cevap tarihi ileri alınarak soru girilebiliyor|On an approved RFQ, questions can still be entered by moving the Q&A date forward
Önbelleksiz kart.|Card without cache.
Önce fatura sonra MR; proje yönetiminin bilgisi dışında; seçenek çok detaysız.|Invoice first, MR afterwards; without project management knowing; the option is far too vague.
Önerilen firmalar toplu seçilsin; "tüm kullanıcılar" açıkken firmanın tüm kişileri, kapalıyken varsayılan kişiler gelsin; sayfa boyutu 250–1000; 2. sayfaya geçince 1. sayfadaki seçim kaybolmasın. RFQ açma süresini belirleyen en önemli konu.|Allow bulk selection of suggested companies; with "all users" on bring every contact of the company, with it off the default contacts; page size 250–1000; keep the page 1 selection when moving to page 2. The biggest factor in how long it takes to open an RFQ.
Önerilen tüm firmaları eklerken 5–6. sayfadan sonra hata|Error after page 5–6 when adding all suggested companies
Pasife alınma tarih-saati|Date and time of deactivation
Pasiften geri alınan teklifçi tekrar katılım istemesin|A reactivated bidder should not have to ask to participate again
Periyodik mükerrer listeleri; Kiril adlar; birleştirme sonrası yeni kimliğe yönlendirme.|Periodic duplicate lists; Cyrillic names; redirect to the new ID after merging.
PO taslaktan çıkma süresi|Time for a PO to leave draft
Portalda yanlışlıkla yeni firma açılmasın|Prevent new companies being created on the portal by mistake
Proje bazlı hukuk onayı alanı|Project-level legal approval field
Projeler arası transferde ret gerekçesi yazılsın|Record the rejection reason on inter-project transfers
Rafta mobil, lokasyon bazlı anlık stok arama|Instant mobile stock search by location, at the shelf
Rapor zamanlayıcıyla birlikte.|Together with the report scheduler.
Raporlar → Acil getirildi, ambarda bekliyor (7+ gün).|Reports → Brought urgently, waiting in the warehouse (7+ days).
Raporlar → Ambar girişi: evrak tarihi ↔ sisteme giriş.|Reports → Warehouse receipt: document date ↔ system entry.
Raporlar → Denetim kontrol listesi.|Reports → Audit checklist.
Raporlar → Mükerrer malzeme (benzerlik %85+).|Reports → Duplicate materials (similarity 85%+).
Raporlar → PO taslaktan çıkma süresi.|Reports → Time for a PO to leave draft.
Raporlar → RFQ teklifçi sayısı (3'ten az geçerli teklif işaretli).|Reports → Bidders per RFQ (fewer than 3 valid quotes flagged).
Raporlar → Zamanında teslim (OTD) · tedarikçi.|Reports → On-time delivery (OTD) · supplier.
Rekabetin gücü görünmüyordu.|The strength of competition was not visible.
Resmi talimatlarda kapanış süresi takibi|Tracking closing time on formal instructions
Ret edilen transferin nedeni eski e-postalardan aranıyor.|The reason for a rejected transfer is hunted for in old e-mails.
Revizyonda yalnız süre uzatma ve kalem ekleme/çıkarma; MR bağı olmasa bile fiyat kilitli.|A revision allows only time extension and adding/removing lines; price is locked even without an MR link.
RFQ → Ana → Kurallar: teknik değerlendirme şartı (varsayılan açık); eksikse fiyat kaydı engellenir ve sebebi gösterilir.|RFQ → Main → Rules: technical evaluation requirement (on by default); if missing, price entry is blocked and the reason shown.
RFQ → Ana → RFQ ekibi: ek sahip, teknik değerlendirici, izleyici.|RFQ → Main → RFQ team: co-owner, technical evaluator, watcher.
RFQ → İletişim sekmesi var; kişi seçimi geliştiriliyor.|RFQ → Communication tab exists; contact selection is in development.
RFQ → Kurallar: miktar toleransı %.|RFQ → Rules: quantity tolerance %.
RFQ → Teklifçiler: kategoriye göre öneri ve toplu davet tek işlemde; seçim tek listede tutulur.|RFQ → Bidders: suggestion by category and bulk invitation in one step; the selection is kept in a single list.
RFQ açık değilken teklif ve soru-cevap tarihleri kilitli; süresi dolan soru-cevaba kayıt eklenemez.|Quote and Q&A dates are locked while the RFQ is not open; no entries can be added to an expired Q&A.
RFQ başarı raporu her sabah dağıtım listesine.|RFQ success report to the distribution list every morning.
RFQ başarı skoru canlı, tek formül|Live RFQ success score with a single formula
RFQ ekibi: teknik değerlendirici rolü.|RFQ team: technical evaluator role.
RFQ ekranının sağ üstünde canlı skor; takip raporu ile KPI raporu farklı formül kullanıyor; satış RFQ'larında skor anormal yüksek.|Live score at the top right of the RFQ screen; the tracking report and KPI report use different formulas; scores on sales RFQs are abnormally high.
RFQ iptalindeki gibi.|As with RFQ cancellation.
RFQ kontrol listesi / ilerleme çubuğu|RFQ checklist / progress bar
RFQ no ile arama yavaş|Search by RFQ number is slow
RFQ performans raporuna teklifçi sayısı|Number of bidders in the RFQ performance report
RFQ sayfasında canlı skor; KPI merkezi tek skor motoru (RFQS), sözlükte formül ve sürüm geçmişi.|Live score on the RFQ page; the KPI centre is the single scoring engine (RFQS), with formula and version history in the dictionary.
RFQ soru-cevap: firmaya e-posta gitsin, herkese açık cevaplar diğer teklifçilere görünsün|RFQ Q&A: e-mail the company, and show public answers to the other bidders
RFQ'da birden çok sahip, teknik değerlendirici ve izleyici|Multiple owners, technical evaluators and watchers on an RFQ
RFQ'da da MR miktarına tolerans (PO'daki gibi)|Tolerance on the MR quantity in RFQs too (as in POs)
RFQ'suz çerçeve anlaşma olmaz; revizyonda fiyat değişmez|No framework agreement without an RFQ; no price change in a revision
Rol bazlı modül ve alan yetkisi|Role-based module and field permissions
Rutin görev kitapçığı: amaç, nasıl yapılır, nasıl onaya sunulur, kontrol eden neye bakar|Routine task handbook: purpose, how to do it, how to submit it for approval, what the checker looks at
Rutin iş yükü ölçülsün (görevlere süre / skor)|Measure routine workload (time / score per task)
Rutin kaydı başka biri tarafından "kontrol ettim" ya da gerekçeli "geri gönder" ile kapanır.|A routine record is closed by someone else with "I checked it" or "send back" with a reason.
Rutin şablonları bu dört başlıkla yazılmıştı; ayrıca zorluk, etki ve süre derecesi vardı.|Routine templates were written under these four headings, with difficulty, impact and time ratings as well.
Rutin şablonu: amaç, yapılışı, kanıt, kontrol ölçütü, kontrol listesi, zorluk/etki, süre, saat, günler, kontrol eden rol.|Routine template: purpose, method, evidence, check criterion, checklist, difficulty/impact, duration, time, days, checker role.
Sağa kaydırınca tanım sütunu sabit kalsın|Keep the description column fixed when scrolling right
Saha → Araç talepleri: 10 durumlu akış; sürücü kimlik numarası tutulmaz.|Site → Vehicle requests: a flow with 10 statuses; driver ID numbers are not stored.
Saha → İşverene teslim: paket, plan / teslim / tutanak tarihi, açık noktalar.|Site → Handover to client: package, planned / handover / record date, open points.
Saha → Kiralamalar: başlangıç, planlanan iade, iade, birim süre ücreti; süresi geçen uyarı merkezinde; "Kiralama süresi ve tahmini tutar" raporu.|Site → Rentals: start, planned return, return, rate per period; overdue ones in the alert centre; "Rental duration and estimated amount" report.
Saha → Resmi talimatlar: talimat no, veren, kapanış süresi, cevap; süresi geçen uyarı merkezine düşer; kapanış cevap ister.|Site → Formal instructions: instruction number, issuer, closing time, reply; overdue ones go to the alert centre; closing requires a reply.
Saha → Saha yürüyüşü: bölge, kategori, gözlem, öneri, kapanış notu zorunlu.|Site → Site walk: area, category, observation, recommendation, closing note mandatory.
Saha → Toplantı aksiyonları: tutanak no, madde, sorumlu, termin.|Site → Meeting actions: minutes number, item, assignee, due date.
Saha yürüyüşü gözlemleri ve kapanış fotoğrafı|Site walk observations and closing photo
Şantiye ↔ merkez depo araç taleplerinin durum akışı|Status flow for vehicle requests between site and central warehouse
Şantiyeden ve kişisel cihazdan erişim|Access from site and from personal devices
Sarfta irsaliye yeterli, kalıcıda fotoğraf da isteniyor.|A delivery note is enough for consumables; permanent materials also need a photo.
Satın alma programı (MAS/MEM) sistem içinde, grafikle|Procurement schedule (MAS/MEM) inside the system, with a chart
Satın alma takvimi: tedarik riski × kâr etkisi → stratejik / darboğaz / kaldıraç / rutin; liste ve grafik bu sırayla; tedarik süresi (hafta).|Procurement calendar: supply risk × profit impact → strategic / bottleneck / leverage / routine; list and chart in that order; lead time (weeks).
Satınalma ve lojistik biriminin maliyeti görünmüyor.|The cost of the procurement and logistics unit is not visible.
Satır geçmişi her değişikliği kaydediyor; toplu yüklemede revizyon bütünlüğü kontrolü geliştiriliyor.|Line history records every change; a revision integrity check for bulk uploads is in development.
Sebep ekranda net yazsın; RFQ kurulumunda açık/kapalı.|State the reason clearly on screen; on/off in the RFQ setup.
Silinen MR/PO numarası tekrar kullanılınca eski ekler görünmemeli|Old attachments should not appear when a deleted MR/PO number is reused
Sipariş → Onaylar: "Onaycı özeti" — bütçe kalemi durumu, ilk 3 teklif, ihale tipi ve gerekçe, artı/eksi listesi.|Order → Approvals: "Approver summary" — budget line status, top 3 quotes, tender type and reason, list of pros and cons.
Sipariş birimi malzeme kodundan gelmeli|The order unit should come from the material code
Sipariş edilecek → araç atandı → yolda → boşaltıldı, fatura bekleniyor → ödeme. Sürücü kimlik verisi kartlara yazılıyordu.|To be ordered → vehicle assigned → on the way → unloaded, awaiting invoice → payment. Driver ID data used to be written on the cards.
Sipariş ekleri: fatura & irsaliye ilk, proforma ayrı, genel en sonda (yayında). Teklif tablosunun yetkiyle kısıtlanması geliştiriliyor; ikinci ve üçüncü teklifler şimdilik yalnız onaycı özetinde.|Order attachments: invoice & delivery note first, pro forma separate, general last (live). Restricting the bid table by permission is in development; for now the second and third quotes are only in the approver summary.
Sipariş onaya çıkarken: RFQ'suz çerçeve anlaşma ve revizyonda fiyat değişikliği engellenir.|When an order is sent for approval, a framework agreement without an RFQ and a price change in a revision are blocked.
Siparişte ödeme bilgisi görünsün|Show payment information on the order
Sıcaklık · nem defteri: sınır dışı kayıt önlem yazılmadan kapanmaz.|Temperature · humidity log: an out-of-limit entry cannot be closed until the action taken is written.
Sınır aşımı ve alınan önlem izlenemiyordu.|Limit breaches and the actions taken could not be tracked.
Sol menü gizlendiğinde açık kalıyor|The left menu stays open when hidden
Soru düzenleyip yeniden yayınlayınca tüm firmalara tekrar gidiyor|Editing and republishing a question sends it to all companies again
Soru-cevap RFQ'ya davet edilen kişilere gitsin|Send Q&A to the people invited to the RFQ
Soru-cevapta bildirim eksikti.|Notifications were missing in Q&A.
Soru-cevapta okunmamış mesaj rozeti|Unread message badge in Q&A
Sorun PO onayından sonra fark ediliyor; teknik sebeple elenen firmalar skora olumlu yansısın.|The problem is noticed after PO approval; companies eliminated on technical grounds should count favourably in the score.
Sözlü "yaptım" yerine kanıt.|Evidence instead of a spoken "I did it".
Stok kodu kartı revizyondan sonra eski hali gösteriyor|The stock code card shows the old version after a revision
Stok kodu seçilince birim otomatik, uyumsuz birimde kod eklenemez|Unit filled in automatically when the stock code is chosen; a code cannot be added with a mismatched unit
Süreci devam eden RFQ'ların skoru da görünsün|Show the score of RFQs still in progress too
Taahhüt yetkilendirme özeti onay anında|Commitment authorisation summary at the moment of approval
Taban stok; yeniden sipariş noktası = min + teslim süresi × günlük tüketim; sipariş politikası (sabit, EOQ, gün kadar); maliyet birimi onayı; aynı malzeme grubu tek MR; otomatik MR robotu.|Base stock; reorder point = min + lead time × daily consumption; ordering policy (fixed, EOQ, days of supply); cost unit approval; one MR per material group; automatic MR robot.
Takip → Satın alma takvimi: 11 aşama baz/tahmin/gerçek ve tüm paketler için zaman çizelgesi grafiği (bugün çizgisi, gecikme halkası).|Tracking → Procurement calendar: 11 stages with baseline/forecast/actual and a timeline chart for all packages (today line, delay ring).
Talep sahibi satın alma aşamasında süreçten kopmasın|Keep the requester in the loop during the purchasing stage
Talep ve sipariş satırında birim stok kodundan gelir; farklı birim girilirse tanımlı dönüşümle çevrilir (girilen değer iz olarak kalır), dönüşüm yoksa kaydedilmez. "Birim ↔ stok kodu uyumsuzluğu" raporu.|On request and order lines the unit comes from the stock code; a different unit is converted with the defined conversion (the entered value is kept as a trace), and without a conversion it is not saved. "Unit ↔ stock code mismatch" report.
Talimat kartlarının tek yorumu çoğu zaman "kapama tarihi geçti" idi.|Often the only comment on instruction cards was "closing date passed".
Tam Unicode.|Full Unicode.
Taranan formların adı elle veriliyor.|Scanned forms are named by hand.
Taşeron malzeme giriş-çıkışı defteri.|Register of subcontractor materials in and out.
Taşeron malzemesi için önceden liste ve kapı kontrolü|Advance list and gate check for subcontractor materials
Tasfiye/iflas eden firmalar birleştirilmez, devre dışı; yerel vergi alanı formatı|Liquidated/bankrupt companies are disabled, not merged; local tax field format
Taslakta unutulan siparişler.|Orders forgotten in draft.
Tedarik takvimine zorluk derecesi (Kraljic: risk × etki)|A difficulty grade in the supply calendar (Kraljic: risk × impact)
Tedarikçi arayüzü çevirileri|Translations of the supplier interface
Tedarikçi değerlendirmesi alıcı bazında ve alım bazında|Supplier evaluation per buyer and per purchase
Tedarikçi durumu: aktif, pasif, devre dışı, kara liste (gerekçe ve tarihle); ülkeye özel vergi no doğrulaması.|Supplier status: active, inactive, disabled, blacklisted (with reason and date); country-specific tax number validation.
Tedarikçi için RFQ bildirim ekranı (kalan gün, eksikler)|RFQ notification screen for suppliers (days left, what is missing)
Tedarikçi kartında davet/teklif/kazanma oranı yayında; öneriden düşürme planlı.|Invitation/quote/win ratio on the supplier card is live; dropping from suggestions is planned.
Tedarikçi kartında puan geçmişi; listede puan ve son PO.|Score history on the supplier card; score and last PO in the list.
Tedarikçi listesinde ID, son değerlendirme tarihi ve değerlendiren|ID, last evaluation date and evaluator in the supplier list
Tedarikçi portalıyla birlikte.|Together with the supplier portal.
Tedarikçi tipi 4 tür; malzeme tipinde "hizmet · girişsiz" ve "taşeron / girişli hizmet".|4 supplier types; material types "service · no receipt" and "subcontractor / service with receipt".
Tedarikçiler → Mükerrer kontrol: vergi no, ad benzerliği (Kiril–Latin), birleştirme talebi ve onayı, kayıtlar yeni kimliğe taşınır.|Suppliers → Duplicate check: tax number, name similarity (Cyrillic–Latin), merge request and approval, records move to the new ID.
Tedarikçinin fiyatların yüzde kaçını doldurduğu|What percentage of prices the supplier has filled in
Teklif sekmesinde "doldurulan %".|"% filled in" on the quote tab.
Teklifçi talimatları belirgin; değişen kısım işaretli|Clearly visible instructions to bidders, with changes marked
Teklifçiler sekmesinde pasif tarih-saat.|Deactivation date and time on the bidders tab.
Teknik değerlendirme yayın durumu açık görünsün|Show the publication status of the technical evaluation clearly
Teknik değerlendirmesi eksik firma fiyat giremesin|A company with an incomplete technical evaluation cannot enter prices
Teknik değerlendirmeye birden çok kullanıcı|Multiple users on the technical evaluation
Termin değiştirilince performans ölçülemiyordu.|Performance could not be measured once due dates were changed.
Termin ve sorumlu zorunlu olsun|Make due date and assignee mandatory
Terminsiz açılan kartlar takipten düşüyordu.|Cards opened without a due date dropped out of follow-up.
Teslim, açık noktalar ve tutanak imzası e-postalarda kalıyordu.|Handover, open points and signing of the record stayed buried in e-mails.
Ticari değerlendirmede sayfalama yerine uzun liste|A long list instead of paging in the commercial evaluation
Toplantı tutanağı aksiyon maddeleri ayrı izlensin|Track action items from meeting minutes separately
Toplu davet tek işlem; ölçek testi sürüyor.|Bulk invitation is a single step; scale testing is under way.
Toplu davet tek işlemde; toplu kaldırma geliştiriliyor.|Bulk invitation in one step; bulk removal is in development.
Toplu teklifçi ekleme: tümünü seç, sayfalar arası seçim, varsayılan/tüm kişiler|Bulk adding of bidders: select all, selection across pages, default/all contacts
Toplu yükleme sırasında karışma.|Mix-up during bulk upload.
TR/EN dil seçimi; çeviri tablosu.|TR/EN language choice; translation table.
Transfer girişleri unutuluyor; yanlışlıkla yeni rezervden giriş yapılıyor; "göz önüne koymazsan unutuluyor". Panoyu yavaşlatmayacak tasarım: süreç başına tek sayı, tıklayınca liste.|Transfer receipts get forgotten; receipts are wrongly booked from a new reservation; "out of sight, out of mind". A design that does not slow the board: one number per process, a list on click.
Transferde palet sayısı girilir; "Palet etiketleri": gönderen şantiye, alıcı depo, transfer no, palet i/N, PO no, PO kalemi, tanım, miktar, QR.|The number of pallets is entered on the transfer; "Pallet labels": sending site, receiving warehouse, transfer number, pallet i/N, PO number, PO line, description, quantity, QR.
Tüm metinler UTF-8.|All texts are UTF-8.
Uyarı merkezi: teslim alınmamış transfer, MRR onayı, SKT, minimum stok, ödenip gelmeyen ve diğerleri — sayı + tıklayınca liste. Dashboard'da "Bugün dikkat".|Alert centre: unreceived transfers, MRR approval, expiry dates, minimum stock, paid but not delivered and others — a count plus a list on click. "Watch today" on the Dashboard.
Uyum oranı sayfasında kişi bazında günlük rutin yükü (dk) ve 4/6 saat eşikleri.|Daily routine load per person (min) and 4/6 hour thresholds on the compliance rate page.
Uzun teslimli ve kritik kalemler takvimde ayrışmıyor.|Long-lead and critical items do not stand out in the calendar.
v0.5: 10 yetki ekranı · modül × işlem matrisi · alan kataloğu · kullanıcı istisnaları · kayıt defterlerinde alan düzeyinde uygulama|v0.5: 10 permission screens · module × action matrix · field catalogue · user exceptions · field-level enforcement in registers
v0.6: modül seçim ekranı · 9 modül, her birinin kendi menüsü · sol üstte modül değiştirici · HSE ve QA/QC özet ekranları · firma kurulumunda açık modül seçimi|v0.6: module selection screen · 9 modules, each with its own menu · module switcher at top left · HSE and QA/QC overview screens · choosing enabled modules in company setup
v0.8: Equipment modülü · 13 ekran · iç kira hesabı · belge kilidi · eski Saha › Ekipman kayıtları aktarıldı|v0.8: Equipment module · 13 screens · internal rental calculation · document lock · old Site › Equipment records moved over
v0.9: /app/tasks · alanlar · pano (sürükle-bırak, geçiş kuralları) · liste ve sorgu (TQL) · görev detayı · onay adımları · tekrar eden görevler · toplantılar|v0.9: /app/tasks · spaces · board (drag and drop, transition rules) · list and query (TQL) · task detail · approval steps · recurring tasks · meetings
Varsayılan kişisi ve hukuk onayı olanları toplu ekle|Bulk add those with a default contact and legal approval
Web uygulaması, mobil uyumlu.|Web application, mobile friendly.
Yalnız KDV girilince birim fiyat 0 oluyor|Unit price becomes 0 when only VAT is entered
Yol haritası ve önceliklendirme şeffaf olsun|Make the roadmap and prioritisation transparent
Yol haritasında: düzenlemede yalnız değişiklik bildirimi.|On the roadmap: notify only the change when editing.
Yol haritasında: e-ihale olayı ve otomatik rapor.|On the roadmap: e-tender event and automatic report.
Yol haritasında: kod talebi → sahip onayı → yayın ve duyuru.|On the roadmap: code request → owner approval → publication and announcement.
Yol haritasında: ödül tablosundan kazanan başına çerçeve anlaşma.|On the roadmap: a framework agreement per winner from the award table.
Yol haritasında: rapor zamanlayıcı (herkese açık, saat seçilebilir).|On the roadmap: report scheduler (open to everyone, selectable time).
Yol haritasında: talep ekranında geçerli çerçeve anlaşma önerisi ve katalog.|On the roadmap: suggestion of valid framework agreements and a catalogue on the request screen.
Zamanında teslim (OTD) raporu: kalem ve miktar bazında|On-time delivery (OTD) report: by line and quantity
`.trim().split('\n').map((line) => line.split('|') as [string, string]);
