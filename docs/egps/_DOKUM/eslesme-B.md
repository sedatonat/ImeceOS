# B. Sevkiyat ve depo — ImeceOS eşleşmesi

**VAR** = tutuluyor ve ilgili ekranda görünüyor/düzenleniyor. **KISMEN** = yalnız veritabanında, başka ekranda ya da anlamı farklı. **YOK** = karşılığı yok.
Kontrol, depo kodundaki tablo tanımları ve ekran dosyaları okunarak yapıldı; çalışan uygulamada tek tek denenmedi.

## B1 New Shipment
ImeceOS ekranı: `/app/shipments` → "New shipment" paneli ve `/app/shipments/[id]`.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Project | VAR | shipments.project_id · /app/shipments (yeni sevkiyat) |  |
| Job #* | VAR | projects.job_no (proje seçicide görünür); shipments.scn = job_no + sıra | "Job #" ayrı bir alan mı, proje numarası mı: bkz. soru 1 |
| Creation Date* | KISMEN | shipments.created_at | Yalnız veritabanında; girilmiyor, gösterilmiyor |
| Description | VAR | shipments.description · yeni panel + detay |  |
| Remarks | KISMEN | shipments.remarks · /app/shipments/[id] "Note" | Yeni sevkiyat formunda kutu yok, yalnız detayda |

## B2 New Voyage
ImeceOS: `/app/shipments/voyages` yeni sefer formu; sevkiyat detayından da açılır.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Project | KISMEN | shipments.project_id (sefere bağlı sevkiyatlar üzerinden) | voyages tablosunda proje yok |
| Common Projects (çoklu) | YOK | — | Sefere birden çok proje atanamıyor |
| Description* | VAR | voyages.description · voyages formu |  |
| Remarks | VAR | voyages.remarks · voyages formu "Note" | Kayıttan sonra gösterilmiyor / düzenlenemiyor |
| Origin Country | VAR | voyages.origin_country | Serbest metin |
| Origin City | VAR | voyages.origin_city | Serbest metin |
| Final Destination Country | VAR | voyages.dest_country | Serbest metin |
| Final Destination City | VAR | voyages.dest_city | Serbest metin |

## B3 Shipment Search
ImeceOS: `/app/shipments` listesi. Arama yalnız SCN ve açıklamada; diğer sütunlara filtre yok.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| SCN | VAR | shipments.scn · /app/shipments |  |
| Voyage Name | VAR | voyages.name · /app/shipments |  |
| Description | VAR | shipments.description |  |
| Vendor | VAR | vendors.name (shipments.vendor_id) |  |
| PO | VAR | po.number (shipments.po_id) |  |
| PORel | KISMEN | po.blanket_id (çekiş siparişi ayrı PO kaydı) | Listede ayrı "release" sütunu yok |

## B4 Voyage Search
ImeceOS: `/app/shipments/voyages` kart listesi. Arama / filtre kutusu yok.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Project | KISMEN | shipments.project_id (dolaylı) | Sefer listesinde proje görünmüyor |
| Voyage Name | VAR | voyages.name | Otomatik VOY-xxxxx |
| Description | VAR | voyages.description |  |
| Origin Country | VAR | voyages.origin_country · kartta |  |
| Origin City | VAR | voyages.origin_city · kartta |  |
| Final Destination Country | VAR | voyages.dest_country · kartta |  |
| Final Destination City | VAR | voyages.dest_city · kartta |  |

## B5 Search Waybill
ImeceOS karşılığı konşimento (consignments). Seferler arası konşimento arama ekranı **yok**; bilgiler yalnız `/app/shipments/voyages/[id]` içinde.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Project | KISMEN | shipments.project_id (dolaylı) | Konşimentoda proje yok |
| Waybill # | KISMEN | consignments.number · sefer detayı | Otomatik (sefer adı-C1); taşıyıcının gerçek irsaliye/konşimento no'su girilemiyor |
| Voyage | KISMEN | consignments.voyage_id → voyages.name | Sefer detayında |
| Means of Trn. | KISMEN | consignments.transport_mode · sefer detayı |  |
| Vhc. | KISMEN | consignments.vehicle_info | Girişte yazılıyor, sonra hiçbir yerde gösterilmiyor |
| Notes | KISMEN | consignments.notes | Yalnız veritabanında; formda kutu yok |
| Ship.Agent | KISMEN | consignments.shipping_agent · sefer detayı |  |
| Shpm. Type | KISMEN | consignments.shipment_type | Girişte seçiliyor, listede gösterilmiyor |
| ETD | KISMEN | consignments.etd · sefer detayı (düzenlenir) |  |
| ATD | KISMEN | consignments.atd · sefer detayı |  |
| ETA Port | KISMEN | consignments.eta_port · sefer detayı |  |
| ATA Port | KISMEN | consignments.ata_port · sefer detayı |  |
| ETA | KISMEN | consignments.eta · sefer detayı |  |
| ATA | KISMEN | consignments.ata · sefer detayı |  |

## B6 Invoice Search (sevkiyat masraf faturaları)
ImeceOS: `/app/shipments/invoices` (tablo logistics_costs).

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| SCN | VAR | shipments.scn · "Linked to" sütunu | Sefer düzeyindeki faturada SCN yerine sefer görünür |
| Voyage Name | VAR | voyages.name · "Linked to" sütunu |  |
| Invoice Type | KISMEN | logistics_costs.level (voyage / shipment) | Anlam farklı: fatura türü (navlun, gümrük…) tutulmuyor |
| Invoice # | VAR | logistics_costs.invoice_no |  |
| Invoice Date | VAR | logistics_costs.invoice_date |  |
| Company | VAR | logistics_costs.company | Serbest metin |
| Issued Company | VAR | logistics_costs.issued_to | Serbest metin |
| Description | VAR | logistics_costs.description |  |
| Amount | VAR | logistics_costs.amount |  |
| Currency | VAR | logistics_costs.currency | Yalnız USD / EUR / TRY |
| Cost Code | VAR | logistics_costs.cost_code | Serbest metin |
| Back Charge | VAR | logistics_costs.is_backcharge · etiket + filtre |  |
| Back Charge (ikinci sütun, adı kesik) | KISMEN | logistics_costs.backcharge_date (tahmin) | Sütun var, formda kutu yok; bkz. soru 2 |
| Created By | KISMEN | denetim kaydı (audit: logistics_cost) | Ekranda yok |
| Creation Date | KISMEN | logistics_costs.created_at | Yalnız veritabanında |

## B7 Depo menüsü
Her menü maddesi ayrı satır.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Search Reserve | VAR | /app/warehouse/envanter |  |
| New Reserve Item | VAR | /app/warehouse/envanter "Item without order" |  |
| Inventory Reorganization | YOK | — | Aynı ambarda raf/lokasyon değiştirme yok |
| Search Receipt | VAR | /app/warehouse/belgeler?tur=receipt |  |
| New Receipt | VAR | /app/warehouse/new?tur=receipt |  |
| Search Receipt Item | KISMEN | /app/reports (Material receipts) | Rapor; arama yok |
| Search UOSD | VAR | /app/warehouse/uosd | Arama/filtre yok |
| Vendor Return: Search | VAR | /app/warehouse/belgeler?tur=vendor_return |  |
| Vendor Return: New | VAR | /app/warehouse/new?tur=vendor_return |  |
| New Debit | VAR | /app/warehouse/new?tur=debit |  |
| Debit Transfer | YOK | — | Zimmet devri yok |
| New Withdrawal | VAR | /app/warehouse/new?tur=withdrawal |  |
| Debit/Withdrawal: Search | VAR | /app/warehouse/belgeler | İki tür ayrı ayrı ya da hepsi |
| Debit/Withdrawal: Search Item | KISMEN | /app/reports (Material issues, Open custody items) |  |
| Search Return | VAR | /app/warehouse/belgeler?tur=return |  |
| New Return | VAR | /app/warehouse/new?tur=return |  |
| Search Return Item | YOK | — | Satır bazında iade listesi yok |
| Warehouse Transfer: Transfer | VAR | /app/warehouse/transfer |  |
| Warehouse Transfer: Search Items | KISMEN | /app/warehouse/belgeler?tur=transfer | Yalnız belge düzeyinde |
| Transfer Between Projects: New | YOK | — |  |
| Transfer Between Projects: Incoming | YOK | — |  |
| Transfer Between Projects: Outgoing | YOK | — |  |
| Liquid Tanks | YOK | — |  |

## B8 New Receipt
ImeceOS: `/app/warehouse/new?tur=receipt`.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Project | VAR | stock_docs.project_id | Sevkiyat seçilirse sevkiyattan gelir |
| SCN | VAR | stock_docs.shipment_id → shipments.scn |  |
| Received By* | VAR | stock_docs.received_by | ImeceOS'ta zorunlu değil, serbest metin |
| Receive Date* | VAR | stock_docs.doc_date | Geçmiş tarihte gerekçe istenir |
| Invoice Number | VAR | stock_docs.invoice_no |  |
| Delivery Note No | VAR | stock_docs.delivery_note_no |  |
| Truck Number | VAR | stock_docs.truck_no |  |
| Notes | VAR | stock_docs.notes |  |

## B9 Receipt Search
ImeceOS: `/app/warehouse/belgeler?tur=receipt`. Arama: belge no, fatura, irsaliye, iş emri.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Receipt # | VAR | stock_docs.number (GR-…) |  |
| SCN | KISMEN | stock_docs.shipment_id → shipments.scn | Belge detayında ve raporda; listede yok |
| Invoice # | VAR | stock_docs.invoice_no · listede |  |
| Delivery Note | VAR | stock_docs.delivery_note_no · listede |  |
| Truck # | KISMEN | stock_docs.truck_no | Yalnız detayda |
| Notes | KISMEN | stock_docs.notes | Yalnız detayda |
| Received By | KISMEN | stock_docs.received_by | Yalnız detayda |
| Receive Date | VAR | stock_docs.doc_date · "Date" |  |

## B10 Receipt Item Search.xlsx
En yakın karşılık: `/app/reports` → "Material receipts (incoming)" (CSV indirilebilir, arama/filtre yok).

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Receipt # | VAR | stock_docs.number · rapor |  |
| Resrv.# | KISMEN | inventory_items.inv_no | Envanterde ve belge satırında; raporda yok |
| PO # | VAR | po.number · rapor |  |
| PO Item # | KISMEN | po_lines.item_no | Envanter detayı ve etikette |
| SCN | VAR | shipments.scn · rapor |  |
| Vendor | KISMEN | stock_docs.vendor_id → vendors.name | Belge detayında |
| Invoice # | VAR | stock_docs.invoice_no · rapor |  |
| Delivery Note | VAR | stock_docs.delivery_note_no · rapor |  |
| Truck # | KISMEN | stock_docs.truck_no | Belge detayında |
| Stock Code | KISMEN | inventory_items.stock_code | Envanter detayında |
| Description | VAR | inventory_items.description · rapor |  |
| Quantity | VAR | stock_moves.qty · rapor |  |
| Unit | VAR | inventory_items.unit · rapor |  |
| Section | KISMEN | stock_moves.section | Belge satırında |
| Warehouse | KISMEN | stock_moves.warehouse_id → warehouses.code | Belge detayında; bu raporda yok |
| Location | KISMEN | stock_moves.location_id → locations.code | Belge satırında |
| Expr.Date | KISMEN | stock_moves.expiry_date | Belge satırında |
| Lot # | YOK | — | Lot numarası hiçbir tabloda yok |
| Notes | KISMEN | stock_moves.notes / stock_docs.notes | Satır notu ekranda gösterilmiyor |
| Received By | KISMEN | stock_docs.received_by | Belge detayında |
| Receive Date | VAR | stock_docs.doc_date · rapor |  |
| Vendor Ret. Qty. | KISMEN | inventory_summary.vendor_returned | "Material flow" raporunda kalem toplamı; kabul satırı bazında değil |
| UpdateBy | KISMEN | denetim kaydı (audit) | Ekranda yok |

## B11 UOSD Search
ImeceOS: `/app/warehouse/uosd`. Arama/filtre yok.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| (ilk sütun, adsız) | YOK | — | Ne olduğu belli değil; bkz. soru 3 |
| UOSD | VAR | uosd.number |  |
| Receipt # | VAR | uosd.receipt_id → stock_docs.number |  |
| Status | VAR | uosd.status (open / closed) |  |
| Notes | KISMEN | uosd.notes | Açarken yazılıyor; listede ve detayda gösterilmiyor |
| Opened by | VAR | uosd.opened_by |  |
| Opened Date | VAR | uosd.opening_date |  |

## B12 New Reserve Item
ImeceOS: `/app/warehouse/envanter` sağdaki "Item without order" formu; ek alanlar `/app/warehouse/envanter/[id]` detayında.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Create multiple reserves with excel (toplu yükleme) | YOK | — | Envantere toplu yükleme yok |
| Project | VAR | inventory_items.project_id |  |
| Description | VAR | inventory_items.description |  |
| Notes | VAR | inventory_items.notes |  |
| Quantity | VAR | inventory_items.qty | Kabulden sonra kilitli |
| Birim | VAR | inventory_items.unit | Serbest metin |
| Unit Price | VAR | inventory_items.unit_price | Girişten sonra ekranda gösterilmiyor |
| Döviz | VAR | inventory_items.currency | Aynı |
| Buyer | KISMEN | po_lines.buyer | Yalnız siparişe bağlı kalemde, envanterde görünmez |
| Vendor | KISMEN | inventory_items.vendor_id → vendors | Elle seçilemiyor; yalnız PO satırına bağlayınca |
| Stock Code | KISMEN | inventory_items.stock_code | Yalnız detay ekranında |
| Category Code | KISMEN | category_codes ← material_groups ← stock_codes | Yalnız ana veride |
| Material Type | KISMEN | po_lines.material_type | Envanterde yok |
| Equipment Brand | YOK | — |  |
| Groups (+liste) | KISMEN | stock_codes.group_code → material_groups | Envanterde yok |
| Tag | KISMEN | inventory_items.tag_no | Yalnız detayda |
| Manufacturer | KISMEN | inventory_items.manufacturer | PO'dan kopyalanır; envanterde gösterilmiyor |
| Drawing # | KISMEN | inventory_items.drawing_no | Aynı |
| Supp. Part No | KISMEN | inventory_items.supplier_part_no | Aynı |
| Info 1 | KISMEN | inventory_items.info1 | Yalnız detayda |
| Info 2 | KISMEN | inventory_items.info2 | Kutusu yok; detayda "Kaydet" bu alanı boşaltıyor |
| Info 3 | KISMEN | inventory_items.info3 | Yalnız veritabanında |
| Info 4 | KISMEN | inventory_items.info4 | Yalnız veritabanında |

## B13 Search Reserve.xlsx
ImeceOS: `/app/warehouse/envanter` listesi (arama yalnız açıklamada, "stokta olanlar" filtresi).

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| # | VAR | inventory_items.inv_no |  |
| PO # | VAR | po.number · "Order" sütunu |  |
| PO Status | KISMEN | po.status | Sipariş ekranında |
| PO Line Item # | KISMEN | po_lines.item_no | Envanter detayında |
| Description | VAR | inventory_items.description |  |
| Cost Code | KISMEN | po_lines.cost_code | Sipariş ekranında |
| Vendor | KISMEN | inventory_items.vendor_id → vendors | Envanter detayında |
| Quantity | VAR | inventory_items.qty |  |
| Received Qty. | VAR | inventory_summary.received · "Flow" sütunu |  |
| With. Qty. | VAR | inventory_summary.withdrawn · "Flow" sütunu |  |
| Unit | VAR | inventory_items.unit |  |
| Tag | KISMEN | inventory_items.tag_no | Detayda |
| Stock Code | KISMEN | inventory_items.stock_code | Detayda |
| 3rd Party Stock Code | YOK | — | item_code "Material code" farklı olabilir; bkz. soru 4 |
| Category Code | KISMEN | category_codes (stok kodu üzerinden) | Ana veride |
| Material Type | KISMEN | po_lines.material_type |  |
| Classification #1 | YOK | — | bkz. soru 5 |
| Classification #2 | YOK | — |  |
| Groups | KISMEN | stock_codes.group_code → material_groups | Ana veride |
| Manf. | KISMEN | inventory_items.manufacturer | Gösterilmiyor |
| Drawing Number | KISMEN | inventory_items.drawing_no | Gösterilmiyor |
| Supplier | KISMEN | vendors.name / shipments.sub_supplier | Vendor'dan farkı: bkz. soru 6 |
| Opt. 1 | KISMEN | inventory_items.info1 | Detayda |
| Opt. 2 | KISMEN | inventory_items.info2 | Kutusu yok |
| Opt. 3 | KISMEN | inventory_items.info3 | Yalnız veritabanında |
| Opt. 4 | KISMEN | inventory_items.info4 | Yalnız veritabanında |

## B14 Inventory Reorganization
ImeceOS'ta bu ekran **yok**. "Transfer" yalnız ambarlar arası; aynı ambarda raf değiştirilemiyor. "Split" kalemi böler, yerini değiştirmez.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Seçim kutusu | YOK | — |  |
| Documents | KISMEN | attachments · envanter detayı "Attachments" |  |
| Resrv# | KISMEN | inventory_items.inv_no · envanter |  |
| Stock Code | KISMEN | inventory_items.stock_code · envanter detayı |  |
| Description | KISMEN | inventory_items.description · envanter |  |
| Lot # | YOK | — |  |
| Expr. Date | KISMEN | stock_moves.expiry_date · belge satırı |  |
| Warehouse | KISMEN | stock_balance.warehouse_id · envanter detayı hareketleri, "Stock status" raporu |  |
| Location | KISMEN | stock_balance.location_id · aynı yerler |  |
| InStock Qty | KISMEN | inventory_summary.in_stock · envanter |  |
| Curr. Debit Qty | KISMEN | inventory_summary.debited · envanter | Toplam zimmet; iade düşülmüyor |
| UoM | KISMEN | inventory_items.unit · envanter |  |
| Attachment Count | YOK | — | Kalem başına ek sayısı gösterilmiyor |
| UpdateBy | YOK | — |  |

## B15 New Withdrawal
ImeceOS: `/app/warehouse/new?tur=withdrawal`.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Project | VAR | stock_docs.project_id |  |
| No* (otomatik WDM-…) | VAR | stock_docs.number (WD-00001) | Biçim farklı |
| Date* | VAR | stock_docs.doc_date |  |
| Is Liquid Operation? | YOK | — |  |
| Requested By* | VAR | stock_docs.requested_by | Zorunlu değil, serbest metin |
| Issued By* | VAR | stock_docs.issued_by | Aynı |
| Work Order No | VAR | stock_docs.work_order | Serbest metin |
| Equipment Code | KISMEN | stock_docs.equipment_code | Kutu yalnız zimmet formunda |
| ECEM WO Code (dış sistem iş emri, liste) | YOK | — | bkz. soru 7 |

## B16 New Debit (zimmet)
ImeceOS: `/app/warehouse/new?tur=debit`.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Project | VAR | stock_docs.project_id |  |
| No* (DBT-…) | VAR | stock_docs.number (DB-00001) |  |
| Date* | VAR | stock_docs.doc_date |  |
| Requested By* | VAR | stock_docs.requested_by · "Custodian" |  |
| Issued By* | VAR | stock_docs.issued_by · "Custody given by" |  |
| Work Order No | VAR | stock_docs.work_order |  |
| Equipment Code | VAR | stock_docs.equipment_code | Serbest metin, makine listesine bağlı değil |
| ECEM WO Code | YOK | — |  |

## B17 Debit Transfer (zimmet devri)
Ekran **yok**. Bugün ancak iade + yeni zimmetle yapılabilir.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Project | YOK | — |  |
| From User* | KISMEN | stock_docs.requested_by (zimmetli kişi) | "Open custody items" raporunda |
| Issued By* | YOK | — |  |
| Transfer Date* | YOK | — |  |
| To User* | YOK | — |  |
| Notes | YOK | — |  |
| Next (2. adım; görüntüsü yok) | YOK | — |  |

## B18 Withdrawal Search
ImeceOS: `/app/warehouse/belgeler` (tür: withdrawal ya da debit).

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Withdrawal # | VAR | stock_docs.number |  |
| Type | VAR | stock_docs.doc_type |  |
| Date | VAR | stock_docs.doc_date |  |
| Is Liquid Operation | YOK | — |  |
| Requested By | KISMEN | stock_docs.requested_by | Detayda ve raporda |
| Issued By | KISMEN | stock_docs.issued_by | Detayda |
| Work Order# | VAR | stock_docs.work_order · listede + arama |  |
| Equipment Code | KISMEN | stock_docs.equipment_code | Detayda |
| Ecem WO Code | YOK | — |  |
| UpdateBy | KISMEN | denetim kaydı (audit) | Ekranda yok |
| Update Date | KISMEN | denetim kaydı zaman damgası | stock_docs'ta güncelleme tarihi yok |

## B19 Withdrawal_Debit Item Search.xlsx
En yakın: `/app/reports` → "Material issues" (yalnız çıkış) ve "Open custody items" (yalnız açık zimmet). Birleşik satır listesi yok.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Resrv.# | VAR | inventory_items.inv_no · "Material issues" |  |
| Wth/Dbt # | VAR | stock_docs.number · rapor |  |
| Wth/Dbt Type | KISMEN | stock_docs.doc_type | İki ayrı rapor; tür sütunu yok |
| Wth/Dbt Date | VAR | stock_docs.doc_date · rapor |  |
| Is Liquid Operation? | YOK | — |  |
| Ecem WO Code | YOK | — |  |
| PO # | KISMEN | po.number | Envanterde |
| PO Item # | KISMEN | po_lines.item_no | Envanter detayında |
| Stock Code | KISMEN | inventory_items.stock_code | Envanter detayında |
| Description | VAR | inventory_items.description · rapor |  |
| Quantity | VAR | stock_moves.qty · rapor |  |
| Unit | VAR | inventory_items.unit · rapor |  |
| External Ref. | YOK | — |  |
| Serial# | KISMEN | stock_moves.serial_no | Belge satırında |
| Section | KISMEN | stock_moves.section | Belge satırında |
| Warehouse | VAR | warehouses.code · "Material issues" | Zimmet raporunda yok |
| Location | KISMEN | locations.code | Belge satırında |
| Expr.Date | KISMEN | stock_moves.expiry_date | Belge satırında |
| Lot # | YOK | — |  |
| Classification #1 | YOK | — |  |
| Classification #2 | YOK | — |  |
| Notes | KISMEN | stock_moves.notes | Gösterilmiyor |
| Requested By | VAR | stock_docs.requested_by · rapor |  |
| Issued By | KISMEN | stock_docs.issued_by | Belge detayında |

## B20 Liquid Tanks Report
Sıvı tankı takibi **yok** (makine modülündeki yakıt tüketimi tank stoku değildir).

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Tank başına gösterge | YOK | — |  |
| Tank adı (bağlantılı) | YOK | — |  |
| Min seviye | YOK | — | min_stock sıvı tankı kavramı taşımıyor |
| Mevcut miktar | YOK | — |  |
| Kapasite | YOK | — |  |
| Kırmızı / yeşil bölge | YOK | — |  |
| Tank menüsü | YOK | — |  |
| Tanklar (dizel 1, dizel 2, benzin) | YOK | — |  |

## B21 New Transfer (projeler arası)
Ekran **yok**. Ambar transferi proje değiştirmez.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| From Project | YOK | — |  |
| To Project | YOK | — |  |
| Withdrawal No* | YOK | — |  |
| Date* | YOK | — |  |
| Requested By* | YOK | — |  |
| Issued By* | YOK | — |  |

## B22 Incoming Transfer
Ekran **yok**.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| ID | YOK | — |  |
| From Project | YOK | — |  |
| From Project Name | YOK | — |  |
| Requested By | YOK | — |  |
| Issued By | YOK | — |  |
| Items Count | YOK | — |  |
| Status | YOK | — |  |
| Status Change Date | YOK | — |  |
| UpdateBy | YOK | — |  |
| Update Date | YOK | — |  |

## B23 Outgoing Transfer
Ekran **yok**.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| ID | YOK | — |  |
| Date | YOK | — |  |
| To Project | YOK | — |  |
| To Project Name | YOK | — |  |
| Requested By | YOK | — |  |
| Issued By | YOK | — |  |
| Items Count | YOK | — |  |
| Status | YOK | — |  |
| Status Change Date | YOK | — |  |
| Withdrawal # | YOK | — |  |
| UpdateBy | YOK | — |  |
| Update Date | YOK | — |  |

## B24 New Vendor Return
ImeceOS: `/app/warehouse/new?tur=vendor_return`.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Project | VAR | stock_docs.project_id |  |
| Returned By* | VAR | stock_docs.returned_by | Zorunlu değil |
| Receive Date* | VAR | stock_docs.doc_date |  |
| Invoice Number | VAR | stock_docs.invoice_no |  |
| Truck Number | VAR | stock_docs.truck_no |  |
| Delivery Note No | VAR | stock_docs.delivery_note_no |  |
| Vendor | VAR | stock_docs.vendor_id |  |
| Notes | VAR | stock_docs.notes |  |

## B25 Search Vendor Returns
ImeceOS: `/app/warehouse/belgeler?tur=vendor_return`.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Project | KISMEN | stock_docs.project_id | Yalnız detayda |
| Vendor Return # | VAR | stock_docs.number (VR-…) |  |
| Invoice # | VAR | stock_docs.invoice_no |  |
| Truck # | KISMEN | stock_docs.truck_no | Detayda |
| Delivery Note | VAR | stock_docs.delivery_note_no |  |
| Notes | KISMEN | stock_docs.notes | Detayda |
| Vendor Name | KISMEN | vendors.name | Detayda ve "Returns to vendors" raporunda |
| Returned By | KISMEN | stock_docs.returned_by | Detayda ve raporda |
| Return Date | VAR | stock_docs.doc_date |  |

## B26 New Return (sahadan depoya iade)
ImeceOS: `/app/warehouse/new?tur=return`.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Project | VAR | stock_docs.project_id |  |
| Return No* (RTN-…) | VAR | stock_docs.number (RT-00001) |  |
| Return Date* | VAR | stock_docs.doc_date |  |
| Returned By* | VAR | stock_docs.returned_by |  |
| Received By* | KISMEN | stock_docs.received_by | Sütun var, iade formunda kutu yok |
| Notes | VAR | stock_docs.notes |  |

## B27 Search Return
ImeceOS: `/app/warehouse/belgeler?tur=return`.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Return # | VAR | stock_docs.number |  |
| Date | VAR | stock_docs.doc_date |  |
| Returned By | KISMEN | stock_docs.returned_by | Detayda |
| Received By | KISMEN | stock_docs.received_by | Hiç doldurulmuyor |
| Notes | KISMEN | stock_docs.notes | Detayda |
| UpdateBy | KISMEN | denetim kaydı (audit) | Ekranda yok |
| Update Date | KISMEN | denetim kaydı zaman damgası |  |

## B28 Search Return Item.xlsx
Satır bazında iade listesi **yok**; bilgiler belge detayı ve envanter hareketlerinde.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Return # | KISMEN | stock_docs.number · belge listesi |  |
| Withdrw./Debit No. | KISMEN | stock_moves.ref_move_id → çıkış belgesi | Kaydediliyor; kayıtlı satırda gösterilmiyor |
| Resrv.# | KISMEN | inventory_items.inv_no · belge satırı |  |
| Return Date | KISMEN | stock_docs.doc_date · belge listesi |  |
| Stock Code | KISMEN | inventory_items.stock_code · envanter detayı |  |
| Description | KISMEN | inventory_items.description · belge satırı |  |
| Quantity | KISMEN | stock_moves.qty · belge satırı |  |
| Unit | KISMEN | inventory_items.unit · belge satırı |  |
| Location | KISMEN | stock_moves.location_id · belge satırı |  |
| Expr.Date | KISMEN | stock_moves.expiry_date · belge satırı |  |
| Creation Date | KISMEN | stock_moves.created_at |  |
| Update Date | YOK | — | Satırda güncelleme tarihi yok |
| UpdateBy | YOK | — |  |
| Lot # | YOK | — |  |
| Section | KISMEN | stock_moves.section · belge satırı |  |
| Serial# | KISMEN | stock_moves.serial_no · belge satırı |  |
| Classification #1 | YOK | — |  |
| Classification #2 | YOK | — |  |
| Notes | KISMEN | stock_moves.notes | Gösterilmiyor |
| Returned By | KISMEN | stock_docs.returned_by · belge detayı |  |
| Received By | KISMEN | stock_docs.received_by | Yalnız veritabanında |

## B29 Warehouse Transfer (2 adımlı)
ImeceOS: `/app/warehouse/transfer` (4 adımlı sihirbaz; onaysız, doğrudan "approved").

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Project | KISMEN | stock_docs.project_id | Sihirbaz proje sormuyor ve yazmıyor |
| Is a Mass Process?* | YOK | — | bkz. soru 8 |
| Transfered By* | VAR | stock_docs.transferred_by |  |
| Transfer Date* | KISMEN | stock_docs.doc_date | Otomatik bugün; seçilemiyor |
| To Warehouse* | VAR | stock_docs.to_warehouse_id |  |
| Notes | VAR | stock_docs.notes |  |

## B30 Warehouse Transfer Search (ekran)
ImeceOS: `/app/warehouse/belgeler?tur=transfer` (yalnız belge düzeyi; malzeme satırı araması yok). Belge detayı yalnız çıkış satırlarını gösterir.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Trans.# | VAR | stock_docs.number (TR-…) |  |
| Transfered By | KISMEN | stock_docs.transferred_by | Detayda |
| Trans.Date | VAR | stock_docs.doc_date |  |
| Notes | KISMEN | stock_docs.notes | Detayda |
| From Warehouse | VAR | stock_docs.warehouse_id · "A → B" sütunu |  |
| From Location | KISMEN | stock_moves.location_id (çıkış satırı) | Belge detayında |
| From Expr.Date | KISMEN | stock_moves.expiry_date | Sihirbaz bu değeri taşımıyor |
| From Lot # | YOK | — |  |
| To Warehouse | VAR | stock_docs.to_warehouse_id · "A → B" |  |
| To Location | KISMEN | stock_moves.location_id (giriş satırı) | Yalnız envanter hareketlerinde |
| To Expr.Date | KISMEN | stock_moves.expiry_date | Sihirbazda boş kalıyor |
| To Lot # | YOK | — |  |
| Description | KISMEN | inventory_items.description · belge satırı |  |
| Quantity | KISMEN | stock_moves.qty · belge satırı |  |
| UoM | KISMEN | inventory_items.unit · belge satırı |  |
| Item Notes | KISMEN | stock_moves.notes | Kaydediliyor, gösterilmiyor |
| Stock Code | KISMEN | inventory_items.stock_code | Envanter detayında |

## Reports/Warehouse Reports/Search Warehouse Transfer Items.xlsx
ImeceOS'ta transfer satırı raporu **yok**.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Trans.# | KISMEN | stock_docs.number · belge listesi |  |
| Transfered By | KISMEN | stock_docs.transferred_by · belge detayı |  |
| Trans.Date | KISMEN | stock_docs.doc_date · belge listesi |  |
| Notes | KISMEN | stock_docs.notes · belge detayı |  |
| Project (kaynak) | KISMEN | stock_docs.project_id / inventory_items.project_id | Transferde doldurulmuyor |
| From Warehouse | KISMEN | stock_docs.warehouse_id · belge listesi |  |
| From Location | KISMEN | stock_moves.location_id · belge satırı |  |
| From Expr.Date | KISMEN | stock_moves.expiry_date |  |
| From Lot # | YOK | — |  |
| Project (hedef) | YOK | — | Transferde hedef proje kavramı yok |
| To Warehouse | KISMEN | stock_docs.to_warehouse_id · belge listesi |  |
| To Location | KISMEN | stock_moves.location_id · envanter hareketleri |  |
| To Expr.Date | KISMEN | stock_moves.expiry_date |  |
| To Lot # | YOK | — |  |
| Description | KISMEN | inventory_items.description · belge satırı |  |
| Quantity | KISMEN | stock_moves.qty · belge satırı |  |
| In Stock | KISMEN | inventory_summary.in_stock · envanter |  |
| In Debit Qty. | KISMEN | inventory_summary.debited · envanter |  |
| UoM | KISMEN | inventory_items.unit |  |
| Item Notes | KISMEN | stock_moves.notes | Gösterilmiyor |
| Stock Code | KISMEN | inventory_items.stock_code · envanter detayı |  |

## Sayılar

| Ekran / dosya | VAR | KISMEN | YOK | Toplam |
|---|---|---|---|---|
| B1 New Shipment | 3 | 2 | 0 | 5 |
| B2 New Voyage | 6 | 1 | 1 | 8 |
| B3 Shipment Search | 5 | 1 | 0 | 6 |
| B4 Voyage Search | 6 | 1 | 0 | 7 |
| B5 Search Waybill | 0 | 14 | 0 | 14 |
| B6 Invoice Search (sevkiyat masraf faturaları) | 11 | 4 | 0 | 15 |
| B7 Depo menüsü | 13 | 3 | 7 | 23 |
| B8 New Receipt | 8 | 0 | 0 | 8 |
| B9 Receipt Search | 4 | 4 | 0 | 8 |
| B10 Receipt Item Search.xlsx | 9 | 13 | 1 | 23 |
| B11 UOSD Search | 5 | 1 | 1 | 7 |
| B12 New Reserve Item | 7 | 14 | 2 | 23 |
| B13 Search Reserve.xlsx | 7 | 16 | 3 | 26 |
| B14 Inventory Reorganization | 0 | 10 | 4 | 14 |
| B15 New Withdrawal | 6 | 1 | 2 | 9 |
| B16 New Debit (zimmet) | 7 | 0 | 1 | 8 |
| B17 Debit Transfer (zimmet devri) | 0 | 1 | 6 | 7 |
| B18 Withdrawal Search | 4 | 5 | 2 | 11 |
| B19 Withdrawal_Debit Item Search.xlsx | 8 | 10 | 6 | 24 |
| B20 Liquid Tanks Report | 0 | 0 | 8 | 8 |
| B21 New Transfer (projeler arası) | 0 | 0 | 6 | 6 |
| B22 Incoming Transfer | 0 | 0 | 10 | 10 |
| B23 Outgoing Transfer | 0 | 0 | 12 | 12 |
| B24 New Vendor Return | 8 | 0 | 0 | 8 |
| B25 Search Vendor Returns | 4 | 5 | 0 | 9 |
| B26 New Return (sahadan depoya iade) | 5 | 1 | 0 | 6 |
| B27 Search Return | 2 | 5 | 0 | 7 |
| B28 Search Return Item.xlsx | 0 | 16 | 5 | 21 |
| B29 Warehouse Transfer (2 adımlı) | 3 | 2 | 1 | 6 |
| B30 Warehouse Transfer Search (ekran) | 4 | 11 | 2 | 17 |
| Reports/Warehouse Reports/Search Warehouse Transfer Items.xlsx | 0 | 18 | 3 | 21 |
| **TOPLAM** | **135** | **159** | **83** | **377** |

## Belirsizlikler

Yalnız ürün sahibinin cevaplayabileceği sorular:

1. "Job #" proje numarasıyla aynı mı, yoksa sevkiyata ayrıca girilen bir iş numarası mı?
2. Sevkiyat faturasındaki ikinci, adı kesik "Back Charge…" sütunu nedir (tarih, tutar, firma)?
3. UOSD listesindeki adsız ilk sütun nedir (seçim, ek dosya, bağlantı simgesi)?
4. "3rd Party Stock Code" müşterinin / dış sistemin kodu mu? ImeceOS'taki "Material code" bunun yerine geçer mi?
5. "Classification #1 / #2" neyi sınıflıyor, değer listesi nereden geliyor?
6. "Supplier" ile "Vendor" farkı ne (üretici, alt tedarikçi)?
7. ECEM iş emri kodu başka bir sistemden mi geliyor? Entegrasyon mu gerekli, serbest alan yeter mi?
8. Transferde "Is a Mass Process?" neyi değiştiriyor (toplu seçim, tek onay)?
9. "Is Liquid Operation?" yalnız akaryakıt mı; tank stoku ve Liquid Tanks ekranı ImeceOS'a alınacak mı?
10. Projeler arası transfer alınacak mı; alınacaksa karşı proje onayı ve maliyet aktarımı gerekli mi?
11. Lot numarası takibi gerekli mi (yalnız son kullanma tarihi yeter mi)?

## Eşleşme sırasında görülen iki kusur

- Envanter detayında "Kaydet", ekranda kutusu olmayan `info2` alanını boşaltıyor (`src/app/app/warehouse/actions.ts`, updateInventory).
- Transfer sihirbazı satırın son kullanma tarihi, seri ve bölüm bilgisini hedef ambara taşımıyor (completeTransfer → transfer_line).
