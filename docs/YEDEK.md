# Backup and restore

All ImeceOS data lives in a single Postgres database and in Supabase Storage (attachments, photos). The code is on GitHub, so there are two things to back up: the **database** and the **files**.

## 1. Daily database backup

Paid Supabase plans take a daily backup automatically (Dashboard → Database → Backups). For organisations running their own server or on the free plan:

```bash
# Connection string: Supabase → Project Settings → Database → Connection string (session pooler, 5432)
export DB_URL='postgresql://postgres.<project>:<password>@<region>.pooler.supabase.com:5432/postgres'
pg_dump "$DB_URL" --format=custom --no-owner --no-privileges \
  --schema=public --schema=ops --schema=storage \
  --file="imeceos-$(date +%Y%m%d).dump"
```

- Run it once a day (cron, GitHub Actions or a NAS task).
- Keep at least **30 days** of backups, and one backup a month for **1 year**.
- Keep backups **somewhere other** than where the database is (e.g. a separate cloud account).
- A backup file contains personal data: keep it on an encrypted disk and restrict access (KVKK, the Turkish data protection law).

## 2. Backing up the files

Files in Storage (the `attachments` bucket etc.) are not included in `pg_dump`. Once a week:

```bash
npx supabase storage cp -r ss:///attachments ./backup-files --experimental
```

## 3. Restore drill (monthly)

A backup is only a backup if it can be restored. Once a month restore into an **empty test project**:

```bash
pg_restore --dbname="$TEST_DB_URL" --no-owner --no-privileges --clean --if-exists imeceos-YYYYMMDD.dump
```

Then check:

1. `select version from ops.schema_versions order by 1 desc limit 1;` — is the last migration correct?
2. Sign in as a user and open a requisition and an invoice from the last day.
3. Write the result and duration, with the date, at the bottom of this document.

## 4. Before an update

Take a manual backup **before** applying a new migration. Migrations are written to be irreversible; if something goes wrong, this backup is the way back.

## 5. Which migrations have been applied?

The `ops.schema_versions` table records which files have run on each database (from 0058 on). On a new installation `kurulum/1-veritabani.sql` writes them all (the `kurulum/` setup folder is not in the repository; it stays on the maintainer's computer). After adding a migration, regenerate the setup scripts:

```bash
node kurulum/olustur.mjs
```

## Drill log

| Date | Backup file | Duration | Result |
|---|---|---|---|
| | | | |
