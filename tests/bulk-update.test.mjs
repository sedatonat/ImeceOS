// Bulk update (0135): only listed columns, own rights, conflicts left alone, undo; and the spreadsheet reader.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { freshDb } from './db.mjs';

const { TARGETS, compare, controlOf, sheetRows } = await import('../src/lib/bulk.ts');
const { xlsx } = await import('../src/lib/xlsx.ts');
const { readXlsx } = await import('../src/lib/xlsx-read.ts');

const db = await freshDb();
const one = async (sql, p) => (await db.query(sql, p)).rows[0];
async function user(name, role = 'user') {
  const { id } = await one('insert into auth.users(email) values ($1) returning id', [`${name}@example.com`]);
  await db.query(`insert into profiles(id, email, status, role) values ($1,$2,'active',$3) on conflict (id) do update set status='active', role=$3`, [id, `${name}@example.com`, role]);
  return id;
}
async function as(uid, sql, params) {
  await db.query(`select set_config('test.uid', $1, false)`, [uid]);
  await db.exec('set role authenticated');
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); await db.query(`select set_config('test.uid', '', false)`); }
}
const admin = await user('admin', 'admin'), clerk = await user('clerk');
await db.query(`insert into profile_permissions(org_id,profile_id,permission) select p.org_id,p.id,k from access_profiles p cross join unnest(array['procurement.vendors.change','core.bulk_update.run']) k where p.is_system and p.code='org_admin' on conflict do nothing`);
const v = [];
for (const n of ['Alfa', 'Beta', 'Gama']) v.push((await one(`insert into vendors(name, city, phone) values ($1, 'Ankara', '1') returning id`, [n])).id);
const draft = (who, rows, target = 'vendors') => as(who, 'select bulk_draft($1,$2,$3) id', [target, 'x.xlsx', JSON.stringify(rows)]).then((r) => r[0].id);
const step = (who, id, undo = false, conf = false, lim = 200) => as(who, 'select bulk_step($1,$2,$3,$4) n', [id, undo, conf, lim]).then((r) => r[0].n);
const city = async (id) => (await one('select city from vendors where id=$1', [id])).city;
const states = async (id) => (await db.query('select state from bulk_update_rows where update_id=$1 order by n', [id])).rows.map((r) => r.state);

test('the list of columns in the code is the list in the database', async () => {
  for (const [k, t] of Object.entries(TARGETS)) {
    const d = (await one('select bulk_target($1) t', [k])).t;
    assert.deepEqual([t.table, t.key, t.perm, t.cols.filter((c) => !c.fixed).map((c) => c.field ?? c.key)], [d.table, d.key, d.perm, d.cols]);
    const real = (await db.query(`select column_name c from information_schema.columns where table_schema='public' and table_name=$1`, [d.table])).rows.map((r) => r.c);
    for (const c of d.cols) assert.ok(real.includes(c), `${k}.${c}`);
    assert.ok(await one('select 1 from permissions where key=$1', [d.perm]), d.perm);
  }
});

test('without the permission nothing can be drafted or seen; other columns are refused', async () => {
  await assert.rejects(draft(clerk, [{ id: v[0], label: 'A', after: { city: 'X' } }]), /not authorized/);
  await assert.rejects(draft(admin, [{ id: v[0], label: 'A', after: { bank_iban: 'X' } }]), /not authorized/);
  assert.equal(await draft(admin, [{ id: v[0], label: 'A', after: { city: 'Ankara' } }]), null);
  await assert.rejects(draft(admin, [{ id: '00000000-0000-4000-8000-00000000000f', label: 'Yok', after: { city: 'X' } }]), /Record not found: Yok/);
});

test('apply in steps, skip what changed meanwhile, undo without touching later changes', async () => {
  const id = await draft(admin, v.map((x, i) => ({ id: x, label: `V${i}`, after: { city: 'İzmir', phone: null } })));
  assert.equal(await city(v[0]), 'Ankara');
  assert.equal((await as(clerk, 'select * from bulk_updates')).length, 0);
  await assert.rejects(as(admin, `update bulk_update_rows set after='{}' where update_id=$1`, [id]), /permission denied/);
  await db.query(`update vendors set city='Bursa' where id=$1`, [v[2]]);
  assert.equal(await step(admin, id, false, false, 2), 1);
  assert.equal(await step(admin, id, false, false, 2), 0);
  assert.deepEqual(await states(id), ['done', 'done', 'skipped']);
  assert.deepEqual([await city(v[0]), await city(v[2])], ['İzmir', 'Bursa']);
  await assert.rejects(step(admin, id), /already finished/);
  await db.query(`update vendors set city='Adana' where id=$1`, [v[1]]);
  assert.equal(await step(admin, id, true), 0);
  assert.deepEqual(await states(id), ['undone', 'kept', 'skipped']);
  assert.deepEqual([await city(v[0]), await city(v[1])], ['Ankara', 'Adana']);
  assert.equal((await one('select phone from vendors where id=$1', [v[0]])).phone, '1');
  assert.equal((await one(`select count(*)::int n from audit_log where action in ('bulk_update','bulk_undo')`)).n, 2);
});

test('conflicts are applied only when asked; a refused record does not stop the others', async () => {
  const rows = [{ id: v[0], label: 'A', after: { city: 'Van' }, conflict: true }, { id: v[1], label: 'B', after: { city: 'Van' } }];
  const a = await draft(admin, rows); await step(admin, a);
  assert.deepEqual(await states(a), ['skipped', 'done']);
  await db.exec(`create function t_no() returns trigger language plpgsql as $$ begin if new.name='Alfa' then raise exception 'locked'; end if; return new; end $$; create trigger t_no before update on vendors for each row execute function t_no()`);
  const b = await draft(admin, [{ id: v[0], label: 'A', after: { city: 'Muş' }, conflict: true }, { id: v[1], label: 'B', after: { city: 'Muş' } }]); await step(admin, b, false, true);
  assert.deepEqual(await states(b), ['failed', 'done']);
  await db.exec('drop trigger t_no on vendors');
});

test('every list can be drafted, applied and undone by someone with the right, also where a price column is closed', async () => {
  await db.query(`insert into profile_permissions(org_id,profile_id,permission) select p.org_id,p.id,'procurement.po.change' from access_profiles p where p.is_system and p.code='org_admin' on conflict do nothing`);
  const po = (await one(`insert into po(project_id, created_by, number, title, status) values ($1, $2, 'PO-1', 'Örnek', 'approved') returning id`, [(await one(`insert into projects(job_no, name) values ('T-1', 'Örnek') returning id`)).id, admin])).id;
  const line = (await one(`insert into po_lines(po_id, item_no, description, qty, unit, unit_price) values ($1, 1, 'Boru', 2, 'AD', 5) returning id`, [po])).id;
  const eta = async () => (await one('select confirmed_eta::text d from po_lines where id=$1', [line])).d;
  const id = await draft(admin, [{ id: line, label: 'PO', after: { confirmed_eta: '2027-01-04' } }], 'order_dates'); await step(admin, id);
  assert.deepEqual([await states(id), await eta()], [['done'], '2027-01-04']);
  await step(admin, id, true); assert.equal(await eta(), null);
  const sel = TARGETS.order_dates.select.split(', po!')[0];
  await as(admin, `select ${sel} from po_lines`);
});

test('spreadsheet: what is written is read back; edits, clearing, bad values and conflicts are found', () => {
  const t = TARGETS.equipment, rec = { id: 'a1', code: 'M-1', name: 'Crane', make: null, year: 2020, rate_hour: 12.5, location: 'Yard' };
  const grid = readXlsx(xlsx(sheetRows(t, [rec, { ...rec, id: 'a2', code: 'M-2' }])));
  const at = (k) => t.cols.findIndex((c) => c.key === k);
  assert.equal(grid[1][at('rate_hour')], 12.5);
  assert.deepEqual(compare(t, grid, [rec, { ...rec, id: 'a2' }]).rows, []);
  grid[1][at('rate_hour')] = '13,75'; grid[1][at('location')] = '-'; grid[2][at('year')] = 'abc'; grid[2][at('make')] = 'Acme';
  let r = compare(t, grid, [rec, { ...rec, id: 'a2' }]);
  assert.deepEqual(r.rows[0], { id: 'a1', label: 'M-1', after: { location: null, rate_hour: 13.75 }, conflict: false });
  assert.equal(r.errors.length, 1);
  grid[2][at('year')] = 2020;
  r = compare(t, grid, [{ ...rec, location: 'Port' }, { ...rec, id: 'a2', year: 2021 }]);
  assert.deepEqual(r.rows.map((x) => [x.after, x.conflict]), [[{ location: null, rate_hour: 13.75 }, true], [{ make: 'Acme' }, false]]); // the untouched year does not overwrite the newer one
  assert.match(controlOf(t, rec), /^a1\|/);
});

test('spreadsheet: dates as Excel stores them, shared texts, compressed parts', () => {
  const t = TARGETS.order_dates, rec = { id: 'p', number: 'PO-1', item_no: 1, description: 'Pipe', current_eta: '2027-01-05', confirmed_eta: null };
  const grid = readXlsx(xlsx(sheetRows(t, [rec])));
  const i = t.cols.findIndex((c) => c.key === 'confirmed_eta');
  grid[1][i] = 46391; assert.deepEqual(compare(t, grid, [rec]).rows[0].after, { confirmed_eta: '2027-01-04' });
  grid[1][i] = '4.1.2027'; assert.deepEqual(compare(t, grid, [rec]).rows[0].after, { confirmed_eta: '2027-01-04' });
  grid[1][i] = '31.02.2027'; assert.equal(compare(t, grid, [rec]).errors.length, 1);
  const files = { 'xl/sharedStrings.xml': '<sst><si><t>A &amp; B</t></si><si><r><t>C</t></r><r><t xml:space="preserve"> D</t></r></si></sst>', 'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="3"><c r="B3"><v>5</v></c><c r="C3" s="1"/></row></sheetData></worksheet>' };
  const parts = [], dir = []; let at = 0;
  for (const [n, s] of Object.entries(files)) {
    const d = deflateRawSync(Buffer.from(s)), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(8, 8); h.writeUInt32LE(d.length, 18); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(d.length, 20); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    parts.push(h, Buffer.from(n), d); dir.push(c, Buffer.from(n)); at += 30 + n.length + d.length;
  }
  const e = Buffer.alloc(22), dd = Buffer.concat(dir); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(2, 10); e.writeUInt32LE(dd.length, 12); e.writeUInt32LE(at, 16);
  assert.deepEqual(readXlsx(Buffer.concat([...parts, dd, e])), [['A & B', '', 'C D'], [], ['', 5, '']]);
  assert.throws(() => readXlsx(Buffer.from('not a spreadsheet')));
});
