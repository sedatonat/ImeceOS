[English](README.md) | **Türkçe**

# ImeceOS

**İnşaat ve EPC firmaları için açık, ücretsiz ERP.**

## Neden?

Satın alma ve tedarik, EPC proje yönetimi, saha, ambar ve kalite alanlarındaki tecrübelerim ışığında, herkesin yararlanabileceği bir yapı kurmayı amaçlıyorum.

Kullanmak zorunda değilsiniz. İsterseniz kopyalayıp (fork) firmanıza kurun, isterseniz yalnız ilham alın. Fikirler tamamen ücretsizdir.

Fikir, eleştiri ve katkılarınızı bekliyorum. Paylaşıma açığım; gelen önerileri hemen işleme alırım. [Bir konu (issue) açmanız yeterli](../../issues/new), yazılım bilmeniz gerekmez.

Sedat Onat

**Durum:** henüz erken aşamada.

## Lisans

- **Kod:** [Apache 2.0](LICENSE)
- **Belgeler ve fikirler** (bu sayfa, `docs/`): [CC BY 4.0](docs/LICENSE.md). Adımı anarak serbestçe kullanın.

## Belgeler

- Tasarım: [docs/FELSEFE.md](docs/FELSEFE.md), [docs/TEMEL-TASARIM.md](docs/TEMEL-TASARIM.md)
- Veritabanı: `supabase/migrations/`

## Kurulum

Ücretsiz bir [Supabase](https://supabase.com) hesabı (veritabanı ve giriş), [Node.js](https://nodejs.org) 20 ya da üstü ve yayın için bir [Vercel](https://vercel.com) hesabı gerekir.

1. **Supabase'de yeni bir proje açın.**
2. **Veritabanını kurun.** Tüm dosyaları sırayla tek dosyada birleştirin, hepsini Supabase › SQL Editor'e yapıştırıp Run'a basın. Satır düzeyi güvenlik (RLS) uyarısı çıkarsa "Run without RLS" seçin; betik onu kendisi açar.

   ```bash
   cat supabase/migrations/*.sql > install.sql
   ```

3. **İlk yöneticiyi** kayıt olmadan önce SQL Editor'de yazın:

   ```sql
   insert into public.admin_emails(email) values ('siz@example.com');
   ```

4. **Anahtarları kopyalayın.** `cp .env.example .env.local`, sonra Supabase › Project Settings › API'deki proje adresini ve açık (anon) anahtarı yazın. Gizli (service role) anahtar davet ve e-posta için gerekir; kimseyle paylaşmayın.
5. **Çalıştırın.** `npm install`, sonra `npm run dev` ve http://localhost:3000 adresini açın. 3. adımdaki e-postayla kayıt olun.
6. **Yayınlayın (isteğe bağlı).** Depoyu Vercel'e aktarın, aynı değerlere ek olarak `CRON_SECRET` ve `NEXT_PUBLIC_SITE_URL` girin, Vercel adresini Supabase › Authentication › URL Configuration'a yazın.

**Güncelleme:** önce yedek alın, sonra yalnız yeni migration dosyalarını sırayla çalıştırın.

## Kuruluşlar ve yetkiler

- `/kurulus` ekranından birimler, modüller, üyeler, yetki profilleri, iş takibi ve geçmiş yönetilir.
- Her kuruluş yalnız kendi kayıtlarını görür; kural veritabanındadır.
- Yeni üye "Standart" profili alır; kişiden tek tek yetki kaldırılabilir.
- Migration değiştirince `npm test` çalıştırın.

## Para ve onay

- Fatura ve hakediş onayı "Finans onayı" profilini ister; yöneticilerde vardır.
- Sayılar: `1.250,5` (Türkçe) ya da `1,250.5` (İngilizce). Türkçede `1.125` gibi belirsiz bir giriş tahmin edilmez, reddedilir.
