// In-memory Postgres (PGlite) with the minimum Supabase pieces the migrations expect.
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readdirSync, readFileSync } from 'node:fs';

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

// `dataDir` + `prepared` allow PREPARE TRANSACTION, the only way to hold a second, uncommitted session in PGlite.
export async function freshDb({ upTo = '9999', dataDir, prepared = 0 } = {}) {
  let db = await PGlite.create({ dataDir, extensions: { pgcrypto } });
  if (prepared) {
    await db.exec(`alter system set max_prepared_transactions = ${prepared}`);
    await db.close();
    db = await PGlite.create({ dataDir, extensions: { pgcrypto } });
  }
  await db.exec(STUB);
  const dir = new URL('../supabase/migrations/', import.meta.url);
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql') && x.slice(0, 4) <= upTo).sort()) {
    const sql = readFileSync(new URL(f, dir), 'utf8').replace(/^create extension if not exists pg_cron;.*$/gm, '');
    try { await db.exec(sql); } catch (e) { throw new Error(`${f}: ${e.message}`); }
  }
  return db;
}
