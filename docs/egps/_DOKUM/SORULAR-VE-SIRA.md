# Döküm özeti, sorular ve uygulama sırası

## Ne incelendi
Klasördeki 100 ekran görüntüsünün tamamı ve 53 Excel dosyasının tamamı (hepsinde yalnız başlık satırı var, veri yok). `.DS_Store` sistem dosyasıdır.
Alan listeleri: A-satinalma.md, B-sevkiyat-depo.md, C-rapor-yonetim.md, excel-basliklari.txt
ImeceOS karşılıkları (alan alan): eslesme-A.md, eslesme-B.md, eslesme-C.md
Karşılıklar kod okunarak çıkarıldı; uygulama ekranda denenmedi.

| Bölüm | Var | Kısmen | Yok |
|---|---|---|---|
| Satınalma ekranları | 106 | 98 | 112 |
| Sevkiyat ve depo | 135 | 159 | 83 |
| Rapor, yönetim, tanım tabloları | 75 | 121 | 117 |
| Rapor/Excel sütunları | 282 | 739 | 132 |

(Aynı bilgi birden çok raporda geçtiği için toplamlar tekil alan sayısı değildir.)

## Klasörde eksik ya da hatalı olanlar
1. `Vendor Based Discount.png` Mail Scheduler ekranını gösteriyor.
2. Kayıt detay / kalem ekranları yok: MR, RFQ (teklif girişi ve karşılaştırma dahil), PO, çerçeve anlaşma, sevkiyat (konteyner, paket, fatura), sefer, kabul, çıkış/zimmet, iade, transfer (2. adım), UOSD.
3. Onay akışı ve onay limitleri ekranları yok.
4. Görüntüsü olmayanlar: Dashboard, KPI Reports, Update Pending Approvals Table, Cost Codes, Cost/Profit Center Codes, Document Number Formats, Help.
5. Açılır listelerin seçenekleri (durumlar, tipler, Pricing Type, Incoterms vb.) görünmüyor.
6. MR Line Items ve RFQ Line Items ekranlarının sağı kesik.
7. Örnek dosyası olmayan raporların kolonları bilinmiyor (liste: eslesme-C.md).

## Sorular
### Temel kararlar
S1. Kapsam: her şey aynen mi (rapor tasarımcısı, AI Assistant, akaryakıt tankları, çerçeve anlaşma kayıt süreci, muhasebeye aktarım ayarı dahil), yoksa dışarıda kalacaklar var mı?
S2. "Resmi birim / resmi miktar" (fiziksel miktarın yanında ikinci birim) gerekli mi? Depo ekranlarının çoğunu etkiler.
S3. "Reserve" ne demek? (Anladığımız: proje için açılan malzeme kartı/kalemi. Doğru mu?)
S4. Job Number projeden ayrı bir iş numarası mı? Division ve Company (Purchasing Company) neyi ifade ediyor?
S5. B.L.I.O. neyin kısaltması? BLIO 1/2/3 ne?
S6. BA = Blanket Agreement (çerçeve anlaşma). Birden çok projenin kullandığı anlaşma mı?

### Alanlar
S7. İki "Stock Code" ve iki "MR #" kolonu arasındaki fark ne?
S8. Classification #1/#2, Category Code, Commodity Code, Material Type, Material Group: her biri neyi sınıflıyor, örnek verir misiniz?
S9. 3rd Party Stock Code kimin kodu? Stock Status hangi değerleri alıyor?
S10. ETA'lar (Initial, Current, Confirmed) ve tedarik süreleri nasıl doluyor?
S11. Pricing Type seçenekleri neler? Kapalı zarf (Sealed Bid) ve saat dilimli kapanış gerekli mi?
S12. Lot numarası ve son kullanma tarihi takibi gerekli mi?
S13. "Is a Mass Process?" ve "Is Liquid Operation?" neyi değiştiriyor?
S14. ECEM WO Code için başka sisteme bağlantı mı gerekli, elle yazmak yeter mi? ECSS, EGFS, TNL, IMP No ne demek?
S15. Supplier ile Vendor farkı ne? Invoice Search'teki ikinci "Back Charge" sütunu ne? UOSD listesindeki adsız ilk sütun ne?
S16. Schedule-B ve ECCN (ihracat kodları) gerekli mi?
S17. USD karşılığı sütunları gerekli mi, yoksa projenin varsayılan dövizi yeter mi?

### Raporlar ve yönetim
S18. Proje ekran üstünden bir kez mi seçilsin (kaynaktaki gibi, her ekranda o proje), yoksa şimdiki gibi mi kalsın?
S19. "Exceeded Min. Stock" minimumun altına düşenler mi, üstündeki fazlalık mı?
S20. "Receipt Monthly Performance", "E-Auction Responsible Assignment", "Shipment Custom Report #1", "Update Pending Approvals Table" ne yapıyor?
S21. Zamanlanmış rapor e-postasında alıcılar nereden belirleniyor?

## Önerilen uygulama sırası
Her aşama ayrı ayrı denenip onayınıza sunulur; yayınlama her seferinde sorulur.
0. Görülen kusur: envanter detayında "Kaydet", Info 2 alanını siliyor.
1. Tanım tabloları (birim, sınıflandırma, ülke/şehir, iş no, depo ayarları, MR/PO tipleri). Diğer her şey bunlara dayanır.
2. MR ve RFQ alanları ve kalem listeleri.
3. PO alanları, PO kalem listesi, PO Awaiting Reserves, Forward Rate.
4. Çerçeve anlaşma (yeni bölüm).
5. Sevkiyat alanları ve listeleri.
6. Depo: kabul, çıkış/zimmet, iade, transfer, projeler arası transfer, tanklar.
7. Raporlar (proje seçici, eksik sütunlar, eksik raporlar).
8. Yönetim: zamanlanmış e-posta, tedarikçi iskontosu, yetkili depo kullanıcıları.
9. İstenirse: rapor tasarımcısı, AI Assistant.
