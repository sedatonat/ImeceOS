// A company that starts small (0174): seven modules, one approval, first steps; nobody decides on their own work unless nobody else could.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { freshDb } from './db.mjs';
const P = await import('../src/lib/pay-plan.ts'), R = await import('../src/lib/registers.ts');
const { only } = await import('../src/lib/only.ts');

const db = await freshDb({ small: true });
const one = async (sql, p) => (await db.query(sql, p)).rows[0];
async function user(name, role = 'user') {
  const { id } = await one('insert into auth.users(email) values ($1) returning id', [`${name}@example.com`]);
  await db.query(`insert into profiles(id, email, status, role, first_name) values ($1,$2,'active',$3,$4) on conflict (id) do update set status='active', role=$3, first_name=$4`, [id, `${name}@example.com`, role, name]);
  return id;
}
async function as(uid, sql, params) {
  await db.query(`select set_config('test.uid', $1, false)`, [uid]);
  await db.exec('set role authenticated');
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); await db.query(`select set_config('test.uid', '', false)`); }
}
const steps = async (u, kind) => (await as(u, 'select * from approval_steps($1)', [kind])).map((s) => [s.role_name, Number(s.min_amount)]);
const alone = async (u, role, perm) => (await as(u, 'select approval_alone($1, $2) ok', [role, perm]))[0].ok;
const boss = await user('boss', 'admin'), org = (await one('select id from organizations')).id;

test('it opens with seven modules, one approval, no approval of goods, and a warehouse', async () => {
  const on = (await db.query('select module from org_modules where org_id = $1 and enabled order by 1', [org])).rows.map((r) => r.module);
  const small = (await db.query('select code from modules where size = 1 and not is_core order by 1')).rows.map((r) => r.code);
  assert.deepEqual(on, small);
  assert.ok(on.includes('procurement') && on.includes('warehouse') && !on.includes('payroll') && !on.includes('financing'));
  assert.deepEqual([await steps(boss, 'mr'), await steps(boss, 'po'), await steps(boss, 'receipt')], [[['general_manager', 0]], [['general_manager', 0]], []]);
  assert.deepEqual((await as(boss, 'select code from warehouses')).map((w) => w.code), ['ANA']);
});

test('the list of first steps follows what was done, and only an administrator sees it', async () => {
  const list = async (u) => (await as(u, 'select core_first_steps() r'))[0].r;
  const was = await list(boss);
  assert.deepEqual([was.company, was.project, was.vendor, was.mr, was.po, was.people, was.one, was.modules], [false, false, false, false, false, false, true, 7]);
  await as(boss, `update organizations set name = 'Örnek Yapı' where id = $1`, [org]);
  [{ id: project }] = await as(boss, `insert into projects(job_no, name) values ('26001', 'Örnek Konut') returning id`);
  [{ id: vendor }] = await as(boss, `insert into vendors(name) values ('Örnek Beton') returning id`);
  const now = await list(boss);
  assert.deepEqual([now.company, now.project, now.vendor, now.mr], [true, true, true, false]);
  await as(boss, `update organizations set first_steps = false where id = $1`, [org]);
  assert.equal(await list(boss), null); // put away
});

let project, vendor;
const send = async (u, mr) => { // the way the page does it: the author first, then the steps of the company
  const chain = (await db.query('select approval_required_roles($1,$2) r', ['mr', mr])).rows[0].r;
  await as(u, `insert into mr_approvals(mr_id, step, role_name, decision, decided_at, approver) values ($1, 0, 'originator', 'approved', now(), $2)`, [mr, u]);
  for (const [i, r] of chain.entries()) await as(u, `insert into mr_approvals(mr_id, step, role_name, decision) values ($1, $2, $3, 'waiting')`, [mr, i + 1, r]);
  await as(u, `update mr set status = 'waiting' where id = $1`, [mr]);
  return chain;
};
const requisition = async (u, title) => {
  const [{ id }] = await as(u, `insert into mr(project_id, title, originator) values ($1,$2,$3) returning id`, [project, title, u]);
  await as(u, `insert into mr_lines(mr_id, item_no, description, qty, unit, est_unit_price) values ($1, 1, 'Hazır beton', 10, 'M3', 100)`, [id]);
  return id;
};

test('one person: nobody else could approve, so the author may', async () => {
  const id = await requisition(boss, 'Temel betonu');
  assert.deepEqual(await send(boss, id), ['general_manager']);
  assert.equal(await alone(boss, 'general_manager', null), true);
  await as(boss, `update mr_approvals set decision = 'approved', approver = $2, decided_at = now() where mr_id = $1 and step = 1`, [id, boss]);
  await as(boss, `update mr set status = 'approved' where id = $1`, [id]);
  assert.equal((await one('select status from mr where id = $1', [id])).status, 'approved');
});

test('the same for an invoice; the order stands ready for the next case', async () => {
  const [{ id: po }] = await as(boss, `insert into po(project_id, vendor_id, number, title, currency, originator) values ($1,$2,'S-1','Beton','TRY',$3) returning id`, [project, vendor, boss]);
  await as(boss, `insert into po_lines(po_id, item_no, description, qty, unit, unit_price) values ($1, 1, 'Hazır beton', 10, 'M3', 100)`, [po]);
  await db.exec('set session_replication_role = replica'); // the approval itself is tested above
  await db.query(`update po set status = 'approved' where id = $1`, [po]);
  await db.exec('set session_replication_role = origin');
  const [{ id: inv }] = await as(boss, `insert into invoices(po_id, vendor_id, project_id, invoice_no, invoice_date, net_amount, vat_amount) values ($1,$2,$3,'F-1',core_today(),100,20) returning id`, [po, vendor, project]);
  assert.equal(await alone(boss, null, 'maliyet.invoices.decide'), true);
  await as(boss, `update invoices set status = 'approved' where id = $1`, [inv]);
  assert.equal((await one('select status from invoices where id = $1', [inv])).status, 'approved');
});

test('a delivery finds its order by number, supplier or material, without Turkish letters too', async () => {
  const find = async (t) => (await as(boss, 'select number, vendor, items from wh_open_orders($1)', [t])).map((r) => [r.number, r.vendor, r.items]);
  assert.deepEqual(await find(null), [['S-1', 'Örnek Beton', 1]]);
  assert.deepEqual([(await find('hazir ornek')).length, (await find('S-1 BETON')).length, (await find('demir')).length], [1, 1, 0]);
});

test('as soon as somebody else may approve, the author no longer decides alone', async () => {
  const second = await user('second');
  assert.equal(await alone(boss, 'general_manager', null), true); // a colleague without the right changes nothing
  const set = (u, plan, type, own) => as(u, 'select approval_set($1,$2,$3) n', [plan, type, own && JSON.stringify(own)]);
  // Nobody but an administrator touches the steps or hands out roles, not even past the page.
  await assert.rejects(set(second, 'roles'), /not authorized/);
  await assert.rejects(as(second, `insert into user_roles(user_id, role_name) values ($1, 'general_manager')`, [second]), /row-level security/);
  await assert.rejects(as(second, `insert into approval_matrix(doc_type, step, role_name, min_amount) values ('mr', 9, 'general_manager', 0)`), /row-level security/);
  await as(second, `update approval_matrix set is_active = false`);
  assert.deepEqual(await steps(boss, 'mr'), [['general_manager', 0]]);
  await as(boss, `insert into user_roles(user_id, role_name) values ($1, 'general_manager')`, [second]);
  assert.equal(await alone(boss, 'general_manager', null), false);
  const id = await requisition(boss, 'Çelik');
  await send(boss, id);
  await assert.rejects(as(boss, `update mr_approvals set decision = 'approved', approver = $2, decided_at = now() where mr_id = $1 and step = 1`, [id, boss]));
  waits = id;
  // The invoice rule asks for a right instead of a role.
  const [{ id: inv }] = await as(boss, `insert into invoices(vendor_id, project_id, invoice_no, invoice_date, net_amount, vat_amount) values ($1,$2,'F-2',core_today(),100,20) returning id`, [vendor, project]);
  const prof = (await one(`select id from access_profiles where org_id = $1 and code = 'standard'`, [org])).id;
  await db.query(`insert into profile_permissions(org_id, profile_id, permission) select $1, $2, k from unnest(array['maliyet.invoices.decide']) k on conflict do nothing`, [org, prof]);
  assert.equal(await alone(boss, null, 'maliyet.invoices.decide'), false);
  await assert.rejects(as(boss, `update invoices set status = 'approved' where id = $1`, [inv]), /created the invoice cannot approve/);
});
let waits;

test('new steps reach the records that wait; what was approved stays', async () => {
  const set = async (plan, type, own) => (await as(boss, 'select approval_set($1,$2,$3) n', [plan, type, own && JSON.stringify(own)]))[0].n;
  await assert.rejects(set('own', 'mr', [{ role: 'nobody' }]), /Choose a role for every step/);
  await assert.rejects(set('own', 'mr', [{ role: 'cost_control' }, { role: 'cost_control' }]), /only once/);
  await assert.rejects(set('own', 'mr', Array(9).fill({ role: 'cost_control' })), /At most eight/);
  await assert.rejects(set('else'), /Unknown choice/);
  assert.equal(await set('own', 'mr', [{ role: 'cost_control' }, { role: 'general_manager', from: 100000 }]), 1);
  const now = (await db.query(`select step, role_name, decision from mr_approvals where mr_id = $1 order by step`, [waits])).rows.map((r) => [r.role_name, r.decision]);
  assert.deepEqual(now, [['originator', 'approved'], ['cost_control', 'waiting']]); // 1,000 lira: the second step begins at 100,000
  assert.deepEqual([await steps(boss, 'mr'), await steps(boss, 'po')], [[['cost_control', 0], ['general_manager', 100000]], [['general_manager', 0]]]);
  assert.equal(await set('own', 'mr', []), 1); // no approval at all: the waiting record is approved
  assert.deepEqual([await steps(boss, 'mr'), (await one('select status from mr where id = $1', [waits])).status], [[], 'approved']);
  await set('roles');
  assert.ok((await steps(boss, 'mr')).length > 1 && (await steps(boss, 'receipt')).length > 0); // the common steps are back
  await set('one');
  assert.deepEqual([await steps(boss, 'mr'), await steps(boss, 'receipt')], [[['general_manager', 0]], []]);
});

test('an order without a payment plan gets one: advance, rest, days of credit of the supplier', () => {
  assert.deepEqual(P.firstPlan({ total: 1200 }, null, '2026-12-26'), [{ description: 'Full payment', amount: 1200, due_date: null }]);
  assert.deepEqual(P.firstPlan({ total: 1000, advance_pct: 30, delivery_date: '2027-01-10' }, '30 gün vadeli', '2026-12-26'), [
    { description: 'Advance', amount: 300, due_date: '2026-12-26' }, { description: 'Balance', amount: 700, due_date: '2027-02-09' }]);
  assert.deepEqual([P.creditDays('60 days net'), P.creditDays('peşin'), P.creditDays(null)], [60, null, null]);
  assert.deepEqual([P.isWhole({ description: 'Tam ödeme' }), P.isWhole({ description: 'Advance' })], [true, false]);
});

test('a list with one choice stands filled, a list with two does not', () => assert.deepEqual([only([{ id: 'a' }]), only([{ id: 'a' }, { id: 'b' }]), only([]), only(null)], ['a', '', '', '']));

test('what stands folded on a new site record exists and is never required', () => {
  const wrong = [];
  for (const [key, keys] of Object.entries(R.LATER)) for (const k of keys) {
    const f = R.REG_DEFS.find((r) => r.key === key)?.fields.find((x) => x.key === k);
    if (!f || f.required) wrong.push(`${key}.${k}`);
  }
  for (const [key, keys] of Object.entries(R.START)) for (const [k, v] of Object.entries(keys)) {
    const f = R.REG_DEFS.find((r) => r.key === key)?.fields.find((x) => x.key === k);
    if (!f || (f.options && !f.options.some(([o]) => o === v))) wrong.push(`${key}.${k} starts with ${v}`);
  }
  assert.deepEqual(wrong, []);
});

test('every link to a new record leads to a page', () => {
  const files = (dir) => readdirSync(dir).flatMap((n) => { const p = `${dir}/${n}`; return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(p) ? [p] : []; });
  const links = new Set(files('src').flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/['"`](\/app\/[a-z0-9/-]+\/new)(?=['"`?])/g)].map((m) => m[1])));
  assert.ok(links.size > 5);
  const lost = [...links].filter((l) => {
    const dir = `src/app${l}`, up = dir.replace(/\/new$/, '');
    return !existsSync(`${dir}/page.tsx`) && !['[id]', '[key]'].some((d) => existsSync(`${up}/${d}/page.tsx`) && readFileSync(`${up}/${d}/page.tsx`, 'utf8').includes("'new'"));
  });
  assert.deepEqual(lost, []);
});
