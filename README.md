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

## Organisations and permissions · Kuruluşlar ve yetkiler

- Manage at `/kurulus`: units, modules, members, permission profiles, open-work overview, history.
  `/kurulus` ekranından birimler, modüller, üyeler, yetki profilleri, iş takibi ve geçmiş yönetilir.
- Every organisation sees only its own records, enforced by the database. Her kuruluş yalnız kendi kayıtlarını görür; kural veritabanındadır.
- New members get the "Standard" profile; remove actions per person. Yeni üye "Standart" profili alır; kişiden tek tek yetki kaldırılabilir.
- Run `npm test` after changing a migration. Migration değiştirince `npm test` çalıştırın.

## Not yet built · Henüz yok

Payroll and social security, e-invoice, offline entry, hiding single fields (such as unit price), per-organisation settings.
Bordro ve SGK, e-fatura, çevrimdışı giriş, tek alan gizleme (örneğin birim fiyat), kuruluşa özel ayarlar.

