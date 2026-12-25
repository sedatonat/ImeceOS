// Work that runs by itself without a key (0170): notices to others, the morning line of quality records, the queue of the test provider, requisitions from the minimum stock, rates of the central bank.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshDb } from './db.mjs';

const { dbMessage } = await import('../src/lib/db-message.ts'), { putNotices } = await import('../src/lib/put-notices.ts'), { TR } = await import('../src/locales/tr/index.ts');
const db = await freshDb();
const one = async (sql, p) => (await db.query(sql, p)).rows[0];
async function user(name, role = 'user') {
  const { id } = await one('insert into auth.users(email) values ($1) returning id', [`${name}@example.com`]);
  await db.query(`insert into profiles(id, email, status, role) values ($1,$2,'active',$3) on conflict (id) do update set status='active', role=$3`, [id, `${name}@example.com`, role]);
  return id;
}
async function as(uid, sql, params, role = 'authenticated') {
  await db.query(`select set_config('test.uid', $1, false)`, [uid ?? '']);
  await db.exec(`set role ${role}`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); await db.query(`select set_config('test.uid', '', false)`); }
}
const admin = await user('admin', 'admin'), lead = await user('lead'), hand = await user('hand'), quality = await user('quality'), boss = await user('boss'), alone = await user('alone');
const org = (await one('select org_id from org_members where user_id=$1', [admin])).org_id;
const site = (await one(`insert into projects(job_no, name, org_id, country) values ('S1','S1',$1,'TR') returning id`, [org])).id;
const team = async (code, department, scope, who, project = null) => {
  await db.query(`insert into teams(code, name, scope, project_id, department, org_id) values ($1,$1,$2,$3,$4,$5)`, [code, scope, project, department, org]);
  for (const [u, r] of who) await db.query('insert into team_members(team_code, user_id, role, org_id) values ($1,$2,$3,$4)', [code, u, r, org]);
};
await team('MASONS', 'Saha', 'project', [[lead, 'lead'], [hand, 'member']], site); await team('Q', 'QC', 'project', [[quality, 'lead']], site); await team('PM', 'Proje yönetimi', 'project', [[boss, 'lead']], site);
let no = 0;
const ncr = async (due, ref, kind = 'team', severity = 'minor') => {
  const { id } = await one(`insert into ncr(number, title, project_id, org_id, status, severity, due_date, created_by) values ($1,$1,$2,$3,'open',$4,core_today() + $5::int,$6) returning id`, [`N${++no}`, site, org, severity, due, admin]);
  await db.query(`insert into ncr_assignees(ncr_id, kind, ref, org_id) values ($1,$2,$3,$4)`, [id, kind, ref, org]);
  return id;
};
const lines = async (uid) => (await db.query(`select title, body, critical, event, link from notifications where user_id=$1 and dedupe_key like 'nc:day:%' order by created_at`, [uid])).rows;

test('a notice reaches the other person, once, and only people of the organisation', async () => {
  const id = await ncr(30, lead, 'user'), row = (u, x = {}) => ({ user_id: u, event: 'assigned', title: 'Yours', link: `/app/site/ncr/${id}`, ncr_id: id, dedupe_key: `t:${u}`, email_wanted: true, ...x });
  const client = (uid) => ({ rpc: async (fn, a) => ({ data: fn === 'current_org' ? (await as(uid, 'select current_org() as o'))[0].o : await as(uid, 'select * from notice_send($1)', [JSON.stringify(a.p)]) }) });
  assert.deepEqual((await putNotices(client(alone), [row(hand), row(crypto.randomUUID())])).map((r) => r.user_id), [hand]);
  assert.deepEqual(await putNotices(client(alone), [row(hand)]), [], 'the same notice does not come twice');
  assert.equal((await as(hand, 'select created_by from notifications'))[0].created_by, alone);
  assert.equal((await as(alone, 'select * from notice_send($1)', [JSON.stringify([row(lead, { link: 'https://example.com' }), row(boss, { event: 'made_up' }), row(quality, { ncr_id: crypto.randomUUID() })])])).length, 0);
  await assert.rejects(as(null, `select * from notice_send('[]')`), /not authorized/);
  await db.query('delete from notifications');
});

test('one line a morning: due and late to the team, raised step by step, nothing twice', async () => {
  await ncr(2, 'MASONS'); await ncr(-1, 'MASONS'); await ncr(-3, 'MASONS'); await ncr(-2, 'MASONS', 'team', 'critical'); await ncr(-7, alone, 'user'); await ncr(-1, hand, 'user');
  await db.query('select nc_remind()');
  const [l] = await lines(lead);
  assert.equal(l.title, 'NCRs: 3 late, 1 due within 2 days'); assert.equal(l.critical, true); assert.match(l.body, /^N\d+ · N\d+ · \d\d\.\d\d\.\d{4} \| .* \+1$/); assert.equal(l.event, 'overdue');
  assert.equal((await lines(quality))[0].title, 'NCRs: 3 raised to you', 'three days late, a critical one after two');
  assert.equal((await lines(boss))[0].title, 'NCRs: 1 raised to you');
  assert.equal((await lines(hand))[0].title, 'NCRs: 1 late', 'the team works "lead first"');
  assert.equal((await one('select nc_remind() as n')).n, 0);
  await assert.rejects(as(admin, 'select nc_remind()'), /permission denied/);
});

test('the whole team hears of a record its lead did not open within a day', async () => {
  const id = await ncr(20, 'MASONS');
  await db.query(`insert into notifications(org_id, user_id, event, title, ncr_id, created_at) values ($1,$2,'assigned','x',$3, now() - interval '25 hours')`, [org, lead, id]);
  await db.query('select nc_remind()');
  const got = (await db.query(`select user_id, title from notifications where dedupe_key like 'fallback:%'`)).rows;
  assert.deepEqual(got.map((r) => r.user_id), [hand]); assert.match(got[0].title, /assigned to your team/);
});

test('the test provider answers in the database; a real one is left alone', async () => {
  const doc = async (vkn, kind = 'efatura') => {
    const d = await one(`insert into edoc_documents(org_id, kind, receiver_vkn, receiver_name, created_by) values ($1,$2,$3,'Buyer',$4) returning id, ettn`, [org, kind, vkn, admin]), n = `IME2026${String(++no).padStart(9, '0')}`;
    await db.query('update edoc_documents set number=$2, xml=$3 where id=$1', [d.id, n, `<Invoice><cbc:ProfileID>TICARIFATURA</cbc:ProfileID><cbc:ID>${n}</cbc:ID><cbc:UUID>${d.ettn}</cbc:UUID></Invoice>`]);
    await as(admin, `select edoc_request($1, 'send')`, [d.id]);
    return d.id;
  };
  const state = async (id) => one('select status, answer_note as note from edoc_documents where id=$1', [id]), run = () => as(admin, 'select edoc_try_queue($1) as r', [org]).then((r) => r[0].r);
  const good = await doc('1234567890'), person = await doc('12345678901');
  await assert.rejects(as(alone, 'select edoc_try_queue($1)', [org]), /not authorized/); await assert.rejects(as(admin, 'select edoc_try_queue(null)'), /not authorized/);
  await as(admin, `update edoc_documents set status='sent' where id=$1`, [good]).catch(() => 0);
  assert.equal((await state(good)).status, 'queued', 'nobody moves it by hand');
  assert.deepEqual(await run(), { done: 1, dead: 1 });
  assert.deepEqual(await state(good), { status: 'sent', note: 'Test: sent (not sent to GİB)' });
  assert.equal((await state(person)).status, 'rejected');
  await db.query('select edoc_try_queue()');
  assert.equal((await state(good)).status, 'accepted');
  await as(admin, `select edoc_request($1, 'cancel', 'wrong')`, [good]); await run();
  assert.equal((await state(good)).status, 'cancelled');
  await db.query(`insert into edoc_settings(org_id, provider, env_prefix) values ($1,'foo','EDOC_FOO')`, [org]);
  const real = await doc('1234567890'); await run(); await db.query('select edoc_try_queue()');
  assert.equal((await state(real)).status, 'queued');
});

test('minimum stock opens one requisition and does not ask twice', async () => {
  const w = (await one(`insert into warehouses(code, name, project_id, org_id) values ('W1','W1',$1,$2) returning id`, [site, org])).id;
  const rule = (d, x) => db.query(`insert into min_stock(warehouse_id, stock_code, description, min_qty, reorder_qty, lead_days, daily_usage, policy, cover_days, status, auto_mr, approved_by, org_id) values ($1,$2,$2,10,$3,5,2,$4,30,$5,$6,$7,$8)`, [w, d, x.reorder ?? null, x.policy ?? 'fixed', x.status ?? 'approved', x.auto ?? true, admin, org]);
  await rule('Bolt', { reorder: 50 }); await rule('Cover', { policy: 'cover' }); await rule('Gap', {}); await rule('Eoq', { policy: 'eoq' }); await rule('Draft', { status: 'draft' }); await rule('Hand', { auto: false });
  assert.equal((await one('select ms_order_run() as n')).n, 1);
  const { minStockPlan } = await import('../src/lib/minstock.ts'), plan = (r) => minStockPlan({ min_qty: 10, lead_days: 5, daily_usage: 2, cover_days: 30, ...r }, {}).q;
  assert.deepEqual((await db.query('select description, qty::float as qty from mr_lines order by item_no')).rows.map((r) => [r.description, r.qty]), [['Bolt', plan({ reorder_qty: 50 })], ['Cover', plan({ policy: 'cover' })], ['Eoq', plan({ policy: 'eoq' })], ['Gap', plan({})]]);
  assert.equal((await one('select ms_order_run() as n')).n, 0);
});

const TCMB = `<?xml version="1.0" encoding="UTF-8"?>
<Tarih_Date Tarih="11.12.2026" Date="12/11/2026"  Bulten_No="2026/234" >
  <Currency CrossOrder="0" Kod="USD" CurrencyCode="USD"><Unit>1</Unit><Isim>ABD DOLARI</Isim><ForexBuying>42.1234</ForexBuying><ForexSelling>42.2001</ForexSelling></Currency>
  <Currency CrossOrder="12" Kod="JPY" CurrencyCode="JPY"><Unit>100</Unit><ForexBuying>27.0501</ForexBuying><ForexSelling>27.2292</ForexSelling></Currency>
  <Currency CrossOrder="18" Kod="XDR" CurrencyCode="XDR"><Unit>1</Unit><ForexBuying></ForexBuying><ForexSelling/></Currency>
</Tarih_Date>`;
test('the bulletin of the central bank: day, unit, and a typed rate stays', async () => {
  await db.query(`insert into exchange_rates(rate_date, currency, rate_try) values ('2026-12-11','USD',40)`);
  assert.equal((await one('select fx_take($1) as n', [TCMB])).n, 1);
  assert.deepEqual((await db.query(`select currency, rate_try::float as r from exchange_rates where rate_date='2026-12-11' order by 1`)).rows, [{ currency: 'JPY', r: 0.270501 }, { currency: 'USD', r: 40 }]);
  await assert.rejects(db.query(`select fx_take('<html/>')`), /not recognised/);
  await assert.rejects(as(admin, 'select fx_take($1)', [TCMB]), /permission denied/);
});

test('a waiting account keeps its own consent, the list of jobs is for the administrator', async () => {
  const { id } = await one(`insert into auth.users(email) values ('new@example.com') returning id`), other = `insert into core_consents(user_id, kind, version) values ($1,'terms','v9')`;
  await as(id, other, [id]);
  await assert.rejects(as(id, other, [admin]), /row-level security/);
  await assert.rejects(as(alone, 'select * from core_jobs()'), /not authorized/); assert.deepEqual(await as(admin, 'select * from core_jobs()'), []);
});

test('every job has a plain name and every line reads in Turkish', () => {
  const dir = new URL('../', import.meta.url), names = readFileSync(new URL('src/lib/jobs.ts', dir), 'utf8');
  for (const m of readFileSync(new URL('supabase/migrations/0170_own_clock.sql', dir), 'utf8').matchAll(/cron\.schedule\('([a-z-]+)'/g)) assert.ok(names.includes(`'${m[1]}':`), m[1]);
  for (const m of names.matchAll(/: '([^']+)'/g)) assert.ok(TR[m[1]], m[1]);
  const had = globalThis.document;
  try {
    globalThis.document = { documentElement: { lang: 'tr' } };
    assert.equal(dbMessage('NCRs: 2 late, 1 due within 2 days, 3 raised to you'), 'NCR\'lar: 2 gecikmiş, 1 için son 2 gün, 3 üst kademe olarak size çıktı');
    assert.equal(dbMessage('The provider did not accept it: XML or number is missing.'), 'Sağlayıcı kabul etmedi: XML ya da numara yok.');
  } finally { globalThis.document = had; }
});
