// Who gets through which door: the rule in front of every page (src/lib/supabase/middleware.ts), with a stand-in for the account service.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://door.supabase.co'; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon';
const { NextRequest } = (await import('next/server.js')).default ?? await import('next/server.js');
const { updateSession } = await import('../src/lib/supabase/middleware.ts');
const { ownPath } = await import('../src/lib/own-path.ts');

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url'), ID = '11111111-1111-4111-8111-111111111111';
let who = null, down = '';
globalThis.fetch = async (url) => {
  const json = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: { 'content-type': 'application/json' } });
  if (down && String(url).includes(down)) return json({ message: 'upstream timeout' }, 503);
  if (String(url).includes('/auth/v1/user')) return who ? json({ id: ID, email: 'a@example.com', aud: 'authenticated' }) : json({ message: 'no session' }, 401);
  if (String(url).includes('/rest/v1/profiles')) return json(who);
  throw new Error(`unexpected call: ${url}`);
};
/** Where a person lands: null = the page itself opens. */
async function at(path, profile, init = {}) {
  who = profile;
  const t = Math.floor(Date.now() / 1000) + 3600, session = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ID, exp: t, role: 'authenticated' })}.x`, refresh_token: 'r', expires_at: t, expires_in: 3600, token_type: 'bearer', user: { id: ID } };
  const r = await updateSession(new NextRequest(new URL(path, 'https://site.example'), { ...init, headers: profile ? { cookie: `sb-door-auth-token=base64-${b64(session)}` } : {} }));
  if (r.status === 403) return 'refused';
  const to = r.headers.get('location');
  return to ? to.replace('https://site.example', '') : null;
}
const FIRM = { status: 'pending', role: 'user', read_only: false, kind: 'supplier' }, STAFF = { status: 'active', role: 'user', read_only: false, kind: 'staff' };
const COMPANY = ['/app', '/app/rfq', '/app/vendors', '/admin', '/admin/settings', '/phone', '/q/K-1', '/api/search', '/api/file/1', '/api/report', '/api/print/po/1', '/api/cron/rfq', '/api/inbound/mail-status', '/pending-approval', '/account-closed', '/supplierx', '/'];

test('a person of a firm reaches the pages of the firm and no address of the company, whatever the method', async () => {
  for (const p of ['/supplier', '/supplier/rfqs', `/supplier/rfq/${ID}`, '/supplier/firm', '/auth/callback', '/auth/signout', '/privacy', '/api/lang', '/api/i18n', '/manifest.webmanifest']) assert.equal(await at(p, FIRM), null, p);
  for (const p of COMPANY) { assert.equal(await at(p, FIRM), '/supplier', p); assert.equal(await at(p, FIRM, { method: 'POST' }), '/supplier', `POST ${p}`); }
  // Even if somebody set the account to active or made it an admin, it stays at its door.
  for (const more of [{ status: 'active' }, { status: 'active', role: 'admin' }]) assert.equal(await at('/app/rfq', { ...FIRM, ...more }), '/supplier');
});

test('without a session: the front pages of the firm open, everything of the company asks for the sign-in', async () => {
  for (const p of ['/supplier', '/supplier/i/abc', '/privacy']) assert.equal(await at(p, null), null, p);
  assert.equal(await at('/app/rfq', null), `/?next=${encodeURIComponent('/app/rfq')}`);
  assert.equal(await at('/api/search?q=a', null), '/');
});

test('an address nobody has approved may only ask whether it belongs to a firm', async () => {
  const p = { ...STAFF, status: 'pending', kind: 'staff' };
  assert.equal(await at('/supplier', p), null); assert.equal(await at('/app', p), '/pending-approval'); assert.equal(await at('/api/search', p), '/pending-approval');
  assert.equal(await at('/app', { ...p, status: 'suspended' }), '/account-closed'); assert.equal(await at('/supplier', { ...p, status: 'suspended' }), '/account-closed');
});

test('the company: its pages open, the admin pages only for an admin, a visitor changes nothing', async () => {
  assert.equal(await at('/app/rfq', STAFF), null); assert.equal(await at('/admin', STAFF), '/app'); assert.equal(await at('/admin', { ...STAFF, role: 'admin' }), null);
  assert.equal(await at('/app/rfq', { ...STAFF, read_only: true }, { method: 'POST' }), 'refused'); assert.equal(await at('/supplier', { ...STAFF, read_only: true }, { method: 'POST' }), 'refused');
});

test('a return address never leaves the site', async () => {
  for (const p of ['/app', '/q/K-1?a=b', '/supplier/rfq/1#x']) assert.equal(ownPath(p), p);
  for (const p of ['//evil.example', '/\\evil.example', '/\t/evil.example', '/\n/evil.example', 'https://evil.example', 'javascript:alert(1)', '@evil.example', '', null, undefined, '/a\\b']) assert.equal(ownPath(p), null, String(p));
  assert.equal(await at('/?next=/app/rfq', STAFF), '/app/rfq');
  for (const p of ['/?next=//evil.example', '/?next=/%5Cevil.example', '/?next=/%09/evil.example']) assert.equal(await at(p, STAFF), '/app', p);
});

test('every call of the firm\'s pages is one the guard of the API lets through, and no table is read directly', () => {
  const sql = readFileSync(new URL('../supabase/migrations/0189_supplier_accounts.sql', import.meta.url), 'utf8'), open = new RegExp(/and at !~ '([^']+)'/.exec(sql)[1]);
  const root = new URL('../src/', import.meta.url), read = (f) => readFileSync(new URL(f, root), 'utf8'), pages = readdirSync(new URL('app/supplier/', root), { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => `app/supplier/${f}`);
  const shared = [...new Set(pages.flatMap((f) => [...read(f).matchAll(/from '@\/components\/(\w+)'/g)].map((m) => `components/${m[1]}.tsx`)))].filter((f) => f !== 'components/ui.tsx');
  const calls = new Set(), tables = [];
  for (const f of [...pages, ...shared]) { const t = read(f); for (const m of t.matchAll(/\brpc\(\s*'(\w+)'/g)) calls.add(m[1]); if (pages.includes(f)) for (const m of t.matchAll(/(\w+)\.from\('(\w+)'\)/g)) if (m[1] !== 'storage') tables.push(`${f}: ${m[2]}`); }
  assert.ok(calls.size > 20 && calls.has('rfq_talk'), 'the calls were found');
  assert.deepEqual([...calls].filter((c) => !open.test(`/rpc/${c}`)), []);
  assert.deepEqual(tables, []);
});

test('a service that does not answer is no sign-out: a short page that tries again, and nothing of the program', async () => {
  const t = Math.floor(Date.now() / 1000) + 3600, cookie = `sb-door-auth-token=base64-${b64({ access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ID, exp: t, role: 'authenticated' })}.x`, refresh_token: 'r', expires_at: t, expires_in: 3600, token_type: 'bearer', user: { id: ID } })}`;
  const open = (path) => updateSession(new NextRequest(new URL(path, 'https://site.example'), { headers: { cookie } }));
  who = STAFF;
  for (const part of ['/auth/v1/user', '/rest/v1/profiles']) {
    down = part;
    const r = await open('/app/rfq');
    assert.equal(r.status, 503, part); assert.equal(r.headers.get('location'), null); assert.match(await r.text(), /http-equiv="refresh"/);
    assert.equal((await open('/privacy')).status, 200, 'a public page opens');
  }
  down = '';
  assert.equal((await open('/app/rfq')).status, 200);
});
