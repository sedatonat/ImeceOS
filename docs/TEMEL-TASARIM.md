# ImeceOS temel tasarım: kurum, yetki, modül (taslak · 07.12.2026)

Dayanak: [FELSEFE.md](FELSEFE.md). Bu belge **taslaktır**; kod ve veritabanı değiştirilmedi.

## 1. Bugünkü durum

| Konu | Bugün | Gereken |
|---|---|---|
| Birden fazla kuruluş | Genel bir kuruluş kavramı yok (yalnız DCC ve kalite tarafında kısmi firma yapısı) | Her kayıt bir kuruluşa ait, veritabanı ayırır |
| Yetki varsayılanı | Kısıtlı rolü olmayan kullanıcı **her şeye erişir** | Kural yoksa erişim yok |
| Modül / alan yetkisi | Tablolar yalnız `0012` içinde; veritabanı kuralları veriyi bunlara göre süzmüyor | Veritabanında uygulanır |
| Tuş yetkisi | Altı genel işlem (gör, oluştur, düzenle, sil, onayla, dışa aktar) | Her tuşun adı var |
| Modül aç / kapat | Tek ayar, tüm kurulum için | Kuruluş (ve proje) bazında |

## 2. Yapı

```
Kurulum (sunucuyu kuran)
└─ Kuruluş            ← veri duvarı burada
   └─ Birim ağacı     (holding → şirket → şube → departman, istenen derinlikte)
      └─ Proje
         └─ Şantiye / ambar
```

- Bir kişinin tek hesabı olur; birden çok kuruluşa üye olabilir (taşeron, müşavir).
- İki ayrı yönetici: **kurulum yöneticisi** (sunucu, yedek, kuruluş açma; kuruluş verisini görmez)
  ve **kuruluş yöneticisi** (kullanıcı, yetki, modül, görünüm).
- Her iş tablosunda `org_id`; satır kuralı (RLS) bununla ayırır. Bir kuruluşun verisinin diğerine
  görünmediği otomatik testle her sürümde sınanır.

## 3. Modüller

- Her modül kendini tek listede tanıtır: adı, ekranları, tuşları, alanları, bağımlı olduğu modüller.
- Kuruluş açar / kapatır. Kapalı modül menüde, aramada, raporda ve yetki listesinde görünmez;
  verisi silinmez.
- Her modülün **sade** (az alan, kısa onay) ve **ayrıntılı** hâli olur. Küçük firma sade seçer.

## 4. Yetki

**Ad kuralı:** `modül.kayıt.işlem`

| Örnek ad | Anlamı |
|---|---|
| `procurement.mr.create` | Talep aç |
| `procurement.mr.submit` | "Onaya gönder" tuşu |
| `procurement.po.approve` | Sipariş onayla |
| `procurement.po_line.unit_price.view` | Birim fiyatı gör |
| `warehouse.receipt.post` | Mal kabulü kesinleştir |

**Hesap sırası** (ilk uyan geçer):

1. Modül kapalıysa: yok.
2. Kişiye özel **kaldırma**: yok.
3. Kişiye özel **ekleme**: var.
4. Profilinde varsa: var.
5. Hiçbiri: yok.

- **Profil** hazır pakettir (Alıcı, Ambar şefi, Formen…). Kuruluş kopyalayıp değiştirir.
- Her yetki bir **kapsamda** verilir: tüm kuruluş, bir birim, bir proje ya da bir ambar.
- Kişiye özel ekleme / kaldırmada gerekçe zorunlu, bitiş tarihi isteğe bağlı.
- "Bu kişi bunu neden görüyor?" ekranı hangi adımın karar verdiğini söyler.
- Tutar sınırı (örnek: 100.000,00 TL'ye kadar onay) ayrı bir kuraldır.

**Uygulama yeri:** satırlar RLS ile; tuş işlemleri veritabanında yetkiyi sınayan fonksiyonlarla;
gizli alanlar (fiyat, maaş) ayrı tablo ya da süzen görünümle. Arayüzde gizlemek yalnız kolaylıktır.

## 5. Temele baştan girmesi gerekenler

| Konu | Kural |
|---|---|
| İnternetsiz kayıt | Kimliği cihaz üretir (UUID); hareketler eklenir, üstüne yazılmaz; onayı sunucu yeniden sınar |
| İş takibi | Her kaydın durum değişimi tarihli olay olarak tutulur; bekleme ve gecikme buradan hesaplanır |
| Sayı | Veritabanında ondalık tip; yuvarlama gösterimde; İngilizce `1,234.56`, Türkçe `1.234,56` |
| Tarih | `24.01.1996`, uzun hâli `24.01.1996 - Çarşamba`; İngilizcede gün adı İngilizce |
| Ek alan | Kuruluş koda dokunmadan alan ekler; ek alan da yetki listesine girer |
| Görünüm | Kuruluş kendi rengini ve logosunu verir; kontrast sınanır |
| Dil | Her metin ve tuş adı Türkçe + İngilizce |

## 6. Nasıl geçilir (öneri)

1. **Yeni, temiz depo** (`ImeceOS`): tek, düzenli bir başlangıç şeması; kişisel e-posta ve firma adı yok.
2. Önce çekirdek: kuruluş, kullanıcı, yetki, modül, admin ekranları, iş olayları.
3. Mevcut ekranlar alan alan taşınır: satın alma → ambar → lojistik → doküman → diğerleri.
4. Eksik alanlar (muhasebe, bordro, İK, tasarım, IT) yeni yazılır.
5. Bu depo ve canlı sistem taşınma bitene kadar olduğu gibi kalır.

Gerekçe: yaklaşık 250 tablo tanımına sonradan kuruluş duvarı eklemek, temiz şemaya taşımaktan daha riskli
ve eski geçmiş zaten herkese açılamıyor.

## 7. Açık sorular

1. Ortak girişim (JV) projesinde iki ayrı kuruluş **aynı projede** birlikte çalışmalı mı?
2. Canlı sistemde korunması gereken gerçek veri var mı, yoksa hepsi deneme verisi mi?
3. Yeni temiz depo önerisi uygun mu?
