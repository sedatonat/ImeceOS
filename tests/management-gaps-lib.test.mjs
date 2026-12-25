// The figures of the management pages (0169): what changed, did the correction hold, meters, the lowest price, subscriptions. No database.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const C = await import('../src/lib/changes.ts'), E = await import('../src/lib/effects.ts'), M = await import('../src/lib/meters.ts'), F = await import('../src/lib/floor.ts'), S = await import('../src/lib/subs.ts');
const today = '2026-12-25';

const rec = (period, eac, data = []) => ({ project_id: 'p', period, revised_budget: 100, actual: 50, eac, revenue: null, data });
test('what changed: the days a meeting looks back to, and where the page starts', () => {
  assert.deepEqual(C.lookBacks(today), ['2026-12-18', '2026-12-11', '2026-11-30', '2026-10-31', '2026-09-30', '2026-08-31', '2026-07-31', '2026-06-30']);
  assert.deepEqual(C.lookBacks('2026-03-07'), ['2026-02-28', '2026-02-21', '2026-01-31', '2025-12-31', '2025-11-30', '2025-10-31', '2025-09-30'], 'a day that is a month end too stands once');
  assert.deepEqual([C.startDay(today, [rec('2026-10', 1), rec('2026-11', 1)]), C.startDay(today, []), C.startDay(today, [rec('2025-01', 1)])], ['2026-10-31', '2026-11-30', '2026-11-30'], 'the month end before the newest cost record');
});
test('what changed: the cost of the newest month end against the one that was known on that day', () => {
  const list = [rec('2026-09', 100), rec('2026-10', 110, [{ code: 'A', rb: 0, act: 0, eac: 60 }, { code: 'B', rb: 0, act: 0, eac: 50 }]), rec('2026-11', 125, [{ code: 'A', rb: 0, act: 0, eac: 55 }, { code: 'C', rb: 0, act: 0, eac: 70 }]), { ...rec('2026-11', 9), project_id: 'q' }];
  const pair = C.costPair(list, 'p', '2026-10-31'); assert.deepEqual([pair.was.period, pair.is.period], ['2026-10', '2026-11']);
  assert.deepEqual([C.costPair(list, 'p', '2026-10-30').was.period, C.costPair(list, 'p', today).was, C.costPair([], 'p', today).is], ['2026-09', null, null], 'no record since that day: nothing to compare');
  assert.equal(C.costPair([rec('2026-10', null), rec('2026-11', 5)], 'p', '2026-10-31').was, null, 'a record without a forecast is none');
  assert.deepEqual(C.costMoves(pair.was, pair.is), [{ code: 'C', was: 0, is: 70, delta: 70 }, { code: 'B', was: 50, is: 0, delta: -50 }, { code: 'A', was: 60, is: 55, delta: -5 }]);
});
const risk = (o = {}) => ({ id: 'r', number: 'R-1', project_id: 'p', title: 'Flood', status: 'open', amount: 1000, currency: 'TRY', chance: 3, days: 10, created_at: '2026-01-05T08:00:00Z', ended_on: null, real_amount: null, ...o });
const look = (on_day, o = {}) => ({ risk_id: 'r', on_day, created_at: `${on_day}T08:00:00Z`, amount: 1000, currency: 'TRY', chance: 3, days: 10, ...o });
test('what changed: a risk is news only when it is new, grew, shrank or ended', () => {
  const what = (r, looks) => C.riskMoves([r], looks, '2026-11-30').map((m) => m.what);
  assert.deepEqual([what(risk(), [look('2026-11-01'), look('2026-12-10')]), what(risk({ chance: 4 }), [look('2026-11-01'), look('2026-12-10', { chance: 4 })]), what(risk({ amount: 500 }), [look('2026-11-30')]), what(risk({ days: 30 }), [look('2026-11-30')])], [[], ['up'], ['down'], ['up']]);
  assert.deepEqual([what(risk({ created_at: '2026-12-02T08:00:00Z' }), [look('2026-12-02')]), what(risk({ status: 'happened', ended_on: '2026-12-05', real_amount: 700 }), [look('2026-11-01')]), what(risk({ status: 'closed', ended_on: '2026-11-05' }), []), what(risk({ status: 'closed', ended_on: '2026-12-05' }), [])], [['new'], ['happened'], [], ['closed']]);
});
test('what changed: one project since that day, quiet or not', () => {
  const base = { finishes: [{ project_id: 'p', was: '2027-10-12', is_now: '2027-10-20', planned: '2027-10-01', moved: 3 }], costs: [rec('2026-10', 1000), rec('2026-11', 1000.5)], risks: [], looks: [], clients: [], words: [{ id: 'w', project_id: 'p', body: 'Late panels', written_by: null, written_at: '2026-12-01T08:00:00Z' }, { id: 'v', project_id: 'p', body: 'Older', written_by: null, written_at: '2026-11-01T08:00:00Z' }],
    decisions: [{ id: 'd', project_id: 'p', status: 'decided', decided_on: '2026-12-03', needed_on: null, title: 'x' }, { id: 'e', project_id: 'p', status: 'decided', decided_on: '2026-10-03', needed_on: null, title: 'y' }, { id: 'f', project_id: 'p', status: 'waiting', decided_on: null, needed_on: '2026-12-01', title: 'z' }] };
  const c = C.changeOf('p', '2026-10-31', today, base); assert.deepEqual([c.days, C.costNews(c), c.taken.map((d) => d.id), c.waiting.length, c.word.body, C.quiet(c)], [8, false, ['d'], 1, 'Late panels', false]);
  const still = C.changeOf('q', '2026-10-31', today, base), more = C.changeOf('p', '2026-10-31', today, { ...base, finishes: [], decisions: [], costs: [rec('2026-10', 1000), rec('2026-11', 1030)] });
  assert.deepEqual([C.quiet(still), still.days, C.quiet(more), Math.round(more.cost.pct * 10) / 10, [still, more, c].sort(C.byNews).map((x) => [x.id, x.days])], [true, null, false, 3, [['p', 8], ['p', null], ['q', null]]]);
});

const ef = (o = {}) => ({ id: 'n', project_id: 'p', vendor_id: null, number: 'NCR-1', title: 'Cold joint', cause: 'WORK', fix: 'x', fix_kind: 'training', raised_on: '2026-06-01', closed_on: '2026-07-01', check_on: '2026-09-01', result: null, checked_on: null, checked_by: null, note: null, again: 0, again_on: null, again_list: null, until_on: '2026-09-29', ...o });
test('correction: judged by what came after it', () => {
  const st = (o) => E.stateOf(ef(o), today);
  assert.deepEqual([st(), st({ check_on: '2027-01-10' }), st({ check_on: '2027-01-10', again: 1, again_on: '2026-08-01' }), st({ check_on: null }), st({ result: 'not_effective' })], ['due', 'wait', 'due', 'due', 'failed'], 'who sees the fault again does not wait for the day');
  const good = { result: 'effective', checked_on: '2026-09-02', note: 'seen on site' };
  assert.deepEqual([st(good), st({ ...good, again: 1, again_on: '2026-08-01' }), st({ ...good, again: 1, again_on: '2026-09-10' }), st({ ...good, note: null, again: 1, again_on: '2026-08-01' })], ['held', 'held', 'back', 'back'], 'a good result stands only with a reason, and only until the fault comes back');
});
test('correction: which kind holds best, counted when the time of watching is over', () => {
  const rows = [ef(), ef({ again: 2 }), ef({ fix_kind: 'check' }), ef({ fix_kind: 'check', until_on: '2027-02-01' }), ef({ fix_kind: 'check', until_on: '2027-02-01', again: 1 }), ef({ fix_kind: null })];
  assert.deepEqual(E.holds(rows, today, (e) => e.fix_kind), [{ key: 'check', n: 2, held: 1, pct: 50 }, { key: 'training', n: 2, held: 1, pct: 50 }]);
  assert.deepEqual([ef({ number: 'B' }), ef({ number: 'C', again: 3 }), ef({ number: 'A', check_on: '2026-08-01' })].sort(E.byNeed).map((e) => e.number), ['C', 'A', 'B']);
});

const meter = (o = {}) => ({ id: 'main', project_id: 'p', camp_id: null, kind: 'power', code: 'E-1', place: 'Grid', main_id: null, vendor_id: null, pays: true, factor: 1, price: null, currency: 'TRY', supplier: 'Board', start_on: '2026-01-01', start_value: 100, ended_on: null, note: null, ...o });
const use = (id, used, o = {}) => ({ meter_id: id, used, until_on: '2026-12-01', guess: false, usual: null, unit_price: 2, price_from: 'bill', amount: used === null ? null : used * 2, last_on: '2026-12-01', last_value: 0, bill_id: null, billed: null, counted: null, ...o });
test('meters: what stands behind a meter, who pays, and what nobody accounts for', () => {
  const list = [meter(), meter({ id: 'a', main_id: 'main', code: 'E-2', vendor_id: 'v' }), meter({ id: 'b', main_id: 'main', code: 'E-3' }), meter({ id: 'c', main_id: 'main', code: 'E-4', vendor_id: 'w', pays: false })];
  const [n] = M.nets(list, [use('main', 1000), use('a', 500), use('b', 250), use('c', 100)], '2026-11-01');
  assert.deepEqual([n.split, n.lost, n.lostPct, n.over, n.subs.map((s) => s.m.id), M.shares(n)], [850, 150, 15, false, ['a', 'b', 'c'], { cost: 2000, firms: 1000, own: 700, lost: 300 }]);
  assert.equal(M.nets(list, [use('main', 1000), use('a', 500, { until_on: '2026-11-20' }), use('b', 250), use('c', 100)], '2026-11-01')[0].lost, null, 'nothing is lost before all are read up to the same day');
  assert.deepEqual([M.nets(list, [use('main', 800), use('a', 500), use('b', 250), use('c', 100)], '2026-11-01')[0]].map((x) => [x.over, x.lost]), [[true, 0]], 'more behind it than in front of it: a wrong number');
  assert.deepEqual(M.nets([meter({ ended_on: '2026-10-15' }), meter({ id: 'n', code: 'E-9', start_on: '2026-12-05' })], [], '2026-11-01'), [], 'taken off before the month, or hung up after it');
  assert.deepEqual(M.shares(M.nets([meter({ vendor_id: 'v' })], [use('main', 10)], '2026-11-01')[0]), { cost: 20, firms: 20, own: 0, lost: 0 });
});
test('meters: a number that may mean two is read with the help of the one before it', () => {
  for (const [typed, last, n] of [['27,016', 26756, 27016], ['27.016', 26756, 27016], ['27,016', 26.9, 27.016], ['27,010', 26.9, 27.01], ['27016', 26756, 27016], ['1,027,016', 26756, 1027016], ['', 26756, null]]) assert.equal(M.readingOf(typed, last), n, `${typed} after ${last}`);
  for (const [typed, last] of [['27,016', 5], ['27,016', null], ['abc', 26756]]) assert.ok(Number.isNaN(M.readingOf(typed, last)), `${typed} after ${last}: ask`);
});

test('meters: which have to be read, and what is unusual', () => {
  const need = (o, last) => M.toRead(meter(o), last ? { last_on: last } : undefined, today);
  assert.deepEqual([need({}, '2026-11-30'), need({}, '2026-12-01'), need({ start_on: '2026-12-03' }), need({}), need({ ended_on: '2026-11-15' }, '2026-11-15')], [true, false, false, true, false]);
  const s = (used, usual, until = '2026-12-01') => M.swing(use('m', used, { usual, until_on: until }), '2026-11-01');
  assert.deepEqual([s(300, 300), s(450, 300), s(70, 300, '2026-11-08'), s(20, 300, '2026-11-04'), s(300, 0)].map((x) => (x === null ? null : Math.round(x * 100) / 100)), [0, 0.5, 0, null, null], 'a week already says something, three days do not');
  assert.deepEqual([0.3, 0.41, -0.5, -0.7, null].map(M.unusual), [false, true, false, true, false]);
});
test('meters: our own count over the days of a bill, also over a changed meter', () => {
  const read = (on_day, value, new_from = null) => ({ id: on_day, meter_id: 'main', on_day, value, new_from, guess: false, note: null, created_by: null });
  const c = M.curve(meter({ factor: 10 }), [read('2026-03-02', 160), read('2026-02-01', 131, 5)]); assert.deepEqual(c, [{ on: '2026-01-01', total: 0 }, { on: '2026-02-01', total: 310 }, { on: '2026-03-02', total: 1860 }]);
  assert.deepEqual([M.unitsBetween(c, '2026-01-01', '2026-01-11'), M.monthUse(c, '2026-01-01'), M.monthUse(c, '2026-03-01'), M.monthUse(c, '2026-04-01')].map((x) => (x === null ? null : Math.round(x))), [100, 310, 53, null]);
  assert.deepEqual([M.billGap(1090, 1000), M.billGap(1090, null), M.billGap(null, 1000), M.billGap(5, 0)].map((g) => (g === null ? null : Math.round(g * 100))), [9, null, null, null]);
  assert.deepEqual([0.02, 0.04, -0.04, null].map(M.billWrong), [false, true, true, false]);
});

const fl = (o = {}) => ({ building_id: 'b', share_pct: 20, cost: null, land: 100, other: 0, sell_pct: 0, margin_pct: 0, month_cost: 0, last_sale: null, note: null, updated_by: null, updated_at: '', ...o });
const fx = (o = {}) => ({ building_id: 'b', project_id: 'p', currency: 'TRY', sold: 5, sold_amount: 600, sold_list: 650, sold_m2: 500, left_n: 5, held: 0, left_list: 600, left_m2: 500, no_price: 0, new_n: 0, new_amount: 0, new_m2: 0, forecasts: [{ month: '2026-11', eac: 5000 }, { month: '2026-10', eac: 4500 }], ...o });
test('lowest price: cost and profit less what is sold, spread over the rest', () => {
  const a = F.floorOf(fl(), fx(), 1, today); assert.deepEqual([a.building, a.cost, a.must, a.goal, Math.round(a.goalRate * 1000) / 1000, a.state, a.atList, a.month, a.moved], [1000, 1100, 1100, 500, 0.833, 'ok', 100, '2026-11', { from: '2026-10', cost: 100, goal: 100 }]);
  const b = F.floorOf(fl({ margin_pct: 25, sell_pct: 5 }), fx(), 1, today); assert.deepEqual([b.profit, Math.round(b.must), b.state, Math.round(b.bare)], [275, 1447, 'below', 558], 'the profit does not fit into the list prices any more, the cost still does');
  assert.deepEqual([F.floorOf(fl(), fx({ sold_amount: 1200 }), 1, today).state, F.floorOf(fl({ margin_pct: 20 }), fx({ sold_amount: 1150 }), 1, today).state, F.floorOf(fl(), fx({ left_list: 510 }), 1, today).state], ['paid', 'free', 'tight']);
  assert.deepEqual([F.floorOf(fl({ share_pct: null, cost: 900 }), fx({ forecasts: null }), 1, today).building, F.floorOf(fl(), fx({ forecasts: null }), 1, today), F.floorOf(fl(), fx(), 0.5, today).building], [900, null, 500], 'in the currency of the building; without a forecast nothing is made up');
  assert.deepEqual([F.floorOf(fl({ month_cost: 10, last_sale: '2027-03-20' }), fx(), 1, today).waiting, F.floorOf(fl({ month_cost: 10, last_sale: '2026-12-01' }), fx(), 1, today).waiting], [30, 0], 'every month that has begun until the last sale costs money');
  assert.deepEqual([F.roundUp(9213455), F.roundUp(9213), F.roundUp(12.34), F.roundUp(0), F.lowestOf(1000000, 0.8333333), F.lowestOf(null, 1), F.lowestOf(1000, -0.5)], [9214000, 9213, 13, 0, 833400, null, 0]);
  assert.deepEqual([F.restAfter(500, 600, 120, 90), F.restAfter(500, 120, 120, 400)], [{ rest: 410, rate: 410 / 480 }, { rest: 100, rate: null }]);
});

const sub = (o = {}) => ({ id: 's', name: 'Drawing', supplier: null, vendor_id: null, use_for: null, per: 'seat', seats: 20, price: 100, every: 'year', currency: 'EUR', owner_id: null, renews_on: '2027-02-15', months: 12, notice_days: 30, self_renews: true, next_step: null, next_seats: null, next_why: null, decided_on: null, decided_by: null, used_on: null, ended_on: null, note: null, ...o });
test('subscriptions: the last day to cancel, and the seats nobody needs', () => {
  assert.equal(S.lastDay(sub()), '2027-01-16'); const st = (o) => S.subState(sub(o), today);
  assert.deepEqual([st(), st({ renews_on: '2027-01-10' }), st({ renews_on: '2027-06-01' }), st({ self_renews: false }), st({ self_renews: false, renews_on: '2027-01-20' }), st({ next_step: 'keep' })], ['decide', 'missed', 'calm', 'calm', 'ends', 'set']);
  const c = { sub_id: 's', people: 17, gone: 2, idle: 4 }; assert.deepEqual([S.waste(sub(), c), S.enough(sub(), c), S.yearly(sub({ every: 'month' })), S.yearly(sub({ per: 'whole', seats: null }))], [{ free: 3, gone: 2, idle: 4, seats: 9, money: 900 }, 11, 24000, 100]);
  assert.deepEqual([S.waste(sub({ per: 'whole' }), c).seats, S.enough(sub({ seats: 2 }), { sub_id: 's', people: 2, gone: 1, idle: 1 })], [0, 1]);
});
test('subscriptions: a list of sign-ins, however it was copied', () => {
  const read = (t) => S.readSignIns(t);
  assert.deepEqual(read('E-mail\tLast sign-in\nali@x.com\t12.12.2026\nveli@x.com;2026-12-01 08:15\n"Ayşe Kaya", 1/12/2026\nHalil Usta  03.11.2026 17:20\n\nmehmet@x.com, never'), { rows: [{ who: 'ali@x.com', on: '2026-12-12' }, { who: 'veli@x.com', on: '2026-12-01' }, { who: 'Ayşe Kaya', on: '2026-12-01' }, { who: 'Halil Usta', on: '2026-11-03' }, { who: 'mehmet@x.com', on: null }], unread: [] });
  assert.deepEqual(read('ali@x.com 12.12.2026\nsomething else'), { rows: [{ who: 'ali@x.com', on: '2026-12-12' }], unread: ['something else'] });
});
