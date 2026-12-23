// Logistics pages: lanes, calendar day, document rules, freight peers, gate figures, and the two write functions of 0117.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const G = await import('../src/lib/logistics-pages.ts');
const NOW = '2026-12-23';
const trip = (o) => ({ code: 'T', job: '1', lane: 'A → B', km: 100, done: 0, load: 'FTL', status: 'IN_TRANSIT', origin: 'A', destination: 'B', place: '', eta: '2026-12-25', contractEta: '2026-12-24', ros: '2026-12-28', slot: null, lastPing: null, freight: 100, oog: false, docs: null, crosses: false, cargo: '', kg: 1000, carrier: null, ...o });

test('margin: a passed arrival counts as today, unless the vehicle has arrived', () => {
  assert.equal(G.margin(trip(), NOW), 3);
  assert.equal(G.margin(trip({ eta: '2026-12-01', ros: '2026-12-20' }), NOW), -3);
  assert.equal(G.margin(trip({ eta: '2026-12-01', ros: '2026-12-20', status: 'ARRIVED' }), NOW), 19);
  assert.equal(G.margin(trip({ ros: null }), NOW), null);
});

test('lanes: open trips only, late lanes first, ferry legs are not stops', () => {
  const r = G.lanes([trip(), trip({ lane: 'C → (feribot) D → E', ros: '2026-12-01' }), trip({ lane: 'X → Y', status: 'UNLOADED' })], NOW);
  assert.deepEqual(r.map((x) => [x.lane, x.late, x.delay]), [['C → (feribot) D → E', 1, 1], ['A → B', 0, 1]]);
  assert.deepEqual(r[0].stops, ['C', 'D', 'E']);
  assert.deepEqual(G.stopsOf('Gebze → Bakü → (feribot) → Türkmenbaşı'), ['Gebze', 'Bakü', 'Türkmenbaşı']);
});

test('calendar: the agreed day wins; a passed estimate gives no day', () => {
  assert.equal(G.calendarDay(trip(), NOW), '2026-12-25');
  assert.equal(G.calendarDay(trip({ slot: '2026-12-29' }), NOW), '2026-12-29');
  assert.equal(G.calendarDay(trip({ slot: '2026-12-02' }), NOW), '2026-12-25', 'an agreed day in the past no longer counts');
  assert.equal(G.calendarDay(trip({ eta: '2026-12-01' }), NOW), null);
  assert.equal(G.calendarDay(trip({ status: 'ARRIVED' }), NOW), null);
});

test('documents: T1 only across a border, oversize papers only for oversize cargo', () => {
  assert.equal(G.missing(trip()).length, 4);
  assert.equal(G.missing(trip({ crosses: true })).length, 5);
  assert.equal(G.missing(trip({ crosses: true, oog: true, docs: ['T1 transit beyannamesi', 'Feribot bileti'] })).length, 7);
  assert.deepEqual(G.checked([trip({ code: 'home' }), trip({ code: 'list', docs: [] }), trip({ code: 'abroad', crosses: true }), trip({ code: 'done', crosses: true, status: 'UNLOADED' })]).map((t) => t.code), ['abroad', 'list']);
});

test('freight: compared only with the same lane and load type, and only with three or more trips', () => {
  const xs = G.priced([trip({ freight: 100 }), trip({ freight: 100 }), trip({ code: 'dear', freight: 160 }), trip({ code: 'part', load: 'LTL', freight: 900 }), trip({ freight: null })]);
  assert.equal(xs.length, 4);
  assert.deepEqual(xs.filter((t) => t.over).map((t) => t.code), ['dear']);
  assert.equal(xs.find((t) => t.code === 'part').peer, null);
  assert.equal(Math.round(G.overpaid(xs)), 40);
  const [row] = G.freightRows(xs.filter((t) => t.load === 'FTL'), (t) => t.lane);
  assert.deepEqual([row.n, row.freight, row.perTon, Math.round(row.index)], [3, 360, 120, 100]);
});

test('gate: worst site by minutes past the free time per vehicle', () => {
  const v = (site, wait, hour = 9) => ({ id: site + wait, number: '', site, day: NOW, hour, wait, free: 120, waiting: false });
  const vs = [v('a', 100), v('a', 130), v('b', 200, 11)];
  assert.deepEqual(G.gateSites(vs).map((s) => [s.site, s.over, s.excess, s.avg]), [['b', 1, 80, 200], ['a', 1, 10, 115]]);
  assert.deepEqual(G.waitBands(vs).map((b) => b.n), [0, 0, 0, 1, 1, 1]);
  assert.deepEqual(G.byHour(vs).map((h) => [h.hour, h.n]), [[9, 2], [10, 0], [11, 1]]);
});

const db = await freshDb();
const as = async (role, uid, f) => {
  await db.query("select set_config('test.uid', $1, false)", [uid ?? '']);
  await db.exec(`set role ${role}`);
  try { return await f(); } finally { await db.exec('reset role'); await db.query("select set_config('test.uid', '', false)"); }
};

test('0117: only holders of logistics.trips.change may change a trip, through the functions alone', async () => {
  const one = async (sql, p) => (await db.query(sql, p)).rows[0];
  const user = async (name) => {
    const { id } = await one('insert into auth.users(email) values ($1) returning id', [`${name}@example.com`]);
    await db.query(`insert into profiles(id, email, status, role) values ($1,$2,'active','user') on conflict (id) do update set status='active'`, [id, `${name}@example.com`]);
    return id;
  };
  const uid = await user('lg'), { id: member, org_id: org } = await one('select id, org_id from org_members where user_id = $1', [uid]);
  await db.exec('set session_replication_role = replica');
  await db.query("insert into lg_trip(code, project_code, corridor, corridor_name, route_km, km_done, vehicle_id, driver_id, load_type, status, origin, destination, lat, lng, place, next_point, last_ping, last_src, departed_at, eta_contract, eta_carrier, eta_system, ros, org_id) values ('T-1','P','C','A → B',10,1,'V','D','FTL','IN_TRANSIT','A','B',1,1,'x','y',now(),'TEL',now(),now(),now(),now(),current_date,$1)", [org]);
  await db.exec('set session_replication_role = origin');
  const row = () => one("select slot_day::text d, documents from lg_trip where code = 'T-1'");
  await as('anon', null, () => assert.rejects(db.query("select lg_set_slot('T-1', current_date)"), /permission denied/));
  await as('authenticated', uid, async () => {
    await assert.rejects(db.query("select lg_trip_change('T-1', 'x')"), /permission denied/);
    await assert.rejects(db.query("select lg_set_slot('NOPE', current_date)"), /Trip not found/);
    await assert.rejects(db.query("select lg_set_slot('T-1', current_date - 9)"), /The day must be/);
    await assert.rejects(db.query("select lg_set_document('T-1', 'Fake', true)"), /Unknown document/);
    await db.query("update lg_trip set slot_day = current_date where code = 'T-1'").catch(() => null);
  });
  assert.equal((await row()).d, null, 'a direct update changes nothing');
  await as('authenticated', uid, async () => {
    await db.query("select lg_set_slot('T-1', current_date + 2)");
    for (const has of [true, true]) await db.query("select lg_set_document('T-1', 'Paket listesi', $1)", [has]);
  });
  let r = await row();
  assert.ok(r.d); assert.deepEqual(r.documents, ['Paket listesi'], 'marking twice keeps one entry');
  await as('authenticated', uid, () => db.query("select lg_set_document('T-1', 'Paket listesi', false)"));
  assert.deepEqual((await row()).documents, []);
  assert.equal((await one("select count(*)::int n from lg_trip_note where trip_code = 'T-1'")).n, 4);
  await db.query("insert into member_overrides(org_id, member_id, permission, effect, reason) select $1, $2, 'logistics.trips.change', 'deny', 'test'", [org, member]);
  await as('authenticated', uid, () => assert.rejects(db.query("select lg_set_slot('T-1', null)"), /You may not change trips/));
});
