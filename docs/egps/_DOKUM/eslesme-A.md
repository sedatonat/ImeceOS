# A. Satınalma eşleşmesi (kaynak program → ImeceOS)
Kaynak: `A-satinalma.md` ve `excel-basliklari.txt` (PO Line Item Search). Kontrol: göç dosyaları ve ekran kodu okunarak; uygulama çalıştırılıp ekranda denenmedi.
**VAR** = saklanıyor ve ilgili ekranda görünüyor/düzenleniyor. **KISMEN** = yalnız veritabanında, başka ekranda ya da anlamı farklı. **YOK** = karşılığı yok. **—** = kaynakta başlığı boş kolon.

## Menü başlıkları

Sevkiyat ve depo ekranlarının alanları ayrı dökümdedir; burada yalnız menü girişi eşlenir.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Dashboard | VAR | `/app/mod/procurement` (Satınalma genel bakış) |  |
| BA Tasks (çerçeve anlaşma) | KISMEN | `/app/orders` (po.is_blanket) | Ayrı menü yok |
| MR Tasks | VAR | `/app/requisitions`, `/items`, `/status`, `/new` |  |
| RFQ Tasks | VAR | `/app/rfq` |  |
| PO Tasks | VAR | `/app/orders`, `/app/orders/items` |  |
| Shipment | VAR | `/app/shipments` | Ayrıntı B dosyasında |
| Warehousing | VAR | `/app/warehouse` | Ayrıntı B dosyasında |
| Reports | VAR | `/app/reports` | Ayrıntı C dosyasında |
| Administration | VAR | Yönetim ekranları (`/admin`) | Ayrıntı C dosyasında |
| Miscellaneous | VAR | `/app/misc/cost`, `/rates`, `/rating` |  |
| AI Assistant | YOK | — |  |
| Help | KISMEN | `/app/feedback` | Geri bildirim var; ayrı yardım sayfası görülmedi |
| Privacy | VAR | `/privacy` |  |

## Tüm liste ekranlarında ortak özellikler

ImeceOS ortak liste bileşeni: `src/components/grid/DataGrid.tsx` (MR, MR kalemi, RFQ, PO, PO kalemi listeleri).

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Kolon başına arama/filtre | VAR | DataGrid “Filters” satırı (+ gelişmiş arama) | Sayı/tarih “büyük veya eşit” arar |
| Yenile düğmesi | YOK | — | Yalnız tarayıcı yenilemesi |
| Filtre aç/kapat | VAR | DataGrid “Filters” |  |
| Excel'e aktar | KISMEN | `/api/grid` (CSV); belge içinde Excel: `/api/lines/mr|po/[id]` | Liste çıktısı CSV, gerçek .xlsx değil |
| Kolon seçici | YOK | — | Kodda `hidden` var ama kullanıcı seçemiyor |
| Ayar (dişli) menüsü | YOK | — |  |

## A1 New MR

Ekran: `/app/requisitions/new` ve kayıt sonrası `/app/requisitions/[id]`.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Project (salt okunur) | VAR | mr.project_id | ImeceOS'ta açılışta seçilir, salt okunur değil |
| Job Number | VAR | mr.job_no (projects.job_no) — detayda “MR no.” kutusu | Projeden gelir |
| Division | VAR | mr.division (divisions) |  |
| Company | YOK | — | Kurum (org_id) var ama MR'da seçilen “şirket” yok |
| Commodity Code (seç) | VAR | mr.commodity (commodity_codes) | Açılır liste |
| Commodity Code (temizle) düğmesi | KISMEN | Açılır liste | Boş seçenek yok; varsayılan GEN |
| Commodity Code (ara) düğmesi | KISMEN | Açılır liste | Ayrı arama penceresi yok, yalnız tarayıcının harfle atlaması |
| Title | VAR | mr.title |  |
| Remarks | VAR | mr.remarks (formda “Description”) |  |
| Private Notes | VAR | mr.private_note |  |
| Type (MR - Material Request) | VAR | mr.mr_type (MR/SR/SC/EQ) |  |
| Originator | VAR | mr.originator |  |
| B.L.I.O. | VAR | mr.budget_item (budget_items) | Onaya gidince kilitlenir |
| ROS Date | VAR | mr.ros_date |  |
| Save düğmesi | VAR | “Create requisition” (createMr); detayda “Save MR” |  |

## A2 Search MR

Ekran: `/app/requisitions` (görünüm `v_mr`).

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| MR # | VAR | mr.number |  |
| Job # | KISMEN | v_mr.job_no; numaranın başında ve detayda | Listede ayrı kolon yok |
| Rev. | VAR | mr.rev |  |
| Title | VAR | mr.title |  |
| Remarks | KISMEN | mr.remarks — yalnız detay | Listede yok |
| Status | VAR | mr.status |  |
| Status Change Date | KISMEN | mr.updated_at, mr_approvals.decided_at — detay | “Son güncelleme” var; durum değişim tarihi ayrı tutulmuyor |
| Urgent | VAR | mr.urgency (normal/urgent/critical) |  |
| B.L.I.O. | VAR | mr.budget_item |  |
| Opening Date | VAR | mr.created_at |  |
| ROS Date | VAR | mr.ros_date |  |
| Originator | VAR | v_mr.originator_name |  |
| Blocked | KISMEN | mr.blocked, mr.block_note — detay | Listede kolon yok |

## A3 MR Line Item Search

Ekran: `/app/requisitions/items` (`v_mr_lines`); ek olarak `/app/requisitions/status`. Kaynak döküm sağda kesik.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| MR # | VAR | v_mr_lines.mr_number |  |
| # | VAR | mr_lines.item_no |  |
| Description | VAR | mr_lines.description |  |
| Stock Code | VAR | mr_lines.stock_code |  |
| Buyer Name | VAR | mr_lines.buyer → buyer_name |  |
| Category Code | KISMEN | mr.category_code (başlıkta) | Kalem bazında yok; yalnız yeni MR formunda görünür |
| Category Code Name | KISMEN | category_codes.name | Kalem listesinde yok |
| Stock Code (2.) | KISMEN | mr_lines.item_code (stok koduyla aynı değer yazılır) | İkinci kodun anlamı belirsiz |
| 3rd Party Stock Code | YOK | — |  |
| Material Type | VAR | mr_lines.material_type (“Kind”) |  |
| Brand | YOK | — | vendors.brands yalnız tedarikçi kartında |
| Model | YOK | — |  |
| Quantity | VAR | mr_lines.qty |  |
| Estimated (unit price) | VAR | mr_lines.est_unit_price | Fiyat yetkisine bağlı |
| Currency | KISMEN | mr_lines.currency — MR detayında | Kalem listesinde kolon yok |
| In PO (qty) | VAR | v_mr_lines.ordered_qty (“Ordered”) |  |
| UnitAlias | VAR | mr_lines.unit (units) | Ayrı “takma ad” yok |
| ROS Date | VAR | mr_lines.ros_date |  |
| Cost Code | VAR | mr_lines.cost_code |  |
| Originator | KISMEN | mr.originator | Kalem listesinde kolon yok |
| Classification #1 | KISMEN | mr.cls_* işaretleri (belge başlığı) | Kalem bazında sınıf yok |
| Classification #2 | KISMEN | mr.cls_* işaretleri (belge başlığı) | Aynı |

## A4 New RFQ

Ekran: `/app/rfq` (MR'sız açma), MR detayında “Open RFQ”, sonra `/app/rfq/[id]`.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Title | VAR | rfq.title |  |
| Project | VAR | rfq.project_id (açma formu) | Detayda gösterilmiyor |
| Purchasing Company | YOK | — |  |
| Job Number | KISMEN | rfq.project_id → job_no | RFQ ekranında yalnız açarken proje seçimi olarak |
| Division | KISMEN | mr.division (bağlı MR) | RFQ'da alan yok |
| Commodity Code | KISMEN | rfq.category_code | Kategori kodu; commodity kodu değil |
| Time Zone | YOK | — |  |
| Q&A Closure Date (saatli) | KISMEN | rfq.qa_deadline | Yalnız tarih, saat yok |
| Commercial Bid Closure (saatli) | KISMEN | rfq.due_date | Yalnız tarih, saat yok |
| Originator | KISMEN | rfq.buyer (seçilebilir), rfq.created_by |  |
| Technical Admin | VAR | rfq_members.role = tech_admin |  |
| Contact To | YOK | — | rfq.buyer iç sorumlu; teklifçiye gösterilen kişi alanı yok |
| Contact CC (çoklu) | YOK | — |  |
| Incoterms | KISMEN | rfq_vendors.delivery_terms (teklifçinin yazdığı) | RFQ şartı olarak yok |
| Country | YOK | — |  |
| City | YOK | — |  |
| Delivery Address | YOK | — |  |
| Latest Delivery Date | YOK | — |  |
| Allow Partial Delivery (onay kutusu) | YOK | — |  |
| Instructions To Bidders (uzun metin) | YOK | — | rfq_addenda ve eval_criteria başka amaçlı |
| Payment Terms | KISMEN | rfq_vendors.payment_terms | Teklifçi bazında cevap |
| Pricing Type (Firm & Fixed) | YOK | — |  |
| Price Validity (tarih) | KISMEN | rfq_vendors.validity_date | Teklifçi bazında |
| Currency | KISMEN | rfq_vendors.currency | Teklifçi bazında; RFQ para birimi yok |
| Bonds Guarantees & Warranties | KISMEN | fin_bonds (`/app/cost/bonds`) | Teminat kayıt defteri var; RFQ şartı alanı yok |

## A5 Search RFQ

Ekran: `/app/rfq` (`rfq_r`).

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| RFQ # | VAR | rfq.number |  |
| Company | YOK | — |  |
| Div. | KISMEN | mr.division | Listede yok |
| Job | KISMEN | rfq.project_id | Listede yok |
| Title | VAR | rfq.title |  |
| Status | VAR | rfq.status |  |
| Competitive RFQ | VAR | rfq.rfq_type (“Type”) |  |
| Sealed Bid | YOK | — |  |
| Status Change Date | YOK | — |  |
| Bid Due Date (UTC) | KISMEN | rfq.due_date | Saat ve saat dilimi yok |
| Bid Due Date (Local) | KISMEN | rfq.due_date | Aynı tek tarih |
| Time Zone | YOK | — |  |
| Originator | KISMEN | rfq.created_by, rfq.buyer — buyer yalnız detayda |  |
| Pricing Type | YOK | — |  |
| Delivery Location | YOK | — |  |
| Incoterms | KISMEN | rfq_vendors.delivery_terms — detay |  |
| Country | YOK | — |  |
| City | YOK | — |  |
| Bid Validity | KISMEN | rfq_vendors.validity_date — detay | Teklifçi bazında |

## A6 RFQ Line Item Search

ImeceOS'ta ayrı RFQ kalem arama ekranı YOK; kalemler yalnız `/app/rfq/[id]` “Items” sekmesinde. Bu yüzden en iyi durum KISMEN. Kaynak döküm sağda kesik.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| RFQ # (başlığı boş) | KISMEN | rfq.number (RFQ detayı) |  |
| # | KISMEN | rfq_lines.item_no |  |
| Description | KISMEN | rfq_lines.description |  |
| Material Type | KISMEN | mr_lines.material_type (bağlı MR kalemi) |  |
| Cost Code | KISMEN | mr_lines.cost_code |  |
| Category Code | KISMEN | rfq.category_code | Başlıkta |
| Category Code Name | KISMEN | category_codes.name (detay ana sekme) |  |
| Stock Code | KISMEN | mr_lines.stock_code |  |
| 3rd Party Stock Code | YOK | — |  |
| Brand | YOK | — |  |
| Model | YOK | — |  |
| Quantity | KISMEN | rfq_lines.qty |  |
| UnitAlias | KISMEN | rfq_lines.unit |  |
| Required Date | KISMEN | mr_lines.ros_date | RFQ kaleminde yok |
| Payment Terms | KISMEN | rfq_vendors.payment_terms |  |
| Delivery Location | YOK | — |  |
| Incoterms | KISMEN | rfq_vendors.delivery_terms |  |
| Country | YOK | — |  |
| City | YOK | — |  |
| Drawing Number | KISMEN | mr_lines.drawing_no |  |
| Manufacturer | KISMEN | mr_lines.manufacturer |  |
| System Code | KISMEN | mr_lines.system_code |  |
| Size | KISMEN | mr_lines.size_info |  |
| Supplier Part Number | KISMEN | mr_lines.supplier_part_no |  |

## A7 New PO

Ekran: `/app/orders/new`, sonra `/app/orders/[id]`.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Project | VAR | po.project_id |  |
| Job | VAR | po.job_no — detayda “PO no.” kutusu | Projeden gelir |
| Division | VAR | po.division |  |
| Company | YOK | — |  |
| Commodity Code | VAR | po.commodity |  |
| PO Type | VAR | po.po_type (PO/SO/SC) |  |
| PO Opening Date | KISMEN | po.created_at | Otomatik; elle girilemez |
| Vendor | VAR | po.vendor_id |  |
| Originator | KISMEN | po.originator — detayda gösterilir | Yeni formda seçilemez |
| B.L.I.O. | VAR | po.budget_item |  |
| Currency | VAR | po.currency | Yalnız TRY/USD/EUR |
| Country | YOK | — |  |
| City | KISMEN | po.incoterm_place (adlandırılmış yer) | Teslimat şehri alanı değil |
| Incoterms | VAR | po.incoterm_code |  |
| Delivery Address | KISMEN | po.delivery_place (“Delivery location”) | Tek satır yer bilgisi, adres değil |
| Delivery Date | VAR | po.delivery_date |  |
| Title | VAR | po.title |  |
| Remarks | VAR | po.remarks |  |

## A8 Search PO

Ekran: `/app/orders` (`v_po`).

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| PO # | VAR | po.number |  |
| Vendor | VAR | v_po.vendor_name |  |
| Job # | KISMEN | po.job_no — detay | Listede kolon yok |
| PO Title | VAR | po.title |  |
| Remarks | KISMEN | po.remarks — detay |  |
| Status | VAR | po.status |  |
| Status Change Date | KISMEN | po_approvals.decided_at — detay | Yalnız onay tarihleri |
| B.L.I.O. | KISMEN | po.budget_item — detay |  |
| Opening Date | VAR | po.created_at |  |
| Opened by | KISMEN | po.originator / created_by — detay | Listede yok |
| Is Closed | VAR | po.status = closed (durum sekmesi) |  |

## A9 PO Line Item Search (Excel, 40 kolon)

Ekran: `/app/orders/items` (`v_po_lines`); detay: `/app/orders/[id]`. 33, 34, 38 ve 40. kolonların başlığı boş, sayılmadı.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| 1 PO # | VAR | v_po_lines.po_number |  |
| 2 Status | VAR | po.status (po_status) | PO durumu; kalem durumu yok |
| 3 # | VAR | po_lines.item_no |  |
| 4 Description | VAR | po_lines.description |  |
| 5 Stock Code | KISMEN | po_lines.stock_code — PO detayı | Kalem listesinde yok |
| 6 Notes | KISMEN | po_lines.notes | Ödül ekranında girilir, sonra ekranda gösterilmiyor |
| 7 Qty | VAR | po_lines.qty |  |
| 8 Unit | VAR | po_lines.unit |  |
| 9 Stock Status | YOK | — | Anlamı belirsiz |
| 10 Rec. % | KISMEN | v_po_lines.received_qty (miktar) | Yüzde yalnız PO detayında sipariş toplamı olarak |
| 11 Status Change Date | YOK | — |  |
| 12 Cost Code | VAR | po_lines.cost_code |  |
| 13 Buyer | KISMEN | po_lines.buyer; `/app/requisitions/status` | PO ekranlarında yok |
| 14 Vendor | VAR | v_po_lines.vendor_name |  |
| 15 Bidding Type | KISMEN | po.bidding_type — detay |  |
| 16 ROS Date | VAR | po_lines.ros_date |  |
| 17 MR # | VAR | v_po_lines.mr_number |  |
| 18 MR # (2.) | KISMEN | aynı mr_number | İkinci MR numarasının farkı belirsiz |
| 19 Is Closed | KISMEN | po.status = closed | Kalem bazında kapama yok |
| 20 Tag # | KISMEN | po_lines.tag_no — detay |  |
| 21 Category Code | KISMEN | mr.category_code (bağlı MR) | PO'da saklanmıyor, gösterilmiyor |
| 22 Category Code Name | KISMEN | category_codes.name | Aynı |
| 23 Stock Code (2.) | KISMEN | po_lines.stock_code | İkinci kodun anlamı belirsiz |
| 24 3rd Party Stock Code | YOK | — |  |
| 25 Brand | YOK | — |  |
| 26 Model | YOK | — |  |
| 27 Material Type | KISMEN | po_lines.material_type — detay |  |
| 28 Equipment Brand | YOK | — |  |
| 29 Classification #1 | KISMEN | po.cls_* (başlık, “Classification” sekmesi) |  |
| 30 Classification #2 | KISMEN | po.cls_* (başlık) |  |
| 31 Initial Supply Duration | KISMEN | proc_schedule.lead_weeks (`/app/expediting/calendar`) | Paket bazında, kalem değil |
| 32 Current Supply Duration | YOK | — |  |
| 33 (başlık boş) | — | — |  |
| 34 (başlık boş) | — | — |  |
| 35 Initial ETA | KISMEN | po.delivery_date; milestones.baseline_date | Başlık düzeyi |
| 36 Current ETA | KISMEN | proc_schedule.expected_delivery; milestones.forecast_date | Paket/sipariş düzeyi |
| 37 Confirmed ETA | KISMEN | v_vendor_perf_lines.committed_date (MR kalem durumunda “Promised date”) | Ayrı “teyit edildi” alanı yok |
| 38 (başlık boş) | — | — |  |
| 39 Supp. Part No | KISMEN | po_lines.supplier_part_no | Saklanıyor, PO ekranında gösterilmiyor |
| 40 (başlık boş) | — | — |  |

## A10 PO Awaiting Reserves

ImeceOS'ta stok rezervasyonu (reserve) kavramı yok.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| “Show All PO Awaiting Reserves” kutusu | YOK | — |  |
| Refresh düğmesi | YOK | — |  |
| Resrv.# | YOK | — |  |
| Description | YOK | — |  |
| Buyer | YOK | — |  |
| Vendor | YOK | — |  |
| Quantity | YOK | — |  |
| Received Qty | YOK | — |  |
| With. Qty | YOK | — |  |
| Unit | YOK | — |  |
| Stock Code | YOK | — |  |
| Satır seçimi | YOK | — |  |
| “Attach Selected Reserves to an Existing PO” düğmesi | YOK | — | En yakını: `/app/orders/[id]/award` (MR kalemini PO'ya bağlama) |

## A11 Forward Rate

Forward (vadeli) kur kaydı yok; `/app/cost/fx-exposure` güncel kurla kur riski gösterir.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Stock Code | YOK | — |  |
| PO | YOK | — |  |
| Date | YOK | — |  |
| From Currency | YOK | — |  |
| To Currency | YOK | — |  |
| Rate | YOK | — | exchange_rates yalnız günlük TRY kuru |
| Created By | YOK | — |  |
| Creation Date | YOK | — |  |
| Last Updated By | YOK | — |  |
| Update Date | YOK | — |  |
| Bulk Upload düğmesi | YOK | — |  |
| Add From PO düğmesi | YOK | — |  |
| Satır ekle | YOK | — |  |
| Kaydet | YOK | — |  |
| Geri al | YOK | — |  |
| Sayfalama | YOK | — |  |

## A12 New Blanket Agreement

Ekran: `/app/orders/new` + “Blanket order” kutusu (po.is_blanket); onaya RFQ bağlantısı şart.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Project | VAR | po.project_id |  |
| Registered Projects (çoklu) | YOK | — | Çerçeve anlaşma tek projeye bağlı |
| Vendor | VAR | po.vendor_id |  |
| Title | VAR | po.title |  |
| Description | KISMEN | po.remarks | Remarks ile aynı tek alan |
| Commodity Code | VAR | po.commodity |  |
| Originator | KISMEN | po.originator — detay | Formda seçilemez |
| Incoterms | VAR | po.incoterm_code |  |
| Country | YOK | — |  |
| City | KISMEN | po.incoterm_place |  |
| Delivery Address | KISMEN | po.delivery_place |  |
| BA Start Date | YOK | — |  |
| BA End Date | YOK | — |  |
| Currency | VAR | po.currency |  |
| Payment Terms | KISMEN | po_payment_plan, po.advance_pct, po.retention_pct | Ödeme koşulu metni yerine ödeme planı |
| Remarks | VAR | po.remarks |  |

## A13 Search BA

Ayrı ekran yok; `/app/orders` listesinde “Blanket” kolonu filtrelenir.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Authorized sekmesi | YOK | — |  |
| Not Registered sekmesi | YOK | — |  |
| All sekmesi | YOK | — | Proje kaydına göre ayrım yok |
| “Active BA” anahtarı | KISMEN | Blanket = Yes + status = approved filtresi | Geçerlilik tarihi yok |
| BA # | VAR | po.number |  |
| Rev. | VAR | po.rev |  |
| Project | KISMEN | po.project_id — detay | Listede yok |
| Title | VAR | po.title |  |
| Vendor | VAR | v_po.vendor_name |  |
| Status | VAR | po.status |  |
| Status Change Date | YOK | — |  |
| Originator | KISMEN | po.originator — detay |  |
| BA Start Date | YOK | — |  |
| BA End Date | YOK | — |  |
| Country | YOK | — |  |
| City | YOK | — |  |
| Delivery Location | KISMEN | po.delivery_place — detay |  |
| Is Confidential | YOK | — |  |
| Remarks | KISMEN | po.remarks — detay |  |

## A14 Search BA Line Items

Ayrı ekran yok; `/app/orders/items` çerçeve anlaşma kalemlerini de gösterir ama “yalnız çerçeve anlaşma” filtresi yoktur.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Authorized sekmesi | YOK | — |  |
| Not Registered sekmesi | YOK | — |  |
| All sekmesi | YOK | — |  |
| Project | KISMEN | po.project_id | Kalem listesinde yok |
| BA # | VAR | v_po_lines.po_number |  |
| Item # | VAR | po_lines.item_no |  |
| Description | VAR | po_lines.description |  |
| Vendor | VAR | v_po_lines.vendor_name |  |
| Quantity | VAR | po_lines.qty |  |
| Unit | VAR | po_lines.unit |  |
| Unit Price | VAR | po_lines.unit_price |  |
| Curr. | VAR | po.currency |  |
| BA Start Date | YOK | — |  |
| BA End Date | YOK | — |  |
| Category Code | KISMEN | mr.category_code |  |
| Material Type | KISMEN | po_lines.material_type — detay |  |
| Country | YOK | — |  |
| City | YOK | — |  |
| 3rd Party Stock Code | YOK | — |  |
| Brand | YOK | — |  |
| Model | YOK | — |  |
| Notes | KISMEN | po_lines.notes | Gösterilmiyor |

## A15 BA Registration Requests

Projelerin çerçeve anlaşmaya kayıt istemesi süreci ImeceOS'ta yok.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Incoming Requests seçimi | YOK | — |  |
| Outgoing Requests seçimi | YOK | — |  |
| “Show All Statuses” | YOK | — |  |
| Applicant Project | YOK | — |  |
| BA # | YOK | — |  |
| Title | YOK | — |  |
| Originator | YOK | — |  |
| Applicant User | YOK | — |  |
| Status | YOK | — |  |
| Reason | YOK | — |  |

## A16 AI Assistant

Kodda yapay zekâ asistanı ekranı yok.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Yeni konuşma | YOK | — |  |
| Büyüt | YOK | — |  |
| Kapat | YOK | — |  |
| Dosya ekle | YOK | — |  |
| Soru yazma alanı | YOK | — |  |
| Prosedür / onay limiti / yönetmelik / şartname soru-cevabı | YOK | — |  |

## A17 Misc: CostCode - BLIO

Ekran: `/app/misc/cost`.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Cost Code | VAR | cost_codes.code |  |
| Description | VAR | cost_codes.name |  |
| BLIO 1 | KISMEN | budget_items + budget_cost_codes | Numaralı 3 sütun yok; bir bütçe kalemine çok masraf kodu bağlanır |
| BLIO 2 | KISMEN | aynı |  |
| BLIO 3 | KISMEN | aynı |  |

## A18 Misc: Exchange Rates

Ekran: `/app/misc/rates`; günlük TCMB işi `/api/cron/fx`.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Date | VAR | exchange_rates.rate_date |  |
| Currency | VAR | exchange_rates.currency |  |
| Rate | VAR | exchange_rates.rate_try | Yalnız TRY karşılığı |
| UpdateBy | YOK | — |  |
| Update Date | YOK | — |  |

## A19 Notifications

Ekran: `/app/notifications`.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Bildirim listesi | VAR | notifications tablosu |  |
| Dismiss All | KISMEN | “Mark all as read” (read_at) | Okundu yapar, listeden kaldırmaz |

## Sayılar

| Ekran | VAR | KISMEN | YOK | Toplam |
|---|---|---|---|---|
| Menü başlıkları | 10 | 2 | 1 | 13 |
| Tüm liste ekranlarında ortak özellikler | 2 | 1 | 3 | 6 |
| A1 New MR | 12 | 2 | 1 | 15 |
| A2 Search MR | 9 | 4 | 0 | 13 |
| A3 MR Line Item Search | 12 | 7 | 3 | 22 |
| A4 New RFQ | 3 | 11 | 11 | 25 |
| A5 Search RFQ | 4 | 7 | 8 | 19 |
| A6 RFQ Line Item Search | 0 | 18 | 6 | 24 |
| A7 New PO | 12 | 4 | 2 | 18 |
| A8 Search PO | 6 | 5 | 0 | 11 |
| A9 PO Line Item Search (Excel, 40 kolon) | 10 | 19 | 7 | 36 |
| A10 PO Awaiting Reserves | 0 | 0 | 13 | 13 |
| A11 Forward Rate | 0 | 0 | 16 | 16 |
| A12 New Blanket Agreement | 7 | 5 | 4 | 16 |
| A13 Search BA | 5 | 5 | 9 | 19 |
| A14 Search BA Line Items | 8 | 4 | 10 | 22 |
| A15 BA Registration Requests | 0 | 0 | 10 | 10 |
| A16 AI Assistant | 0 | 0 | 6 | 6 |
| A17 Misc: CostCode - BLIO | 2 | 3 | 0 | 5 |
| A18 Misc: Exchange Rates | 3 | 0 | 2 | 5 |
| A19 Notifications | 1 | 1 | 0 | 2 |
| **Toplam** | **106** | **98** | **112** | **316** |

## Yalnız ürün sahibinin cevaplayabileceği belirsizlikler
1. “Company / Purchasing Company”: ImeceOS'taki kurum mu, yoksa kurum içinde ayrı satınalma yapan tüzel şirket mi?
2. PO kalem dökümündeki iki “Stock Code” kolonu neyi ayırıyor?
3. PO kalem dökümündeki iki “MR #” kolonu neyi ayırıyor (ör. asıl MR ve revizyon / ikinci bağlı MR)?
4. “3rd Party Stock Code” kimin kodu: müşterinin mi, üreticinin mi, başka bir sistemin mi?
5. “Stock Status” hangi değerleri alıyor?
6. “Classification #1 / #2” kalem bazında serbest sınıf listesi mi, yoksa ImeceOS'taki başlık işaretleri (expediting, inspection…) yeterli mi?
7. “Initial / Current Supply Duration” ve “Initial / Current / Confirmed ETA” kalem bazında mı tutulmalı; kim girer, “Confirmed” neye göre olur?
8. “Reserve” nedir (stok ayırma mı, siparişi bekleyen talep mi)? Gerekli mi?
9. “Forward Rate” kullanılıyor mu (vadeli kur sözleşmesi takibi)?
10. Çerçeve anlaşmaya proje kaydı (Registered Projects, kayıt istekleri, Authorized / Not Registered) süreci isteniyor mu?
11. “Sealed Bid” (kapalı zarf) gerekli mi; teklifler kapanışa kadar gizlensin mi?
12. Teklif kapanışında saat ve saat dilimi gerekli mi?
13. “BLIO 1/2/3” üç seviyeli hiyerarşi mi, üç alternatif bütçe kalemi mi?
14. “Is Confidential” çerçeve anlaşmayı kimden gizler?
15. “Pricing Type” için “Firm & Fixed” dışında hangi seçenekler var?
16. AI Assistant isteniyor mu; isteniyorsa hangi belgeler üzerinden cevap verecek?
17. A3 ve A6 dökümleri sağda kesik; kalan kolonlar için yeni ekran görüntüsü ya da Excel çıktısı verilebilir mi?
