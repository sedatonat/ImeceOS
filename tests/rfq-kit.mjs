// A small company with buyers, an RFQ and firms that sign in by themselves. Shared by the tests of supplier accounts and auctions.
import { freshDb } from './db.mjs';

export async function kit() {
  const db = await freshDb();
  await db.exec('alter table auth.users add column if not exists encrypted_password text; grant usage on schema storage to authenticated; grant select, insert, delete on storage.objects to authenticated');
  const raw = async (sql, p) => (await db.query(sql, p)).rows[0];
  async function as(uid, sql, params = []) {
    await db.query(`select set_config('test.uid', $1, false)`, [uid ?? '']);
    await db.exec(`set role ${uid ? 'authenticated' : 'anon'}`);
    try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); await db.query(`select set_config('test.uid', '', false)`); }
  }
  const call = async (uid, fn, ...args) => (await as(uid, `select public.${fn}(${args.map((_, i) => `$${i + 1}`).join(', ')}) as v`, args))[0].v;
  async function user(name, role = 'user') {
    const { id } = await raw('insert into auth.users(email) values ($1) returning id', [`${name}@example.com`]);
    await db.query(`insert into profiles(id, email, status, role, first_name) values ($1,$2,'active',$3,$4) on conflict (id) do update set status='active', role=$3, first_name=$4`, [id, `${name}@example.com`, role, name]);
    return id;
  }
  /** Somebody asks for a code on the supplier page and types it: the address is proven. */
  async function person(email, { claim = true } = {}) {
    const { id } = await raw(`insert into auth.users(email, raw_user_meta_data) values ($1, '{"portal":"supplier"}') returning id`, [email]);
    await db.query('update auth.users set email_confirmed_at = now() where id = $1', [id]);
    if (claim) await call(id, 'sp_claim');
    return id;
  }
  /** Changes the database behind its rules: time passes, old records exist. */
  async function quietly(...statements) {
    await db.query('set session_replication_role = replica');
    try { for (const [sql, p] of statements) await db.query(sql, p); } finally { await db.query('set session_replication_role = origin'); }
  }

  const boss = await user('boss', 'admin'), buyer = await user('buyer'), colleague = await user('colleague'), foreign = await user('foreign');
  await db.query('delete from org_members where user_id = $1', [foreign]);
  await as(boss, `select create_organization_for('B Co','foreign@example.com')`);
  const one = async (sql, p) => (await as(boss, sql, p))[0];
  const org = (await raw('select org_id from org_members where user_id = $1', [boss])).org_id;
  const project = (await one(`insert into projects(job_no, name) values ('10001', 'P1') returning id`)).id;
  const vendor = async (name, extra = {}) => (await raw(`insert into vendors(org_id, name, email, status, category_codes, sample, country) values ($1,$2,$3,$4,$5,$6,'Türkiye') returning id`,
    [org, name, extra.email ?? null, extra.status ?? 'approved', extra.cats ?? ['PIPE'], extra.sample ?? false])).id;

  let n = 0;
  async function rfq({ sealed = true, tbe = false, days = 5, lines = 2, more = {} } = {}) {
    const row = { project_id: project, title: `RFQ ${++n}`, sealed_bid: sealed, bid_close_at: new Date(Date.now() + days * 864e5).toISOString(), time_zone: 'UTC', tbe_required: tbe, category_code: 'PIPE', buyer, ...more };
    const keys = Object.keys(row), ids = [];
    const { id } = await one(`insert into rfq(${keys.join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')}) returning id`, Object.values(row));
    for (let i = 1; i <= lines; i++) ids.push((await one(`insert into rfq_lines(rfq_id, item_no, description, qty, unit, category_code) values ($1, $2, $3, $4, 'EA', 'PIPE') returning id`, [id, i, `Boru ${i}`, i * 10])).id);
    return { id, lines: ids };
  }
  const quote = (r, prices, more = {}) => JSON.stringify({ currency: 'TRY', lead_days: 30, lines: r.lines.map((id, i) => ({ id, price: prices[i] })), ...more });
  /** Invites firms to an RFQ; each accepts and, with prices, sends its quote: [user, vendor, prices, more]. */
  async function quoted(r, ...firms) {
    for (const [u, v, prices, more] of firms) {
      await call(buyer, 'rfq_invite', r.id, [v], 'list');
      await call(u, 'sp_answer', r.id, 'yes', true, null, null);
      if (prices) await call(u, 'sp_quote', r.id, quote(r, prices, more), true);
    }
    return r;
  }
  return { db, raw, as, call, user, person, quietly, boss, buyer, colleague, foreign, one, org, project, vendor, rfq, quote, quoted };
}
