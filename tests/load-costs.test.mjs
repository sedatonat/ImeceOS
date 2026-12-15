// loadCosts (all projects in one read) must give exactly what loadCost gives project by project.
import test from 'node:test';
import assert from 'node:assert/strict';
import './load.mjs';

const { loadCost, loadCosts } = await import('../src/lib/finance.ts');

// A small stand-in for the Supabase client: filters (also on joined rows), order and pages, at most 1,000 rows per request.
const at = (r, path) => path.split('.').reduce((v, k) => v?.[k], r);
function client(tables) {
  const c = { requests: 0, from(name) {
    let rows = [...tables[name]]; const orders = []; let range = [0, 999];
    const q = {
      select: () => q,
      eq: (k, v) => { rows = rows.filter((r) => at(r, k) === v); return q; },
      in: (k, v) => { rows = rows.filter((r) => v.includes(at(r, k))); return q; },
      order: (k, o) => { assert.ok(!rows.length || k in rows[0], `${name} has no column ${k}`); orders.push([k, o?.ascending === false ? -1 : 1]); return q; },
      range: (a, b) => { range = [a, Math.min(b, a + 999)]; return q; },
      then: (ok, no) => {
        c.requests++;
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
const P = ['p1', 'p2', 'p3'], W = ['01', '01.02', '02', '03.01', null], T = ['MAT', 'SUB', null], CUR = ['TRY', 'USD'];
const many = (n, f) => Array.from({ length: n }, (_, i) => f(String(i).padStart(5, '0')));
const pos = many(40, (i) => ({ id: `o${i}`, project_id: pick(P), status: pick(['approved', 'closed', 'waiting', 'draft']), currency: pick(CUR), po_type: pick(['PO', 'SC']), number: i, title: i }));
const lines = many(2300, (i) => { const po = pick(pos); return { id: `l${i}`, po_id: po.id, po, wps_code: pick(W), cost_type: pick(T), qty: rnd(9) + 1, unit_price: rnd(900), deleted: rnd(9) === 0 }; });
const hakedis = many(30, (i) => ({ id: `h${i}`, po_id: pick(pos).id, period_no: Number(i), period_end: `2026-0${rnd(9) + 1}-28`, status: pick(['approved', 'paid', 'waiting']) }));
const tables = {
  exchange_rates: [{ currency: 'USD', rate_try: 40, rate_date: '2026-01-01' }],
  wps_nodes: W.filter(Boolean).map((code) => ({ code, name: `N${code}` })),
  budget_lines: many(60, (id) => ({ id, project_id: pick(P), wps_code: pick(W), cost_type: pick(T), original_amount: rnd(99999), approved_changes: rnd(999), currency: pick(CUR) })),
  fin_budget_change_lines: many(30, (id) => ({ id, wps_code: pick(W), cost_type: pick(T), amount: rnd(999), fin_budget_changes: { status: pick(['approved', 'pending', 'draft']), project_id: pick(P) } })),
  fin_prime_co_lines: many(30, (id) => ({ id, wps_code: pick(W), cost_type: pick(T), cost_amount: rnd(999), revenue_amount: 1, fin_prime_cos: { status: pick(['approved', 'pending']), project_id: pick(P) } })),
  po_lines_r: lines,
  fin_commitment_co_lines: many(30, (id) => { const po = pick(pos); return { id, wps_code: pick(W), cost_type: pick(T), amount: rnd(999), fin_commitment_cos: { status: pick(['approved', 'pending']), project_id: po.project_id, po_id: po.id, po } }; }),
  fin_direct_costs: many(50, (id) => ({ id, project_id: pick(P), wps_code: pick(W), cost_type: pick(T), amount: rnd(999), currency: pick(CUR), status: pick(['approved', 'draft']), cost_date: '2026-03-04' })),
  invoice_lines: many(1500, (id) => { const l = pick(lines); return { id, qty: rnd(5), unit_price: rnd(500), wps_code: pick(W), po_line_id: rnd(5) ? l.id : null, invoices: { status: pick(['approved', 'paid', 'draft']), currency: pick(CUR), project_id: l.po.project_id, invoice_date: `2026-0${rnd(9) + 1}-11` } }; }),
  fin_forecast: P.flatMap((project_id) => ['01', '02'].map((wps_code) => ({ project_id, wps_code, method: 'auto', pct_complete: rnd(100), curve: 'linear', spread: null }))),
  cost_forecasts: many(20, (id) => ({ id, project_id: pick(P), wps_code: pick(['01', '03.01', '09']), etc_amount: rnd(999), created_at: `2026-01-${id.slice(3)}` })),
  hakedis,
  v_hakedis_lines: many(300, (id) => { const h = pick(hakedis); const l = lines.find((x) => x.po_id === h.po_id); return { id, hakedis_id: h.id, po_id: h.po_id, po_line_id: l.id, cum_qty: rnd(9) + 2, prev_qty: 1, unit_price: rnd(99), wps_code: pick(W) }; }),
};
const plain = ({ leaf, fc, codes, monthly, poLines, cur }) => ({ leaf, fc: [...fc.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)), codes, monthly, lines: poLines.map((l) => l.id), cur });

test('all projects at once = one by one, with far fewer requests', async () => {
  const single = client(tables), batch = client(tables);
  const all = await loadCosts(batch, [...P, 'empty']);
  for (const pid of [...P, 'empty']) assert.deepEqual(plain(all.get(pid)), plain(await loadCost(single, pid)), pid);
  assert.ok(Object.keys(all.get('p1').leaf).length > 3 && Object.keys(all.get('p1').monthly).length > 3);
  assert.ok(batch.requests < single.requests);
  assert.equal((await loadCosts(batch, [])).size, 0);
});
