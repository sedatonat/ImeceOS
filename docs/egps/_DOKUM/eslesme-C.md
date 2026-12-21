# C · Raporlar ve yönetim — ImeceOS eşleşmesi

Kaynak: `C-rapor-yonetim.md`, `excel-basliklari.txt` (yalnız `Reports/` dosyaları; diğer klasörlerdeki arama dışa aktarımları A/B kapsamı). Kontrol: `supabase/migrations` ve ekran/rapor kodu (salt okuma, uygulama çalıştırılmadı).

**Ölçüt.** VAR: veri tutuluyor/hesaplanıyor **ve** karşılık gösterilen ImeceOS raporu/listesi/ekranı o bilgiyi gösteriyor. KISMEN: veri var ama o rapor ya da sütun yok (başka bir belge ekranında görünebilir). YOK: veri hiç tutulmuyor. “Demo” lojistik haritası tabloları (`lg_*` sevk demosu) sayılmadı. `kod` adları `/app/reports` içindeki rapor anahtarlarıdır.

## Sayılar

| Bölüm | VAR | KISMEN | YOK | Toplam |
|---|---|---|---|---|
| Rapor, ekran, özellik ve lookup satırları (1, 4, 5) | 75 | 121 | 117 | 313 |
| Sütun satırları (2, 3 ve 1’deki sütun tabloları) | 282 | 739 | 132 | 1153 |

## 1. Menülerdeki raporlar

Her rapor tek satır. “Rapor” = `/app/reports` (CSV indirilir); liste ekranları da CSV indirir.

### C1 · Cost

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Cost By Cost Code – All POs | VAR | Rapor “By cost code · all POs” (maliyet-kod-all) | Proje sütunu ve proje seçici yok |
| Cost By Cost Code – Approved POs | VAR | maliyet-kod-approved | aynı |
| Cost By Cost Code – Not Approved POs | VAR | maliyet-kod-open | aynı |

### C2 · MR

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| MR Approvals | VAR | mr-onaylar | onaylayan kişi ve vekalet sütunu yok |
| MR Flow Chart | KISMEN | /app/requisitions/status (MR satır durumu, CSV) | taşıma şekli, ETD/ATD, kapanış tarihleri yok |
| MR Item Inquiry | KISMEN | /app/requisitions/status, /app/requisitions/items | resmî birim yok |
| MR Originators Line Item | KISMEN | /app/requisitions/items (MR satır listesi) | talep eden sütunu yok |
| MR Without PO | VAR | mr-posuz, mr-bakiye | sütunlar dar |
| Pending MR | VAR | mr-bekleyen | “kimde bekliyor / kaç gündür” yok |
| MRs Without Approved RFQ | KISMEN | MR durum ekranı (RFQ durumu) | ayrı rapor yok |

### C3 · BA (anlamı belirsiz; çerçeve sipariş varsayıldı)

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| BA With MR | KISMEN | po.is_blanket + MR bağı | rapor yok |
| BA Without MR | KISMEN | po.is_blanket | rapor yok |

### C4 · RFQ

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Completed and ongoing RFQ (rapor tasarımcısı) | KISMEN | /app/rfq listesi (süzgeç, CSV), rfq-teklifci | tasarımcı yok |
| RFQ Tracking | KISMEN | /app/rfq, rfq-teklifci | oran sütunları yok |
| Competitive RFQ Bid Analysis | KISMEN | RFQ ekranında teklif karşılaştırma; rfq-tepki raporu | kalem bazlı başlangıç/son fiyat dökümü indirilemiyor |
| E-Auction Responsible Assignment | KISMEN | rfq sorumlusu (buyer, rfq_members), tip e-ihale | görüntü yok; e-ihale modülü yok |
| Vendor Suggest | KISMEN | RFQ ekranında kategoriye göre tedarikçi önerisi; /app/vendors süzgeci | parametreli rapor yok |

### C4 · Rapor tasarımcısı özellikleri

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Hazır şablonlar | YOK | — | kayıtlı rapor şablonu yok |
| Template Label | YOK | — |  |
| Created By | YOK | — |  |
| UpdateBy | YOK | — |  |
| Allow Editing | YOK | — |  |
| Is Default | YOK | — |  |
| Alan arama | YOK | — | kolon seçme yok |
| Complex Filter Screen | VAR | liste ekranlarında gelişmiş süzgeç (VE/VEYA) | yalnız listelerde, raporlar sayfasında yok |
| Grouping | YOK | — | kullanıcı gruplaması yok |
| Report Preview | VAR | /app/reports ekranda tablo |  |
| Save Template | YOK | — |  |
| Create Report | YOK | — | kullanıcı rapor üretemiyor |

### C4 · Bid Analysis sütunları
Ekranda görünür; indirilemez.

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| RFQ NO | VAR | rfq.number · RFQ ekranı |  |
| Item # | VAR | rfq_lines.item_no · RFQ ekranı |  |
| Description | VAR | satır/kayıt açıklaması (description) · RFQ ekranı |  |
| Vendor Name | VAR | vendors.name (po.vendor_id) · RFQ ekranı |  |
| Qty | VAR | rfq_lines.qty · RFQ ekranı |  |
| Unit | VAR | birim (unit) · RFQ ekranı |  |
| Currency | VAR | po.currency · RFQ ekranı |  |
| Start Price | KISMEN | rfq_quotes (1. tur) | tur bilgisi tutuluyor; yan yana başlangıç/son sütunu yok |
| End Price | VAR | rfq_quotes (son tur unit_price) · RFQ ekranı |  |

### C4 · Vendor Suggest – kolonlar

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Category Code | VAR | rfq/mr.category_code · /app/vendors |  |
| Category Description | KISMEN | category_codes.name | veri var, bu karşılık raporda/listede sütun yok |
| Vendor Name | VAR | vendors.name (po.vendor_id) · /app/vendors |  |
| Vendor ID | KISMEN | vendors.id | okunur tedarikçi numarası yok |
| Country | KISMEN | vendors.country | veri var, bu karşılık raporda/listede sütun yok |
| City | KISMEN | vendors.city | veri var, bu karşılık raporda/listede sütun yok |
| Avg Rating | VAR | vendor_ratings ortalaması · /app/vendors |  |

### C4 · Vendor Suggest – parametre ve araçlar

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Category Code (parametre) | VAR | /app/vendors kategori süzgeci |  |
| Category Code Name (parametre) | KISMEN | category_codes.name | ada göre süzme yok |
| City Name | KISMEN | vendors.city | şehir süzgeci yok |
| Vendor Name | VAR | /app/vendors arama |  |
| Country Code | KISMEN | vendors.country | ülke süzgeci yok |
| Sayfa gezinme | VAR | liste sayfalama |  |
| Kaydet | KISMEN | CSV (raporlarda) | tedarikçi öneri listesi indirilemiyor |
| Yazdır | KISMEN | tarayıcıdan | özel çıktı yok |
| Bul | VAR | arama kutusu |  |

### C5 · PO

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Pending MRs/POs With Total | KISMEN | po-bekleyen, mr-bekleyen | tek birleşik rapor yok |
| PO Approval Pending | KISMEN | po-bekleyen | kimde/kaç gün yok |
| PO Approval | VAR | po-onaylar | onaylayan kişi sütunu yok |
| PO Line Item Payments | KISMEN | po-odeme (ödeme planı) | kalem bazlı ödeme tutulmuyor |
| PO Line Items Priced | VAR | /app/orders/items (CSV) | KDV, fatura, kategori sütunları yok |
| PO Line Items With Receipt Total | KISMEN | po-kisa, /app/orders/items | kabul bazında satır yok |
| PO Payments | KISMEN | po-odeme; fin_payments (muhasebe) | gerçekleşen ödeme raporu yok |
| PO Short | VAR | po-kisa (miktar), po-ozet | tutar/%/proje para birimi yok |
| PO S/C | VAR | po-sc | yalnız adet ve toplam; satır listesi yok |
| PO Reserve Item Priced | KISMEN | malzeme-akis, envanter | fiyatlı değil |
| PO Vendor Commitment | KISMEN | po-tedarikci, po-ozet | kabul toplamı yok |
| PO Vendor Commitment Total | VAR | po-tedarikci |  |
| PO Data for Buyout | KISMEN | po-ozet | adres ve maliyet kodu kırılımı yok |
| PO Log | KISMEN | sevk-durum, po-ozet | sevk oranı yok |
| PO Total Commitment Summary | KISMEN | po-sc, wps-taahhut | bölüm × kalıcılık kırılımı yok |
| PO Line Item Buyout | KISMEN | /app/orders/items | kur/USD yok |
| PO Spool Tracking | KISMEN | sevkiyat paketleri (ekran) | spool raporu yok |
| PO without Receipt | VAR | teslim-alinmamis |  |
| PO Item Warehouse Status With UOSD | KISMEN | malzeme-akis + UOS&D ekranı | tek raporda birleşmiyor |
| PO Main | VAR | po-ozet, /app/orders |  |
| PO Line Item Approved Last 5 Years | KISMEN | /app/orders/items (durum süzgeci) | 5 yıl süzgeçli hazır rapor yok |
| PO Line Item Approved Summary Last 5 Years | KISMEN | fiyat geçmişi (/app/orders/prices) | özet rapor yok |
| Pending POs by Cost Code | VAR | maliyet-kod-open | onaysız PO’ların maliyet koduna toplamı; PO listesi kırılımı yok |

### C5 · PO Line Items With Receipt Total – sütunlar

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Project Code | KISMEN | projects.job_no | veri var, bu karşılık raporda/listede sütun yok |
| PO Identifier | KISMEN | po.number | veri var, bu karşılık raporda/listede sütun yok |
| PO Item # | KISMEN | po_lines.item_no / id | veri var, bu karşılık raporda/listede sütun yok |
| PO Item Description | KISMEN | po_lines.description | veri var, bu karşılık raporda/listede sütun yok |
| Receipt Date | KISMEN | stock_docs.doc_date (mal kabul) | veri var, bu karşılık raporda/listede sütun yok |
| Delivery Note No | KISMEN | stock_docs.delivery_note_no | veri var, bu karşılık raporda/listede sütun yok |
| Rcpt. Qty | KISMEN | stock_moves (mal kabul) | veri var, bu karşılık raporda/listede sütun yok |
| Rsrv. UoM | KISMEN | inventory_items.unit | veri var, bu karşılık raporda/listede sütun yok |
| Official qty | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off. UoM | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |

### C6 · Shipment

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| All Containers | VAR | konteyner-tum | SCN, konşimento, içerik yok |
| At The Port | VAR | sevk-at_port | ağırlık birimi, Incoterms vb. yok |
| At The Site | VAR | sevk-at_site |  |
| At The Site Containers | KISMEN | konteyner-tum (On site sütunu) | ayrı süzülmüş rapor yok |
| On The Way | VAR | sevk-on_way |  |
| Ready To Ship | VAR | sevk-ready |  |
| Status Report | VAR | sevk-durum |  |
| To Be Exported Containers | VAR | konteyner-ihrac |  |
| Search With SCN | KISMEN | /app/shipments arama | PO satırlı rapor yok |
| Shipment Ratio | KISMEN | pack_items / po_lines | sevk oranı hesaplayan ekran yok (veri paketlerden hesaplanabilir) |
| Shipment Statistics | KISMEN | /app/shipments durum sayaçları | proje kırılımlı rapor yok |
| Shipment PO Priced | KISMEN | paket kalemleri (ekran) | fiyatlı rapor yok |
| Shipment Total Price Summary | KISMEN | — | sevk değeri hesaplanmıyor |
| Shipment Custom Report #1 | YOK | — | içeriği bilinmiyor |

### C7 · Warehouse

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Exceeded Min Stock | KISMEN | /app/warehouse/minimum | “min üstü/fazla stok” listesi yok; anlamı sorulmalı |
| General Stock | KISMEN | stok, malzeme-akis | proje kodu ve stok koduna toplam yok |
| General Stock Priced | KISMEN | stok sağlığı (değer) | fiyatlı genel stok raporu yok |
| Material Delivery | VAR | teslimler | fiyat, depo, lokasyon vb. çoğu sütun yok |
| Min Stock | VAR | /app/warehouse/minimum | indirme yok |
| MR Item Inquiry | KISMEN | /app/requisitions/status |  |
| Quantities by Vendor and Stock Code | KISMEN | malzeme-akis | tedarikçi × stok kodu toplamı yok |
| Slow Moving | VAR | /app/warehouse/stock-health (yavaş/ölü) | depo bazlı toplam tutar yok |
| Stock Card | VAR | Ana veri → Stock codes | renk, ebat yok |
| Stock Report By Material Groups | KISMEN | minimum stok (gruplu), stok kodu grubu | grup bazlı stok raporu yok |
| Total Quantities by MaterialGroup | KISMEN | veri: stock_codes.group_code | rapor yok |
| Uncompleted Commitments | VAR | teslim-alinmamis, teslim-bakiye | tutar sütunları yok |
| Undelivered Material by Vendor and Stock Code | VAR | teslim-alinmamis | stok kodu sütunu yok |
| Debit Report | VAR | zimmet |  |
| Debit Report For User | KISMEN | zimmet (kişi sütunu) | kişiye göre süzme yok |
| Expiration Dates | VAR | stok sağlığı “son kullanma” listesi | lot, fiyat, tedarikçi yok |
| Shelf Life Log | KISMEN | stok sağlığı son kullanma | kayıt günlüğü/rapor yok |
| Material Flow Chart | VAR | malzeme-akis | hareket hareket değil, satır toplamı |
| Material Stock | VAR | stok |  |
| Location Based Stock | VAR | stok (depo + lokasyon) |  |
| Location Based Priced | KISMEN | stok + envanter birim fiyatı | fiyatlı rapor yok |
| Location Based Priced Independent PO | KISMEN | envanter (siparişsiz kalem) | rapor yok |
| Receipt Monthly Performance | KISMEN | aylik-sayilar (aylık MRR adedi), giris-gecikme | performans tanımı belirsiz |
| Vendor Return | VAR | tedarikci-iade |  |
| Withdrawals | VAR | cikislar |  |
| MR Based Stock | KISMEN | MR durum ekranı | MR bazında stok raporu yok |
| Commodity Based Division Totals | KISMEN | veri: mr/po.commodity, division | rapor yok |
| Commodity Based Division Detail | KISMEN | aynı | rapor yok |
| Warehouse Transfer | KISMEN | /app/warehouse/belgeler (tür: transfer) | kalem bazlı transfer listesi yok |

### KPI ve proje seçici

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| KPI raporları | KISMEN | /app/kpi | kaynakta KPI görüntüsü yok, eşleştirilemedi |
| Her rapor sayfasında proje seçici | YOK | — | `/app/reports` sayfasında proje süzgeci yok (veri var) |

## 2. Metinde kolonları verilen listeler

### C3 · BA With MR

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| # | KISMEN | po_lines.item_no | rapor yok |
| BA # | KISMEN | po (is_blanket = çerçeve sipariş) .number | veri var, rapor yok |
| MR # | KISMEN | mr.number | veri var, rapor yok |
| Description | KISMEN | satır/kayıt açıklaması (description) | veri var, rapor yok |
| Vendor Name | KISMEN | vendors.name (po.vendor_id) | veri var, rapor yok |
| Quantity | KISMEN | po_lines.qty | rapor yok |
| Unit Price | KISMEN | po_lines.unit_price | veri var, rapor yok |
| Curr. | KISMEN | po.currency | veri var, rapor yok |

### C3 · BA Without MR

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| # | KISMEN | po_lines.item_no | rapor yok |
| BA # | KISMEN | po (is_blanket = çerçeve sipariş) .number | veri var, rapor yok |
| Vendor Name | KISMEN | vendors.name (po.vendor_id) | veri var, rapor yok |
| Description | KISMEN | satır/kayıt açıklaması (description) | veri var, rapor yok |
| Quantity | KISMEN | po_lines.qty | rapor yok |
| Unit Price | KISMEN | po_lines.unit_price | veri var, rapor yok |
| Unit | KISMEN | po_lines.unit | rapor yok |
| Curr. | KISMEN | po.currency | veri var, rapor yok |
| Brand | KISMEN | manufacturer / vendors.brands | veri var, rapor yok |
| Model | YOK | — | malzeme model alanı yok |

### C7 · Exceeded Min Stock

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Reserve ID | KISMEN | inventory_items.inv_no (ImeceOS “envanter no”) | veri var, bu karşılık raporda/listede sütun yok |
| Stock Code | VAR | stock_code (MR/PO satırı, envanter) · /app/warehouse/minimum |  |
| Project Code | KISMEN | projects.job_no | veri var, bu karşılık raporda/listede sütun yok |
| Description | VAR | satır/kayıt açıklaması (description) · /app/warehouse/minimum |  |
| Rec. Qty | KISMEN | stock_moves (mal kabul) | veri var, bu karşılık raporda/listede sütun yok |
| Qty | KISMEN | inventory_items.qty | rapor yok |
| UoM | KISMEN | inventory_items.unit | veri var, bu karşılık raporda/listede sütun yok |
| Withdrawn Qty | KISMEN | stock_moves (çıkış/zimmet) | veri var, bu karşılık raporda/listede sütun yok |
| InStock Qty | VAR | stock_balance · /app/warehouse/minimum |  |
| Official Rec. Qty. | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Official Q-ty | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off. UoM | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off. Withdr. Qty | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off. InStock Qty | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Min. Stock Qty | VAR | min_stock.min_qty · /app/warehouse/minimum |  |
| B.L.I.O. | KISMEN | mr.budget_item | veri var, bu karşılık raporda/listede sütun yok |

### C7 · General Stock Priced

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Stock Code | KISMEN | stock_code (MR/PO satırı, envanter) | veri var, rapor yok |
| Project Code | KISMEN | projects.job_no | veri var, rapor yok |
| Description | KISMEN | satır/kayıt açıklaması (description) | veri var, rapor yok |
| Tot.Rec. | KISMEN | stock_moves (mal kabul) | veri var, rapor yok |
| Iss.Qty | KISMEN | stock_moves (çıkış/zimmet) | veri var, rapor yok |
| Stck.Qty | KISMEN | stock_balance | veri var, rapor yok |
| Rsrv. UoM | KISMEN | inventory_items.unit | veri var, rapor yok |
| Tot. Rec. Amount | KISMEN | miktar × inventory_items.unit_price | veri var, rapor yok |
| Issued Amount | KISMEN | miktar × inventory_items.unit_price | veri var, rapor yok |
| Stock Amount | KISMEN | miktar × inventory_items.unit_price | veri var, rapor yok |
| Currency Code | KISMEN | inventory_items.currency | rapor yok |

### C7 · General Stock

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Stock Code | KISMEN | stock_code (MR/PO satırı, envanter) | veri var, bu karşılık raporda/listede sütun yok |
| Project Code | KISMEN | projects.job_no | veri var, bu karşılık raporda/listede sütun yok |
| Description | VAR | satır/kayıt açıklaması (description) · rapor “stok”/“malzeme-akis” |  |
| Tot.Rec.Qty | KISMEN | stock_moves (mal kabul) | veri var, bu karşılık raporda/listede sütun yok |
| Iss.Qty | KISMEN | stock_moves (çıkış/zimmet) | veri var, bu karşılık raporda/listede sütun yok |
| Stck.Qty | VAR | stock_balance · rapor “stok”/“malzeme-akis” |  |
| Rsrv. UoM | VAR | inventory_items.unit · rapor “stok”/“malzeme-akis” |  |
| Off. Tot. Rec. Qty | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Official Issued Qty | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Official Stock Qty | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off.Rsrv.UoM | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Official Unit 2 Alias | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |

### C7 · Stock Card

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Project | YOK | — | stok kartı proje bazlı değil |
| Stock Code | VAR | stock_code (MR/PO satırı, envanter) · Ana veri → Stock codes |  |
| Description | VAR | satır/kayıt açıklaması (description) · Ana veri → Stock codes |  |
| Unit | VAR | birim (unit) · Ana veri → Stock codes |  |
| Groups | VAR | stock_codes.group_code · Ana veri → Stock codes |  |
| Size | YOK | — | stok kartında ebat alanı ekranda yok |
| Color | YOK | — | renk alanı yok |
| UpdateBy | KISMEN | audit_log | satır üzerinde güncelleyen/tarih yok; yalnız denetim günlüğünde |
| Update Date | KISMEN | audit_log | aynı |

### C7 · Min Stock

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Reserve ID | KISMEN | inventory_items.inv_no | min. stok stok koduna bağlı |
| Project Code | KISMEN | projects.job_no | veri var, bu karşılık raporda/listede sütun yok |
| Stock Code | VAR | stock_code (MR/PO satırı, envanter) · /app/warehouse/minimum |  |
| Description | VAR | satır/kayıt açıklaması (description) · /app/warehouse/minimum |  |
| Off.MinStockQty | YOK | — | resmî birimde min. miktar yok |
| Off. UoM | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off. InStock Qty | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Phys. In Stock Qty | VAR | stock_balance · /app/warehouse/minimum |  |
| Phys. UoM | KISMEN | inventory_items.unit | veri var, bu karşılık raporda/listede sütun yok |
| Warehouse | VAR | warehouses.name/code · /app/warehouse/minimum |  |
| Location | KISMEN | locations.code | min. stok kuralı depo düzeyinde; lokasyon yok |

### C7 · Quantities by Vendor and Stock Code

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Vendor Name | KISMEN | vendors.name (po.vendor_id) | veri var, rapor yok |
| Project Code | KISMEN | projects.job_no | veri var, rapor yok |
| Stock Code | KISMEN | stock_code (MR/PO satırı, envanter) | veri var, rapor yok |
| Description | KISMEN | satır/kayıt açıklaması (description) | veri var, rapor yok |
| PO Qty | KISMEN | po_lines.qty | veri var, rapor yok |
| PO Unit | KISMEN | po_lines.unit | veri var, rapor yok |
| PO Rec. Qty | KISMEN | stock_moves (mal kabul) | veri var, rapor yok |
| Dir. Rec. Qty | KISMEN | PO’suz envanter girişi | “doğrudan kabul” ayrımı po_line_id boşluğundan |
| Tot.Rec.Qty | KISMEN | stock_moves (mal kabul) | veri var, rapor yok |
| Iss.Qty | KISMEN | stock_moves (çıkış/zimmet) | veri var, rapor yok |
| Stck.Qty | KISMEN | stock_balance | veri var, rapor yok |
| Rsrv. UoM | KISMEN | inventory_items.unit | veri var, rapor yok |
| Off. Tot. Rec. Qty | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Official Issued Qty | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Official Stock Qty | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off.Rsrv.UoM | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |

### C7 · Total Quantities by Material Group

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Group Code | KISMEN | material_groups.code | veri var, rapor yok |
| Group Name | KISMEN | material_groups.name | veri var, rapor yok |
| Inventory Quantity | KISMEN | stock_balance toplamı | veri var, rapor yok |
| Inventory Unit | KISMEN | inventory_items.unit | veri var, rapor yok |
| Rec. Qty | KISMEN | stock_moves (mal kabul) | veri var, rapor yok |
| With. Qty | KISMEN | stock_moves (çıkış/zimmet) | veri var, rapor yok |
| Stock Quantity | KISMEN | stock_balance | veri var, rapor yok |

### C7 · Undelivered Material by Vendor and Stock Code

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Vendor Name | VAR | vendors.name (po.vendor_id) · rapor “teslim-alinmamis” |  |
| Stock Code | KISMEN | stock_code (MR/PO satırı, envanter) | veri var, bu karşılık raporda/listede sütun yok |
| Description | VAR | satır/kayıt açıklaması (description) · rapor “teslim-alinmamis” |  |
| PO Qty | VAR | po_lines.qty · rapor “teslim-alinmamis” |  |
| PO Unit | KISMEN | po_lines.unit | veri var, bu karşılık raporda/listede sütun yok |
| Received Qty | VAR | stock_moves (mal kabul) · rapor “teslim-alinmamis” |  |
| Iss.Qty | KISMEN | stock_moves (çıkış/zimmet) | veri var, bu karşılık raporda/listede sütun yok |
| Stck.Qty | KISMEN | stock_balance | veri var, bu karşılık raporda/listede sütun yok |
| Rsrv. UoM | KISMEN | inventory_items.unit | veri var, bu karşılık raporda/listede sütun yok |
| Off. Tot. Rec. Qty | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Official Issued Qty | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off. InStock Qty | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off.Rsrv.UoM | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |

## 3. Excel dosyaları (Reports/ altındaki her dosya, her sütun)

### Reports/Cost Reports/CostByCostCodeReport_2026-12-20_18-33-56-215.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Project Code | KISMEN | projects.job_no | raporda proje sütunu yok |
| Name | KISMEN | cost_codes.name (veya proje adı) | hangi ad olduğu belirsiz |
| Description | KISMEN | cost_codes.name | raporda yalnız kod var |
| Total Cost | VAR | po_lines qty×unit_price · maliyet-kod-* |  |
| Currency Code | VAR | po.currency · maliyet-kod-* |  |

### Reports/MR Reports/EGPS_MRApprovals_20261220033723.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| MR # | VAR | mr.number · mr-onaylar |  |
| Title | VAR | belge başlığı (title) · mr-onaylar |  |
| Status | KISMEN | mr.status | raporda belge durumu yok |
| MR Date | KISMEN | mr.created_at | veri var, bu karşılık raporda/listede sütun yok |
| ROS Date | KISMEN | ros_date (MR/PO satırı) | veri var, bu karşılık raporda/listede sütun yok |
| Priority | KISMEN | mr.urgency (normal/acil/kritik) | PO’da öncelik alanı yok; MR’dan türetilir |
| IsApproved | VAR | mr_approvals/po_approvals.decision · mr-onaylar |  |
| Role Name | VAR | *_approvals.role_name · mr-onaylar |  |
| Approved By | KISMEN | *_approvals.approver | ad, belge ekranındaki onay zincirinde görünür; raporda kişi sütunu yok |
| Behalf Of | KISMEN | delegations (vekalet) | onay satırında “kimin yerine” tutulmuyor; vekalet tarihinden türetilebilir |
| Approved On | VAR | *_approvals.decided_at · mr-onaylar |  |

### Reports/MR Reports/EGPS_MRPendingApprovals_2026-12-20_18-41-01-584.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| MR # | VAR | mr.number · mr-bekleyen |  |
| MR Title | VAR | mr.title · mr-bekleyen |  |
| MR Date | VAR | mr.created_at · mr-bekleyen |  |
| ROS Date | KISMEN | ros_date (MR/PO satırı) | veri var, bu karşılık raporda/listede sütun yok |
| Priority | KISMEN | mr.urgency (normal/acil/kritik) | PO’da öncelik alanı yok; MR’dan türetilir |
| Pending On | KISMEN | bekleyen onay adımının rolü | veri var, bu karşılık raporda/listede sütun yok |
| Duration (Days) | KISMEN | bugün − önceki karar tarihi | veri var, bu karşılık raporda/listede sütun yok |

### Reports/MR Reports/MRsWithoutApprovedRFQReport_2026-12-20_18_38_50.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| MR # | KISMEN | mr.number | veri var, rapor yok |
| MR # | KISMEN | mr.number | veri var, rapor yok |
| Item # | KISMEN | mr_lines.item_no | veri var, rapor yok |
| RevNo | KISMEN | mr.rev / mr_lines.rev | veri var, rapor yok |
| Quantity | KISMEN | mr_lines.qty | veri var, rapor yok |
| In PO Quantity | KISMEN | po_lines.qty | veri var, rapor yok |
| Unit | KISMEN | birim (unit) | veri var, rapor yok |
| MR Originator | KISMEN | mr.originator | veri var, rapor yok |
| B.L.I.O. | KISMEN | mr.budget_item | veri var, rapor yok |
| Buyer | KISMEN | mr_lines.buyer / po_lines.buyer | veri var, rapor yok |
| Title | KISMEN | mr.title |  |
| MR Status | KISMEN | mr.status | veri var, rapor yok |
| Opening Date | KISMEN | mr.created_at / rfq.created_at | dosyada iki kez (MR ve RFQ açılış) |
| Status Change Date | KISMEN | mr.updated_at / po_change_log | ayrı “durum değişim tarihi” alanı yok; son güncelleme veya değişiklik günlüğünden |
| Description | KISMEN | satır/kayıt açıklaması (description) | veri var, rapor yok |
| RFQ # | KISMEN | rfq.number | veri var, rapor yok |
| RFQ Status | KISMEN | rfq.status | veri var, rapor yok |
| Opening Date | KISMEN | mr.created_at / rfq.created_at | dosyada iki kez (MR ve RFQ açılış) |

### Reports/MR Reports/MrFlowChart_2026-12-20_18_38_41.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| MR # | VAR | mr.number · /app/requisitions/status |  |
| PO # | VAR | po.number · /app/requisitions/status |  |
| Title | KISMEN | belge başlığı (title) | veri var, bu karşılık raporda/listede sütun yok |
| MR Date | KISMEN | mr.created_at | veri var, bu karşılık raporda/listede sütun yok |
| Originator | KISMEN | mr.originator | veri var, bu karşılık raporda/listede sütun yok |
| Buyer | VAR | mr_lines.buyer / po_lines.buyer · /app/requisitions/status |  |
| PO Date | KISMEN | po.created_at | veri var, bu karşılık raporda/listede sütun yok |
| Means of Transport | KISMEN | consignments.transport_mode | veri var, bu karşılık raporda/listede sütun yok |
| ETD | KISMEN | consignments.etd | veri var, bu karşılık raporda/listede sütun yok |
| ATD | KISMEN | consignments.atd | veri var, bu karşılık raporda/listede sütun yok |
| ROS Date | KISMEN | ros_date (MR/PO satırı) | veri var, bu karşılık raporda/listede sütun yok |
| Remarks | KISMEN | remarks | veri var, bu karşılık raporda/listede sütun yok |
| MR Closure Date | YOK | — | kapanış tarihi alanı yok |
| PO Closure Date | YOK | — | kapanış tarihi alanı yok (yalnız kapanış sebebi) |

### Reports/MR Reports/MrItemInquiry_2026-12-20_18_38_48.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Project Code | VAR | projects.job_no · /app/requisitions/status |  |
| Originator | KISMEN | mr.originator | veri var, bu karşılık raporda/listede sütun yok |
| B.L.I.O. | KISMEN | mr.budget_item | veri var, bu karşılık raporda/listede sütun yok |
| MR # | VAR | mr.number · /app/requisitions/status |  |
| MR # | VAR | mr.number · /app/requisitions/status |  |
| Status | VAR | mr.status / aşama · /app/requisitions/status |  |
| No | VAR | satır no · /app/requisitions/status |  |
| MR Date | KISMEN | mr.created_at | veri var, bu karşılık raporda/listede sütun yok |
| ROS Date | VAR | ros_date (MR/PO satırı) · /app/requisitions/status |  |
| Remarks | KISMEN | remarks | veri var, bu karşılık raporda/listede sütun yok |
| Title | KISMEN | belge başlığı (title) | veri var, bu karşılık raporda/listede sütun yok |
| Buyer Name | VAR | mr_lines.buyer / po_lines.buyer · /app/requisitions/status |  |
| PO # | VAR | po.number · /app/requisitions/status |  |
| PO Date | KISMEN | po.created_at | veri var, bu karşılık raporda/listede sütun yok |
| Vendor | VAR | vendors.name (po.vendor_id) · /app/requisitions/status |  |
| PO Line Item # | KISMEN | po_lines.item_no / id | veri var, bu karşılık raporda/listede sütun yok |
| Stock Code | VAR | stock_code (MR/PO satırı, envanter) · /app/requisitions/status |  |
| Cost Code | KISMEN | po_lines.cost_code | veri var, bu karşılık raporda/listede sütun yok |
| Description | VAR | satır/kayıt açıklaması (description) · /app/requisitions/status |  |
| MR Qty | VAR | mr_lines.qty · /app/requisitions/status |  |
| MR UoM | VAR | mr_lines.unit · /app/requisitions/status |  |
| PO Qty | KISMEN | po_lines.qty | veri var, bu karşılık raporda/listede sütun yok |
| PO UoM | KISMEN | po_lines.unit | veri var, bu karşılık raporda/listede sütun yok |
| Received Qty. | VAR | stock_moves (mal kabul) · /app/requisitions/status |  |
| Iss.Qty. | VAR | stock_moves (çıkış/zimmet) · /app/requisitions/status |  |
| Stck.Qty | KISMEN | stock_balance | veri var, bu karşılık raporda/listede sütun yok |
| Rsrv. UoM | KISMEN | inventory_items.unit | veri var, bu karşılık raporda/listede sütun yok |
| Official Rec. Qty. | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Official Issued Qty | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Official Stock Qty | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off. UoM | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Is Blocked? | KISMEN | mr.blocked / block_note | veri var, bu karşılık raporda/listede sütun yok |

### Reports/MR Reports/MrOriginatorLineItem_2026-12-20_18_38_45.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Originator | KISMEN | mr.originator | veri var, bu karşılık raporda/listede sütun yok |
| BLIO | KISMEN | mr.budget_item | veri var, bu karşılık raporda/listede sütun yok |
| MR # | VAR | mr.number · /app/requisitions/items |  |
| MR # | VAR | mr.number · /app/requisitions/items |  |
| Item # | VAR | mr_lines.item_no · /app/requisitions/items |  |
| Material Type | KISMEN | po_lines.material_type (sabit liste: kalıcı, sarf, hizmet, taşeron…) | veri var, bu karşılık raporda/listede sütun yok |
| Description | VAR | satır/kayıt açıklaması (description) · /app/requisitions/items |  |
| Project Code | KISMEN | projects.job_no | veri var, bu karşılık raporda/listede sütun yok |
| Buyer | VAR | mr_lines.buyer / po_lines.buyer · /app/requisitions/items |  |
| Qty | VAR | mr_lines.qty · /app/requisitions/items |  |
| Unit | VAR | birim (unit) · /app/requisitions/items |  |
| Notes | KISMEN | notes | veri var, bu karşılık raporda/listede sütun yok |
| ROS Date | VAR | ros_date (MR/PO satırı) · /app/requisitions/items |  |

### Reports/MR Reports/MrWithoutPoReport_2026-12-20_18_38_48.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| MR # | VAR | mr.number · mr-posuz |  |
| MR # | VAR | mr.number · mr-posuz |  |
| Originator | KISMEN | mr.originator | veri var, bu karşılık raporda/listede sütun yok |
| Title | KISMEN | belge başlığı (title) | veri var, bu karşılık raporda/listede sütun yok |
| Status | KISMEN | status | veri var, bu karşılık raporda/listede sütun yok |
| Item Notes | KISMEN | notes | veri var, bu karşılık raporda/listede sütun yok |
| Opening Date | KISMEN | mr.created_at | veri var, bu karşılık raporda/listede sütun yok |
| Approved Date | KISMEN | po_approvals.decided_at (son onay) | veri var, bu karşılık raporda/listede sütun yok |
| Remarks | KISMEN | remarks | veri var, bu karşılık raporda/listede sütun yok |
| BLIO User | YOK | — | bütçe kaleminin sorumlu kullanıcısı tutulmuyor |
| Item # | KISMEN | mr_lines.item_no | veri var, bu karşılık raporda/listede sütun yok |
| Buyer | KISMEN | mr_lines.buyer / po_lines.buyer | veri var, bu karşılık raporda/listede sütun yok |
| Description | VAR | satır/kayıt açıklaması (description) · mr-posuz |  |
| Quantity | VAR | mr_lines.qty · mr-posuz |  |
| Unit | VAR | birim (unit) · mr-posuz |  |
| PO Quantity | KISMEN | po_lines.qty | veri var, bu karşılık raporda/listede sütun yok |
| Remaining Quantity | KISMEN | mr_line_balance.remaining | veri var, bu karşılık raporda/listede sütun yok |
| Estimated Unit Price | KISMEN | mr_lines.est_unit_price | veri var, bu karşılık raporda/listede sütun yok |
| Curr. | KISMEN | po.currency | veri var, bu karşılık raporda/listede sütun yok |
| ROS Date | KISMEN | ros_date (MR/PO satırı) | veri var, bu karşılık raporda/listede sütun yok |
| Stock Code | KISMEN | stock_code (MR/PO satırı, envanter) | veri var, bu karşılık raporda/listede sütun yok |
| Subdivision | YOK | — | alt bölüm alanı yok (yalnız bölüm/division) |
| Cost Code | KISMEN | po_lines.cost_code | veri var, bu karşılık raporda/listede sütun yok |
| Material Type | KISMEN | po_lines.material_type (sabit liste: kalıcı, sarf, hizmet, taşeron…) | veri var, bu karşılık raporda/listede sütun yok |
| Tag | KISMEN | mr_lines/po_lines.tag_no | veri var, bu karşılık raporda/listede sütun yok |

### Reports/PO Reports/EGPS_POApprovals_20261220035258.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| PO # | VAR | po.number · po-onaylar |  |
| PO Title | VAR | po.title · po-onaylar |  |
| Status | KISMEN | po.status | raporda belge durumu yok |
| PO Date | KISMEN | po.created_at | veri var, bu karşılık raporda/listede sütun yok |
| ROS Date | KISMEN | ros_date (MR/PO satırı) | veri var, bu karşılık raporda/listede sütun yok |
| Priority | KISMEN | mr.urgency (normal/acil/kritik) | PO’da öncelik alanı yok; MR’dan türetilir |
| IsApproved | VAR | mr_approvals/po_approvals.decision · po-onaylar |  |
| Role Name | VAR | *_approvals.role_name · po-onaylar |  |
| Approved By | KISMEN | *_approvals.approver | ad, belge ekranındaki onay zincirinde görünür; raporda kişi sütunu yok |
| Behalf Of | KISMEN | delegations (vekalet) | onay satırında “kimin yerine” tutulmuyor; vekalet tarihinden türetilebilir |
| Approved On | VAR | *_approvals.decided_at · po-onaylar |  |

### Reports/PO Reports/EGPS_PODataForBuyout_2026-12-20_18-57-39-023.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| PO # | VAR | po.number · po-ozet |  |
| PO Date | VAR | po.created_at · po-ozet |  |
| PO Title | VAR | po.title · po-ozet |  |
| Cost Code | KISMEN | po_lines.cost_code | veri var, bu karşılık raporda/listede sütun yok |
| Cost Code Description | KISMEN | cost_codes.name | veri var, bu karşılık raporda/listede sütun yok |
| CC Amount ($) | KISMEN | po_lines tutarı + exchange_rates | USD karşılığı hesaplanmıyor/gösterilmiyor |
| Vendor | VAR | vendors.name (po.vendor_id) · po-ozet |  |
| Street Address | KISMEN | vendors.address | veri var, bu karşılık raporda/listede sütun yok |
| State/Province | YOK | — | tedarikçi kartında eyalet ve posta kodu alanı yok |
| Zip Code | YOK | — | tedarikçi kartında eyalet ve posta kodu alanı yok |
| City | KISMEN | vendors.city | veri var, bu karşılık raporda/listede sütun yok |
| Country | KISMEN | vendors.country | veri var, bu karşılık raporda/listede sütun yok |
| Note 1 | KISMEN | po.remarks | PO’da iki ayrı not alanı yok, tek “remarks” |
| Note 2 | KISMEN | po.remarks | PO’da iki ayrı not alanı yok, tek “remarks” |
| Is Closed | KISMEN | po.status = closed | veri var, bu karşılık raporda/listede sütun yok |

### Reports/PO Reports/EGPS_POPendingApprovals_2026-12-20_18-52-05-947.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| PO # | VAR | po.number · po-bekleyen |  |
| PO Title | VAR | po.title · po-bekleyen |  |
| PO Date | VAR | po.created_at · po-bekleyen |  |
| ROS Date | KISMEN | ros_date (MR/PO satırı) | veri var, bu karşılık raporda/listede sütun yok |
| Priority | KISMEN | mr.urgency (normal/acil/kritik) | PO’da öncelik alanı yok; MR’dan türetilir |
| Pending On | KISMEN | bekleyen onay adımının rolü | veri var, bu karşılık raporda/listede sütun yok |
| Duration (Days) | KISMEN | bugün − önceki karar tarihi | veri var, bu karşılık raporda/listede sütun yok |

### Reports/PO Reports/POItemWarehouseStatus_2026-12-20_18_57_25.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Project Code | KISMEN | projects.job_no | veri var, bu karşılık raporda/listede sütun yok |
| Resrv.# | KISMEN | inventory_items.inv_no (ImeceOS “envanter no”) | veri var, bu karşılık raporda/listede sütun yok |
| MR # | KISMEN | mr.number | veri var, bu karşılık raporda/listede sütun yok |
| MR # | KISMEN | mr.number | veri var, bu karşılık raporda/listede sütun yok |
| MR Item # | KISMEN | mr_lines.item_no | veri var, bu karşılık raporda/listede sütun yok |
| PO # | VAR | po.number · malzeme-akis |  |
| PO Title | KISMEN | po.title | veri var, bu karşılık raporda/listede sütun yok |
| PO Date | KISMEN | po.created_at | veri var, bu karşılık raporda/listede sütun yok |
| PO Item # | KISMEN | po_lines.item_no / id | veri var, bu karşılık raporda/listede sütun yok |
| PO Item Description | VAR | po_lines.description · malzeme-akis |  |
| PO Cost Code | KISMEN | po_lines.cost_code | veri var, bu karşılık raporda/listede sütun yok |
| Stock Code | KISMEN | stock_code (MR/PO satırı, envanter) | veri var, bu karşılık raporda/listede sütun yok |
| PO LI Drawing No | KISMEN | drawing_no | veri var, bu karşılık raporda/listede sütun yok |
| PO LI ROS Date | KISMEN | ros_date (MR/PO satırı) | veri var, bu karşılık raporda/listede sütun yok |
| Material Type Name | KISMEN | po_lines.material_type (sabit liste: kalıcı, sarf, hizmet, taşeron…) | veri var, bu karşılık raporda/listede sütun yok |
| Supp. Part No | KISMEN | supplier_part_no | veri var, bu karşılık raporda/listede sütun yok |
| Initial Supply Duration | YOK | — | satır bazında ilk/güncel tedarik süresi yok (yalnız paket temin haftası ve teklif teslim günü) |
| Current Supply Duration | YOK | — | satır bazında ilk/güncel tedarik süresi yok (yalnız paket temin haftası ve teklif teslim günü) |
| MR Qty. | KISMEN | mr_lines.qty | veri var, bu karşılık raporda/listede sütun yok |
| MR UoM | KISMEN | mr_lines.unit | veri var, bu karşılık raporda/listede sütun yok |
| PO Quantity | VAR | po_lines.qty · malzeme-akis |  |
| PO Unit | KISMEN | po_lines.unit | veri var, bu karşılık raporda/listede sütun yok |
| Size | KISMEN | size_info (tek serbest alan) | veri var, bu karşılık raporda/listede sütun yok |
| Reserve Qty. | KISMEN | inventory_items.qty | veri var, bu karşılık raporda/listede sütun yok |
| Rcpt. Qty. | VAR | stock_moves · malzeme-akis |  |
| Iss.Qty. | VAR | stock_moves · malzeme-akis |  |
| InStock Qty. | VAR | stock_balance · malzeme-akis |  |
| Ret. Qty. | VAR | stock_moves · malzeme-akis |  |
| Phys. UoM | KISMEN | inventory_items.unit | veri var, bu karşılık raporda/listede sütun yok |
| Official Q-ty | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Official Rec. Qty. | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Official Issued Qty | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off. InStock Q-ty | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off. UoM | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Unsatisfactory | KISMEN | uosd_items.uosd_type + qty | UOS&D ekranında; bu raporda yok |
| Over | KISMEN | uosd_items.uosd_type + qty | UOS&D ekranında; bu raporda yok |
| Short | KISMEN | uosd_items.uosd_type + qty | UOS&D ekranında; bu raporda yok |
| Damaged | KISMEN | uosd_items.uosd_type + qty | UOS&D ekranında; bu raporda yok |

### Reports/PO Reports/PO_SCReport_2026-12-20_18_51_18.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| MRs | KISMEN | mr.number | veri var, bu karşılık raporda/listede sütun yok |
| PO # | VAR | po.number · po-ozet |  |
| Approved Date | KISMEN | po_approvals.decided_at (son onay) | veri var, bu karşılık raporda/listede sütun yok |
| PO Title | VAR | po.title · po-ozet / po-sc |  |
| Vendor | VAR | vendors.name (po.vendor_id) · po-ozet / po-sc |  |
| Curr. | VAR | po.currency · po-ozet / po-sc |  |
| PO Item Tot. Amount | VAR | net tutar · po-ozet |  |
| Grand Total | KISMEN | v_po.gross_total (KDV’li) | veri var, bu karşılık raporda/listede sütun yok |
| PO Date | KISMEN | po.created_at | veri var, bu karşılık raporda/listede sütun yok |
| Payment Amount | KISMEN | fin_payments.amount / po_payment_plan.amount | veri var, bu karşılık raporda/listede sütun yok |
| Payment Date | KISMEN | fin_payments.paid_on / invoices.paid_date | veri var, bu karşılık raporda/listede sütun yok |

### Reports/PO Reports/PoItemBuyoutReport_2026-12-20_18_57_24.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| PO # | VAR | po.number · /app/orders/items |  |
| Project | KISMEN | projects.job_no | veri var, bu karşılık raporda/listede sütun yok |
| Cost Code | VAR | po_lines.cost_code · /app/orders/items |  |
| PO Date | KISMEN | po.created_at | veri var, bu karşılık raporda/listede sütun yok |
| Vendor | VAR | vendors.name (po.vendor_id) · /app/orders/items |  |
| Item # | VAR | po_lines.item_no · /app/orders/items |  |
| Item Desc. | VAR | po_lines.description · /app/orders/items |  |
| Qty | VAR | po_lines.qty · /app/orders/items |  |
| Unit | VAR | birim (unit) · /app/orders/items |  |
| Unit Price | VAR | po_lines.unit_price · /app/orders/items |  |
| Orig. Amount | VAR | miktar × birim fiyat · /app/orders/items |  |
| Curr. | VAR | po.currency · /app/orders/items |  |
| Ex. Rate | KISMEN | exchange_rates | PO’ya kur sabitlenmiyor; tarihli kur tablosundan hesaplanır |
| Amount In (USD) | KISMEN | exchange_rates ile çevrim | kur tablosu TL bazlı; USD raporu yok |
| Originator | KISMEN | mr.originator | veri var, bu karşılık raporda/listede sütun yok |
| PO Status | VAR | po.status · /app/orders/items |  |

### Reports/PO Reports/PoLineItemPricedReport_2026-12-20_18_51_22.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Stock Code | KISMEN | stock_code (MR/PO satırı, envanter) | veri var, bu karşılık raporda/listede sütun yok |
| PO # | VAR | po.number · /app/orders/items |  |
| PO Type | KISMEN | po.po_type (PO/SO/SC) | veri var, bu karşılık raporda/listede sütun yok |
| PO Type Class | YOK | — | PO tip sınıfı yok |
| PO Title | KISMEN | po.title | veri var, bu karşılık raporda/listede sütun yok |
| PO Date | KISMEN | po.created_at | veri var, bu karşılık raporda/listede sütun yok |
| Vendor | VAR | vendors.name (po.vendor_id) · /app/orders/items |  |
| Status | VAR | po.status · /app/orders/items |  |
| Manufacturer | KISMEN | manufacturer | veri var, bu karşılık raporda/listede sütun yok |
| Buyer | KISMEN | mr_lines.buyer / po_lines.buyer | veri var, bu karşılık raporda/listede sütun yok |
| PO Cost Code | VAR | po_lines.cost_code · /app/orders/items |  |
| Item # | VAR | po_lines.item_no · /app/orders/items |  |
| PO Item Description | VAR | po_lines.description · /app/orders/items |  |
| Stock Status | KISMEN | teslim durumu (sipariş/alınan miktardan) | veri var, bu karşılık raporda/listede sütun yok |
| Transportation Method | KISMEN | consignments.transport_mode | veri var, bu karşılık raporda/listede sütun yok |
| MR Qty. | KISMEN | mr_lines.qty | veri var, bu karşılık raporda/listede sütun yok |
| MR UoM | KISMEN | mr_lines.unit | veri var, bu karşılık raporda/listede sütun yok |
| MR Est. Curr. | KISMEN | mr_lines.currency | veri var, bu karşılık raporda/listede sütun yok |
| MR Est. Tot. Price | KISMEN | mr_lines qty×est_unit_price | veri var, bu karşılık raporda/listede sütun yok |
| Category Code | KISMEN | rfq/mr.category_code | veri var, bu karşılık raporda/listede sütun yok |
| Category Code Name | KISMEN | category_codes.name | veri var, bu karşılık raporda/listede sütun yok |
| Qty | VAR | po_lines.qty · /app/orders/items |  |
| PO Unit | VAR | po_lines.unit · /app/orders/items |  |
| Received Qty. | VAR | stock_moves (mal kabul) · /app/orders/items |  |
| Phys. UoM | KISMEN | inventory_items.unit | veri var, bu karşılık raporda/listede sütun yok |
| Official Rec. Qty. | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Official Unit | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Curr. | VAR | po.currency · /app/orders/items |  |
| Unit Price | VAR | po_lines.unit_price · /app/orders/items |  |
| Total Price | VAR | miktar × birim fiyat · /app/orders/items |  |
| VAT % | KISMEN | po_lines.vat_pct | veri var, bu karşılık raporda/listede sütun yok |
| VAT Total | KISMEN | KDV hesabı | veri var, bu karşılık raporda/listede sütun yok |
| Total Price (With VAT) | KISMEN | KDV hesabı | veri var, bu karşılık raporda/listede sütun yok |
| Tot. Inv. Qty. | KISMEN | invoice_lines.qty | veri var, bu karşılık raporda/listede sütun yok |
| Tot. Inv. Price | KISMEN | invoice_lines tutarı | veri var, bu karşılık raporda/listede sütun yok |
| Invoice Currency | KISMEN | invoices.currency | veri var, bu karşılık raporda/listede sütun yok |
| Schedule-B | YOK | — | ihracat/gümrük sınıf kodu alanı yok |

### Reports/PO Reports/PoLogReport_2026-12-20_18_57_21.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| PO # | VAR | po.number · /app/orders/items |  |
| PO ETD | KISMEN | consignments.etd (sevkiyattan) | PO üzerinde ayrı planlı ETD yok |
| ROS Date | VAR | ros_date (MR/PO satırı) · /app/orders/items |  |
| SCN | KISMEN | shipments.scn | veri var, bu karşılık raporda/listede sütun yok |
| Voyage # | KISMEN | voyages.name | veri var, bu karşılık raporda/listede sütun yok |
| Item Desc. | VAR | po_lines.description · /app/orders/items |  |
| Vendor | VAR | vendors.name (po.vendor_id) · /app/orders/items |  |
| Line Item # | VAR | po_lines.item_no / id · /app/orders/items |  |
| Unit Price | VAR | po_lines.unit_price · /app/orders/items |  |
| Curr. | VAR | po.currency · /app/orders/items |  |
| Unit | VAR | birim (unit) · /app/orders/items |  |
| PO Quantity | VAR | po_lines.qty · /app/orders/items |  |
| Line Item Total PO Value | VAR | miktar × birim fiyat · /app/orders/items |  |
| Shipped Ratio | KISMEN | pack_items.qty ÷ po_lines.qty | veri var, bu karşılık raporda/listede sütun yok |
| Shipped Total Amount | KISMEN | paketlenen miktar × birim fiyat | veri var, bu karşılık raporda/listede sütun yok |
| PO Originator | KISMEN | po.originator | veri var, bu karşılık raporda/listede sütun yok |
| Cost Code | VAR | po_lines.cost_code · /app/orders/items |  |
| MR # | VAR | mr.number · /app/orders/items |  |
| Shipped Quantity | KISMEN | pack_items.qty | veri var, bu karşılık raporda/listede sütun yok |
| Total Shipped Qty | KISMEN | pack_items.qty | veri var, bu karşılık raporda/listede sütun yok |
| Qty Balance | KISMEN | sipariş − sevk/kabul | veri var, bu karşılık raporda/listede sütun yok |
| Shipped Amount | KISMEN | paketlenen miktar × birim fiyat | veri var, bu karşılık raporda/listede sütun yok |
| PO Title | KISMEN | po.title | veri var, bu karşılık raporda/listede sütun yok |
| Origin Country | KISMEN | voyages.origin_country | veri var, bu karşılık raporda/listede sütun yok |
| Origin City | KISMEN | voyages.origin_city | veri var, bu karşılık raporda/listede sütun yok |
| Means of Transport | KISMEN | consignments.transport_mode | veri var, bu karşılık raporda/listede sütun yok |
| Vehicle | KISMEN | consignments.vehicle_info | veri var, bu karşılık raporda/listede sütun yok |
| ETD | KISMEN | consignments.etd | veri var, bu karşılık raporda/listede sütun yok |
| ATD | KISMEN | consignments.atd | veri var, bu karşılık raporda/listede sütun yok |
| ETA Port | KISMEN | consignments.eta_port | veri var, bu karşılık raporda/listede sütun yok |
| ATA Port | KISMEN | consignments.ata_port | veri var, bu karşılık raporda/listede sütun yok |
| ETA Jobsite | KISMEN | consignments.eta | veri var, bu karşılık raporda/listede sütun yok |
| ATA Jobsite | KISMEN | consignments.ata | veri var, bu karşılık raporda/listede sütun yok |
| ATA | KISMEN | consignments.ata | veri var, bu karşılık raporda/listede sütun yok |
| Remarks | KISMEN | remarks | veri var, bu karşılık raporda/listede sütun yok |
| IMP No | YOK | — | IMP numarası alanı yok (anlamı sorulmalı) |
| ContainerNo | KISMEN | containers.container_no | veri var, bu karşılık raporda/listede sütun yok |
| Container Content | KISMEN | container içindeki paketler (packs/pack_items) | veri var, bu karşılık raporda/listede sütun yok |
| Container Weight | KISMEN | containers.tare_weight + paket brütü | veri var, bu karşılık raporda/listede sütun yok |
| Container ATA Port | KISMEN | containers.ata_port | veri var, bu karşılık raporda/listede sütun yok |
| Container Allowance | KISMEN | containers.allowance_days | veri var, bu karşılık raporda/listede sütun yok |
| Container Type | KISMEN | containers.container_type / iso_type | veri var, bu karşılık raporda/listede sütun yok |
| Container Size | KISMEN | ref_container_types.length_ft | veri var, bu karşılık raporda/listede sütun yok |
| Container Export Date | KISMEN | containers.export_date | veri var, bu karşılık raporda/listede sütun yok |
| Container Status | KISMEN | at_site + export_date (türetilir) | veri var, bu karşılık raporda/listede sütun yok |

### Reports/PO Reports/PoShortReport_2026-12-20_18_51_18.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| PO # | VAR | po.number · po-ozet |  |
| RevNo | VAR | po.rev · po-ozet |  |
| Release No | YOK | — | çağrı/serbest bırakma numarası ayrı tutulmuyor |
| B.L.I.O. | KISMEN | po.budget_item | raporda sütun yok |
| PO Date | KISMEN | po.created_at | veri var, bu karşılık raporda/listede sütun yok |
| PO Title | VAR | po.title · po-ozet |  |
| Vendor | VAR | vendors.name (po.vendor_id) · po-ozet |  |
| Vendor Country | KISMEN | vendors.country | veri var, bu karşılık raporda/listede sütun yok |
| PO Status | VAR | po.status · po-ozet |  |
| PO Amount | VAR | po_lines toplamı (v_po.net_total) · po-ozet |  |
| Grand Total | KISMEN | v_po.gross_total (KDV’li) | veri var, bu karşılık raporda/listede sütun yok |
| PO Curr. | VAR | po.currency · po-ozet |  |
| PO Amount In Proj.Curr. | KISMEN | exchange_rates ile çevrim | veri var, bu karşılık raporda/listede sütun yok |
| Grand Total In Proj.Curr. | KISMEN | exchange_rates ile çevrim | veri var, bu karşılık raporda/listede sütun yok |
| Proj. Curr. | KISMEN | fin_settings.currency | veri var, bu karşılık raporda/listede sütun yok |
| Rec. % | KISMEN | alınan ÷ sipariş | veri var, bu karşılık raporda/listede sütun yok |

### Reports/PO Reports/ReserveItemPriced_2026-12-20_18_51_19.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Reserve | VAR | inventory_items.inv_no · malzeme-akis |  |
| Stock Code | KISMEN | stock_code (MR/PO satırı, envanter) | veri var, bu karşılık raporda/listede sütun yok |
| Material Type | KISMEN | po_lines.material_type (sabit liste: kalıcı, sarf, hizmet, taşeron…) | veri var, bu karşılık raporda/listede sütun yok |
| Classification #1 | YOK | — | malzeme sınıflandırma 1/2 alanı yok (envanterde serbest ek bilgi 1–4 var) |
| Classification #2 | YOK | — | malzeme sınıflandırma 1/2 alanı yok (envanterde serbest ek bilgi 1–4 var) |
| Desc. | VAR | satır/kayıt açıklaması (description) · malzeme-akis |  |
| PO # | VAR | po.number · malzeme-akis |  |
| PO Title | KISMEN | po.title | veri var, bu karşılık raporda/listede sütun yok |
| PO Date | KISMEN | po.created_at | veri var, bu karşılık raporda/listede sütun yok |
| PO Cost Code | KISMEN | po_lines.cost_code | veri var, bu karşılık raporda/listede sütun yok |
| PO Item # | KISMEN | po_lines.item_no / id | veri var, bu karşılık raporda/listede sütun yok |
| Vendor | KISMEN | vendors.name (po.vendor_id) | veri var, bu karşılık raporda/listede sütun yok |
| Manufacturer | KISMEN | manufacturer | veri var, bu karşılık raporda/listede sütun yok |
| MR Qty. | KISMEN | mr_lines.qty | veri var, bu karşılık raporda/listede sütun yok |
| MR UoM | KISMEN | mr_lines.unit | veri var, bu karşılık raporda/listede sütun yok |
| PO Qty | VAR | po_lines.qty · malzeme-akis |  |
| PO UoM | KISMEN | po_lines.unit | veri var, bu karşılık raporda/listede sütun yok |
| Reserve Qty. | KISMEN | inventory_items.qty | veri var, bu karşılık raporda/listede sütun yok |
| Received Qty. | VAR | stock_moves · malzeme-akis |  |
| Iss.Qty. | VAR | stock_moves · malzeme-akis |  |
| Ret. Qty. | VAR | stock_moves · malzeme-akis |  |
| InStock Qty. | VAR | stock_balance · malzeme-akis |  |
| Rsrv. UoM | KISMEN | inventory_items.unit | veri var, bu karşılık raporda/listede sütun yok |
| Official Q-ty | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Official Rec. Qty. | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Official Issued Qty | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off. Returned Qty. | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Official Stock Qty | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off. UoM | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Curr. | KISMEN | po.currency | veri var, bu karşılık raporda/listede sütun yok |
| Unit Price | KISMEN | po_lines.unit_price | veri var, bu karşılık raporda/listede sütun yok |
| Resrv. Amnt. | KISMEN | miktar × inventory_items.unit_price | veri var, bu karşılık raporda/listede sütun yok |
| Received Amnt. | KISMEN | miktar × inventory_items.unit_price | veri var, bu karşılık raporda/listede sütun yok |
| Issued Amount | KISMEN | miktar × inventory_items.unit_price | veri var, bu karşılık raporda/listede sütun yok |
| Stock Amount | KISMEN | miktar × inventory_items.unit_price | veri var, bu karşılık raporda/listede sütun yok |

### Reports/PO Reports/SpoolTracingReport_2026-12-20_18_57_24.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| PO # | KISMEN | po.number | veri var, rapor yok |
| Supp. Part No | KISMEN | supplier_part_no | veri var, rapor yok |
| PO Item Description | KISMEN | po_lines.description | veri var, rapor yok |
| System Code (Paint Code) | KISMEN | po_lines.system_code | veri var, rapor yok |
| Type | YOK | — | tip ayrımı yok (spool/malzeme tipi) |
| Material | KISMEN | po_lines.material_info | veri var, rapor yok |
| PO Quantity | KISMEN | po_lines.qty | veri var, rapor yok |
| PO Item UoM | KISMEN | po_lines.unit | veri var, rapor yok |
| Tag # | KISMEN | mr_lines/po_lines.tag_no | veri var, rapor yok |
| Drawing # | KISMEN | drawing_no | veri var, rapor yok |
| Voyage # | KISMEN | voyages.name | veri var, rapor yok |
| SCN | KISMEN | shipments.scn | veri var, rapor yok |
| Pack Item # | KISMEN | po_pack_items (item_no, qty, unit, description) | veri var, rapor yok |
| Pack Item Quantity | KISMEN | po_pack_items (item_no, qty, unit, description) | veri var, rapor yok |
| Pack Item UoM | KISMEN | po_pack_items (item_no, qty, unit, description) | veri var, rapor yok |
| Pack Item Desc. | KISMEN | po_pack_items (item_no, qty, unit, description) | veri var, rapor yok |
| Manufacturer | KISMEN | manufacturer | veri var, rapor yok |
| Tag | KISMEN | mr_lines/po_lines.tag_no | veri var, rapor yok |
| Drawing # | KISMEN | drawing_no | veri var, rapor yok |
| W.Coeff. | KISMEN | po_pack_items.weight_coef / inventory_items.weight_coef | veri var, rapor yok |
| Size | KISMEN | size_info (tek serbest alan) | veri var, rapor yok |
| Size #2 | YOK | — | ikinci ebat alanı yok |
| Group Info | YOK | — | spool referans/grup alanları yok |
| Ref #1 | YOK | — | spool referans/grup alanları yok |
| Ref #2 | YOK | — | spool referans/grup alanları yok |
| Ref #3 | YOK | — | spool referans/grup alanları yok |
| Ref #4 | YOK | — | spool referans/grup alanları yok |
| ETA | KISMEN | consignments.eta | veri var, rapor yok |
| ATA | KISMEN | consignments.ata | veri var, rapor yok |

### Reports/PO Reports/TotalCommitmentSummary_2026-12-20_18-58-20-286.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Division | KISMEN | po.division | veri var, rapor yok |
| Material Permanency | KISMEN | po_lines.material_type | veri var, rapor yok |
| Status | KISMEN | po.status | po-sc’de tip×durum var, bu kırılım yok |
| Def. Curr. | KISMEN | fin_company_settings.reporting_currency | veri var, rapor yok |
| POTotal | KISMEN | v_po.net_total | veri var, rapor yok |
| POGrand Total | KISMEN | v_po.gross_total (KDV’li) | veri var, rapor yok |

### Reports/PO Reports/VendorCommitment_2026-12-20_18-56-44-930.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Vendor Name | VAR | vendors.name (po.vendor_id) · po-tedarikci |  |
| PONo | VAR | po.number · po-ozet |  |
| Rel. | KISMEN | po.rev | veri var, bu karşılık raporda/listede sütun yok |
| Opening Date | KISMEN | mr.created_at | veri var, bu karşılık raporda/listede sütun yok |
| Status | VAR | po.status · po-ozet |  |
| Material Permenancy | KISMEN | po_lines.material_type | veri var, bu karşılık raporda/listede sütun yok |
| PO Total | VAR | vendor toplamı · po-tedarikci | PO bazında değil |
| PO Grand Total | KISMEN | v_po.gross_total |  |
| PO Currency | VAR | po.currency · po-tedarikci |  |
| Received Total | KISMEN | kabul miktarı × fiyat | veri var, bu karşılık raporda/listede sütun yok |
| Reserve Currency | KISMEN | inventory_items.currency | veri var, bu karşılık raporda/listede sütun yok |
| City | KISMEN | vendors.city | veri var, bu karşılık raporda/listede sütun yok |
| Country | KISMEN | vendors.country | veri var, bu karşılık raporda/listede sütun yok |

### Reports/PO Reports/WarehouseUncompletedCommitment_2026-12-20_18_57_25.xlsx
(PO raporları klasörü)

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Vendor | VAR | vendors.name · teslim-alinmamis |  |
| Resrv.# | KISMEN | inventory_items.inv_no (ImeceOS “envanter no”) | veri var, bu karşılık raporda/listede sütun yok |
| Item # | KISMEN | po_lines.item_no |  |
| Vendor | VAR | vendors.name · teslim-alinmamis |  |
| Buyer | KISMEN | mr_lines.buyer / po_lines.buyer | veri var, bu karşılık raporda/listede sütun yok |
| Description | VAR | satır/kayıt açıklaması (description) · teslim-alinmamis |  |
| Balance | KISMEN | sipariş − kabul |  |
| Currency | KISMEN | po.currency | veri var, bu karşılık raporda/listede sütun yok |
| Total Amount | KISMEN | miktar × birim fiyat | veri var, bu karşılık raporda/listede sütun yok |
| Tot. Rec. Amount | KISMEN | miktar × inventory_items.unit_price | veri var, bu karşılık raporda/listede sütun yok |
| PO Qty | VAR | po_lines.qty · teslim-alinmamis |  |
| Received Qty. | VAR | stock_moves (mal kabul) · teslim-alinmamis |  |
| Phys. UoM | KISMEN | inventory_items.unit | veri var, bu karşılık raporda/listede sütun yok |
| Official Rec. Qty. | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off. UoM | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Unit Price | KISMEN | po_lines.unit_price | veri var, bu karşılık raporda/listede sütun yok |
| PO # | VAR | po.number · teslim-alinmamis |  |
| PO Status | KISMEN | po.status | veri var, bu karşılık raporda/listede sütun yok |
| PO Date | KISMEN | po.created_at | veri var, bu karşılık raporda/listede sütun yok |
| Material Type | KISMEN | po_lines.material_type (sabit liste: kalıcı, sarf, hizmet, taşeron…) | veri var, bu karşılık raporda/listede sütun yok |
| Classification #1 | YOK | — | malzeme sınıflandırma 1/2 alanı yok (envanterde serbest ek bilgi 1–4 var) |
| Classification #2 | YOK | — | malzeme sınıflandırma 1/2 alanı yok (envanterde serbest ek bilgi 1–4 var) |
| Subdivision | YOK | — | alt bölüm alanı yok (yalnız bölüm/division) |

### Reports/RFQ Reports/RFQ Tracking Report.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| RFQ # | VAR | rfq.number · /app/rfq + rfq-teklifci |  |
| RFQ # | VAR | rfq.number · /app/rfq + rfq-teklifci |  |
| Title | VAR | belge başlığı (title) · /app/rfq + rfq-teklifci |  |
| Status | VAR | status · /app/rfq + rfq-teklifci |  |
| Status Change Date | YOK | — | RFQ durum değişim tarihi alanı yok |
| Competitive RFQ | KISMEN | rfq.rfq_type | veri var, bu karşılık raporda/listede sütun yok |
| Opening Date | VAR | rfq.created_at · /app/rfq |  |
| Originator | KISMEN | rfq.created_by | listede yok |
| EAuction No | YOK | — | ayrı e-ihale numarası tutulmuyor |
| Bid Due Date | KISMEN | rfq.due_date | veri var, bu karşılık raporda/listede sütun yok |
| Invited | VAR | rfq_vendors sayısı · /app/rfq + rfq-teklifci |  |
| Bidders | VAR | teklif veren sayısı · /app/rfq + rfq-teklifci |  |
| Success % | KISMEN | teklif veren ÷ davetli | veri var, bu karşılık raporda/listede sütun yok |
| First/Second Ratio % | KISMEN | 1. ve 2. teklif oranı (rfq_quotes) | veri var, bu karşılık raporda/listede sütun yok |
| In PO Percentage % | KISMEN | PO’ya dönen kalem ÷ RFQ kalemi | veri var, bu karşılık raporda/listede sütun yok |
| (boş) | YOK | — | boş başlık |

### Reports/Shipment Reports/AllContainers_2026-12-20_19-03-10-900.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Project Code | KISMEN | projects.job_no | veri var, bu karşılık raporda/listede sütun yok |
| SCN | KISMEN | shipments.scn | veri var, bu karşılık raporda/listede sütun yok |
| Consignment Number | KISMEN | consignments.number | veri var, bu karşılık raporda/listede sütun yok |
| Voyage | VAR | voyages.name · konteyner-tum |  |
| ContainerNo | VAR | containers.container_no · konteyner-tum |  |
| Content | KISMEN | container içindeki paketler (packs/pack_items) | veri var, bu karşılık raporda/listede sütun yok |
| ATA Port | VAR | consignments.ata_port · konteyner-tum |  |
| Vehicle Info | KISMEN | consignments.vehicle_info | veri var, bu karşılık raporda/listede sütun yok |
| Means of Transport | KISMEN | consignments.transport_mode | veri var, bu karşılık raporda/listede sütun yok |
| Container Type | VAR | containers.container_type / iso_type · konteyner-tum |  |
| Allowance (days) | VAR | containers.allowance_days · konteyner-tum |  |
| Container Status | KISMEN | at_site + export_date (türetilir) | veri var, bu karşılık raporda/listede sütun yok |
| Export Date | VAR | containers.export_date · konteyner-tum |  |
| ATD | KISMEN | consignments.atd | veri var, bu karşılık raporda/listede sütun yok |
| ATA Jobsite | KISMEN | consignments.ata | veri var, bu karşılık raporda/listede sütun yok |
| Shipment Type | KISMEN | consignments.shipment_type | veri var, bu karşılık raporda/listede sütun yok |

### Reports/Shipment Reports/AtThePort_2026-12-20_19-03-10-900.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Project Code | KISMEN | projects.job_no | veri var, bu karşılık raporda/listede sütun yok |
| SCN | VAR | shipments.scn · sevk-at_port |  |
| Consignment # | VAR | consignments.number · sevk-at_port |  |
| Vehicle Info | KISMEN | consignments.vehicle_info | veri var, bu karşılık raporda/listede sütun yok |
| Voyage | VAR | voyages.name · sevk-at_port |  |
| SCN Date | KISMEN | shipments.created_at | veri var, bu karşılık raporda/listede sütun yok |
| PO # | VAR | po.number · sevk-at_port |  |
| Description | VAR | satır/kayıt açıklaması (description) · sevk-at_port |  |
| Vendor | VAR | vendors.name (po.vendor_id) · sevk-at_port |  |
| Contract Split | KISMEN | consignments.contract_split | veri var, bu karşılık raporda/listede sütun yok |
| Incoterms | KISMEN | shipments.incoterm_code | veri var, bu karşılık raporda/listede sütun yok |
| Origin Country | KISMEN | voyages.origin_country | veri var, bu karşılık raporda/listede sütun yok |
| Means of Transport | KISMEN | consignments.transport_mode | veri var, bu karşılık raporda/listede sütun yok |
| Gross W. | VAR | shipments.gross_weight · sevk-at_port |  |
| Gross W. Unit | KISMEN | shipments.weight_unit | veri var, bu karşılık raporda/listede sütun yok |
| ETD | KISMEN | consignments.etd | veri var, bu karşılık raporda/listede sütun yok |
| ATD | KISMEN | consignments.atd | veri var, bu karşılık raporda/listede sütun yok |
| ETA Port | VAR | consignments.eta_port · sevk-at_port |  |
| ATA Port | KISMEN | consignments.ata_port | veri var, bu karşılık raporda/listede sütun yok |
| ETA | VAR | consignments.eta · sevk-at_port |  |
| ATA | KISMEN | consignments.ata | veri var, bu karşılık raporda/listede sütun yok |
| Package Numbers | KISMEN | packs.pack_no | veri var, bu karşılık raporda/listede sütun yok |
| Container Numbers | KISMEN | containers.container_no | veri var, bu karşılık raporda/listede sütun yok |
| Shipment Type | KISMEN | consignments.shipment_type | veri var, bu karşılık raporda/listede sütun yok |
| From | KISMEN | consignments.from_place | veri var, bu karşılık raporda/listede sütun yok |
| To | KISMEN | consignments.to_place | veri var, bu karşılık raporda/listede sütun yok |

### Reports/Shipment Reports/AtTheSiteContainers_2026-12-20_19-03-10-900.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Project Code | KISMEN | projects.job_no | veri var, bu karşılık raporda/listede sütun yok |
| SCN | KISMEN | shipments.scn | veri var, bu karşılık raporda/listede sütun yok |
| Consignment Number | KISMEN | consignments.number | veri var, bu karşılık raporda/listede sütun yok |
| Voyage | VAR | voyages.name · konteyner-tum |  |
| ContainerNo | VAR | containers.container_no · konteyner-tum |  |
| Content | KISMEN | container içindeki paketler (packs/pack_items) | veri var, bu karşılık raporda/listede sütun yok |
| ATA Port | VAR | consignments.ata_port · konteyner-tum |  |
| Vehicle Info | KISMEN | consignments.vehicle_info | veri var, bu karşılık raporda/listede sütun yok |
| Means of Transport | KISMEN | consignments.transport_mode | veri var, bu karşılık raporda/listede sütun yok |
| Container Type | VAR | containers.container_type / iso_type · konteyner-tum |  |
| Allowance (days) | VAR | containers.allowance_days · konteyner-tum |  |
| Container Status | KISMEN | at_site + export_date (türetilir) | veri var, bu karşılık raporda/listede sütun yok |
| Export Date | VAR | containers.export_date · konteyner-tum |  |
| ATD | KISMEN | consignments.atd | veri var, bu karşılık raporda/listede sütun yok |
| ATA Jobsite | KISMEN | consignments.ata | veri var, bu karşılık raporda/listede sütun yok |
| Shipment Type | KISMEN | consignments.shipment_type | veri var, bu karşılık raporda/listede sütun yok |

### Reports/Shipment Reports/AtTheSite_2026-12-20_19-03-10-900.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Project Code | KISMEN | projects.job_no | veri var, bu karşılık raporda/listede sütun yok |
| SCN | VAR | shipments.scn · sevk-at_site |  |
| Consignment # | VAR | consignments.number · sevk-at_site |  |
| Vehicle Info | KISMEN | consignments.vehicle_info | veri var, bu karşılık raporda/listede sütun yok |
| Voyage | VAR | voyages.name · sevk-at_site |  |
| SCN Date | KISMEN | shipments.created_at | veri var, bu karşılık raporda/listede sütun yok |
| PO # | VAR | po.number · sevk-at_site |  |
| Description | VAR | satır/kayıt açıklaması (description) · sevk-at_site |  |
| Vendor | VAR | vendors.name (po.vendor_id) · sevk-at_site |  |
| Contract Split | KISMEN | consignments.contract_split | veri var, bu karşılık raporda/listede sütun yok |
| Incoterms | KISMEN | shipments.incoterm_code | veri var, bu karşılık raporda/listede sütun yok |
| Origin Country | KISMEN | voyages.origin_country | veri var, bu karşılık raporda/listede sütun yok |
| Means of Transport | KISMEN | consignments.transport_mode | veri var, bu karşılık raporda/listede sütun yok |
| Gross W. | VAR | shipments.gross_weight · sevk-at_site |  |
| Gross W. Unit | KISMEN | shipments.weight_unit | veri var, bu karşılık raporda/listede sütun yok |
| ETD | KISMEN | consignments.etd | veri var, bu karşılık raporda/listede sütun yok |
| ATD | KISMEN | consignments.atd | veri var, bu karşılık raporda/listede sütun yok |
| ETA Port | VAR | consignments.eta_port · sevk-at_site |  |
| ATA Port | KISMEN | consignments.ata_port | veri var, bu karşılık raporda/listede sütun yok |
| ETA | VAR | consignments.eta · sevk-at_site |  |
| ATA | KISMEN | consignments.ata | veri var, bu karşılık raporda/listede sütun yok |
| Package Numbers | KISMEN | packs.pack_no | veri var, bu karşılık raporda/listede sütun yok |
| Container Numbers | KISMEN | containers.container_no | veri var, bu karşılık raporda/listede sütun yok |
| Shipment Type | KISMEN | consignments.shipment_type | veri var, bu karşılık raporda/listede sütun yok |
| From | KISMEN | consignments.from_place | veri var, bu karşılık raporda/listede sütun yok |
| To | KISMEN | consignments.to_place | veri var, bu karşılık raporda/listede sütun yok |

### Reports/Shipment Reports/EGPS_ShipmentRatio_2026-12-20_19-04-20-947.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| PO NO | KISMEN | po.number | veri var, rapor yok |
| Project Code | KISMEN | projects.job_no | veri var, rapor yok |
| PO ETD | KISMEN | consignments.etd (sevkiyattan) | PO üzerinde ayrı planlı ETD yok |
| Vendor | KISMEN | vendors.name (po.vendor_id) | veri var, rapor yok |
| PO Title | KISMEN | po.title | veri var, rapor yok |
| Shipped Ratio (USD) % | KISMEN | pack_items.qty ÷ po_lines.qty | veri var, rapor yok |
| Originator | KISMEN | po.originator | rapor yok |
| PO Closure Date | YOK | — | kapanış tarihi alanı yok (yalnız kapanış sebebi) |
| PO Amount | KISMEN | po_lines toplamı (v_po.net_total) | veri var, rapor yok |
| Original Currency | KISMEN | po.currency | veri var, rapor yok |

### Reports/Shipment Reports/EGPS_Shipment_Statistics_20261220040421.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| ReadyToShip | KISMEN | shipments.status sayısı | /app/shipments ekranında durum sayacı; proje kırılımlı çıktı yok |
| OnTheWay | KISMEN | shipments.status sayısı | /app/shipments ekranında durum sayacı; proje kırılımlı çıktı yok |
| AtThePort | KISMEN | shipments.status sayısı | /app/shipments ekranında durum sayacı; proje kırılımlı çıktı yok |
| AtTheSite | KISMEN | shipments.status sayısı | /app/shipments ekranında durum sayacı; proje kırılımlı çıktı yok |
| ProjectID | KISMEN | projects.id (iç kimlik) | veri var, rapor yok |
| ProjectCode | KISMEN | projects.job_no | veri var, rapor yok |

### Reports/Shipment Reports/OnTheWay_2026-12-20_19-03-10-900.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Project Code | KISMEN | projects.job_no | veri var, bu karşılık raporda/listede sütun yok |
| SCN | VAR | shipments.scn · sevk-on_way |  |
| Consignment # | VAR | consignments.number · sevk-on_way |  |
| Vehicle Info | KISMEN | consignments.vehicle_info | veri var, bu karşılık raporda/listede sütun yok |
| Voyage | VAR | voyages.name · sevk-on_way |  |
| SCN Date | KISMEN | shipments.created_at | veri var, bu karşılık raporda/listede sütun yok |
| PO # | VAR | po.number · sevk-on_way |  |
| Description | VAR | satır/kayıt açıklaması (description) · sevk-on_way |  |
| Vendor | VAR | vendors.name (po.vendor_id) · sevk-on_way |  |
| Contract Split | KISMEN | consignments.contract_split | veri var, bu karşılık raporda/listede sütun yok |
| Incoterms | KISMEN | shipments.incoterm_code | veri var, bu karşılık raporda/listede sütun yok |
| Origin Country | KISMEN | voyages.origin_country | veri var, bu karşılık raporda/listede sütun yok |
| Means of Transport | KISMEN | consignments.transport_mode | veri var, bu karşılık raporda/listede sütun yok |
| Gross W. | VAR | shipments.gross_weight · sevk-on_way |  |
| Gross W. Unit | KISMEN | shipments.weight_unit | veri var, bu karşılık raporda/listede sütun yok |
| ETD | KISMEN | consignments.etd | veri var, bu karşılık raporda/listede sütun yok |
| ATD | KISMEN | consignments.atd | veri var, bu karşılık raporda/listede sütun yok |
| ETA Port | VAR | consignments.eta_port · sevk-on_way |  |
| ATA Port | KISMEN | consignments.ata_port | veri var, bu karşılık raporda/listede sütun yok |
| ETA | VAR | consignments.eta · sevk-on_way |  |
| ATA | KISMEN | consignments.ata | veri var, bu karşılık raporda/listede sütun yok |
| Package Numbers | KISMEN | packs.pack_no | veri var, bu karşılık raporda/listede sütun yok |
| Container Numbers | KISMEN | containers.container_no | veri var, bu karşılık raporda/listede sütun yok |
| Shipment Type | KISMEN | consignments.shipment_type | veri var, bu karşılık raporda/listede sütun yok |
| From | KISMEN | consignments.from_place | veri var, bu karşılık raporda/listede sütun yok |
| To | KISMEN | consignments.to_place | veri var, bu karşılık raporda/listede sütun yok |

### Reports/Shipment Reports/ReadyToShip_2026-12-20_19-03-10-900.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Project Code | KISMEN | projects.job_no | veri var, bu karşılık raporda/listede sütun yok |
| SCN | VAR | shipments.scn · sevk-ready |  |
| Consignment # | VAR | consignments.number · sevk-ready |  |
| Vehicle Info | KISMEN | consignments.vehicle_info | veri var, bu karşılık raporda/listede sütun yok |
| Voyage | VAR | voyages.name · sevk-ready |  |
| SCN Date | KISMEN | shipments.created_at | veri var, bu karşılık raporda/listede sütun yok |
| PO # | VAR | po.number · sevk-ready |  |
| Description | VAR | satır/kayıt açıklaması (description) · sevk-ready |  |
| Vendor | VAR | vendors.name (po.vendor_id) · sevk-ready |  |
| Contract Split | KISMEN | consignments.contract_split | veri var, bu karşılık raporda/listede sütun yok |
| Incoterms | KISMEN | shipments.incoterm_code | veri var, bu karşılık raporda/listede sütun yok |
| Origin Country | KISMEN | voyages.origin_country | veri var, bu karşılık raporda/listede sütun yok |
| Means of Transport | KISMEN | consignments.transport_mode | veri var, bu karşılık raporda/listede sütun yok |
| Gross W. | VAR | shipments.gross_weight · sevk-ready |  |
| Gross W. Unit | KISMEN | shipments.weight_unit | veri var, bu karşılık raporda/listede sütun yok |
| ETD | KISMEN | consignments.etd | veri var, bu karşılık raporda/listede sütun yok |
| ATD | KISMEN | consignments.atd | veri var, bu karşılık raporda/listede sütun yok |
| ETA Port | VAR | consignments.eta_port · sevk-ready |  |
| ATA Port | KISMEN | consignments.ata_port | veri var, bu karşılık raporda/listede sütun yok |
| ETA | VAR | consignments.eta · sevk-ready |  |
| ATA | KISMEN | consignments.ata | veri var, bu karşılık raporda/listede sütun yok |
| Package Numbers | KISMEN | packs.pack_no | veri var, bu karşılık raporda/listede sütun yok |
| Container Numbers | KISMEN | containers.container_no | veri var, bu karşılık raporda/listede sütun yok |
| Shipment Type | KISMEN | consignments.shipment_type | veri var, bu karşılık raporda/listede sütun yok |
| From | KISMEN | consignments.from_place | veri var, bu karşılık raporda/listede sütun yok |
| To | KISMEN | consignments.to_place | veri var, bu karşılık raporda/listede sütun yok |

### Reports/Shipment Reports/ShipmentPoPriced_2026-12-20_19_04_26.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| PO # | KISMEN | po.number | veri var, rapor yok |
| SCN | KISMEN | shipments.scn | veri var, rapor yok |
| Voyage # | KISMEN | voyages.name | veri var, rapor yok |
| ContainerNo | KISMEN | containers.container_no | veri var, rapor yok |
| Item Desc. | KISMEN | po_lines.description | veri var, rapor yok |
| Project Code | KISMEN | projects.job_no | veri var, rapor yok |
| Vendor | KISMEN | vendors.name (po.vendor_id) | veri var, rapor yok |
| Schedule-B | YOK | — | ihracat/gümrük sınıf kodu alanı yok |
| ECCN-xxx | YOK | — | ihracat/gümrük sınıf kodu alanı yok |
| Item # | KISMEN | mr_lines.item_no | veri var, rapor yok |
| Unit Price | KISMEN | po_lines.unit_price | veri var, rapor yok |
| Currency Code | KISMEN | po.currency | veri var, rapor yok |
| UoM | KISMEN | inventory_items.unit | veri var, rapor yok |
| PO Qty | KISMEN | po_lines.qty | veri var, rapor yok |
| Shipped Quantity | KISMEN | pack_items.qty | veri var, rapor yok |
| Item Amount | KISMEN | miktar × birim fiyat | veri var, rapor yok |
| SCN Qty | KISMEN | pack_items.qty | veri var, rapor yok |
| Buyer | KISMEN | mr_lines.buyer / po_lines.buyer | veri var, rapor yok |
| PO Title | KISMEN | po.title | veri var, rapor yok |
| SCN Remarks | KISMEN | shipments.remarks | veri var, rapor yok |

### Reports/Shipment Reports/ShipmentTotalSummary_2026-12-20_19_04_26.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Container | KISMEN | containers.container_no | veri var, rapor yok |
| SCN | KISMEN | shipments.scn | veri var, rapor yok |
| Description | KISMEN | shipments.description | rapor yok |
| Vendor | KISMEN | vendors.name (po.vendor_id) | veri var, rapor yok |
| Total SCN Value | KISMEN | paketlenen miktar × PO fiyatı | veri var, rapor yok |
| Curr. | KISMEN | po.currency | veri var, rapor yok |
| Vehicle | KISMEN | consignments.vehicle_info | veri var, rapor yok |
| Waybill Number | KISMEN | consignments.number (konşimento no) | veri var, rapor yok |
| Project Code | KISMEN | projects.job_no | veri var, rapor yok |

### Reports/Shipment Reports/ShipmentWithScn_2026-12-20_19_04_27.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Project | KISMEN | projects.job_no | veri var, rapor yok |
| PO # | KISMEN | po.number | veri var, rapor yok |
| PO Rev. No | KISMEN | po.rev | veri var, rapor yok |
| PO ETD | KISMEN | consignments.etd (sevkiyattan) | PO üzerinde ayrı planlı ETD yok |
| PO ROS | KISMEN | ros_date (MR/PO satırı) | veri var, rapor yok |
| SCN | KISMEN | shipments.scn | veri var, rapor yok |
| Item Description | KISMEN | po_lines.description | veri var, rapor yok |
| Vendor | KISMEN | vendors.name (po.vendor_id) | veri var, rapor yok |
| Voyage # | KISMEN | voyages.name | veri var, rapor yok |
| Line Item # | KISMEN | po_lines.item_no / id | veri var, rapor yok |
| Unit Price | KISMEN | po_lines.unit_price | veri var, rapor yok |
| Currency | KISMEN | po.currency | veri var, rapor yok |
| Unit | KISMEN | birim (unit) | veri var, rapor yok |
| PO Qty | KISMEN | po_lines.qty | veri var, rapor yok |
| PO Total Amount | KISMEN | miktar × birim fiyat | veri var, rapor yok |
| Shipped Ratio | KISMEN | pack_items.qty ÷ po_lines.qty | veri var, rapor yok |
| Shipped Total Amount | KISMEN | paketlenen miktar × birim fiyat | veri var, rapor yok |
| Cost Code | KISMEN | po_lines.cost_code | veri var, rapor yok |
| MR # | KISMEN | mr.number | veri var, rapor yok |
| MR # | KISMEN | mr.number | veri var, rapor yok |
| MR Rev No | KISMEN | mr.rev / mr_lines.rev | veri var, rapor yok |
| Shipped Quantity | KISMEN | pack_items.qty | veri var, rapor yok |
| Qty Balance | KISMEN | sipariş − sevk/kabul | veri var, rapor yok |
| Shipped Amount | KISMEN | paketlenen miktar × birim fiyat | veri var, rapor yok |
| PO Title | KISMEN | po.title | veri var, rapor yok |
| Origin Country | KISMEN | voyages.origin_country | veri var, rapor yok |
| Origin City | KISMEN | voyages.origin_city | veri var, rapor yok |
| Means of Trn. | KISMEN | consignments.transport_mode | veri var, rapor yok |
| Vehicle | KISMEN | consignments.vehicle_info | veri var, rapor yok |
| ETD | KISMEN | consignments.etd | veri var, rapor yok |
| ATD | KISMEN | consignments.atd | veri var, rapor yok |
| ETA Port | KISMEN | consignments.eta_port | veri var, rapor yok |
| ATA Port | KISMEN | consignments.ata_port | veri var, rapor yok |
| ETA Jobsite | KISMEN | consignments.eta | veri var, rapor yok |
| ATA Jobsite | KISMEN | consignments.ata | veri var, rapor yok |
| Remarks | KISMEN | remarks | veri var, rapor yok |

### Reports/Warehouse Reports/EGPS_Warehouse_MaterialDelivery_20261220041106.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Receive Date | VAR | stock_docs.doc_date (mal kabul) · teslimler |  |
| MR No. | KISMEN | mr.number | veri var, bu karşılık raporda/listede sütun yok |
| PO No. | VAR | po.number · teslimler |  |
| MR Date | KISMEN | mr.created_at | veri var, bu karşılık raporda/listede sütun yok |
| PO Date | KISMEN | po.created_at | veri var, bu karşılık raporda/listede sütun yok |
| Receipt  No | VAR | stock_docs.number · teslimler |  |
| Reserve ID | KISMEN | inventory_items.inv_no (ImeceOS “envanter no”) | veri var, bu karşılık raporda/listede sütun yok |
| Material Type | KISMEN | po_lines.material_type (sabit liste: kalıcı, sarf, hizmet, taşeron…) | veri var, bu karşılık raporda/listede sütun yok |
| Classification #1 | YOK | — | malzeme sınıflandırma 1/2 alanı yok (envanterde serbest ek bilgi 1–4 var) |
| Classification #2 | YOK | — | malzeme sınıflandırma 1/2 alanı yok (envanterde serbest ek bilgi 1–4 var) |
| Description | VAR | satır/kayıt açıklaması (description) · teslimler |  |
| MR Qty | KISMEN | mr_lines.qty | veri var, bu karşılık raporda/listede sütun yok |
| MR UoM | KISMEN | mr_lines.unit | veri var, bu karşılık raporda/listede sütun yok |
| Reserve Qty. | KISMEN | inventory_items.qty | veri var, bu karşılık raporda/listede sütun yok |
| Tot.Rec.Qty | KISMEN | stock_moves (mal kabul) | veri var, bu karşılık raporda/listede sütun yok |
| Received Qty. | VAR | stock_moves (mal kabul) · teslimler |  |
| UnRecv. Q-ty | KISMEN | sipariş − kabul | veri var, bu karşılık raporda/listede sütun yok |
| UoM | VAR | inventory_items.unit · teslimler |  |
| Resrv. Off.  Q-ty | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off. Tot. Rec. Qty. | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Official Rec. Qty. | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off. UnRecv. Q-ty | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off. UoM | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Project Code | KISMEN | projects.job_no | veri var, bu karşılık raporda/listede sütun yok |
| Stock Code | KISMEN | stock_code (MR/PO satırı, envanter) | veri var, bu karşılık raporda/listede sütun yok |
| Cost Code | KISMEN | po_lines.cost_code | veri var, bu karşılık raporda/listede sütun yok |
| Currency | KISMEN | po.currency | veri var, bu karşılık raporda/listede sütun yok |
| Unit Price | KISMEN | po_lines.unit_price | veri var, bu karşılık raporda/listede sütun yok |
| Total Amount | KISMEN | miktar × birim fiyat | veri var, bu karşılık raporda/listede sütun yok |
| Buyer | KISMEN | mr_lines.buyer / po_lines.buyer | veri var, bu karşılık raporda/listede sütun yok |
| MR Originator | KISMEN | mr.originator | veri var, bu karşılık raporda/listede sütun yok |
| Title | KISMEN | mr.title |  |
| Remarks | KISMEN | remarks | veri var, bu karşılık raporda/listede sütun yok |
| B.L.I.O. | KISMEN | mr.budget_item | veri var, bu karşılık raporda/listede sütun yok |
| Manufacturer | KISMEN | manufacturer | veri var, bu karşılık raporda/listede sütun yok |
| Delivery Note | VAR | stock_docs.delivery_note_no · teslimler |  |
| Invoice # | VAR | stock_docs.invoice_no · teslimler |  |
| Supplier | KISMEN | vendors.name (po.vendor_id) | veri var, bu karşılık raporda/listede sütun yok |
| Section | KISMEN | stock_moves.section (serbest metin) | veri var, bu karşılık raporda/listede sütun yok |
| Receipt Note | KISMEN | stock_docs.notes | veri var, bu karşılık raporda/listede sütun yok |
| Receipt Item Note | KISMEN | stock_moves.notes | veri var, bu karşılık raporda/listede sütun yok |
| POLine ID | KISMEN | po_lines.item_no / id | veri var, bu karşılık raporda/listede sütun yok |
| Received By | KISMEN | stock_docs.received_by | veri var, bu karşılık raporda/listede sütun yok |
| Location | KISMEN | locations.code | veri var, bu karşılık raporda/listede sütun yok |
| Warehouse Name | KISMEN | warehouses.name/code | veri var, bu karşılık raporda/listede sütun yok |

### Reports/Warehouse Reports/EGPS_Warehouse_VendorReturn_2026-12-20_19-22-40-339.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Vendor Return # | VAR | stock_docs.number (vendor_return) · tedarikci-iade |  |
| Return Date | VAR | stock_docs.doc_date · tedarikci-iade |  |
| Returned By | VAR | stock_docs.returned_by · tedarikci-iade |  |
| Reserve No. | KISMEN | inventory_items.inv_no (ImeceOS “envanter no”) | veri var, bu karşılık raporda/listede sütun yok |
| PO # | KISMEN | po.number | veri var, bu karşılık raporda/listede sütun yok |
| Item Description | VAR | po_lines.description · tedarikci-iade |  |
| Vendor Name | VAR | vendors.name (po.vendor_id) · tedarikci-iade |  |
| Material Code | KISMEN | stock_code (MR/PO satırı, envanter) | veri var, bu karşılık raporda/listede sütun yok |
| Notes | KISMEN | notes | veri var, bu karşılık raporda/listede sütun yok |
| Q-ty | VAR | stock_moves.qty · tedarikci-iade |  |
| UoM | KISMEN | inventory_items.unit | veri var, bu karşılık raporda/listede sütun yok |
| Off. Q-ty | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off. UoM | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |

### Reports/Warehouse Reports/LocationBased_2026-12-20_19_19_19.xlsx
(Lokasyon bazlı, fiyatlı – toplam girişli)

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Warehouse | VAR | warehouses.name/code · rapor “stok” |  |
| Location | VAR | locations.code · rapor “stok” |  |
| Expr.Date | KISMEN | stock_moves.expiry_date | veri var, bu karşılık raporda/listede sütun yok |
| Lot # | YOK | — | lot/parti numarası alanı yok |
| Stock Code | KISMEN | stock_code (MR/PO satırı, envanter) | veri var, bu karşılık raporda/listede sütun yok |
| Classification #1 | YOK | — | malzeme sınıflandırma 1/2 alanı yok (envanterde serbest ek bilgi 1–4 var) |
| Classification #2 | YOK | — | malzeme sınıflandırma 1/2 alanı yok (envanterde serbest ek bilgi 1–4 var) |
| Item Description | VAR | po_lines.description · rapor “stok” |  |
| Resrv.# | VAR | inventory_items.inv_no (ImeceOS “envanter no”) · rapor “stok” |  |
| Reserve Qty. | KISMEN | inventory_items.qty | veri var, bu karşılık raporda/listede sütun yok |
| Rec. Qty. | KISMEN | stock_moves (mal kabul) | veri var, bu karşılık raporda/listede sütun yok |
| In.Transfer Qty. | KISMEN | stock_moves (transfer belgeleri) | veri var, bu karşılık raporda/listede sütun yok |
| Out.Transfer Qty. | KISMEN | stock_moves (transfer belgeleri) | veri var, bu karşılık raporda/listede sütun yok |
| In.Total Qty. | KISMEN | stock_moves (transfer belgeleri) | veri var, bu karşılık raporda/listede sütun yok |
| Withdrawn Qty. | KISMEN | stock_moves (çıkış/zimmet) | veri var, bu karşılık raporda/listede sütun yok |
| Rsrv.InStock Qty. | VAR | stock_balance · rapor “stok” |  |
| Rsrv. UoM | VAR | inventory_items.unit · rapor “stok” |  |
| Off. Res. Qty. | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Official Rec. Qty. | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off.In.Transfer Qty. | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off.Out.Transfer Qty. | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off.In.Total Qty. | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off.Withdrawn Qty. | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off. Res. InStock Qty. | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off.Rsrv.UoM | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| PO # | KISMEN | po.number | veri var, bu karşılık raporda/listede sütun yok |
| Material Type | KISMEN | po_lines.material_type (sabit liste: kalıcı, sarf, hizmet, taşeron…) | veri var, bu karşılık raporda/listede sütun yok |
| PO Item # | KISMEN | po_lines.item_no / id | veri var, bu karşılık raporda/listede sütun yok |
| PO Qty | KISMEN | po_lines.qty | veri var, bu karşılık raporda/listede sütun yok |
| PO Unit | KISMEN | po_lines.unit | veri var, bu karşılık raporda/listede sütun yok |
| Unit Price | KISMEN | po_lines.unit_price | veri var, bu karşılık raporda/listede sütun yok |
| Total Price | KISMEN | miktar × birim fiyat | veri var, bu karşılık raporda/listede sütun yok |
| InStock Tot. Price | KISMEN | stok miktarı × birim fiyat | veri var, bu karşılık raporda/listede sütun yok |
| Unit Price Def. Curr. | KISMEN | exchange_rates ile çevrim | raporlama birimine/USD’ye çevrilmiş stok fiyatı gösterilmiyor |
| Total Price Def. Curr. | KISMEN | exchange_rates ile çevrim | raporlama birimine/USD’ye çevrilmiş stok fiyatı gösterilmiyor |
| InStock Tot. Price Def. Curr. | KISMEN | exchange_rates ile çevrim | raporlama birimine/USD’ye çevrilmiş stok fiyatı gösterilmiyor |
| Curr. | KISMEN | po.currency | veri var, bu karşılık raporda/listede sütun yok |
| PO Cost Code | KISMEN | po_lines.cost_code | veri var, bu karşılık raporda/listede sütun yok |
| Supp. Part No | KISMEN | supplier_part_no | veri var, bu karşılık raporda/listede sütun yok |

### Reports/Warehouse Reports/LocationBased_2026-12-20_19_19_20.xlsx
(Lokasyon bazlı, fiyatlı – USD sütunlu)

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Warehouse | VAR | warehouses.name/code · rapor “stok” |  |
| Location | VAR | locations.code · rapor “stok” |  |
| Expr.Date | KISMEN | stock_moves.expiry_date | veri var, bu karşılık raporda/listede sütun yok |
| Lot # | YOK | — | lot/parti numarası alanı yok |
| Stock Code | KISMEN | stock_code (MR/PO satırı, envanter) | veri var, bu karşılık raporda/listede sütun yok |
| Classification #1 | YOK | — | malzeme sınıflandırma 1/2 alanı yok (envanterde serbest ek bilgi 1–4 var) |
| Classification #2 | YOK | — | malzeme sınıflandırma 1/2 alanı yok (envanterde serbest ek bilgi 1–4 var) |
| Item Description | VAR | po_lines.description · rapor “stok” |  |
| Resrv.# | VAR | inventory_items.inv_no (ImeceOS “envanter no”) · rapor “stok” |  |
| Reserve Qty. | KISMEN | inventory_items.qty | veri var, bu karşılık raporda/listede sütun yok |
| Rec. Qty. | KISMEN | stock_moves (mal kabul) | veri var, bu karşılık raporda/listede sütun yok |
| In.Transfer Qty. | KISMEN | stock_moves (transfer belgeleri) | veri var, bu karşılık raporda/listede sütun yok |
| Out.Transfer Qty. | KISMEN | stock_moves (transfer belgeleri) | veri var, bu karşılık raporda/listede sütun yok |
| Withdrawn Qty. | KISMEN | stock_moves (çıkış/zimmet) | veri var, bu karşılık raporda/listede sütun yok |
| Rsrv.InStock Qty. | VAR | stock_balance · rapor “stok” |  |
| Rsrv. UoM | VAR | inventory_items.unit · rapor “stok” |  |
| Off. Res. Qty. | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Official Rec. Qty. | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off.In.Transfer Qty. | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off.Out.Transfer Qty. | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off.Withdrawn Qty. | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off. Res. InStock Qty. | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off.Rsrv.UoM | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| PO # | KISMEN | po.number | veri var, bu karşılık raporda/listede sütun yok |
| Material Type | KISMEN | po_lines.material_type (sabit liste: kalıcı, sarf, hizmet, taşeron…) | veri var, bu karşılık raporda/listede sütun yok |
| PO Item # | KISMEN | po_lines.item_no / id | veri var, bu karşılık raporda/listede sütun yok |
| PO Qty | KISMEN | po_lines.qty | veri var, bu karşılık raporda/listede sütun yok |
| PO Unit | KISMEN | po_lines.unit | veri var, bu karşılık raporda/listede sütun yok |
| Unit Price | KISMEN | po_lines.unit_price | veri var, bu karşılık raporda/listede sütun yok |
| Total Price | KISMEN | miktar × birim fiyat | veri var, bu karşılık raporda/listede sütun yok |
| InStock Tot. Price | KISMEN | stok miktarı × birim fiyat | veri var, bu karşılık raporda/listede sütun yok |
| Unit Price(USD) | KISMEN | exchange_rates ile çevrim | raporlama birimine/USD’ye çevrilmiş stok fiyatı gösterilmiyor |
| Total Price (USD) | KISMEN | exchange_rates ile çevrim | raporlama birimine/USD’ye çevrilmiş stok fiyatı gösterilmiyor |
| InStock Tot. Price (USD) | KISMEN | exchange_rates ile çevrim | raporlama birimine/USD’ye çevrilmiş stok fiyatı gösterilmiyor |
| Curr. | KISMEN | po.currency | veri var, bu karşılık raporda/listede sütun yok |
| PO Cost Code | KISMEN | po_lines.cost_code | veri var, bu karşılık raporda/listede sütun yok |
| Supp. Part No | KISMEN | supplier_part_no | veri var, bu karşılık raporda/listede sütun yok |

### Reports/Warehouse Reports/MaterialFlowChart_2026-12-20_19_19_17.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Stock Code | KISMEN | stock_code (MR/PO satırı, envanter) | veri var, bu karşılık raporda/listede sütun yok |
| MR # | KISMEN | mr.number | veri var, bu karşılık raporda/listede sütun yok |
| Originator | KISMEN | mr.originator | veri var, bu karşılık raporda/listede sütun yok |
| B.L.I.O. | KISMEN | mr.budget_item | veri var, bu karşılık raporda/listede sütun yok |
| Reserve ID | VAR | inventory_items.inv_no (ImeceOS “envanter no”) · malzeme-akis |  |
| Description | VAR | satır/kayıt açıklaması (description) · malzeme-akis |  |
| PO # | KISMEN | po.number | veri var, bu karşılık raporda/listede sütun yok |
| PO Date | KISMEN | po.created_at | veri var, bu karşılık raporda/listede sütun yok |
| Vendor | KISMEN | vendors.name (po.vendor_id) | veri var, bu karşılık raporda/listede sütun yok |
| Cost Code | KISMEN | po_lines.cost_code | veri var, bu karşılık raporda/listede sütun yok |
| MR Qty. | KISMEN | mr_lines.qty | veri var, bu karşılık raporda/listede sütun yok |
| MR UoM | KISMEN | mr_lines.unit | veri var, bu karşılık raporda/listede sütun yok |
| PO Qty | KISMEN | po_lines.qty | veri var, bu karşılık raporda/listede sütun yok |
| PO UoM | KISMEN | po_lines.unit | veri var, bu karşılık raporda/listede sütun yok |
| Transaction Type | KISMEN | stock_docs.doc_type | veri var, bu karşılık raporda/listede sütun yok |
| Transaction Nr. | KISMEN | stock_docs.number | veri var, bu karşılık raporda/listede sütun yok |
| Transaction Date | KISMEN | stock_docs.doc_date | veri var, bu karşılık raporda/listede sütun yok |
| Done By | KISMEN | stock_docs.created_by / issued_by | veri var, bu karşılık raporda/listede sütun yok |
| Requested By | KISMEN | stock_docs.requested_by | veri var, bu karşılık raporda/listede sütun yok |
| Phys. Trans. Qty. | KISMEN | stock_moves.qty | veri var, bu karşılık raporda/listede sütun yok |
| Phys. UoM | KISMEN | inventory_items.unit | veri var, bu karşılık raporda/listede sütun yok |
| Off. Trans. Qty #1 | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off. UoM #1 | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Unit Price | KISMEN | po_lines.unit_price | veri var, bu karşılık raporda/listede sütun yok |
| Curr. | KISMEN | po.currency | veri var, bu karşılık raporda/listede sütun yok |
| Transaction Amount | KISMEN | qty × fiyat | veri var, bu karşılık raporda/listede sütun yok |
| Total Amount | KISMEN | miktar × birim fiyat | veri var, bu karşılık raporda/listede sütun yok |

### Reports/Warehouse Reports/MrBasedStock_2026-12-20_19_19_22.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| MR # | KISMEN | mr.number | veri var, rapor yok |
| MR # | KISMEN | mr.number | veri var, rapor yok |
| MR Item # | KISMEN | mr_lines.item_no | veri var, rapor yok |
| MR Date | KISMEN | mr.created_at | veri var, rapor yok |
| Remarks | KISMEN | remarks | veri var, rapor yok |
| Title | KISMEN | belge başlığı (title) | veri var, rapor yok |
| MR Item Desc. | KISMEN | mr_lines.description | veri var, rapor yok |
| PO # | KISMEN | po.number | veri var, rapor yok |
| PO Item # | KISMEN | po_lines.item_no / id | veri var, rapor yok |
| PO Title | KISMEN | po.title | veri var, rapor yok |
| PO Item Description | KISMEN | po_lines.description | veri var, rapor yok |
| PO Qty | KISMEN | po_lines.qty | veri var, rapor yok |
| PO UoM | KISMEN | po_lines.unit | veri var, rapor yok |
| PO Unit Price | KISMEN | po_lines.unit_price | veri var, rapor yok |
| PO Tot. Price | KISMEN | miktar × birim fiyat | veri var, rapor yok |
| PO Curr. | KISMEN | po.currency | veri var, rapor yok |
| Vendor | KISMEN | vendors.name (po.vendor_id) | veri var, rapor yok |
| PO Remarks | KISMEN | po.remarks | veri var, rapor yok |
| Last Payment Date | KISMEN | fin_payments.paid_on / invoices.paid_date | veri var, rapor yok |
| % Payment | KISMEN | ödemeler ÷ PO toplamı | veri var, rapor yok |
| To Be Inv. Qty. | KISMEN | sipariş − faturalanan (v_match) | veri var, rapor yok |
| To Be Rec. Qty. | KISMEN | sipariş − kabul | veri var, rapor yok |
| To Be Rec. Tot. Amount | KISMEN | kalan miktar × fiyat | veri var, rapor yok |
| Invoice # | KISMEN | stock_docs.invoice_no | veri var, rapor yok |
| Received Qty. | KISMEN | stock_moves (mal kabul) | veri var, rapor yok |
| With. Qty. | KISMEN | stock_moves (çıkış/zimmet) | veri var, rapor yok |
| Reserve Unit | KISMEN | inventory_items.unit | veri var, rapor yok |
| InStock Qty. | KISMEN | stock_balance | veri var, rapor yok |
| Warehouse | KISMEN | warehouses.name/code | veri var, rapor yok |
| Location | KISMEN | locations.code | veri var, rapor yok |
| Buyer | KISMEN | mr_lines.buyer / po_lines.buyer | veri var, rapor yok |
| MR Originator | KISMEN | mr.originator | veri var, rapor yok |
| Material Type | KISMEN | po_lines.material_type (sabit liste: kalıcı, sarf, hizmet, taşeron…) | veri var, rapor yok |

### Reports/Warehouse Reports/MrItemInquiry_2026-12-20_19_13_37.xlsx
(Depo raporları klasöründeki kopya)

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Project Code | VAR | projects.job_no · /app/requisitions/status |  |
| Originator | KISMEN | mr.originator | veri var, bu karşılık raporda/listede sütun yok |
| B.L.I.O. | KISMEN | mr.budget_item | veri var, bu karşılık raporda/listede sütun yok |
| MR # | VAR | mr.number · /app/requisitions/status |  |
| MR # | VAR | mr.number · /app/requisitions/status |  |
| Status | VAR | mr.status / aşama · /app/requisitions/status |  |
| No | VAR | satır no · /app/requisitions/status |  |
| MR Date | KISMEN | mr.created_at | veri var, bu karşılık raporda/listede sütun yok |
| ROS Date | VAR | ros_date (MR/PO satırı) · /app/requisitions/status |  |
| Remarks | KISMEN | remarks | veri var, bu karşılık raporda/listede sütun yok |
| Title | KISMEN | belge başlığı (title) | veri var, bu karşılık raporda/listede sütun yok |
| Buyer Name | VAR | mr_lines.buyer / po_lines.buyer · /app/requisitions/status |  |
| PO # | VAR | po.number · /app/requisitions/status |  |
| PO Date | KISMEN | po.created_at | veri var, bu karşılık raporda/listede sütun yok |
| Vendor | VAR | vendors.name (po.vendor_id) · /app/requisitions/status |  |
| PO Line Item # | KISMEN | po_lines.item_no / id | veri var, bu karşılık raporda/listede sütun yok |
| Stock Code | VAR | stock_code (MR/PO satırı, envanter) · /app/requisitions/status |  |
| Cost Code | KISMEN | po_lines.cost_code | veri var, bu karşılık raporda/listede sütun yok |
| Description | VAR | satır/kayıt açıklaması (description) · /app/requisitions/status |  |
| MR Qty | VAR | mr_lines.qty · /app/requisitions/status |  |
| MR UoM | VAR | mr_lines.unit · /app/requisitions/status |  |
| PO Qty | KISMEN | po_lines.qty | veri var, bu karşılık raporda/listede sütun yok |
| PO UoM | KISMEN | po_lines.unit | veri var, bu karşılık raporda/listede sütun yok |
| Received Qty. | VAR | stock_moves (mal kabul) · /app/requisitions/status |  |
| Iss.Qty. | VAR | stock_moves (çıkış/zimmet) · /app/requisitions/status |  |
| Stck.Qty | KISMEN | stock_balance | veri var, bu karşılık raporda/listede sütun yok |
| Rsrv. UoM | KISMEN | inventory_items.unit | veri var, bu karşılık raporda/listede sütun yok |
| Official Rec. Qty. | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Official Issued Qty | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Official Stock Qty | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off. UoM | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Is Blocked? | KISMEN | mr.blocked / block_note | veri var, bu karşılık raporda/listede sütun yok |

### Reports/Warehouse Reports/Search Warehouse Transfer Items.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Trans.# | KISMEN | stock_docs.number (transfer) | veri var, rapor yok |
| Transfered By | KISMEN | stock_docs.transferred_by | veri var, rapor yok |
| Trans.Date | KISMEN | stock_docs.doc_date | veri var, rapor yok |
| Notes | KISMEN | notes | veri var, rapor yok |
| Project | KISMEN | stock_docs.project_id | dosyada iki kez (kaynak/hedef proje); belgede tek proje var |
| From Warehouse | KISMEN | stock_docs.warehouse_id / to_warehouse_id | veri var, rapor yok |
| From Location | KISMEN | stock_moves.location_id | veri var, rapor yok |
| From Expr.Date | KISMEN | stock_moves.expiry_date | veri var, rapor yok |
| From Lot # | YOK | — | lot numarası yok |
| Project | KISMEN | stock_docs.project_id | dosyada iki kez (kaynak/hedef proje); belgede tek proje var |
| To Warehouse | KISMEN | stock_docs.warehouse_id / to_warehouse_id | veri var, rapor yok |
| To Location | KISMEN | stock_moves.location_id | veri var, rapor yok |
| To Expr.Date | KISMEN | stock_moves.expiry_date | veri var, rapor yok |
| To Lot # | YOK | — | lot numarası yok |
| Description | KISMEN | inventory_items.description | kalem listesi yok |
| Quantity | KISMEN | stock_moves.qty | kalem listesi yok |
| In Stock | KISMEN | stock_balance | veri var, rapor yok |
| In Debit Qty. | KISMEN | açık zimmet miktarı | veri var, rapor yok |
| UoM | KISMEN | inventory_items.unit | veri var, rapor yok |
| Item Notes | KISMEN | notes | veri var, rapor yok |
| Stock Code | KISMEN | inventory_items.stock_code |  |

### Reports/Warehouse Reports/SlowMovingItemTotalReport_2026-12-20_19-17-23-468.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Warehouse Name | KISMEN | warehouses.name | depo bazlı toplam yok |
| Total Amount | KISMEN | v_wh_stock_health.stock_value | ekranda malzeme bazında; depo toplamı yok |
| Currency Code | KISMEN | inventory_items.currency | değer para birimine ayrılmadan toplanıyor |

### Reports/Warehouse Reports/WarehouseDebitReport_2026-12-20_19_13_36.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Reserve | KISMEN | inventory_items.inv_no | raporda yok |
| No | VAR | stock_docs.number · zimmet | “No” alanının anlamı belge no varsayıldı |
| Date | VAR | stock_docs.doc_date · zimmet |  |
| Requested By | VAR | stock_docs.requested_by · zimmet |  |
| Notes | KISMEN | notes | veri var, bu karşılık raporda/listede sütun yok |
| Serial# | KISMEN | stock_moves.serial_no | veri var, bu karşılık raporda/listede sütun yok |
| Description | VAR | satır/kayıt açıklaması (description) · zimmet |  |
| Stock Code | KISMEN | stock_code (MR/PO satırı, envanter) | veri var, bu karşılık raporda/listede sütun yok |
| Issued By | KISMEN | stock_docs.issued_by | veri var, bu karşılık raporda/listede sütun yok |
| Classification #1 | YOK | — | malzeme sınıflandırma 1/2 alanı yok (envanterde serbest ek bilgi 1–4 var) |
| Classification #2 | YOK | — | malzeme sınıflandırma 1/2 alanı yok (envanterde serbest ek bilgi 1–4 var) |
| With. Qty. | KISMEN | stock_moves (çıkış/zimmet) | veri var, bu karşılık raporda/listede sütun yok |
| Ret. Qty. | KISMEN | stock_moves (iade, ref_move_id) | veri var, bu karşılık raporda/listede sütun yok |
| Rem. Qty. | VAR | açık zimmet · zimmet |  |
| UoM | KISMEN | inventory_items.unit | veri var, bu karşılık raporda/listede sütun yok |
| Off. Withdr. Q-ty | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off. Returned Qty. | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off. Remaining  Q-ty. | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off.Unit Alias | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Unit Price | KISMEN | po_lines.unit_price | veri var, bu karşılık raporda/listede sütun yok |
| Curr. | KISMEN | po.currency | veri var, bu karşılık raporda/listede sütun yok |

### Reports/Warehouse Reports/WarehouseExpiration_2026-12-20_19_19_15.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Resrv.# | KISMEN | inventory_items.inv_no (ImeceOS “envanter no”) | veri var, bu karşılık raporda/listede sütun yok |
| PO # | KISMEN | po.number | veri var, bu karşılık raporda/listede sütun yok |
| MR Originator | KISMEN | mr.originator | veri var, bu karşılık raporda/listede sütun yok |
| MR B.L.I.O. | KISMEN | mr.budget_item | veri var, bu karşılık raporda/listede sütun yok |
| Stock Code | KISMEN | stock_code (MR/PO satırı, envanter) | veri var, bu karşılık raporda/listede sütun yok |
| Description | VAR | satır/kayıt açıklaması (description) · stok sağlığı ekranı |  |
| Vendor | KISMEN | vendors.name (po.vendor_id) | veri var, bu karşılık raporda/listede sütun yok |
| InStock Qty. | VAR | stock_balance · stok sağlığı ekranı |  |
| Curr. Debit Qty. | KISMEN | açık zimmet miktarı | veri var, bu karşılık raporda/listede sütun yok |
| UoM | KISMEN | inventory_items.unit | veri var, bu karşılık raporda/listede sütun yok |
| Unit Price | KISMEN | po_lines.unit_price | veri var, bu karşılık raporda/listede sütun yok |
| Stock Amount | KISMEN | miktar × inventory_items.unit_price | veri var, bu karşılık raporda/listede sütun yok |
| Debit Amount | KISMEN | açık zimmet × fiyat | veri var, bu karşılık raporda/listede sütun yok |
| Curr. | KISMEN | po.currency | veri var, bu karşılık raporda/listede sütun yok |
| Expr.Date | VAR | stock_moves.expiry_date · stok sağlığı ekranı |  |
| Lot # | YOK | — | lot/parti numarası alanı yok |
| Warehouse | VAR | warehouses.name/code · stok sağlığı ekranı |  |
| Location | VAR | locations.code · stok sağlığı ekranı |  |

### Reports/Warehouse Reports/WarehouseShelfLife_2026-12-20_19_19_16.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Resrv. ID | KISMEN | inventory_items.inv_no (ImeceOS “envanter no”) | veri var, bu karşılık raporda/listede sütun yok |
| Desc. | VAR | satır/kayıt açıklaması (description) · stok sağlığı ekranı |  |
| Manufacturer | KISMEN | manufacturer | veri var, bu karşılık raporda/listede sütun yok |
| Vendor | KISMEN | vendors.name (po.vendor_id) | veri var, bu karşılık raporda/listede sütun yok |
| Lot # | YOK | — | lot/parti numarası alanı yok |
| Expr. Date | VAR | stock_moves.expiry_date · stok sağlığı ekranı |  |
| Rsrv.Rec.Qty. | KISMEN | kabul miktarı | veri var, bu karşılık raporda/listede sütun yok |
| InStock Qty. | VAR | stock_balance · stok sağlığı ekranı |  |
| Unit | KISMEN | birim (unit) | veri var, bu karşılık raporda/listede sütun yok |
| Rec. Del. Note | KISMEN | stock_docs.delivery_note_no | veri var, bu karşılık raporda/listede sütun yok |
| Receipt Date | KISMEN | stock_docs.doc_date (mal kabul) | veri var, bu karşılık raporda/listede sütun yok |
| Receipt Invoice No | KISMEN | stock_docs.invoice_no | veri var, bu karşılık raporda/listede sütun yok |
| Res. Unit Price | KISMEN | inventory_items.unit_price | veri var, bu karşılık raporda/listede sütun yok |
| Total Price | KISMEN | miktar × birim fiyat | veri var, bu karşılık raporda/listede sütun yok |
| Res. Unit Price In USD | KISMEN | exchange_rates ile çevrim | raporlama birimine/USD’ye çevrilmiş stok fiyatı gösterilmiyor |
| Res. Total Unit Price In USD | KISMEN | exchange_rates ile çevrim | raporlama birimine/USD’ye çevrilmiş stok fiyatı gösterilmiyor |
| PO # | KISMEN | po.number | veri var, bu karşılık raporda/listede sütun yok |
| Wh.Name | VAR | warehouses.name/code · stok sağlığı ekranı |  |
| Wh.Lct. | VAR | locations.code · stok sağlığı ekranı |  |
| Rem. Days to Expr. | VAR | v_wh_expiring.days_left · stok sağlığı ekranı |  |

### Reports/Warehouse Reports/WarehouseUncompletedCommitment_2026-12-20_19_13_35.xlsx
(Depo raporları klasörü)

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Vendor | VAR | vendors.name · teslim-alinmamis |  |
| Resrv.# | KISMEN | inventory_items.inv_no (ImeceOS “envanter no”) | veri var, bu karşılık raporda/listede sütun yok |
| Item # | KISMEN | po_lines.item_no |  |
| Vendor | VAR | vendors.name · teslim-alinmamis |  |
| Buyer | KISMEN | mr_lines.buyer / po_lines.buyer | veri var, bu karşılık raporda/listede sütun yok |
| Description | VAR | satır/kayıt açıklaması (description) · teslim-alinmamis |  |
| Balance | KISMEN | sipariş − kabul |  |
| Currency | KISMEN | po.currency | veri var, bu karşılık raporda/listede sütun yok |
| Total Amount | KISMEN | miktar × birim fiyat | veri var, bu karşılık raporda/listede sütun yok |
| Tot. Rec. Amount | KISMEN | miktar × inventory_items.unit_price | veri var, bu karşılık raporda/listede sütun yok |
| PO Qty | VAR | po_lines.qty · teslim-alinmamis |  |
| Received Qty. | VAR | stock_moves (mal kabul) · teslim-alinmamis |  |
| Phys. UoM | KISMEN | inventory_items.unit | veri var, bu karşılık raporda/listede sütun yok |
| Official Rec. Qty. | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off. UoM | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Unit Price | KISMEN | po_lines.unit_price | veri var, bu karşılık raporda/listede sütun yok |
| PO # | VAR | po.number · teslim-alinmamis |  |
| PO Status | KISMEN | po.status | veri var, bu karşılık raporda/listede sütun yok |
| PO Date | KISMEN | po.created_at | veri var, bu karşılık raporda/listede sütun yok |
| Material Type | KISMEN | po_lines.material_type (sabit liste: kalıcı, sarf, hizmet, taşeron…) | veri var, bu karşılık raporda/listede sütun yok |
| Classification #1 | YOK | — | malzeme sınıflandırma 1/2 alanı yok (envanterde serbest ek bilgi 1–4 var) |
| Classification #2 | YOK | — | malzeme sınıflandırma 1/2 alanı yok (envanterde serbest ek bilgi 1–4 var) |
| Subdivision | YOK | — | alt bölüm alanı yok (yalnız bölüm/division) |

### Reports/Warehouse Reports/WithdrawalReport_2026-12-20_19_19_22.xlsx

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Withdrawal # | VAR | stock_docs.number · cikislar |  |
| With. Date | VAR | stock_docs.doc_date · cikislar |  |
| Requested By | VAR | stock_docs.requested_by · cikislar |  |
| Issued By | KISMEN | stock_docs.issued_by | veri var, bu karşılık raporda/listede sütun yok |
| Work Order# | VAR | stock_docs.work_order · cikislar |  |
| Lot # | YOK | — | lot/parti numarası alanı yok |
| Equipment # | KISMEN | stock_docs.equipment_code | veri var, bu karşılık raporda/listede sütun yok |
| Desc. | VAR | satır/kayıt açıklaması (description) · cikislar |  |
| Stock Code | KISMEN | stock_code (MR/PO satırı, envanter) | veri var, bu karşılık raporda/listede sütun yok |
| Classification #1 | YOK | — | malzeme sınıflandırma 1/2 alanı yok (envanterde serbest ek bilgi 1–4 var) |
| Classification #2 | YOK | — | malzeme sınıflandırma 1/2 alanı yok (envanterde serbest ek bilgi 1–4 var) |
| Serial# | KISMEN | stock_moves.serial_no | veri var, bu karşılık raporda/listede sütun yok |
| Notes | KISMEN | notes | veri var, bu karşılık raporda/listede sütun yok |
| Section | KISMEN | stock_moves.section (serbest metin) | veri var, bu karşılık raporda/listede sütun yok |
| With. Qty. | VAR | stock_moves (çıkış/zimmet) · cikislar |  |
| Official Q-ty | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Off. UoM | YOK | — | ikinci “resmî/muhasebe birimi” miktarı tutulmuyor (yalnız birim dönüşüm tablosu var) |
| Unit Price | KISMEN | po_lines.unit_price | veri var, bu karşılık raporda/listede sütun yok |
| Currency Code | KISMEN | po.currency | veri var, bu karşılık raporda/listede sütun yok |
| Total Price | KISMEN | miktar × birim fiyat | veri var, bu karşılık raporda/listede sütun yok |
| Unit Price(Def. Curr.) | KISMEN | exchange_rates ile çevrim | raporlama birimine/USD’ye çevrilmiş stok fiyatı gösterilmiyor |
| Total Price(Def. Curr.) | KISMEN | exchange_rates ile çevrim | raporlama birimine/USD’ye çevrilmiş stok fiyatı gösterilmiyor |

## 4. Administration

### Yönetim ekranları

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Scheduled Mails (Mail Scheduler) | YOK | — | kullanıcının zamanlanmış rapor e-postası kurması yok (yalnız sabit sistem bildirimleri) |
| Vendor Based Discount | YOK | — | tedarikçi bazlı iskonto tutulmuyor; kaynak ekranın alanları bilinmiyor |
| Edit Lookup Tables | VAR | /app/master-data | yalnız bir kısım tablo |
| Warehouse Authorized Users | VAR | /app/warehouse/depolar “Authorised people” |  |
| Update Pending Approvals Table | KISMEN | onaylar canlı hesaplanır; vekalet ve onay matrisi | toplu “bekleyen onayları yeniden kur” işlemi yok |

### Mail Scheduler alanları

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Tür “Scheduled Reports” | YOK | — |  |
| Report | YOK | — |  |
| Report Template | YOK | — |  |
| Period | YOK | — |  |
| Is Disabled? | YOK | — |  |
| Last Mail Send Try Date | YOK | — |  |
| Mail Subject | YOK | — |  |
| Content Of Mail | YOK | — |  |
| cron ifadesi | YOK | — |  |

### Warehouse Authorized Users alanları

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Warehouse Name | VAR | warehouses.name (depolar ekranı) |  |
| User | VAR | warehouse_users.user_id |  |

## 5. Lookup tabloları

### Tabloların kendisi

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Countries & Cities | YOK | — | ülke/şehir listesi yok; serbest metin |
| Currencies | KISMEN | exchange_rates (kur), sabit para birimi listesi | yönetilen para birimi tablosu yok |
| Buyers | KISMEN | profiller + alıcı rolü | alıcı kartı yok |
| Cost Codes | VAR | Ana veri → Cost codes |  |
| Cost/Profit Center Codes | YOK | — | maliyet/kâr merkezi kavramı yok |
| Job Numbers | KISMEN | /app/projects (job_no) | proje = iş numarası |
| Material Types | KISMEN | kodda sabit liste | kullanıcı düzenleyemez |
| Units | VAR | Ana veri → Units |  |
| Materials | VAR | Ana veri → Stock codes |  |
| Material Groups | VAR | Ana veri → Material groups |  |
| Reference Variables | YOK | — |  |
| Reference Project Variables | YOK | — |  |
| Divisions | VAR | Ana veri → Divisions |  |
| Category Code | VAR | Ana veri → Category codes |  |
| Category Code Tree | YOK | — | kategori hiyerarşisi yok |
| Commodities | VAR | Ana veri → Commodity codes |  |
| Invoice Addresses | YOK | — | fatura adresi listesi yok |
| Sections | YOK | — | saha bölümü listesi yok (çıkışta serbest metin) |
| Warehouses | VAR | /app/warehouse/depolar |  |
| Warehouse Transaction Users | YOK | — | depodan çeken kişiler listesi yok (serbest metin) |
| Cost Types | VAR | fin_cost_types (/app/cost/settings) |  |
| Templates | KISMEN | sabit PO çıktı tipi, DCC akış şablonları, QC kontrol listeleri | genel belge şablonu kütüphanesi yok |
| Template Groups | YOK | — |  |
| Document Number Formats | KISMEN | kodda sabit numaralama | biçim ayarlanamaz |
| EGFS Export Configuration | KISMEN | muhasebe fişleri CSV (/app/accounting/entries) | proje bazlı aktarım ayarı yok |
| MR Type | KISMEN | sabit MR/SR/SC seçimi | tanımlanamaz |
| PO Type | KISMEN | sabit PO/SO/SC | tanımlanamaz |
| Dynamic Form Templates | YOK | — | kullanıcı tanımlı form alanı yok |

### Countries & Cities

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Country | KISMEN | projects/vendors.country (metin) | liste yok |
| Country (2.; şehir) | KISMEN | vendors.city (metin) | liste yok |
| Code | YOK | — | ülke kodu |
| UpdateBy | YOK | — | tablo yok |
| Update Date | YOK | — | tablo yok |

### Currencies

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Currency Code | KISMEN | exchange_rates.currency / belge currency |  |
| Name | YOK | — | para birimi adı |
| Last Updated By | YOK | — |  |
| Last Update Date | YOK | — |  |

### Buyers

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Buyer Name (kullanıcı) | VAR | profiller (ad soyad) |  |
| Display Name | KISMEN | first_name + last_name | ayrı görünen ad yok |
| Phone | KISMEN | hr_employees.phone | yalnız İK kaydı bağlıysa |
| Fax | YOK | — |  |
| Email | VAR | profiles.email |  |
| Company Title | KISMEN | profiles.title / company |  |
| Last Updated By | KISMEN | audit_log |  |
| Last Update Date | KISMEN | audit_log |  |

### Cost Codes

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| (görüntü yok – alanlar bilinmiyor) | VAR | cost_codes: code, name, wps_code |  |

### Cost/Profit Center Codes

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| (görüntü yok) | YOK | — |  |

### Job Numbers

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Job # | VAR | projects.job_no |  |
| Alias | KISMEN | projects.name_en / group_name | ayrı takma ad yok |
| Description | VAR | projects.name |  |
| Currency | KISMEN | fin_settings.currency | proje ekranında yok |
| Is Default? | YOK | — |  |
| Is For Procurement | YOK | — |  |
| Is For TNL? | YOK | — | TNL anlamı bilinmiyor |
| UpdateBy | KISMEN | audit_log |  |
| Update Date | KISMEN | audit_log |  |

### Material Types (Common / Project Base)

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Name | KISMEN | sabit liste |  |
| Project Base sekmesi | YOK | — | projeye özel tip yok |
| UpdateBy | KISMEN | audit_log | satırda gösterilmiyor |
| Update Date | KISMEN | audit_log | satırda gösterilmiyor |

### Units

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Alias | KISMEN | units.code |  |
| Description | KISMEN | units.name / name_en |  |
| Name | VAR | units.name |  |
| UpdateBy | KISMEN | audit_log | satırda gösterilmiyor |
| Update Date | KISMEN | audit_log | satırda gösterilmiyor |

### Materials

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Excel şablonu indir/yükle | YOK | — | stok kodu toplu yükleme yok |
| Add new material | VAR | Ana veri → Stock codes “Add” |  |
| Delete All Selected | YOK | — | toplu silme yok |
| Assign to Material Group(s) | KISMEN | group_code (tek grup) | çoklu grup ve toplu atama yok |
| Stock Code | VAR | stock_codes.code |  |
| Description | VAR | stock_codes.description |  |
| Unit | VAR | stock_codes.unit |  |
| Min. Stock Qty | KISMEN | min_stock.min_qty (depo bazlı) | kart üzerinde değil, minimum ekranında |
| Size | YOK | — | (attributes alanı ekranda yok) |
| Color | YOK | — |  |
| Supp. Part No | KISMEN | satırlarda supplier_part_no | stok kartında yok |
| Groups | VAR | stock_codes.group_code |  |
| UpdateBy | KISMEN | audit_log | satırda gösterilmiyor |
| Update Date | KISMEN | audit_log | satırda gösterilmiyor |

### Material Groups

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Group Name | VAR | material_groups.name |  |
| Group Code | VAR | material_groups.code |  |
| UpdateBy | KISMEN | audit_log | satırda gösterilmiyor |
| Update Date | KISMEN | audit_log | satırda gösterilmiyor |

### Reference Variables

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Group Code | YOK | — |  |
| Description | YOK | — |  |
| UpdateBy | YOK | — |  |
| Update Date | YOK | — |  |

### Reference Project Variables

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Group Code | YOK | — |  |
| Description | YOK | — |  |
| UpdateBy | YOK | — |  |
| Update Date | YOK | — |  |

### Divisions

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Code | VAR | divisions.code |  |
| Title | VAR | divisions.name |  |
| Country Code | YOK | — |  |
| Invoice Addresses | YOK | — |  |
| Authorized Roles | YOK | — | bölüm bazlı rol yetkisi yok |
| Logo | YOK | — |  |

### Category Code

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Code | VAR | category_codes.code |  |
| Description | VAR | category_codes.name |  |
| Is Deleted | KISMEN | is_active |  |
| Transaction Allowed | KISMEN | is_active | ayrı “işleme açık” bayrağı yok |
| UpdateBy | KISMEN | audit_log | satırda gösterilmiyor |
| Update Date | KISMEN | audit_log | satırda gösterilmiyor |

### Category Code Tree

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Code | KISMEN | category_codes.code | ağaç yok |
| Description | KISMEN | category_codes.name |  |
| Is Deleted | KISMEN | is_active |  |
| Transaction Allowed | KISMEN | is_active | ayrı “işleme açık” bayrağı yok |
| UpdateBy | KISMEN | audit_log | satırda gösterilmiyor |
| Update Date | KISMEN | audit_log | satırda gösterilmiyor |

### Commodities

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Excel şablon/yükleme | YOK | — |  |
| Code | VAR | commodity_codes.code |  |
| Description | VAR | commodity_codes.name |  |
| Is Deleted | VAR | is_active |  |
| UpdateBy | KISMEN | audit_log | satırda gösterilmiyor |
| Update Date | KISMEN | audit_log | satırda gösterilmiyor |

### Invoice Addresses

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Title | YOK | — |  |
| Address | KISMEN | edoc_settings (tek satıcı adresi) | liste yok |
| Is Deleted | YOK | — |  |
| Last Updated By | YOK | — |  |
| Update Date | YOK | — |  |

### Sections

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Name | KISMEN | stock_moves.section (metin) | liste yok |
| Description | YOK | — |  |
| Job | YOK | — |  |
| UpdateBy | YOK | — |  |
| Update Date | YOK | — |  |

### Warehouses

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Excel şablon + Bulk Upload (depo & lokasyon) | KISMEN | lokasyonlar virgülle toplu eklenir | Excel yükleme yok |
| Name | VAR | warehouses.name |  |
| Description | YOK | — |  |
| Include In Stock Totals | YOK | — |  |
| Withdrawal Allowed | KISMEN | warehouses.is_active | ayrı çıkış izni bayrağı yok |
| UpdateBy | KISMEN | audit_log | satırda gösterilmiyor |
| Update Date | KISMEN | audit_log | satırda gösterilmiyor |

### Warehouse Transaction Users

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Excel | YOK | — |  |
| Alias | KISMEN | stock_docs.requested_by (serbest metin) | liste yok |
| UpdateBy | YOK | — |  |
| Update Date | YOK | — |  |

### Cost Types

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Name | VAR | fin_cost_types.name |  |
| Description | YOK | — |  |
| UpdateBy | KISMEN | audit_log | satırda gösterilmiyor |
| Update Date | KISMEN | audit_log | satırda gösterilmiyor |

### Templates

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Name | KISMEN | dc_wf_templates / qc_checklists.name |  |
| Description | KISMEN | not alanları |  |
| Document Type | KISMEN | PO print_template / form_type |  |
| Template Type | YOK | — |  |
| Group Code | YOK | — |  |
| Is Confidential | YOK | — |  |
| File Action | YOK | — |  |

### Template Groups

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Name | YOK | — |  |
| Template Type Group | YOK | — |  |
| Template Type | YOK | — |  |
| Description | YOK | — |  |
| UpdateBy | YOK | — |  |
| Update Date | YOK | — |  |

### Document Number Formats

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| (görüntü yok – alanlar bilinmiyor) | KISMEN | kodda sabit numaralama |  |

### EGFS Export Configuration

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Project Code | KISMEN | projects.job_no |  |
| Project | KISMEN | projects.name |  |
| Export Enabled | YOK | — |  |
| Use Division Mapping | YOK | — |  |
| Use PO Company | YOK | — |  |

### MR Type

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| MR Type | KISMEN | mr.mr_type (MR/SR/SC) |  |
| Description | KISMEN | ekrandaki sabit etiket |  |
| Project | YOK | — | tip projeye göre tanımlanmıyor |
| TypeClass | YOK | — |  |
| Has ECSS Integration | YOK | — |  |
| Is Default? | YOK | — |  |
| DefaultPOType | YOK | — |  |
| Is Deleted | YOK | — |  |
| UpdateBy | YOK | — |  |
| Update Date | YOK | — |  |

### PO Type

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| PO Type | KISMEN | po.po_type (PO/SO/SC) |  |
| Description | KISMEN | sabit etiket |  |
| Project | YOK | — |  |
| TypeClass | YOK | — |  |
| Has ECSS Integration | YOK | — |  |
| Delivery Creation Disabled | YOK | — |  |
| Is Default? | YOK | — |  |
| Is Urgent? | YOK | — | aciliyet MR’da |
| Default Subject Type | YOK | — |  |
| In Group PO | YOK | — |  |
| Material Main PO | YOK | — |  |
| Is Deleted | YOK | — |  |
| UpdateBy | YOK | — |  |
| Update Date | YOK | — |  |

### Dynamic Form Templates

| Kaynak alan | Durum | ImeceOS karşılığı | Not |
|---|---|---|---|
| Name | YOK | — |  |
| Project | YOK | — |  |
| Document Type | YOK | — |  |
| MR/PO Type | YOK | — |  |
| Is Active | YOK | — |  |
| Is Deleted | YOK | — |  |
| UpdateBy | YOK | — |  |
| Update Date | YOK | — |  |

## 6. Hiç tutulmayan veriler (tekrarsız)

1. İkinci “resmî/muhasebe birimi” miktarları (kabul, çıkış, stok, iade, transfer, zimmet, min. stok) ve birim takma adı
2. Lot / parti numarası
3. Malzeme sınıflandırma 1 ve 2; renk; ikinci ebat; stok kartında ebat; model
4. Schedule-B ve ECCN kodları
5. Spool referansları (Ref #1–4, grup bilgisi, tip)
6. Satır bazında ilk ve güncel tedarik süresi
7. MR ve PO kapanış tarihi; RFQ durum değişim tarihi
8. E-ihale numarası; çağrı/serbest bırakma (release) numarası
9. PO tip sınıfı; alt bölüm (subdivision)
10. IMP numarası
11. Tedarikçi eyalet ve posta kodu
12. Bütçe kalemi (BLIO) sorumlu kullanıcısı
13. Tedarikçi bazlı iskonto
14. Zamanlanmış rapor e-postası (rapor, şablon, periyot, konu, içerik, alıcı, son deneme, kapalı mı)
15. Kayıtlı rapor şablonu (ad, sahip, düzenleme izni, varsayılan), kolon seçimi ve gruplama
16. Ülke/şehir listesi ve ülke kodu; para birimi adı; faks
17. Maliyet/kâr merkezi; referans değişkenleri (genel ve proje)
18. Fatura adresi listesi; saha bölümü (section) tanımı; depodan çeken kişiler listesi
19. Depo açıklaması, “stok toplamına dahil”, “çıkışa izinli”
20. Bölüm ülkesi, fatura adresi, yetkili roller, logo
21. Kategori ağacı (üst–alt ilişkisi)
22. Belge şablonu ve şablon grubu (tip, grup, gizlilik, dosya işlemi)
23. Projeye özel MR/PO tipi ve bayrakları (varsayılan, acil, entegrasyon, teslimat kapalı, ana PO, grup PO)
24. Dinamik form şablonları
25. Muhasebe aktarımı proje ayarı; iş numarası bayrakları (varsayılan, satınalma, TNL); projeye özel malzeme tipi

## 7. Yalnız ürün sahibinin yanıtlayabileceği sorular

1. **BA** ne demek (çerçeve anlaşma mı, başka bir belge mi)?
2. **“Resmî miktar/birim”** bizde de gerekli mi? En büyük eksik kalem.
3. **E-Auction Responsible Assignment**: örnek ve görüntü yok; kim, neye atanıyor?
4. **Shipment Custom Report #1**: örnek yok; içeriği ve kime özel olduğu bilinmiyor.
5. **KPI raporları**: görüntü yok; hangi göstergeler?
6. **Vendor Based Discount**: görüntü yanlış; iskonto yüzde mi, kalem/kategori bazlı mı, tarihli mi?
7. **Update Pending Approvals Table** tam olarak neyi günceller?
8. **Exceeded Min Stock**: min. altına düşenler mi, min. üstündeki fazlalık mı?
9. **Location Based Priced Independent PO** ile diğer konum raporlarının farkı ne? (İki konum dosyasından hangisi hangi menüye ait?)
10. **Receipt Monthly Performance** hangi performansı ölçüyor?
11. **Örnek dosyası ve kolon listesi olmayan raporlar** (kolonları bilinmiyor, yalnız ada bakılarak eşlendi): Completed and ongoing RFQ (tasarımcıda seçilen kolonlar); Pending MRs/POs With Total; PO Line Item Payments; PO Payments; PO Vendor Commitment Total; PO without Receipt; PO Main; PO Line Item Approved Last 5 Years; PO Line Item Approved Summary Last 5 Years; Pending POs by Cost Code; Status Report; To Be Exported Containers; Stock Report By Material Groups; Debit Report For User; Material Stock; Location Based Priced Independent PO; Receipt Monthly Performance; Commodity Based Division Totals ve Detail. Gerçek örnek dosya verilebilir mi?
12. Cost Codes, Cost/Profit Center Codes ve Document Number Formats görüntüsü yok: hangi alanlar var?
13. **IMP No**, **TNL**, **ECSS**, **EGFS** ne; hangi dış sistem entegrasyonu hedefleniyor?
14. USD karşılığı sütunları: raporlama para birimi sabit USD mi olmalı?
15. Raporlarda proje seçici ve kullanıcı rapor tasarımcısı gerekli mi, yoksa hazır rapor + Excel indirme yeter mi?
