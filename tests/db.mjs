// In-memory Postgres (PGlite) with the minimum Supabase pieces the migrations expect.
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const STUB = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create role authenticator nologin;
create schema auth; create schema storage; create schema cron; create schema extensions;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, raw_user_meta_data jsonb default '{}', raw_app_meta_data jsonb default '{}', invited_at timestamptz, email_confirmed_at timestamptz, created_at timestamptz default now(), last_sign_in_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create function auth.role() returns text language sql stable as $$ select current_user::text $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
create function storage.foldername(text) returns text[] language sql immutable as $$ select string_to_array($1, '/') $$;
create table cron.job (jobid bigserial, jobname text, schedule text, command text);
create function cron.schedule(text, text, text) returns bigint language sql as $$ select 1::bigint $$;
create function cron.unschedule(text) returns boolean language sql as $$ select true $$;
create function cron.unschedule(bigint) returns boolean language sql as $$ select true $$;
grant usage on schema public, auth to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`;

const dir = new URL('../supabase/migrations/', import.meta.url);
const files = readdirSync(dir).filter((x) => x.endsWith('.sql')).sort(), read = (f) => readFileSync(new URL(f, dir), 'utf8');
const PREFIX = 'imeceos-testdb-';
// Every test file starts from the same database, so the migrated one is kept in the temp folder and copied. The name holds everything it depends on: a changed migration or a new day builds it again.
const kept = () => join(tmpdir(), `${PREFIX}${files.reduce((h, f) => h.update(f).update(read(f)), createHash('sha256').update(STUB).update(new Date().toISOString().slice(0, 10)).update(process.version)).digest('hex').slice(0, 20)}.tar`);
async function keep(db, path) {
  try {
    const own = `${path}.${process.pid}`;
    await db.exec('alter system set log_startup_progress_interval = 0'); // a copy starts with recovery; its progress timer would keep the test process alive
    writeFileSync(own, Buffer.from(await (await db.dumpDataDir('none')).arrayBuffer()));
    renameSync(own, path);
    for (const f of readdirSync(tmpdir())) if (f.startsWith(PREFIX) && f.endsWith('.tar') && join(tmpdir(), f) !== path) unlinkSync(join(tmpdir(), f));
  } catch { /* no room or no right to write: the next file builds its own */ }
}

// A new company starts with seven modules and one approval (0174). The tests look at companies that use everything and approve by role; `small` keeps the real start.
const grown = async (db) => { await db.exec(`do $$ begin if to_regprocedure('public.core_start_size()') is not null then
  create or replace function public.core_start_size() returns int language sql immutable as 'select 3';
  set local session_replication_role = replica;
  update org_modules set enabled = true; delete from approval_matrix where org_id is not null; end if; end $$`); return db; };

// `dataDir` + `prepared` allow PREPARE TRANSACTION, the only way to hold a second, uncommitted session in PGlite.
export async function freshDb({ small = false, ...how } = {}) {
  const db = await migrated(how);
  return small ? db : grown(db);
}
async function migrated({ upTo = '9999', dataDir, prepared = 0 } = {}) {
  const path = upTo === '9999' && !dataDir && !prepared ? kept() : null;
  if (path) try { return await PGlite.create({ loadDataDir: new Blob([readFileSync(path)]), extensions: { pgcrypto } }); } catch { /* not there yet */ }
  let db = await PGlite.create({ dataDir, extensions: { pgcrypto } });
  if (prepared) {
    await db.exec(`alter system set max_prepared_transactions = ${prepared}`);
    await db.close();
    db = await PGlite.create({ dataDir, extensions: { pgcrypto } });
  }
  await db.exec(STUB);
  for (const f of files.filter((x) => x.slice(0, 4) <= upTo)) {
    const sql = read(f).replace(/^create extension if not exists pg_cron;.*$/gm, '');
    try { await db.exec(sql); } catch (e) { throw new Error(`${f}: ${e.message}`); }
  }
  if (path) await keep(db, path);
  return db;
}
