// "Today" is the day in Istanbul (0158). The servers run in UTC: until three in the morning their date is still yesterday's.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { freshDb } from './db.mjs';

const { dayIst, istDay, todayIst } = await import('../src/lib/day.ts');
const { SITE_TZ, utcToZoned, zonedToUtc } = await import('../src/lib/tz.ts');
const db = await freshDb();
const rows = async (sql) => (await db.query(sql)).rows;

test('the site and the database agree on the day, also just after midnight in Istanbul', async () => {
  const at = (iso, f) => { const now = Date.now; Date.now = () => Date.parse(iso); try { return f(); } finally { Date.now = now; } };
  assert.equal(at('2026-12-31T20:59:00Z', todayIst), '2026-12-31');
  assert.equal(at('2026-12-31T21:01:00Z', todayIst), '2027-01-01');
  assert.equal(at('2026-12-31T21:01:00Z', () => dayIst(-1)), '2026-12-31');
  assert.equal((await rows('select core_today()::text d'))[0].d, todayIst());
});

test('nothing in the database asks its own clock for the day', async () => {
  assert.deepEqual(await rows(`select p.proname as name from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and pg_get_functiondef(p.oid) ~* '\\mcurrent_date\\M'
    union all select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'v' and pg_get_viewdef(c.oid) ~* '\\mcurrent_date\\M'
    union all select d.adrelid::regclass || '.' || a.attname from pg_attrdef d join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
      join pg_class c on c.oid = d.adrelid where c.relnamespace = 'public'::regnamespace and pg_get_expr(d.adbin, d.adrelid) ~* '\\mcurrent_date\\M'`), [], 'write core_today() instead of current_date');
  assert.deepEqual(await rows(`select relname as name from pg_class where relnamespace = 'public'::regnamespace and relkind = 'v' and not coalesce(reloptions, '{}') && '{security_invoker=true,security_invoker=on}'`),
    await rows(`select 'none' as name where false`), 'a view that is written again keeps reading with the rights of the reader');
});

test('nothing in the site asks the server clock for the day', () => {
  const files = readdirSync('src', { recursive: true }).filter((f) => /\.tsx?$/.test(f));
  const found = files.filter((f) => /new Date\(\)\.(toISOString\(\)\.slice\(|getFullYear|getMonth|getDate\(|getDay)/.test(readFileSync(join('src', f), 'utf8')));
  assert.deepEqual(found, [], 'use todayIst() or dayIst(shift) from src/lib/day.ts');
});

test('a time stamp is read and typed on the clock of the site', () => {
  assert.equal(istDay('2026-12-24T22:30:00+00:00'), '2026-12-25');
  assert.equal(istDay('2026-12-24'), '2026-12-24');
  assert.equal(istDay(null), '');
  assert.equal(zonedToUtc('2026-12-25T14:30', SITE_TZ), '2026-12-25T11:30:00.000Z');
  assert.equal(utcToZoned('2026-12-25T11:30:00+00:00', SITE_TZ), '2026-12-25T14:30');
});

test('no page prints a day as it comes from the database, or cuts it out of a time stamp', () => {
  const files = readdirSync('src', { recursive: true }).filter((f) => /\.tsx?$/.test(f) && !f.includes('tracking'));
  const cut = /_at\)?\??\.slice\(0, ?1[06]\)/, raw = /(?<![=$])\{[\w.?]+\.\w+(?:_on|_date|_at|_due|_back|_hire|_expires)(?: \?\? (?:'[^']*'|tx\([^)]*\)))?\}/;
  const found = files.filter((f) => { const s = readFileSync(join('src', f), 'utf8'); return cut.test(s) || (f.endsWith('.tsx') && raw.test(s)); });
  assert.deepEqual(found, [], 'use fmtDay() or fmtDateTimeS() from src/lib/format.ts, istDay() from src/lib/day.ts');
});
