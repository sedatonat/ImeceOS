# Demo veri akışı: senaryo ve plan (v2, konsey sonrası)

## Amaç
İnşaat / EPC ERP demosunda her gün 08:00'de tüm projelerde, departmanların birbirinin verisiyle çalıştığı tutarlı kayıtlar oluşsun. Rastgele kopya yok.

## Temel ilke
Her kayıt bir önceki departmanın çıktısından doğar ve ona bağlıdır. Sistem her gün iki iş yapar: (1) açık dosyaları bir adım ilerletir, (2) az sayıda yeni talep açar. Girdisi hazır olmayan adım atlanır; boşluk rastgele veriyle doldurulmaz.

## Senaryo (bir malzemenin yolculuğu)
| Adım | Departman | Kayıt | Girdi | Bekleme (gün) |
|---|---|---|---|---|
| 1 | Saha / Mühendislik | Malzeme talebi (MR), 2-5 satır | İş programındaki yaklaşan faaliyet, maliyet kodu, stok durumu | 0 |
| 2 | Onay | MR onayı | MR | 1 |
| 3 | Satın alma | Teklif isteme (RFQ), 3-4 tedarikçi | Onaylı MR satırları | 1 |
| 4 | Tedarikçi | Teklifler | RFQ satırları, tahmini fiyat ±%15 | 2-5 |
| 5 | Satın alma | Sipariş (PO) | En düşük uygun teklif; aynı miktar ve fiyat | 1-2 |
| 6 | Takip | Takip notu, tedarikçi teyidi | PO, termin | 1 ve sonra |
| 7 | Lojistik | Sevkiyat: hazır → yolda → limanda → sahada | PO, termin süresi | 3-30 |
| 8 | Ambar | Mal kabul + stok girişi | Sahaya gelen sevkiyat; miktar ≤ sipariş | 0-1 |
| 9 | Kalite | Malzeme kontrolü; %5 uygunsuzluk (NCR) | Mal kabul | 1 |
| 10 | Muhasebe | Tedarikçi faturası (sipariş / kabul eşleşmesi) | Kabul edilen miktar × PO fiyatı | 3-7 |
| 11 | Muhasebe | Yevmiye (otomatik) ve ödeme | Onaylı fatura, vade | vade |
| 12 | Saha | Ambardan çekiş | Eldeki stok (eksiye düşmez) | kabulden sonra |

## Günlük yan akışlar
- Planlama: yalnız malzemesi ve ekibi olan faaliyetlerin ilerlemesi artar, asla geri gitmez.
- Günlük rapor ve puantaj: aynı gün aynı ekipler ve faaliyetler.
- Ekipman: sahada atanmış makineye günde tek kayıt.
- İSG: çalışılan yer için iş izni. Seyrek olay.
- Doküman: talep ve kontrol kayıtlarının dayandığı çizim / şartname.
- İK, IT, görevler: az sayıda, ilgili kişi ve projeye bağlı; her gün zorunlu değil.

## Tutarlılık kontrolleri (her koşudan sonra)
Kabul ≤ sipariş; çekiş ≤ stok; fatura ≤ kabul; yevmiye dengeli; tarih sırası doğru; her alt kaydın üstü var. Bir kontrol bozulursa o günün tamamı geri alınır ve hata kaydedilir.

## Teknik plan
Veritabanında zamanlanmış iş (pg_cron), yapay zekâ modeli yok. Bekleme süreleri kayıt kimliğinden türetilir. Her eklenen ve ilerletilen kayıt günlük tablosuna yazılır (geri alınabilir). Önce 30 günlük simülasyon geri alınan bir işlem içinde koşulur, kontroller geçerse zamanlama açılır.

## Açık sorular
Hacim (proje başına günde kaç yeni talep), mevcut açık kayıtlar da ilerletilsin mi, aksaklık oranları (gecikme, ret, eksik teslim).

## Konsey sonucu ve kararlar (v2; yukarıdaki v1 ile çelişirse bu geçerli)
Sıralama (ortalama): ChatGPT 1,0 · Gemini 2,0 · Grok 3,3 · Claude 3,7.

1. Sabit "günde bir adım" yok: her kaydın planlanan işlem tarihi var; kaçan günler sırayla tamamlanır.
2. Ambar çıkışı faturayı beklemez; kalite onayı yeter.
3. Kontrol bekleyen ve reddedilen malzeme kullanılamaz; fatura yalnız kabul edilen miktara ödenir, uyuşmazlık ödemeyi bloke eder.
4. Kısmi teslimat (%25), gecikme (%15), teklif vermeme (%15), kalite uygunsuzluğu (%3), fatura uyuşmazlığı (%5).
5. Hata yalnız o projeyi geri alır (savepoint), diğerleri devam eder; aynı gün iki kez çalışmaz.
6. Rastgelelik kayıt kimliğinden türetilir; tarih dışarıdan parametredir.
7. Onay tabloları doldurulur; stok kartı ve yevmiye mevcut tetikleyicilerle oluşur.
8. Yalnız akışın açtığı kayıtlar ilerler; eski açık kayıtlar ikinci aşamada, doğrulanarak alınır.
9. İlerleme, malzeme sahaya çekilince ve ekip kaydı varsa artar; malzemesiz faaliyetler kilitlenmez.
10. Test: geri alınan 90 günlük simülasyon.

### Aşamalar
- A: satın alma zinciri (talep → onay → RFQ → teklif → sipariş → sevkiyat → mal kabul → kalite → fatura → ödeme → ambar çıkışı).
- B: planlama, saha raporu, puantaj, ekipman, İSG, doküman bağları.
- C: İK/IT/görev, döviz-KDV ayrıntısı, proje karakterleri, eski açık kayıtlar.

## Durum (17 Aralık 2026)
Bütün modüller kuruldu (araç takibi dahil). 24 günlük geri alınan denemede hata ve tutarsızlık yok. Her gün 08:00'de çalışır.
Pazar ve resmi tatilde yalnız araçlar hareket eder; ay sonu işleri ayın ilk iş gününde yapılır.
Bilerek beslenmeyen: kullanıcı, rol, yetki, ayar ve ana liste tabloları; e-belge gönderimi (yalnız taslak).
Ek (17 Aralık): bordro puantaj yerine personel ücret kartı ve ücretsiz izinden, uygulamadaki kurallarla hesaplanır; işe girenler sonraki bordroya girer. İki haftada bir demo tedarikçi açılır. E-belgeler demo olarak "kabul edildi"ye ilerler; gerçek gönderim yok. Kullanıcı hesabı, rol ve ayarlar otomatik değiştirilmez.
Ek (25 Aralık): İnsan Kaynakları süresi dolan ya da 30 gün içinde dolacak çalışan belgelerini her iş günü azar azar yeniler; yeni belge eskisi kadar geçerlidir. İşe yeni girene ilk gün İSG temel eğitimi açılır.
