# E-belge sağlayıcısı ekleme rehberi

ImeceOS e-fatura, e-arşiv ve e-irsaliyeyi **sağlayıcıdan bağımsız** üretir. GİB'e gönderim bir özel entegratör
(sağlayıcı) üzerinden olur. Bu klasör sağlayıcı bağdaştırıcılarını tutar. Şu an yalnız `mock` (deneme) var:
tam akışı taklit eder, GİB'e hiçbir şey göndermez.

## Katmanlar

| Dosya | Görev |
|---|---|
| `../port.ts` | `EdocProvider` arayüzü: `send`, `status`, `fetchInbox`, `cancel`, `answer`, `queryTaxpayer` |
| `../ubl.ts` | UBL-TR 1.2 XML (imzasız). İmzayı (XAdES, mali mühür) entegratör atar |
| `../queue.ts` | Gönderim kuyruğu: tekrar deneme, kalıcı hata, idempotency anahtarı |
| `../service.ts` | Veritabanı deposu + sağlayıcı + kuyruğu birbirine bağlar |
| `index.ts` | Sağlayıcı kaydı ve anahtar okuma |
| `mock.ts` | Deneme sağlayıcısı (örnek uygulama) |

## Anahtarlar nerede durur?

Veritabanında **hiçbir anahtar yok**. Kuruluş ayarında (`edoc_settings`) yalnız bir ön ek yazılır, ör. `EDOC_FIRMA`.
Sunucu bu ön ekle şu ortam değişkenlerini okur:

| Değişken | Zorunlu | Açıklama |
|---|---|---|
| `EDOC_FIRMA_ORG_ID` | evet | Bu anahtarların ait olduğu kuruluşun kimliği (`organizations.id`). Başka kuruluş bu ön eki yazsa da kullanamaz |
| `EDOC_FIRMA_USERNAME` | evet | Entegratör kullanıcı adı |
| `EDOC_FIRMA_PASSWORD` | evet | Entegratör parolası ya da API anahtarı |
| `EDOC_FIRMA_URL` | canlıda | Canlı servis adresi |
| `EDOC_FIRMA_TEST_URL` | test modunda | Test servis adresi |
| `EDOC_FIRMA_X_...` | hayır | Sağlayıcıya özel ek alanlar (ör. `EDOC_FIRMA_X_BRANCH`); bağdaştırıcıya `extra` olarak gelir |

Vercel'de: Project › Settings › Environment Variables. Kendi sunucunuzda: `.env.local` ya da servis tanımı.
Değişiklikten sonra uygulama yeniden başlatılır.

## Adım adım yeni sağlayıcı

1. **Sözleşme ve erişim.** Entegratörle sözleşme, test hesabı, API belgesi; canlı için mali mühür ya da e-imza
   entegratöre tanımlanmış olmalı. GİB portalında entegratör seçimi yapılmış olmalı.
2. **Dosya.** `providers/<kod>.ts` oluşturun (kod küçük harf, ör. `foo`). `mock.ts` örnek alınır:
   ```ts
   import { EdocError, type EdocProvider, type ProviderCredentials } from '../port';
   export function createFooProvider(c: ProviderCredentials, testMode: boolean): EdocProvider {
     return {
       name: 'foo', testMode,
       async send(req) { /* req.xml'i entegratörün imzalama + gönderme uç noktasına yolla */ },
       async status(kind, ettn, ref) { /* durum sorgusu */ },
       async fetchInbox(since) { /* gelen belgeler */ },
       async cancel(kind, ettn, reason) { /* e-arşiv iptali / e-fatura iptal-itiraz */ },
       async answer(ettn, accept, note) { /* ticari fatura kabul/red */ },
       async queryTaxpayer(id) { /* GİB kayıtlı kullanıcı listesi sorgusu */ },
     };
   }
   ```
3. **Durum eşleme.** Entegratörün durum kodlarını `RemoteStatus` değerlerine çevirin:
   `processing` (işleniyor) · `sent` (alıcıya ulaştı / GİB'e iletildi) · `accepted` · `rejected` · `cancelled` · `error`.
4. **Hata sınıfı.** Ağ hatası, zaman aşımı, 5xx, hız sınırı → `throw new EdocError(mesaj, true)` (kuyruk bekleyip yeniden dener:
   1, 2, 4 … dakika, en çok 8 deneme). Şema hatası, geçersiz VKN, yetki hatası → `new EdocError(mesaj, false)` (belge "reddedildi" olur).
5. **İdempotency.** `send` aynı `idempotencyKey` ile ikinci kez çağrılırsa yeni belge göndermemeli. Entegratör destekliyorsa
   anahtarı başlıkta gönderin; desteklemiyorsa önce ETTN ile durum sorup belge varsa onu döndürün.
6. **Kayıt.** `providers/index.ts` içinde:
   - `PROVIDERS` listesine `{ code: 'foo', label: 'Foo Bilişim', needsKeys: true }`
   - `FACTORIES` içine `foo: (s, c) => createFooProvider(c, s.test_mode)`
7. **Test.** `tests/edoc-payroll.test.mjs` içindeki deneme sağlayıcısı testlerinin aynısını, entegratörün yanıtlarını
   taklit eden sahte `fetch` ile yazın. Gerçek ağa test sırasında istek atılmaz.
8. **Ortam değişkenleri** (yukarıdaki tablo) sunucuya girilir.
9. **Ekran.** `/app/edoc` › Ayarlar: sağlayıcı `foo`, ön ek `EDOC_FIRMA`, **test modu açık**. Bir deneme faturası gönderip
   durumunu yenileyin. Sorun yoksa test modunu kapatın.

## Gönderim akışı

```
taslak ──(Gönder: numara al, XML üret, doğrula)──▶ kuyrukta ──(kuyruk işçisi: send)──▶ gönderildi
gönderildi ──(durum sorgusu)──▶ kabul | red        gönderildi/kabul ──(İptal)──▶ iptal
```

- Kuyruk işçisi `/api/cron/edoc` (10 dakikada bir) ve ekrandaki "Şimdi işle" düğmesi.
- Kalıcı hata alan gönderim belgeyi "reddedildi" yapar; aynı kaynaktan yeni taslak açılabilir.
- Geçici hatada 8 deneme biterse belge "kuyrukta" kalır; "Gönder" yeniden denemeyi başlatır.

## Bilinen sınırlar

- XML imzasızdır; imzayı entegratör atar (çoğu entegratörün "imzala ve gönder" servisi vardır).
- e-Arşiv günlük raporu ve e-defter (berat) bu katmanda yok.
- GİB doğrudan entegrasyonu (entegratörsüz) desteklenmez.
