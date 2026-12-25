// Land, permits and temporary import (0164): on what day a crew reaches a closed parcel, which paper decides the day of the occupancy permit, which machine stands abroad on no permit.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const A = await import('../src/lib/land.ts'), P = await import('../src/lib/permits.ts'), S = await import('../src/lib/stays.ts');
const today = '2026-12-25', off = new Set(['2027-01-01']); // a Friday; New Year is a holiday
const parcel = (name, from, to, state = 'free', x = {}) => ({ id: name, project_id: 'p', name, place: null, km_from: from, km_to: to, side: 'both', area_m2: null, used_as: 'field', how: 'buy', state, expected_on: null, free_on: null, until_on: null, note: null, ...x });
const front = (x = {}) => ({ id: 'f', project_id: 'p', name: 'Crew 1', km_from: 10, km_to: 14, per_day: 100, begins_on: '2026-12-01', at_km: 10, at_on: '2026-12-24', closed_on: null, note: null, ...x });

test('a kilometre is read and written as the pegs along the route say it', () => {
  assert.deepEqual([24.35, 0, 7.0004, 62].map(A.kmText), ['24+350', '0+000', '7+000', '62+000']);
  assert.deepEqual(['24+350', '24,350', '24.35', 'km 24+350', '24+350.5', '', 'x', '24+'].map(A.readKm), [24.35, 24.35, 24.35, 24.35, 24.3505, null, null, null]);
});

test('a crew works from Monday to Saturday, never on a Sunday or a public holiday', () => {
  assert.equal(A.workday('2026-12-25', 1, off), '2026-12-25'); assert.equal(A.workday('2026-12-25', 3, off), '2026-12-28', 'Friday, Saturday, Monday'); assert.equal(A.workday('2026-12-27', 1, off), '2026-12-28'); assert.equal(A.workday('2026-12-31', 2, off), '2027-01-02');
  assert.equal(A.workingDays('2026-12-25', '2027-01-04', off), 7); assert.equal(A.workingDays('2026-12-25', '2026-12-25', off), 0);
});

test('the first parcel that is not free in time stops the crew; one that comes free before does not', () => {
  const list = [parcel('1', 10, 11), parcel('2', 11, 12, 'agreed', { expected_on: '2027-01-02' }), parcel('3', 12, 13, 'talks', { expected_on: '2027-02-01' }), parcel('4', 13, 14, 'court'), parcel('5', 14, 15, 'new'), parcel('6', 11, 12, 'new', { project_id: 'other' })];
  const w = A.wayOf(front(), list, off, today);
  assert.deepEqual(w.needs.map((n) => [n.parcel.name, n.on, n.stop, n.days]), [['2', '2027-01-07', false, 0], ['3', '2027-01-19', true, 11], ['4', '2027-01-30', true, 0]], '100 m a day: ten working days for a kilometre; what lies beyond the stretch or in another project is not asked');
  assert.equal(w.stop.parcel.name, '3'); assert.equal(w.stands, false); assert.equal(w.free, 2); assert.equal(w.freeDays, 20);
  const all = A.wayOf(front(), [parcel('1', 10, 14)], off, today); assert.equal(all.stop, null); assert.equal(all.free, 4); assert.equal(all.freeDays, 40); assert.equal(all.ends, '2027-02-10');
  assert.equal(A.wayOf(front(), [parcel('2', 11, 12, 'talks', { expected_on: '2026-12-20' })], off, today).stop.days, 0, 'a day that has passed without the land is no day');
});

test('a crew that has reached a closed parcel stands there, and one that builds backwards meets the parcels from the other end', () => {
  const w = A.wayOf(front({ at_km: 11, at_on: '2026-12-19' }), [parcel('2', 11, 12, 'court')], off, today);
  assert.deepEqual([w.stands, w.here, w.free, w.freeDays, w.stop.on], [true, 11, 0, 0, '2026-12-21']);
  assert.equal(A.wayOf(front({ at_km: 11.5, at_on: '2026-12-24' }), [parcel('2', 11, 12, 'court')], off, today).stop.km, 11.5, 'the crew stands inside the parcel');
  const back = A.wayOf(front({ km_from: 14, km_to: 10, at_km: 14 }), [parcel('1', 10, 11, 'new'), parcel('2', 12, 13, 'new')], off, today);
  assert.deepEqual([back.dir, back.stop.parcel.name, back.stop.km, back.needs.length], [-1, '2', 13, 2]);
  const later = A.wayOf(front({ at_km: null, at_on: null, begins_on: '2027-02-01' }), [parcel('2', 10, 12, 'new')], off, today); assert.deepEqual([later.started, later.stands, later.stop.on, later.told], [false, false, '2027-02-01', null]);
});

test('since its last report the crew has gone on at its pace, but not into closed land', () => {
  assert.equal(A.wayOf(front({ at_on: '2026-12-17' }), [parcel('1', 10, 14)], off, today).here.toFixed(3), '10.600', 'six working days');
  assert.equal(A.wayOf(front({ at_on: '2026-12-17' }), [parcel('2', 10.4, 12, 'talks')], off, today).here, 10.4);
  const w = A.wayOf(front(), [], off, today); assert.deepEqual(A.aheadOf(front(), w, [parcel('1', 10, 10.5), parcel('2', 10.5, 11), parcel('3', 12, 13)], off, today).map((p) => p.name), ['1', '2'], 'two weeks are eleven working days');
});

test('a stretch without any parcel is not called free: the list has a gap there', () => {
  const gap = (list, x = {}) => A.wayOf(front(x), list, off, today).gap;
  assert.equal(gap([parcel('1', 10, 12), parcel('2', 11, 14)]), null); assert.equal(gap([parcel('1', 9, 12), parcel('2', 12.0003, 15)]), null, 'a rounding of the pegs'); assert.deepEqual(gap([parcel('1', 10, 11), parcel('2', 12, 14)]), { from: 11, to: 12 }); assert.deepEqual(gap([parcel('1', 10, 13)]), { from: 13, to: 14 }); assert.deepEqual(gap([]), { from: 10, to: 14 });
  assert.equal(gap([parcel('1', 10, 11), parcel('2', 11, 12, 'court')]), null, 'what lies behind the parcel that stops the crew does not matter yet'); assert.deepEqual(gap([parcel('1', 10.5, 11), parcel('2', 11, 12, 'court')]), { from: 10, to: 10.5 });
  assert.deepEqual(gap([parcel('1', 13, 14), parcel('2', 10, 12.5)], { km_from: 14, km_to: 10, at_km: 14 }), { from: 13, to: 12.5 }, 'backwards'); assert.deepEqual(gap([parcel('1', 10, 14, 'free', { project_id: 'other' })]), { from: 10, to: 14 });
});

test('the earliest crew decides on what day a parcel is needed, and the list begins with what stops somebody', () => {
  const list = [parcel('9', 13, 14, 'new'), parcel('2', 11, 12, 'court'), parcel('1', 10, 11), parcel('7', 20, 21, 'talks')], a = front(), b = front({ id: 'g', name: 'Crew 2', km_from: 14, km_to: 10, at_km: 14 });
  const need = A.needOf([a, b].map((f) => ({ f, w: A.wayOf(f, list, off, today) })));
  assert.equal(need.get('9').front.name, 'Crew 2'); assert.equal(need.get('2').front.name, 'Crew 1'); assert.equal(need.has('7'), false);
  assert.deepEqual([...list].sort(A.byNeed(need)).map((p) => p.name), ['9', '2', '7', '1']);
});

test('a stretch counts as free only where every parcel of its width is free', () => {
  const l = A.lengthOf([parcel('1', 10, 12), parcel('2', 11, 13, 'talks', { side: 'left' }), parcel('3', 15, 16)]);
  assert.deepEqual([l.all, l.free, l.from, l.to], [4, 2, 10, 16]); assert.deepEqual(A.lengthOf([]), { all: 0, free: 0, from: 0, to: 0 });
  assert.equal(A.endsSoon(parcel('1', 1, 2, 'free', { until_on: '2027-01-31' }), today), true); assert.equal(A.endsSoon(parcel('1', 1, 2, 'free', { until_on: '2027-06-30' }), today), false); assert.equal(A.endsSoon(parcel('1', 1, 2, 'back', { until_on: '2026-01-31' }), today), false);
});

test('promises and complaints know when they are late', () => {
  const vow = (due_on, done_on = null) => A.vowState({ due_on, done_on }, today);
  assert.deepEqual([vow('2026-12-24'), vow('2026-12-25'), vow('2027-01-08'), vow('2027-01-09'), vow(null), vow('2026-12-01', '2026-12-20')], ['late', 'soon', 'soon', 'later', 'always', 'done']);
  const c = (on_day, answer_by, answered_on, x = {}) => ({ on_day, answer_by, answered_on, state: answered_on ? 'answered' : 'open', kind: 'dust', ...x });
  const rows = [c('2026-12-01', '2026-12-08', '2026-12-05'), c('2026-12-01', '2026-12-08', '2026-12-10'), c('2026-12-10', '2026-12-17', null), c('2026-12-24', '2026-12-31', null), c('2026-01-01', '2026-01-08', null)];
  assert.deepEqual(A.answerRate(rows, '2026-11-01', today), { n: 3, good: 1, days: 6.5 }, 'an open one whose day has passed counts, one that still has time does not'); assert.deepEqual(A.answerRate([], '2026-11-01', today), { n: 0, good: 0, days: null });
  assert.equal(A.waitsLong(rows[2], today), true); assert.equal(A.waitsLong(rows[3], today), false);
  assert.deepEqual(A.byTrouble([c('2026-12-01', '', null), c('2026-12-02', '', null, { kind: 'noise', state: 'closed' }), c('2026-12-03', '', null)], '2026-11-01'), [{ k: 'dust', n: 2, open: 2 }, { k: 'noise', n: 1, open: 0 }]);
});

test('a parcel list is read with Turkish or English titles; block and parcel become one name', () => {
  const a = A.parseParcels('Ada\tParsel\tKöy\tKm başlangıç\tKm bitiş\tTaraf\tAlan (m2)\tCinsi\tEdinim\tMalik\tTelefon\tTeslim tarihi\n112\t7\tYeniköy\t24+350\t24+610\tSol\t4.250\tTarla\tKamulaştırma\tA. Yılmaz\t0500 000 00 00\t15.02.2027\nToplam\t\t\t\t\t\t4.250\t\t\t\t\t');
  assert.deepEqual(a, { rows: [{ name: '112/7', place: 'Yeniköy', km_from: 24.35, km_to: 24.61, side: 'left', area: 4250, used_as: 'field', how: 'expropriate', owner: 'A. Yılmaz', phone: '0500 000 00 00', expected: '2027-02-15' }], skipped: 1 });
  assert.deepEqual(A.parseParcels('Parcel;From;To;Owner\n112/7;24+350;24+610;A. Brown\n112/7;24+350;24+610;B. Brown').rows.map((r) => r.owner), ['A. Brown', 'B. Brown'], 'two owners of one parcel');
  assert.deepEqual(A.parseParcels('112/7;Yeniköy;24+350;24+610').rows, [{ name: '112/7', place: 'Yeniköy', km_from: 24.35, km_to: 24.61 }], 'without titles');
  assert.match(A.parseParcels('Parcel\tFrom\tTo\n112/7\tx\t2').error, /Row 2: "x" is not a kilometre/); assert.match(A.parseParcels('Parcel\tHow\n1\tgift').error, /way to get the land/); assert.ok(A.parseParcels('Owner\tFrom\nA\t1').error); assert.ok(A.parseParcels('').error);
});

const paper = (id, x = {}) => ({ id, set_id: 's', sort: 10, title: id, office: null, days: 10, after: [], asked_on: null, returned_on: null, got_on: null, ref_no: null, owner_id: null, note: null, ...x });
test('the chain of papers: what can be asked for today, what waits, and which paper decides the day', () => {
  const c = P.chainOf([paper('lift', { asked_on: '2026-12-01', days: 20 }), paper('fire', { sort: 20, days: 15 }), paper('visit', { sort: 30, after: ['lift', 'fire'] }), paper('permit', { sort: 40, days: 15, after: ['visit', 'tax'] }), paper('tax', { sort: 50, got_on: '2026-12-10', asked_on: '2026-12-05' })], today, '2027-01-20');
  const at = Object.fromEntries(c.steps.map((s) => [s.p.id, s]));
  assert.deepEqual(Object.fromEntries(c.steps.map((s) => [s.p.id, [s.state, s.level, s.to]])), { lift: ['over', 0, '2026-12-25'], fire: ['now', 0, '2027-01-09'], tax: ['got', 0, '2026-12-10'], visit: ['waits', 1, '2027-01-19'], permit: ['waits', 2, '2027-02-03'] });
  assert.equal(at.lift.over, 4); assert.deepEqual([c.got, c.done, c.ends, c.late, c.key.p.id], [1, false, '2027-02-03', 14, 'fire']);
  assert.deepEqual(c.steps.filter((s) => s.decides).map((s) => s.p.id), ['fire', 'visit', 'permit'], 'a lift paper that is late does not decide the day: the fire brigade takes longer'); assert.deepEqual(P.toDo(c).map((s) => s.p.id), ['fire', 'lift']);
});

test('a paper that came back is asked for again; one that was asked for early still needs the others; circles do not hang the page', () => {
  const back = P.chainOf([paper('a', { returned_on: '2026-12-20' })], today, null); assert.deepEqual([back.steps[0].state, back.ends, back.late], ['returned', '2027-01-04', null]);
  const early = P.chainOf([paper('a', { days: 30 }), paper('b', { asked_on: '2026-12-20', days: 5, after: ['a'] })], today, null); assert.deepEqual([early.steps[1].state, early.steps[1].to, early.key.p.id], ['asked', '2027-01-24', 'a']);
  assert.equal(P.chainOf([paper('a', { after: ['b'] }), paper('b', { after: ['a'] })], today, null).steps.length, 2);
  const all = P.chainOf([paper('a', { got_on: '2026-12-01' }), paper('b', { got_on: '2026-12-22', after: ['a'] })], today, '2026-12-20'); assert.deepEqual([all.done, all.ends, all.late, all.key], [true, '2026-12-22', 2, null]); assert.equal(P.chainOf([], today, null).done, false);
});

test('both ready-made lists end with the occupancy permit, and every paper waits only for earlier ones', () => {
  for (const [t, n] of [['tr', 15], ['any', 8]]) {
    const d = P.draftOf(t), used = new Set(d.flatMap((r) => r.after));
    assert.equal(d.length, n); d.forEach((r, i) => assert.ok(r.title && r.office && r.days > 0 && r.after.every((a) => a < i), r.title));
    const c = P.chainOf(d.map((r, i) => paper(`${i}`, { sort: i, days: r.days, after: r.after.map(String) })), today, null), last = c.steps[c.steps.length - 1]; assert.equal(last.p.id, String(n - 1), 'the permit is the last one'); assert.equal(c.ends, last.to);
    assert.deepEqual(d.map((_, i) => i).filter((i) => !used.has(i) && i !== n - 1), [], 'no paper that nothing waits for');
  }
  assert.deepEqual(P.draftOf('none'), []);
});

test('a temporary import permit warns early, and machines on no permit are found', () => {
  const stay = (id, until_on, x = {}) => ({ id, project_id: 'iq', number: id, title: id, point: null, in_on: '2026-06-01', until_on, deposit: null, currency: null, asked_on: null, asked_until: null, closed_on: null, outcome: null, ...x });
  assert.deepEqual(['2026-12-24', '2026-12-25', '2027-01-09', '2027-01-10', '2027-02-08', '2027-02-09'].map((d) => S.stayState(stay('a', d), today)), ['late', 'soon', 'soon', 'near', 'near', 'ok']); assert.equal(S.stayState(stay('a', '2026-01-01', { closed_on: '2025-12-30' }), today), 'closed'); assert.equal(S.daysLeft(stay('a', '2027-01-04'), today), 10);
  const m = (code, project_id) => ({ id: code, code, name: code, project_id }), list = [m('E-1', 'iq'), m('E-2', 'iq'), m('E-3', 'tr'), m('E-4', 'iq'), m('E-5', 'iq'), m('E-6', null)], item = (stay_id, asset_id, out_on = null) => ({ id: stay_id + asset_id, stay_id, asset_id, what: null, out_on });
  const stays = [stay('a', '2027-06-01'), stay('b', '2026-05-01', { closed_on: '2026-04-30', outcome: 'left' }), stay('c', '2026-05-01', { closed_on: '2026-04-30', outcome: 'final' })], items = [item('a', 'E-1'), item('a', 'E-3'), item('b', 'E-2', '2026-04-30'), item('c', 'E-4')];
  assert.deepEqual(S.without(list, new Set(['iq']), stays, items).map((x) => x.code), ['E-2', 'E-5'], 'E-4 was imported for good, E-1 stands on a permit, E-3 is at home');
  assert.deepEqual(S.movedAway(stays[0], items.filter((i) => i.stay_id === 'a'), new Map(list.map((x) => [x.id, x]))).map((x) => x.code), ['E-3']); assert.deepEqual(S.movedAway(stays[2], items, new Map()), []);
});
