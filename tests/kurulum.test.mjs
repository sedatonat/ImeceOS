// Install scripts must match the migrations (run `node kurulum/olustur.mjs` after adding one).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { freshDb } from './db.mjs';

// kurulum/ is kept only on the maintainer's machine (.git/info/exclude), so CI skips these two checks.
const gen = new URL('../kurulum/olustur.mjs', import.meta.url);
const local = existsSync(gen);
const read = (f) => readFileSync(new URL(`../kurulum/${f}`, import.meta.url), 'utf8');

test('1-veritabani.sql contains every migration', { skip: !local && 'kurulum/ yok' }, async () => {
  const { build } = await import(gen);
  assert.equal(read('1-veritabani.sql'), build('0000'), 'node kurulum/olustur.mjs çalıştırılmalı');
});

test('4-guncelleme-kalamis.sql contains every migration from 0042', { skip: !local && 'kurulum/ yok' }, async () => {
  const { build } = await import(gen);
  assert.equal(read('4-guncelleme-kalamis.sql'), build('0042'), 'node kurulum/olustur.mjs çalıştırılmalı');
});

test('the database records which migrations it has, and app users cannot see the list', async () => {
  const db = await freshDb();
  const { rows } = await db.query(`select count(*)::int n from ops.schema_versions`);
  const files = readdirSync(new URL('../supabase/migrations/', import.meta.url)).filter((f) => f.endsWith('.sql')).length;
  assert.equal(rows[0].n, files, 'her yeni migration sonunda ops.schema_versions satırını yazmalı');
  const { rows: g } = await db.query(`select has_schema_privilege('authenticated','ops','usage') u`);
  assert.equal(g[0].u, false);
});
