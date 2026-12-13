# ImeceOS

**Open, free ERP for construction and EPC companies.**
**İnşaat ve EPC firmaları için açık, ücretsiz ERP.**

## Neden? · Why?

Satın alma ve tedarik, EPC proje yönetimi, saha, ambar ve kalite alanlarındaki tecrübelerim ışığında, herkesin yararlanabileceği bir yapı kurmayı amaçlıyorum.

Kullanmak zorunda değilsiniz. İsterseniz kopyalayıp (fork) firmanıza kurun, isterseniz yalnız ilham alın. Fikirler tamamen ücretsizdir.

Fikir, eleştiri ve katkılarınızı bekliyorum. Paylaşıma açığım; gelen önerileri hemen işleme alırım. [Bir konu (issue) açmanız yeterli](../../issues/new), yazılım bilmeniz gerekmez.

*Drawing on my experience in procurement and supply chain, EPC project management, site, warehouse and quality, I want to build something everyone can benefit from. You do not have to use it: fork it and run it for your company, or just take inspiration. The ideas are completely free. Ideas, criticism and contributions are welcome and will be acted on quickly; simply [open an issue](../../issues/new).*

Sedat Onat

**Status / Durum:** early / henüz erken aşamada.

## Licence · Lisans

- **Code / Kod:** [Apache 2.0](LICENSE)
- **Documents and ideas / Belgeler ve fikirler** (this README, `docs/`): [CC BY 4.0](docs/LICENSE.md). Use them freely, with credit. Adımı anarak serbestçe kullanın.

## Belgeler · Documents

- Design / Tasarım: [docs/FELSEFE.md](docs/FELSEFE.md), [docs/TEMEL-TASARIM.md](docs/TEMEL-TASARIM.md)
- Database / Veritabanı: `supabase/migrations/`

## Install · Kurulum

You need a free [Supabase](https://supabase.com) account (database and sign-in), [Node.js](https://nodejs.org) 20 or newer, and for publishing a [Vercel](https://vercel.com) account.
Ücretsiz bir Supabase hesabı, Node.js 20 ya da üstü ve yayın için bir Vercel hesabı gerekir.

1. **Create a Supabase project.** Supabase'de yeni bir proje açın.
2. **Build the database.** Join all files in order into one, open it, copy everything into Supabase › SQL Editor and press Run. If it warns about row level security, choose "Run without RLS" (the script turns it on itself).
   Tüm dosyaları sırayla tek dosyada birleştirin, hepsini SQL Editor'e yapıştırıp çalıştırın.

   ```bash
   cat supabase/migrations/*.sql > install.sql
   ```

3. **Name the first administrator**, in the SQL Editor, before signing up. İlk yöneticiyi kayıt olmadan önce yazın:

   ```sql
   insert into public.admin_emails(email) values ('you@example.com');
   ```

4. **Copy the keys.** `cp .env.example .env.local`, then fill in the project URL and the publishable (anon) key from Supabase › Project Settings › API. The service role key is needed for invitations and e-mail; never publish it.
   Proje adresini ve açık anahtarı `.env.local` dosyasına yazın. Gizli anahtarı kimseyle paylaşmayın.
5. **Start it.** Çalıştırın: `npm install`, then `npm run dev`, and open http://localhost:3000. Sign up with the e-mail from step 3.
6. **Publish (optional).** Import the repository in Vercel, add the same variables plus `CRON_SECRET` and `NEXT_PUBLIC_SITE_URL`, and put the Vercel address into Supabase › Authentication › URL Configuration.
   Vercel'e aktarın, aynı değerleri girin ve site adresini Supabase'in kimlik doğrulama ayarına yazın.

**Updating · Güncelleme:** back up first, then run only the new migration files, in order. Önce yedek alın, sonra yalnız yeni dosyaları sırayla çalıştırın.

## Organisations and permissions · Kuruluşlar ve yetkiler

- Manage at `/kurulus`: units, modules, members, permission profiles, open-work overview, history.
  `/kurulus` ekranından birimler, modüller, üyeler, yetki profilleri, iş takibi ve geçmiş yönetilir.
- Every organisation sees only its own records, enforced by the database. Her kuruluş yalnız kendi kayıtlarını görür; kural veritabanındadır.
- New members get the "Standard" profile; remove actions per person. Yeni üye "Standart" profili alır; kişiden tek tek yetki kaldırılabilir.
- Run `npm test` after changing a migration. Migration değiştirince `npm test` çalıştırın.

## Money and approvals · Para ve onay

- Approving invoices and progress payments needs the "Finans onayı" profile (administrators have it). Fatura ve hakediş onayı bu profili ister.
- Numbers: `1.250,5` (Turkish) or `1,250.5` (English). An unclear entry such as `1.125` in Turkish is refused rather than guessed. Belirsiz sayı tahmin edilmez, sorulur.
