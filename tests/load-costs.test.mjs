// loadEvmCosts (the database adds up the actual cost: evm_actuals, 0107) must give the budget, actuals and forecast of loadCost.
import test from 'node:test';
import assert from 'node:assert/strict';
import './load.mjs';
import { freshDb } from './db.mjs';

const { loadCost, loadEvmCosts, leafRows, escWeights, escalationCalc } = await import('../src/lib/finance.ts');

// A small stand-in for the Supabase client: filters (also on joined rows), order and pages, at most 1,000 rows per request.
const at = (r, path) => path.split('.').reduce((v, k) => v?.[k], r);
function client(tables) {
  const c = { from(name) {
    let rows = [...tables[name]]; const orders = []; let range = [0, 999];
    const q = {
      select: () => q,
      eq: (k, v) => { rows = rows.filter((r) => at(r, k) === v); return q; },
      in: (k, v) => { rows = rows.filter((r) => v.includes(at(r, k))); return q; },
      order: (k, o) => { assert.ok(!rows.length || k in rows[0], `${name} has no column ${k}`); orders.push([k, o?.ascending === false ? -1 : 1]); return q; },
      range: (a, b) => { range = [a, Math.min(b, a + 999)]; return q; },
      then: (ok, no) => {
        rows.sort((a, b) => { for (const [k, d] of orders) { if (a[k] < b[k]) return -d; if (a[k] > b[k]) return d; } return 0; });
        return Promise.resolve({ data: rows.slice(range[0], range[1] + 1), error: null }).then(ok, no);
      },
    };
    return q;
  } };
  return c;
}

let seed = 7; const rnd = (n) => (seed = (seed * 16807) % 2147483647) % n;
const pick = (a) => a[rnd(a.length)];
const uid = (kind, i) => `00000000-0000-4000-8${String(kind).padStart(3, '0')}-${String(i).padStart(12, '0')}`;
const many = (kind, n, f) => Array.from({ length: n }, (_, i) => ({ id: uid(kind, i), ...f(i) }));
const org = uid(0, 1), P = [1, 2, 3].map((i) => uid(1, i)), EMPTY = uid(1, 9), OTHER = uid(1, 8); // OTHER has cost but is not asked for
const ALL = [...P, OTHER], W = ['01', '01.02', '02', '03.01', null], T = ['MAT', 'SUB', null], CUR = ['TRY', 'USD'];
const pos = many(2, 40, (i) => ({ project_id: pick(ALL), title: `o${i}`, created_by: org, status: pick(['approved', 'closed', 'waiting', 'draft']), currency: pick(CUR), po_type: 'PO' }));
const lines = many(3, 1300, (i) => ({ po_id: pos[rnd(38)].id, item_no: i, description: 'x', wps_code: pick(W), cost_type: pick(T), qty: rnd(9) + 1, unit_price: rnd(900), deleted: rnd(9) === 0 }));
const hakedis = pos.slice(0, 25).flatMap((po, i) => [1, 2, 3].map((n) => ({ id: uid(4, i * 10 + n), po_id: po.id, period_no: n, period_end: `2026-0${n}-28`, status: pick(['approved', 'paid', 'waiting']) })));
// Every line of the order, the deleted ones too.
const hkl = hakedis.flatMap((h) => lines.filter((l) => l.po_id === h.po_id).slice(0, 8).map((l) => ({ hakedis_id: h.id, po_line_id: l.id, cum_qty: rnd(9) + 2 }))).map((x, i) => ({ id: uid(5, i), ...x }));
const invoices = many(6, 60, (i) => ({ project_id: pick(ALL), invoice_no: `${i}`, created_by: org, invoice_date: '2026-03-11', status: pick(['approved', 'paid', 'received']), currency: pick(CUR) }));
// Some lines have no order line, some point to the order of another project.
const invLines = many(7, 1200, () => ({ invoice_id: pick(invoices).id, po_line_id: rnd(5) ? pick(lines).id : null, qty: rnd(5), unit_price: rnd(500), wps_code: pick(W) }));
const direct = many(8, 60, (i) => ({ project_id: pick(ALL), number: `${i}`, description: 'x', wps_code: pick(W.slice(0, 4)), cost_type: pick(T), amount: rnd(999), currency: pick(CUR), status: pick(['approved', 'pending']), cost_date: '2026-03-04' }));

const poOf = new Map(pos.map((x) => [x.id, x])), lineOf = new Map(lines.map((x) => [x.id, x])), invOf = new Map(invoices.map((x) => [x.id, x])), hkOf = new Map(hakedis.map((x) => [x.id, x]));
const tables = {
  exchange_rates: [{ currency: 'USD', rate_try: 40, rate_date: '2026-01-01' }],
  wps_nodes: [], cost_forecasts: [], fin_commitment_co_lines: [],
  budget_lines: many(9, 60, () => ({ project_id: pick(ALL), wps_code: pick(W.slice(0, 4)), cost_type: pick(T), original_amount: rnd(99999), approved_changes: rnd(999), currency: pick(CUR) })),
  fin_budget_change_lines: many(10, 30, () => ({ wps_code: pick(W), cost_type: pick(T), amount: rnd(999), fin_budget_changes: { status: pick(['approved', 'pending', 'draft']), project_id: pick(ALL) } })),
  fin_prime_co_lines: many(11, 30, () => ({ wps_code: pick(W), cost_type: pick(T), cost_amount: rnd(999), revenue_amount: 1, fin_prime_cos: { status: pick(['approved', 'pending']), project_id: pick(ALL) } })),
  fin_forecast: ALL.flatMap((project_id) => ['01', '02'].map((wps_code) => ({ project_id, wps_code, method: 'auto', pct_complete: rnd(100), curve: 'linear', spread: null }))),
  po_lines_r: lines.map((l) => ({ ...l, po: poOf.get(l.po_id) })), fin_direct_costs: direct, hakedis,
  invoice_lines: invLines.map((l) => ({ ...l, invoices: invOf.get(l.invoice_id) })),
  v_hakedis_lines: hkl.map((x) => { const h = hkOf.get(x.hakedis_id), l = lineOf.get(x.po_line_id); return { ...x, po_id: h.po_id, period_no: h.period_no, prev_qty: 0, unit_price: l.unit_price, wps_code: l.wps_code }; }),
};

const db = await freshDb();
await db.exec('set session_replication_role = replica'); // plain rows: no triggers, no foreign keys
for (const [t, rows] of Object.entries({ po: pos, po_lines: lines, hakedis, hakedis_lines: hkl, invoices, invoice_lines: invLines, fin_direct_costs: direct })) {
  const cols = [...Object.keys(rows[0]), 'org_id'].join(', ');
  await db.query(`insert into ${t}(${cols}) select ${cols} from jsonb_populate_recordset(null::${t}, $1::jsonb)`, [JSON.stringify(rows.map((r) => ({ ...r, org_id: org })))]);
}
const actuals = async (ids) => (await db.query('select evm_actuals($1::uuid[]) v', [ids])).rows[0].v;

test('budget, actuals and forecast per cost code are those of loadCost', async () => {
  const c = client(tables);
  c.rpc = async (fn, a) => { assert.equal(fn, 'evm_actuals'); return { data: await actuals(a.p_projects), error: null }; };
  const all = await loadEvmCosts(c, [...P, EMPTY]);
  const plain = (d) => leafRows(d).filter((r) => r.rb || r.act).map((r) => [r.code, r.rb.toFixed(4), r.act.toFixed(4), r.fc?.pct_complete ?? null]);
  for (const pid of P) {
    const old = plain(await loadCost(client(tables), pid));
    assert.ok(old.length >= 4 && old.every((r) => Number(r[2]) > 0));
    assert.deepEqual(plain(all.get(pid)), old, pid);
  }
  assert.deepEqual(plain(all.get(EMPTY)), []);
  assert.equal((await loadEvmCosts(c, [])).size, 0);
});

test('a failed reading gives an error, not figures from half the rows', async () => {
  const c = client(tables); c.rpc = async () => ({ data: null, error: { message: 'timeout' } });
  await assert.rejects(loadEvmCosts(c, P), /timeout/);
});

test('evm_actuals follows the permissions of the caller', async () => {
  assert.ok((await actuals(P)).length);
  await db.exec('set role authenticated');
  try { assert.deepEqual(await actuals(P), []); } finally { await db.exec('reset role'); }
  await db.exec('set role anon');
  try { await assert.rejects(actuals(P), /permission denied/); } finally { await db.exec('reset role'); }
});

test('price adjustment: a list of indices stays as it is, bare names with weights become a list without a base index', () => {
  const list = [{ code: 'PPI', name: 'Producer prices', weight: 1, base: 100 }];
  assert.deepEqual(escWeights({ escalation_weights: list }), list);
  assert.deepEqual(escWeights({ escalation_weights: { fuel: 0.2 } }), [{ code: 'fuel', name: 'fuel', weight: 0.2, base: 0 }]);
  assert.deepEqual([escWeights(null), escWeights({}), escWeights({ escalation_weights: null })], [[], [], []]);
  assert.equal(Math.round(escalationCalc(1000, 0.9, list, { PPI: 110 }).amount), 90);
  assert.equal(escalationCalc(1000, 0.9, escWeights({ escalation_weights: { fuel: 1 } }), { fuel: 120 }).ok, false); // without a base index nothing is calculated
});
