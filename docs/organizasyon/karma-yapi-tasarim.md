# Karma yapı tasarımı (taslak)

Durum: **taslak, kod yok.** Sedat'ın yanıtları (4 soru) esas alındı. Uygulama için ayrıca onay istenecek.

## 1. Temel fikir

Her modül (Satın alma, Kalite, Doküman kontrol, HSE…) için iki soru sorulur:

1. **Nerede çalışır?** → `merkez` / `proje` / `karma`
2. **Merkezle ilişkisi nedir?** → `yonlendirir` / `bilgi_ister` / `yalniz_soru`

Bu iki ayar şirket ayarlarında tanımlanır. Projeler bu kurallara uyar; projedeki departmanlar günlük işi kendileri yapar.

## 2. İlişki türleri (Sedat'ın tanımı)

| Tür | Kod adı | Anlamı |
|---|---|---|
| Kesintisiz çizgi | `yonlendirir` | Merkez talimat verir ve rapor ister. Proje kuralı uygulamak zorundadır. |
| Kesikli çizgi | `bilgi_ister` | Merkez talimat veremez, yalnız rapor/bilgi isteyebilir. Proje raporu kendi yapar. |
| Bağımsız | `yalniz_soru` | Dışarıya hiçbir bilgi çıkmaz. Merkez yalnız soru sorabilir; proje cevap verir, cevap dışına çıkmaz. |

## 3. Modül başına mod

| Mod | Anlamı | Örnek |
|---|---|---|
| `merkez` | İş merkezde yapılır; projeler talep açar. | Satın alma (merkez yapar, proje talep eder) |
| `proje` | İş projede yapılır; merkez kuralı koyar. | Şantiye operasyonu |
| `karma` | Hem merkez hem proje yapar; iş bölümü ayarla. | Kalite (merkez kural + proje ekibi) |

Modül × (mod, ilişki) kombinasyonları tek bir tabloda tutulur. Kombinasyon serbesttir: merkez + kesintisiz, proje + kesikli, karma + bağımsız vb.

## 4. Veri modeli (önerilen)

```
company_module_rule
  company_id        uuid   -- ileride çok şirket için hazır
  module_code       text   -- 'procurement','quality','dcc','hse',…
  home              text   -- 'central' | 'project' | 'hybrid'
  relation          text   -- 'directs' | 'requests' | 'isolated'
  updated_by, updated_at
  primary key (company_id, module_code)
```

- Varsayılan değerler: mevcut `teams.scope` (central/project, migration 0013/0023/0028) bu tabloya okunarak doldurulur. Yeni kolon eklemeye gerek yok, mevcut veri bozulmaz.
- İleride proje bazlı istisna gerekirse `project_module_rule` eklenir. **Şimdi eklenmez.**

## 5. Yetki kuralları (veritabanında)

- `yonlendirir`: merkez, projenin modül kayıtlarına talimat (görev/kural) yazabilir; proje kabul etmek zorunda. Rapor zorunlu.
- `bilgi_ister`: merkez rapor isteği açabilir; talimat yazamaz (RLS ile engel). Proje raporu kendi gönderir.
- `yalniz_soru`: merkez yalnız soru kaydı açabilir; proje cevaplar. Bu kayıtlar proje dışına, başka projelere ve merkez raporlarına **çıkmaz** (RLS ile proje sınırında kesilir).
- Deny-wins; kişiye özel istisna yok (ilk sürüm). Kendi kendini onaylama yasak.
- Arayüz gizlemesi yetmez: kurallar RLS + tetikleyicide.

## 6. Ekranlar

1. **Şirket ayarları > Yapı kuralları**: modül satırları; her satırda mod (üç seçenek) ve ilişki (üç seçenek). Yanında "bu ayar ne yapar" özeti.
2. **Önizleme**: seçilen kombinasyonla "merkez neyi görür, proje neyi yapar" iki sütunlu özet.
3. **Şema ekranı (`/app/sema`)**: mevcut 17 "departman" → modül olarak adlandırılır; merkez modüller tek "Merkez" grubunda, proje departmanları ayrı görünümde. Çizgi tipleri (kesintisiz / kesikli / kapalı) şemada bu kurala göre çizilir.

## 7. Kapsam dışı (ilk sürüm)

- Çok şirket / ortaklık (JV) yapısı: şema alanı hazır, arayüz yok.
- Kişi bazlı istisnalar.
- Proje bazlı mod istisnaları.
- Yeni görev/onay matrisi.

## 8. Test planı

- Her üç ilişki türü için merkezden projeye erişim testi (görebilir / yazabilir / göremez).
- Bağımsız modülde proje verisinin başka projeye ve merkez raporlarına sızmadığını doğrulama.
- Mevcut `teams.scope` verisi ile varsayılan dönüşümün kayıpsız olması.
- Ayarı değiştirince eski kayıtların bozulmaması.

## 9. Açık konular (kod öncesi)

- Varsayılan modül kuralları hangileri olacak? (Öneri: Satın alma `merkez`+`yonlendirir`, Kalite `karma`+`yonlendirir`, Doküman kontrol `merkez`+`yalniz_soru`, Şantiye `proje`+`bilgi_ister`.) Sedat onaylayacak.
- Kural değişince açık görevler ne olacak? (Öneri: açık görevler değişmez, yalnız yeni kayıtlar yeni kurala göre çalışır.)
- Merkez kalite ekibi ile proje kalite ekibi aynı işi yaparsa çakışma nasıl çözülecek? (Öneri: `karma` modülde iş türü bazında sahip tek kişi/ekip atanır.)
