# SOPS008XA · DCC (Document Control Centre)

Doküman kontrol merkezi: projenin **resmi yazışma, duyuru ve doküman dağıtım noktası**. Model: Oracle Aconex (Mail, Document Register, Transmittal, Workflows, Supplier Documents) + Trimble Viewpoint For Projects (CDE, onay akışları, dağıtım). Eski tek tabloluk “Doküman kayıt defteri (DCC)” bu modülle değiştirildi; eski satırlar `0022_dcc.sql` ile aktarılır.

## Kararlar
| ID | Karar |
|---|---|
| D-01 | Aconex + Trimble model alınır. Modül adı **DCC**, adres `/app/dcc` (İngilizce yol, G-07). |
| D-02 | **Çok firmalı CDE**: işveren, müşavir, taşeron, tedarikçi kendi kullanıcısıyla girer. Her firmanın kendi kayıt defteri ve yazışma kutusu var; başka firma bir dokümanı yalnız **transmittal ile gönderilince** görür. Hiçbir firmaya bağlı olmayan kullanıcı **ana firmadadır**. Görünürlük veritabanında (RLS) uygulanır. |
| D-03 | Yazışma türleri (11): TRN transmittal · RFI bilgi talebi · TQ teknik sorgu · SI saha talimatı · LET resmi yazı · NOT duyuru · MOM toplantı tutanağı · VOR değişiklik talebi · SUB onay sunumu · RES cevap · GEN genel. Tür, cevap beklentisini ve süresini önerir. |
| D-04 | Cevap takibi alıcı bazındadır (Aconex mantığı): Kime alıcıları için bekliyor / gecikti / cevaplandı; Cc için okundu / okunmadı. Cevap yazısı “üst yazının cevabıdır” işaretliyse süreci kapatır. Gönderen firma süreci elle kapatabilir. |
| D-05 | Numara: yazışma `FİRMA-TÜR-000001`, doküman `İŞNO-DİSİPLİN-TÜR-0001`, iş akışı `FİRMA-WF-000001`. Sayaç proje + firma + tür başına, eşzamanlı güvenli (`dc_next`). |
| D-06 | Kayıt defterinde her doküman tek satır, güncel revizyonla. Aynı no ile yüklenen dosya yeni revizyon; aynı no + aynı rev yeni **sürüm** (rev 01.2). Eski revizyon “yerine geçti” olur. Revizyon durumları: WIP · güncel · yerine geçti · iptal. |
| D-07 | Yayın amacı IFR / IFA / IFC / IFI / IFT / AB; inceleme kodu A / B / C / D. C kodlu doküman sahada uygulanmaz. |
| D-08 | **Dağıtım izi**: hangi firmaya hangi revizyonun hangi transmittal ile gittiği tutulur; eski revizyonda kalan firmalara tek tıkla güncel revizyon gönderilir. |
| D-09 | **Dağıtım matrisi**: disiplin × tür → firma / kişi, İşlem (Kime) / Bilgi (Cc). Transmittal hazırlanırken alıcıları önerir. |
| D-10 | **İnceleme iş akışı**: en çok 4 adım; her adımda kişi / ekip / firma; “herkes karar verir” ya da “ilk karar yeter”; gün sayısı. Doküman başına farklı kod verilebilir. Sonuç = son adımın en kötü kodu (C > B > A). Yorum listesi (CRS): yorum → hazırlayan cevabı → kapatma, CSV. Şablon olarak kaydedilir. |
| D-11 | **Tedarikçi dokümanları (VDRL)** mevcut `vdr_items` genişletilerek PO'ya bağlanır. Tedarikçi yükleyince otomatik transmittal ile ana firmaya sunulur; inceleme bitince sonuç kodu ve dokümanlar tedarikçiye otomatik transmittal ile döner; C'de revize sunum, sunum sayısı artar. Standart 7 kalemlik liste tek tıkla eklenir. |
| D-12 | **Duyuru**: NOT türü, “projedeki tüm firmalara” seçeneği, panoda bitiş tarihine kadar sabitlenir (DCC özetinde). |

## Ekranlar
| Adres | Ekran |
|---|---|
| `/app/dcc` | Özet: okunmamış, benden cevap bekleyen, inceleme görevlerim, firmamızın beklediği, haftalık gelen revizyon, geciken VDRL; duyuru panosu; son gelen yazılar; RFI/TQ ortalama cevap süresi; firma bazında bekleyen / geciken cevap tabloları (iki yönlü). |
| `/app/dcc/mail` | Yazışma kutusu: Gelen · Benden cevap bekleyen · Cevap beklediğim · Gönderilen · Taslaklar · Duyurular · Firma kutusu · Gecikmiş. Süzgeç: proje, tür, tarih, arama. Yazışma kütüğü CSV. |
| `/app/dcc/mail/new` | Yazı: kişi / firma / ekip seçici (Kime, Cc, Bcc), tür → cevap + süre önerisi, gönderim amacı, kayıt defterinden doküman ekleme (arama), ekler, sınıflandırma (disiplin, WPS, maliyet kodu), PO / NCR / WPS bağlantısı, gizli, duyuru. `?reply= &all=1 ?fwd= ?draft= ?revs=` |
| `/app/dcc/mail/[id]` | Yazı ve zinciri; alıcı bazında okundu / cevap durumu; dokümanlar (rev, durum, kod, indirme); ekler; bağlantılar; Cevapla / Tümünü cevapla / İlet / Transmittal formu (yazdırılabilir, alındı imzalı) / süreci kapat / cevap verildi. |
| `/app/dcc/documents` | Kayıt defteri: Kayıt defterimiz · Gelen dokümanlar · Tümü. Gösterge kartları, süzgeç (disiplin, tür, amaç, kod, tüm revizyonlar, iptaller), toplu seçim → Transmittal / İncelemeye gönder, MDR CSV. |
| `/app/dcc/documents/upload` | Toplu yükleme (sürükle-bırak); dosya adından no + rev; boş no otomatik; dosyasız satır (planlanan doküman); “işle ve transmittal hazırla / incelemeye gönder”. `?doc=` yeni revizyon, `?vdr=` tedarikçi sunumu. |
| `/app/dcc/documents/[id]` | Doküman kartı: revizyonlar (yayınla / iptal), dağıtım izi, yazışmalar, incelemeler ve yorumlar, bilgiler. |
| `/app/dcc/reviews` | Görevlerim · Süren · Tamamlanan · Tümü; adım ilerleme çubuğu, gecikme. |
| `/app/dcc/reviews/new` | İş akışı başlat: şablon ya da elle 4 adım, sonuç dönecek firma, şablon olarak kaydet. |
| `/app/dcc/reviews/[id]` | Adım zaman çizelgesi, karar formu (A/B/C/D, doküman başına kod, yorum), devretme, PDF önizleme, CRS, durdurma, sonucu gönder. |
| `/app/dcc/supplier` | VDRL: sipariş başına kalemler, planlanan / sunulan / rev / sunum sayısı / kod / durum, gecikme; kalem ve standart liste ekleme; Sun · İncele. Tedarikçi firma yalnız kendi kalemlerini görür. |
| `/app/dcc/settings` | Firmalar ve üyeler (rol: üye / doküman kontrolcüsü / firma yöneticisi), siparişlerden firma oluştur, proje katılımcıları, dağıtım matrisi, iş akışı şablonları, tür ve kod sözlüğü. |
| `/api/dcc/print/[id]` | Yazı / transmittal kapak formu (HTML, yazdır). |
| `/api/dcc/export` | `kind=register` MDR · `kind=mail` yazışma kütüğü · `kind=crs&review=` yorum listesi. |
| `/api/dcc/file/[rev]` | Revizyon dosyası (imzalı bağlantı; `?inline=1` önizleme). |
| `/api/cron/dcc` | Günlük: cevap süresi 2 gün kala / geçen yazılar (alıcı + gönderen), geciken inceleme adımları (inceleyici + başlatan), pazartesi geciken VDRL (tedarikçi kontrolcüleri). |

## Veri modeli (`supabase/migrations/0022_dcc.sql`)
`dc_orgs` · `dc_org_members` · `dc_project_orgs` · `dc_counters` · `dc_documents` · `dc_revisions` · `dc_shares` · `dc_mail` · `dc_mail_recipients` · `dc_mail_docs` · `dc_mail_links` · `dc_dist_rules` · `dc_wf_templates` · `dc_reviews` · `dc_review_docs` · `dc_review_steps` · `dc_review_tasks` · `dc_review_comments` · `vdr_items` (+11 kolon).
Fonksiyonlar: `dc_ensure_home`, `dc_my_orgs`, `dc_is_home`, `dc_next`, `dc_import_legacy`, görünürlük yardımcıları. Ekler mevcut `attachments` tablosu ve deposunda (`dcc/…` yolu).

## Kurulum
1. `supabase/migrations/0022_dcc.sql` çalıştırılır (eski `documents_register` satırları aktarılır; tekrar çalıştırılabilir).
2. Demo: `seed_demo.sql` sonra `seed_dcc.sql` (6 firma, 12 doküman, 11 yazı, 2 iş akışı, 8 VDRL kalemi). İlk kullanıcı ana firmada kalır; sonraki 3 kullanıcı sırayla müşavir, mekanik taşeron, işveren olur → farklı firma gözüyle denemek için.
3. DCC › Ayarlar: ana firmanın kod ve adını düzeltin, dış firmaları ve üyelerini ekleyin, proje katılımcılarını ve dağıtım matrisini tanımlayın.
4. Zamanlanmış görev: Vercel'de `vercel.json` (`/api/cron/dcc`, her gün 08:10 TR). On-prem: sistem cron'u `curl -H "Authorization: Bearer $CRON_SECRET" https://erp.firma.com/api/cron/dcc`.

## Doğrulama (24.11.2026)
Postgres 16 üzerinde tüm göçler sıfırdan + iki seed çalıştırıldı; RLS farklı firma kullanıcılarıyla denendi: müşavir yalnız kendisine gönderilen 2 dokümanı, işveren 1'ini, taşeron yalnız kendi 2 dokümanını görür; taslak alıcıya görünmez, gönderilince görünür; gizli yazıyı alıcı görür, alıcı firmanın diğer üyesi görmez; başka firma adına yazı / doküman açılamaz; dış firma ayar tablosuna yazamaz. `tsc` ve `next build` temiz.

## Bilinen sınırlar · sonraki adımlar
- PDF üzerinde işaretleme (bulut, ok, damga) yok; yorumlar sayfa / madde referanslı CRS olarak tutulur, PDF önizleme var. Sonraki adım: pdf.js ile pafta üzerinde pin + damga (NCR'daki kat planı pininin aynısı).
- Ekler `attachments` deposunda “aktif kullanıcı okur” kuralıyla durur; dosya yolunu bilen başka firma kullanıcısı teorik olarak indirebilir. Sonraki adım: depo kuralını `dc_shares` ile daraltmak.
- Bcc alıcıları yalnız ekranda gizlenir (veritabanında alıcı satırı okunabilir).
- Aconex “Packages” (paket gönderim), “Tender” (ihale transmittalı alıcıları birbirini görmeden), Outlook eklentisi, e-postadan gelen yazının sisteme alınması: sonraki sürüm.
- Doküman numaralama kuralı proje başına yapılandırılamıyor (sabit `İŞNO-DİSİPLİN-TÜR-SIRA`).
