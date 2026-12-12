# NCR saha akışı (M6)

Tasarım: "SOPS008XA · NCR Saha Akışı v1" canvas'ı. Akış: **QR ile başla → (isteğe bağlı) kat planında pin → Sohbet → Detay → Genel**.

## Kurulum
1. Supabase SQL editöründe `supabase/migrations/0013_ncr_saha_akisi.sql` çalıştırın (mevcut `ncr` tablosuna sütun ekler, veri silmez).
2. Depolama: mevcut `attachments` kovası kullanılır. NCR medyası `ncr/<ncr_id>/…`, kat planları `plans/<proje_id>/…` altına tarayıcıdan doğrudan yüklenir (sunucu işlemi boyut sınırına takılmaz).
3. `/app/saha/ncr/lokasyonlar` → proje seç, Blok › Kat › Mahal ekle, kat planını (PNG/JPG) kata bağla, QR etiketlerini yazdır.

## Ekranlar
| Yol | Ne yapar |
|---|---|
| `/app/saha/ncr` | Liste: bana atanan, ekiplerim, açık, gecikmiş, taslak |
| `/app/saha/ncr/tara` | QR okut (tarayıcı destekliyorsa uygulama içinde; değilse telefon kamerası). QR yoksa ara veya elle yaz |
| `/app/saha/ncr/lok/<qr>` | QR'ın açtığı sayfa: lokasyon tanındı, açık NCR'lar, planda işaretle, NCR aç |
| `/app/saha/ncr/plan` | Kat planına dokunarak pin (0–1 oransal, plan revizyonuyla saklanır) |
| `/app/saha/ncr/<id>?sekme=sohbet` | Foto / video / ses kaydı / dosya / not. Komutlar: `/ata` (sorumlu; `/ata onay …` onaylayan, `/ata takip …` takipçi) `@Ad` (bahset, bildirim gider) `/sipariş` `/toplantı` `/görev` `/wps` `/maliyet` `/önem` `/termin` `/başlık`. Komutları satırın sonuna yazın. |
| `/app/saha/ncr/<id>?sekme=detay` | Sohbetin özeti: lokasyon+pin, başlık, önem, kanıt, notlar, çoklu bağlantılar, sorumlular, back-charge |
| `/app/saha/ncr/<id>?sekme=genel` | Yaşam döngüsü, aşamada beklenen iş, kapanış kanıtı, maliyet (tahmini / gerçekleşen) |

## Kurallar
- Taslak → Açık: başlık ve en az bir sorumlu (ekip, kişi veya firma).
- Açık → Düzeltici faaliyet: kök neden.
- Düzeltici faaliyet → Doğrulama: düzeltici faaliyet + en az bir kapanış kanıtı.
- Doğrulama → Kapanış onayı: doğrulama notu. Kapanış onayı → Kapalı: onaylayan (müşavir / işveren).
- Sipariş bağlanınca o siparişin kalemlerindeki WPS ve maliyet kodları **öneri** olarak eklenir; Detay'da onaylanır.

## M7 · Ekip, bildirim, mahal QR, tüm platformlar
Kurulum: `supabase/migrations/0014_ekip_bildirim_qr.sql` çalıştırın. Vercel ortam değişkenleri: `CRON_SECRET` (rastgele uzun metin), `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `NEXT_PUBLIC_SITE_URL`. `vercel.json` görevi günde bir çağırır (ücretsiz Vercel planı daha sıkına izin vermez). Saatlik hatırlatma için dışarıdan bir zamanlayıcıyla `/api/cron/ncr` çağrılır (başlık: `Authorization: Bearer <CRON_SECRET>`; adres satırında anahtar kabul edilmez).

| Yol | Ne yapar |
|---|---|
| `/app/ekipler` | Ekipler (merkez / proje), üyeler (lider / üye / vekil), otomatik üyelik kuralı, atama yönlendirmesi (herkese · önce lider · sırayla) |
| `/app/bildirimler` | Bildirim merkezi (tümü, bende bekleyen, bahsedilen, okunmamış) |
| `/app/hesap/bildirimler` | Kişisel tercihler: kategori × e-posta / anlık, sessiz saatler, günlük özet |
| `/admin/bildirimler` | Olay × kanal kuralları, eskalasyon kademeleri, ortam kontrolü |
| `/app/saha/ncr/qr` | Mahal QR kodları: kat seç, işaretle, 50×50 / 70×100 / A4 etiket, QR yenile, toplu mahal ekle |
| `/q/<kod>` | QR'daki kısa adres. Okutmayı sayar, lokasyon sayfasına götürür; oturum yoksa girişten sonra döner |
| `/.well-known/*` | `IOS_APP_IDS` / `ANDROID_*` tanımlanınca QR uygulama yüklü telefonda uygulamada açılır |
| `/api/cron/ncr` | Sessiz saatte bekleyen e-posta, termin (2 / 1 gün, bugün), gecikme + eskalasyon (+1 lider, +3 proje kalite, +7 proje müdürü + merkez kalite; kritikte yarı süre), önce-lider 24 saat kuralı, günlük özet 08:30 |

Ekran düzeni: telefon (<768) üst çubuk + menü çekmecesi, NCR sekmeli; tablet (≥1024) solda NCR listesi; masaüstü (≥1280) liste + sohbet + sağda Genel / Detay. Site ana ekrana eklenebilir (manifest).

## M8 · Anlık bildirim ve e-posta yanıtı
Migration: `0033_push_eposta_yanit.sql` (`push_subscriptions`, `notifications.push_wanted/pushed_at`, e-posta girişlerinde tekrar engeli).

**Anlık bildirim (web push, native uygulama gerekmez)**
- Kurulum: `npx web-push generate-vapid-keys` → Vercel'e `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (mailto:…). Yeniden deploy.
- Kullanıcı: Hesap › Bildirim tercihlerim › "Bu cihazda aç". Her cihaz (telefon, masaüstü, tablet) ayrı kaydolur; listeden kaldırılabilir; "Deneme" ile sınanır.
- Platformlar: Android (Chrome/Edge/Firefox/Samsung), Windows, Mac, Linux tarayıcılarında doğrudan. iPhone/iPad: iOS 16.4+, Safari › Paylaş › Ana Ekrana Ekle, sonra ana ekrandaki simgeden açıp açılır.
- Kural: olay kuralının "Anlık" sütunu (Yönetim › Bildirim kuralları) VE kişinin "Anlık" tercihi açıksa gider. Kritik NCR ataması her zaman gider. Sessiz saatte bekletilir, cron (saatte bir) son 24 saatte bekleyeni gönderir; bu arada uygulamada okunduysa gönderilmez.
- Tıklayınca bildirim okundu olur ve NCR açılır (`public/sw.js` → `/app/bildirimler/ac/<id>`). Süresi dolan abonelikler (404/410) kendiliğinden silinir.

**E-posta yanıtı → NCR sohbeti (Resend Inbound)**
- Kurulum: Resend › Domains'te alt alan adı (ör. `reply.example.com`) için alma (receiving) açın, MX kaydını DNS'e ekleyin. Resend › Webhooks › `https://<site>/api/inbound/email`, olay `email.received`; imza anahtarını `RESEND_WEBHOOK_SECRET` olarak, alan adını `INBOUND_EMAIL_DOMAIN` olarak Vercel'e girin.
- NCR bildirim e-postalarının Reply-To adresi `ncr+<ncr-id>.<imza>@INBOUND_EMAIL_DOMAIN` olur; e-postanın altında "yanıtlayarak sohbete yazabilirsiniz" notu çıkar.
- Gelen yanıt: Svix imzası doğrulanır → adres imzası doğrulanır → gönderen adresi aktif bir kullanıcıya ve NCR düzenleme yetkisine eşlenir → alıntılanan eski mesaj, imza ve "iPhone'umdan gönderildi" atılır → sohbete o kullanıcı adına "e-postayla" etiketli giriş olarak düşer. Ekler (en çok 10, 25 MB'a kadar; küçük satır içi imza görselleri hariç) kanıt dosyası olarak eklenir. Sorumlu ve takipçilere 15 dk toplu bildirim gider.
- E-postadaki `/komut` ve `@bahsetme` çalıştırılmaz, düz metin olarak girer (güvenlik: e-posta göndereni taklit edilebilir; komutlar yalnız oturum açmış kullanıcıdan).
- `INBOUND_SECRET` (ya da yoksa `RESEND_WEBHOOK_SECRET`) değişirse eski e-postalardaki yanıt adresleri geçersiz olur.

## Sonraki adımlar
- Native iOS/Android uygulaması (şimdilik yok; QR ve bildirim bağlantıları hazır).
- Yanıt e-postasında gönderen doğrulaması için SPF/DKIM sonucunun kontrolü (Resend başlıklarında sunulursa).
