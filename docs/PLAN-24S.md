# ImeceOS · 24 saatlik plan (12.12.2026 - Cumartesi)

Amaç: eksikleri kapatmak. SAP kadar ağır değil, rahat kullanılır, ama eksiksiz.

## Komisyon 1

Altı koltuk kodu okuyarak çalıştı. Koltuklar rol canlandırmasıdır; her biri `! Skill Set` içindeki ECC skill'lerinin yöntemini uyguladı.

| Koltuk | Kullanılan skill'ler | En önemli bulgu |
|---|---|---|
| Finans ve mevzuat | finance-billing-ops, api-connector-builder, hexagonal-architecture, product-capability | Çift taraflı muhasebe, cari, banka, bordro ve e-belge hiç yok |
| Tedarik zinciri | inventory-demand-planning, logistics-exception-management, customs-trade-compliance, carrier-relationship-management, returns-reverse-logistics | Teklif toplamı yanlış hesaplanıyor; onaysız mal kabulü stokta görünüyor; sayım stoğu düzeltmiyor |
| Proje ve saha | project-flow-ops, production-scheduling, quality-nonconformance, master-agreement-generator | İş programı ve fiziksel ilerleme yok; NCR kararı, değişiklik süresi, izin-risk bağı eksik |
| İK, IT, idari, KVKK | product-capability, workspace-surface-audit, unified-notifications-ops | İzin hakkı ve tatil hesabı yok; KVKK onayı saklanmıyor; çıkışta zimmet ve hesap bağlı değil |
| Kullanım kolaylığı | click-path-audit, make-interfaces-feel-better, frontend-a11y, i18n-sync, impeccable | Hatada form siliniyor; başarı mesajı yok; telefonda Kaydet örtülüyor; MR'da 33 alan |
| Güvenlik ve işletim | security-review, postgres-patterns, database-migrations, production-audit, module-governance | Kendi kendine onay deliği; ortak sayaçlar; e-posta taklidi; kurulum betiği 0048–0051'i içermiyor |

## Kararlar (Sedat, 12.12.2026)

- Geliştirme **ImeceOS** deposunda. SOPS008XA'ya yalnız acil düzeltme.
- Plan yazılır ve **sormadan uygulanır**. Deneme veritabanına uygulanır, GitHub'a gönderilir.
- Muhasebe, bordro, SGK, e-fatura: **tam entegrasyon**.

Komisyonun sorduğu konularda verilen kararlar:

- Muhasebe ImeceOS'un içinde, **sade** çift taraflı defter (Tekdüzen). Dış programa yevmiye aktarımı ayrıca açık kalır.
- İş programı ERP'de **sade**: WBS, aktivite, bağımlılık, Gantt, ilerleme. P6 / MS Project'ten içe aktarma ayrıca.
- Çift kayıtlar: eski doküman defteri ve eski toplantı aksiyonları yeni kayda kapanır, eski veri silinmez.
- Arapça kodda kalmış; kaldırılır (karar: Arapça / RTL yok).
- "Canlı veritabanı": ImeceOS'un veritabanı Kalamış. SOPS008XA'nın canlı veritabanı farklı şemada olduğu için ImeceOS migration'ları oraya uygulanmaz.

## Bloklar

| Blok | Süre | İş | Migration |
|---|---|---|---|
| 0 · Zemin | 1 sa | Kalamış'ı 0051'e getir; kurulum betiği 0051'e kadar; migration kayıt tablosu | — |
| 1 · Güvenlik | 3 sa | Kendi kendine onay deliği; `stock_docs` durum koruması; onaylı PO satır kilidi; kuruluşa bağlı sayaçlar ve MR/PO numara sayacı; e-posta taklidi; CSV formül; cron anahtarı; güvenlik başlıkları; izin kaydı alan kilidi | 0052 |
| 2 · Tedarik doğruluğu | 3 sa | Teklif toplamı; taslak giriş stokta görünmez; 3'lü eşleşme (onaylı giriş, iade düşer, açan ≠ onaylayan); sayım farkı hareketi; minimum stokta yoldaki ve açık sipariş | 0053 |
| 3 · Kullanım | 3 sa | Hatada form korunur, ham hata yerine anlaşılır mesaj; ortak başarı bandı; telefonda Kaydet görünür; MR sadeleşir; geri dönüşsüz işlemde onay penceresi; masrafa fiş; Arapça kaldırılır | — |
| 4 · Muhasebe çekirdeği | 5 sa | Tekdüzen hesap planı, mali dönem; yevmiye ve borç = alacak kuralı; fatura, hakediş, ödeme, tahsilat için otomatik fiş; büyük defter, mizan, bilanço, gelir tablosu; cari kart ve ekstre; banka/kasa; satış faturası; dönem kilidi tüm mali tablolara | 0054 |
| 5 · E-belge ve bordro | 4 sa | Sağlayıcıdan bağımsız e-belge katmanı, deneme sağlayıcısı, gönderim kuyruğu, UBL-TR e-fatura/e-arşiv XML'i, durum takibi; tarihli bordro parametreleri, brüt-net motoru, bordro dönemi; SGK işe giriş/çıkış ve APHB dosyası; TCMB kuru | 0055 |
| 6 · Proje ve saha | 3 sa | İş programı (WBS, aktivite, bağımlılık, Gantt, ilerleme, program S-eğrisi); NCR kararı ve etkinlik kontrolü; değişiklikte bildirim süresi ve süre uzatımı; çalışma izninde risk analizi şartı ve kapatma; LTIFR/TRIR | 0056 |
| 7 · İK ve KVKK | 2 sa | Resmî tatil takvimi, iş günü hesabı, kanuna uygun izin hakkı ve bakiye; izin onayı "Bugün" ekranında; KVKK onay kaydı ve kişisel veri okuma kaydı; zimmetin personele bağlanması; çıkışta iade listesi ve hesabın askıya alınması | 0057 |
| 8 · Kapanış | — | Menü, testler, derleme, Kalamış'a uygulama, GitHub'a gönderme, bu belgenin sonuç bölümü | — |

Bloklar 1–7 aynı anda, ayrı dosyalarda yürür; her blok kendi migration numarasını ve kendi test dosyasını alır. Menü (`src/lib/apps.ts`) ve kurulum betiği en sonda tek elden güncellenir.

## Sonuç (12.12.2026)

Bloklar 0–8 bitti. 142 testin 142'si geçiyor, tip denetimi ve derleme temiz. Migration'lar 0052–0059.

| Blok | Durum | Yeni ekranlar |
|---|---|---|
| 0 Zemin | Tamam: kurulum betikleri `kurulum/olustur.mjs` ile üretiliyor, `ops.schema_versions`, CI, `docs/YEDEK.md` | — |
| 1 Güvenlik | 11/11 (e-posta, CSV ve denetim izinin kalan parçaları kapanışta bitti) | — |
| 2 Tedarik | 6/6 | Sayım onayı, minimum stokta Yolda / Talepte |
| 3 Kullanım | 12/12 (ambar ekranlarında başarı bandı yok) | Form koruma, başarı bandı, onay penceresi, ⌘K kayıt arama |
| 4 Muhasebe | 10/10 | `/app/muhasebe/*` |
| 5 E-belge, bordro | 12/12, deneme sağlayıcısıyla | `/app/edoc`, `/app/bordro/*` |
| 6 Proje, saha | 8/8 | `/app/planlama`, `/app/saha/izin/risk`, `/app/projeler/[id]` |
| 7 İK, KVKK | 12/12 | `/app/ik/tatiller`, `/admin/kvkk` |

### Doğrulanması gerekenler

- Bordro parametreleri (2025–2026 asgari ücret, GV dilimleri, SGK tavanı, kıdem tavanı): "örnek, doğrulanmalı".
- Dini bayram tarihleri (2026–2027) ve KVKK saklama süreleri.
- SGK dosya biçimi: SGK'nın güncel toplu yükleme şablonuyla karşılaştırılmalı.
- Cumartesi varsayılan iş günü (İK › Resmî tatiller'den değişir).
- Bordroyu hesaplayan kişi onaylayamaz; tek bordrocusu olan firmada ikinci kişi gerekir.

### Kalan küçük işler (12.12.2026, kapandı)

- Minimum stok: "Otomatik MR" işaretli onaylı kurallar için her sabah taslak MR açılıyor (`/api/cron/minstock`); uyarı merkezi aynı hesabı kullanıyor.
- Ödeme ekranında banka / kasa seçimi var.
- İşveren hakedişindeki eski "Tahsil edildi" düğmesi kalktı; yol satış faturası + Muhasebe › Tahsilat.
- Yıl sonu kapanış fişi: Muhasebe › Dönemler › "Kapanış fişi" (0061). 6 ve 7. sınıf → 590 / 591.
- Google / Apple ile kayıtta KVKK onayı kayıt anında yazılıyor.
- Masraf açılınca onaylayanlara, karar verilince isteyene bildirim gidiyor.
- Ambar belge ekranlarında başarı bandı var.
- Bütün temalarda soluk yazı en az 4,5:1.
- **Açık kalan:** CSP hâlâ yalnız rapor modunda. Canlıda tarayıcı konsolunda ihlal görülmezse zorunlu moda alınır; bu tarayıcıda denenmeden yapılmamalı.

## Dışarıda kalanlar (24 saate sığmaz)

- Gerçek e-fatura entegratörü bağlantısı: sağlayıcı sözleşmesi, API anahtarı ve mali mühür gerekir. Katman hazır olur, deneme sağlayıcısıyla sınanır.
- SGK'ya web servisle gönderim: işyeri kullanıcı kodu ve şifresi gerekir. Dosya üretilir, elle yüklenir.
- E-defter (berat), sabit kıymet ve amortisman, çek-senet portföyü.
- Çevrimdışı kayıt kuyruğu (yaklaşık 40 saat).
- Tam İngilizce arayüz (yaklaşık 24 saat).
- Kişi bazında puantaj, işe alım, performans, kamp-yemek-servis, tedarikçi portalı, keşif-metraj, lot/heat ve rezervasyon, tedarikçi karnesi.
- 406 indekssiz yabancı anahtar ve RLS performans düzeltmeleri.
