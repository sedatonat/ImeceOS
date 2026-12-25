// 0105 asks the price and administrator checks once per query; the answers must not change.
import test from 'node:test';
import assert from 'node:assert/strict';
import './load.mjs';
import { freshDb } from './db.mjs';

const ids = { admin: '00000000-0000-4000-8000-000000000001', member: '00000000-0000-4000-8000-000000000002', outsider: '00000000-0000-4000-8000-000000000003' };
async function setup(db) {
  const q = async (sql, p) => (await db.query(sql, p)).rows;
  const org = (await q('select id from organizations order by created_at limit 1'))[0].id;
  await db.exec("set session_replication_role = replica"); // rows only, without the workflow triggers
  for (const [k, role] of [['admin', 'admin'], ['member', 'user'], ['outsider', 'user']]) {
    const id = ids[k];
    await q('insert into auth.users(id, email) values ($1,$2)', [id, `${k}@example.com`]);
    await q(`insert into profiles(id,email,status,role) values ($1,$2,'active',$3) on conflict (id) do update set status='active', role=$3`, [id, `${k}@example.com`, role]);
    await q('delete from org_members where user_id = $1', [id]);
    if (k !== 'outsider') await q("insert into org_members(org_id,user_id,status,kind) values ($1,$2,'active','member')", [org, id]);
  }
  await q("insert into vendors(id, name, org_id) values ('00000000-0000-4000-8000-0000000000a1','Vendor A',$1)", [org]);
  await q("insert into rfq(id, number, title, status, budget, org_id, created_by) values ('00000000-0000-4000-8000-0000000000b1','RFQ-T1','Test','open',5000,$1,$2)", [org, ids.admin]);
  await q("insert into rfq_vendors(rfq_id, vendor_id, quote_total, org_id) values ('00000000-0000-4000-8000-0000000000b1','00000000-0000-4000-8000-0000000000a1',1234.5,$1)", [org]);
  await db.exec("set session_replication_role = origin");
}
async function seen(db) {
  const out = {};
  for (const [k, uid] of Object.entries(ids)) {
    await db.query(`select set_config('test.uid', $1, false)`, [uid]);
    await db.exec('begin; set local role authenticated;');
    out[k] = {
      price: (await db.query('select can_see_price() p')).rows[0].p,
      rfq: (await db.query('select number, budget from rfq_r order by number')).rows,
      quotes: (await db.query('select vendor_id, quote_total from rfq_vendors_r order by vendor_id')).rows,
    };
    await db.exec('rollback');
  }
  return out;
}

test('prices and rows seen by each account are the same before and after 0105', async () => {
  const before = await freshDb({ upTo: '0104' });
  await setup(before);
  const a = await seen(before);
  const after = await freshDb();
  await setup(after);
  const b = await seen(after);
  assert.deepEqual(b, a);
  assert.equal(Number(b.admin.quotes[0].quote_total), 1234.5);
  assert.equal(Number(b.admin.rfq[0].budget), 5000);
  assert.equal(b.member.price, false);
  assert.equal(b.member.quotes[0].quote_total, null);
  assert.equal(b.outsider.quotes.length, 0);
  const { rows } = await after.query("select count(*)::int n from pg_policies where (coalesce(qual,'')||coalesce(with_check,'')) ~ 'dc_can_see_(doc|mail|review)' and (coalesce(qual,'')||coalesce(with_check,'')) !~ 'SELECT (NULLIF\\()?is_admin'");
  assert.equal(rows[0].n, 0);
});

test('the packed organisation chart opens to the same chart', async () => {
  const { packChart, unpackChart } = await import('../src/lib/orgchart-pack.ts');
  const it = (n) => ({ label: `Order ${n}`, sub: 'V', href: `/app/orders/${n}` });
  const nodes = ['f', 'g', 'p'].map((id) => ({ id, parent: null, level: 'Firma', title: id, line: '', tone: 'ok', status: '', tiles: [], lists: [{ title: 'x', items: [it(1), it(2), it(1)] }] }));
  const packed = packChart(nodes);
  assert.equal(packed.rows.length, 2);
  assert.deepEqual(unpackChart(packed), nodes);
});
