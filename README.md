# ImeceOS

Free, self-hosted ERP for construction / EPC companies. Apache 2.0.
İnşaat / EPC firmaları için ücretsiz, kendi sunucunuza kurulan ERP.

**Status / Durum:** early. Multi-organisation core is in progress.

- Design / Tasarım: [docs/FELSEFE.md](docs/FELSEFE.md), [docs/TEMEL-TASARIM.md](docs/TEMEL-TASARIM.md)
- Database / Veritabanı: `supabase/migrations/`
- Run / Çalıştırma: `npm install`, `cp .env.example .env.local`, `npm run dev`

First admin / İlk yönetici — run once in the database before signing up (kayıt olmadan önce veritabanında bir kez):

```sql
insert into public.admin_emails(email) values ('you@example.com');
```
