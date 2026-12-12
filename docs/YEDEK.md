# Yedek ve geri dönüş

ImeceOS'un bütün verisi tek bir Postgres veritabanında ve Supabase Storage'da (ekler, fotoğraflar) durur. Kod GitHub'da olduğu için yedeklenecek iki şey var: **veritabanı** ve **dosyalar**.

## 1. Günlük veritabanı yedeği

Supabase ücretli planlarında günlük yedek kendiliğinden alınır (Dashboard → Database → Backups). Kendi sunucusunda çalıştıran ya da ücretsiz planda olan kuruluş için:

```bash
# Bağlantı adresi: Supabase → Project Settings → Database → Connection string (session pooler, 5432)
export DB_URL='postgresql://postgres.<proje>:<şifre>@<bölge>.pooler.supabase.com:5432/postgres'
pg_dump "$DB_URL" --format=custom --no-owner --no-privileges \
  --schema=public --schema=ops --schema=storage \
  --file="imeceos-$(date +%Y%m%d).dump"
```

- Her gün bir kez çalıştırın (cron, GitHub Actions ya da NAS görevi).
- En az **30 günlük** yedek, ayda bir yedeği de **1 yıl** saklayın.
- Yedeği veritabanının bulunduğu yerden **başka bir yerde** tutun (ör. ayrı bir bulut hesabı).
- Yedek dosyası kişisel veri içerir: şifreli diskte tutun, erişimi kısıtlayın (KVKK).

## 2. Dosyaların yedeği

Storage'daki dosyalar (`attachments` kovası vb.) `pg_dump`'a girmez. Haftada bir:

```bash
npx supabase storage cp -r ss:///attachments ./yedek-dosyalar --experimental
```

## 3. Geri yükleme provası (ayda bir)

Yedek, geri yüklenebildiği sürece yedektir. Ayda bir **boş bir deneme projesine** geri yükleyin:

```bash
pg_restore --dbname="$DENEME_DB_URL" --no-owner --no-privileges --clean --if-exists imeceos-YYYYMMDD.dump
```

Sonra şunlara bakın:

1. `select version from ops.schema_versions order by 1 desc limit 1;` — son migration doğru mu?
2. Bir kullanıcıyla giriş yapın, son günün bir talebini ve bir faturasını açın.
3. Sonucu ve süreyi bu belgenin altına tarihle yazın.

## 4. Güncelleme öncesi

Yeni migration uygulamadan **önce** elle bir yedek alın. Migration'lar geri alınamayacak şekilde yazılır; sorun çıkarsa geri dönüş yolu bu yedektir.

## 5. Hangi migration'lar uygulandı?

`ops.schema_versions` tablosu her veritabanında hangi dosyaların çalıştığını tutar (0058'den itibaren). Yeni kurulumda `kurulum/1-veritabani.sql` hepsini yazar (`kurulum/` klasörü depoda değil, bakımcının bilgisayarında durur). Migration ekledikten sonra kurulum betiklerini yenileyin:

```bash
node kurulum/olustur.mjs
```

## Prova kaydı

| Tarih | Yedek dosyası | Süre | Sonuç |
|---|---|---|---|
| | | | |
