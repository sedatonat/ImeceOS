# ImeceOS

İnşaat / EPC için açık kaynak (Apache 2.0), kendi sunucuna kurulan, çok kuruluşlu ERP.
Proje sahibi kod yazmaz; **sade Türkçe** anlat.

- İlkeler: `docs/FELSEFE.md`. Temel: `docs/TEMEL-TASARIM.md`.
- Yığın: Next.js (App Router), TypeScript, Tailwind, Supabase.
- Tablo / alan adları İngilizce `snake_case`. Arayüz İngilizce + Türkçe.
- Her iş tablosunda `org_id` ve RLS; kural yoksa erişim yok. Her tuşun yetki adı: `module.record.action`.
- Herkese açık depo: gerçek firma / kişi verisi, kişisel e-posta ve anahtar yazılmaz.
- Migration numarası = en büyük + 1. Her işten sonra `npm test`.

## Mevcut uygulama
- Ekranlar `src/app/app/*`, API `src/app/api/*`, iş mantığı `src/lib/*`, menü `src/lib/apps.ts`, arayüz kiti `src/components/ui.tsx`.
- Modül önekleri: `dc_` DCC · `eq_` Equipment · `tm_` Görev · `pl_` Planlama · `fin_` Maliyet · `qc_` QA/QC · `lg_` Lojistik.
- Lojistik haritası (`/app/lojistik`) ve 3D ambar (`/app/ambar/3d`) referans ekranlar: istenmedikçe dokunma.
