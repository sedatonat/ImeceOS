// 0192: the sums of the database follow the same rules as src/lib/supply-chain.ts, and the lighter functions give what the old ones gave.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';
const S = await import('../src/lib/supply-chain.ts');
const db = await freshDb();
const one = async (q, a = []) => (await db.query(q, a)).rows[0];
const org = (await one('select id from organizations limit 1'))?.id ?? (await one("insert into organizations(name) values ('T') returning id")).id;
const me = (await one("insert into auth.users(email) values ('so@example.com') returning id")).id;
await db.query("insert into profiles(id, email, status, role) values ($1,'so@example.com','active','admin') on conflict (id) do update set status = 'active', role = 'admin'", [me]);
const P = {}, V = {};
for (const j of ['S1', 'S2']) P[j] = (await one('insert into projects(org_id, job_no, name) values ($1,$2,$2) returning id', [org, j])).id;
for (const n of ['A', 'B']) V[n] = (await one('insert into vendors(org_id, name) values ($1,$2) returning id', [org, n])).id;
await db.query("insert into exchange_rates(org_id, currency, rate_date, rate_try, source) select $1, 'USD', current_date - 1, 40, 'x' where not exists (select 1 from exchange_rates where currency = 'USD')", [org]).catch(() => {});
let no = 0;
/** A request of lines [days until needed, quantity]; with a vendor it is on order since `age` days. */
async function ask(job, status, lines, vendor, poStatus, age = 0) {
  const mr = (await one('insert into mr(org_id, project_id, job_no, title, status, originator) values ($1,$2,$3,$4,$5,$6) returning id', [org, P[job], job, 'Need', status, me])).id;
  const po = vendor ? (await one("insert into po(org_id, project_id, vendor_id, title, status, created_by, created_at) values ($1,$2,$3,'Order',$4,$6, now() - make_interval(days => $5)) returning id", [org, P[job], V[vendor], poStatus, age, me])).id : null;
  for (const [due, qty] of lines) {
    const ros = due === null ? null : S.addDays(today, due), n = ++no;
    const l = (await one("insert into mr_lines(org_id, mr_id, item_no, description, qty, unit, ros_date, est_unit_price, currency) values ($1,$2,$3,$4,$5,'EA',$6,12.5,'USD') returning id", [org, mr, n, `Item ${n}`, qty, ros])).id;
    if (po) await db.query("insert into po_lines(org_id, po_id, mr_line_id, item_no, description, qty, unit, unit_price, ros_date) values ($1,$2,$3,$4,$5,$6,'EA',10,$7)", [org, po, l, n, `Item ${n}`, qty, ros]);
  }
  return po;
}
const today = (await one('select public.core_today()::text d')).d;
await ask('S1', 'waiting', [[5, 2], [200, 3], [null, 1], [-4, 7]]);
await ask('S1', 'approved', [[40, 1], [56, 1], [57, 1], [-1, 2]]);
const late = await ask('S2', 'approved', [[3, 4], [90, 4], [-30, 4]], 'A', 'approved', 20);
await ask('S2', 'approved', [[38, 1], [37, 1], [0, 1]], 'B', 'waiting');
await ask('S2', 'approved', [[6, 1], [5, 1]], 'A', 'approved', 400);

test('the estimate of the database is the estimate of the program, line by line', async () => {
  const raw = (await one('select public.supply_lines_of() v')).v, ts = S.supplyLines(raw, today);
  assert.equal(ts.length, 16);
  const rows = new Map((await db.query("select line ->> 'id' id, station, late, risk, slack, urgency from public.supply_rows()")).rows.map((r) => [r.id, r]));
  for (const l of ts) { const r = rows.get(l.id); assert.deepEqual([r.station, r.late, r.risk, r.slack, r.urgency], [l.station, l.late, l.risk, l.slack, S.urgency(l)], `${l.description} ${l.station} ${l.due}`); }
  const old = (await one('select public.supply_lines() v')).v, by = (x) => [...x.lines].sort((a, b) => a.id.localeCompare(b.id));
  assert.deepEqual(by(raw), by(old)); assert.deepEqual([raw.lead, raw.to_po], [old.lead, old.to_po]);
});

test('the sums per cell and vendor, the worst and the most urgent lines are those of the full list', async () => {
  const ts = S.supplyLines((await one('select public.supply_lines_of() v')).v, today), o = (await one('select public.supply_overview(2) v')).v;
  assert.equal(o.cells.reduce((n, c) => n + c.n, 0), ts.length);
  for (const c of o.cells) {
    const xs = ts.filter((l) => l.job === c.job && l.station === c.station);
    assert.deepEqual([c.n, c.late, c.risk, c.usd, c.late_usd], [xs.length, xs.filter((l) => l.late).length, xs.filter((l) => l.risk).length, S.total(xs, (l) => l.usd), S.total(xs.filter((l) => l.late), (l) => l.usd)]);
    const urgent = [...xs].sort(S.byUrgency).slice(0, 2).map(S.urgency), got = S.supplyLines({ ...o }, today).filter((l) => l.job === c.job && l.station === c.station).map(S.urgency);
    assert.deepEqual(got, urgent);
  }
  const risk = ts.filter((l) => l.risk).map((l) => l.slack).sort((a, b) => a - b).slice(0, 8);
  assert.deepEqual(S.supplyLines({ ...o, lines: o.worst }, today).map((l) => l.slack), risk);
  const a = ts.filter((l) => l.vendor_id === V.A && l.open);
  assert.deepEqual(o.vendors[V.A], { n: a.length, late: a.filter((l) => l.late).length });
  assert.deepEqual((await one('select public.supply_overview() v')).v.lines, [], 'no lines unless asked for');
});

test('only the named stages and the named project come', async () => {
  const of = async (...a) => S.supplyLines((await one('select public.supply_lines_of($1, $2) v', a)).v, today);
  assert.deepEqual([...new Set((await of(S.stagesOf('po_approval'), null)).map((l) => l.station))], ['po_approval']);
  assert.ok((await of(null, 'S1')).every((l) => l.job === 'S1'));
  assert.deepEqual(await of(['shipped'], null), []);
});

test('progress of the orders: lines still to come, the earliest need date, and the board of the expeditor', async () => {
  const p = (await one('select public.po_progress() v')).v.find((x) => x.po_id === late);
  assert.deepEqual([p.lines, p.open, p.late, p.ros, p.open_ros, p.share], [3, 3, 1, S.addDays(today, -30), S.addDays(today, -30), 0]);
  assert.deepEqual((await one('select public.po_progress($1) v', [[late]])).v.map((x) => x.po_id), [late]);
  await db.query("insert into expediting_log(org_id, po_id, body, risk, created_at) values ($1,$2,'old','high', now() - interval '3 days'), ($1,$2,'new','medium', now())", [org, late]);
  const b = (await one('select public.expediting_board() v')).v;
  assert.equal(b.length, 2, 'orders that are not approved yet are not chased');
  assert.equal(b.find((x) => x.id === late).last.body, 'new');
});

test('the two halves of the scorecard are the scorecard', async () => {
  const r = await one('select public.supply_score_buying() || public.supply_score_stock() a, public.supply_scorecard() b');
  assert.deepEqual(r.a, r.b);
});

test('visitors read none of it', async () => {
  await db.exec('set role anon');
  try { for (const f of ['supply_rows()', 'supply_lines_of()', 'supply_overview()', 'po_progress()', 'expediting_board()', 'supply_score_buying()', 'supply_score_stock()']) await assert.rejects(db.query(`select public.${f}`), /permission denied/, f); } finally { await db.exec('reset role'); }
});
