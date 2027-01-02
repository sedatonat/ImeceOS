// The figures and texts of the people pages (0168): tomorrow on site, papers and trainings, rotation, severance, man-days, read and understood. No database.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const P = await import('../src/lib/day-plan.ts'), G = await import('../src/lib/papers.ts'), R = await import('../src/lib/rotation.ts'), S = await import('../src/lib/severance.ts'), M = await import('../src/lib/man-days.ts'), D = await import('../src/lib/reads.ts');
const today = '2026-12-25';

const row = (p = {}) => ({ crew: 'Formwork', people: 10, work: 'Walls', place: 'Block A', activity: null, from: '08:00', to: '17:00', permit: '', assets: [], ...p });
const crane = { id: 'm1', code: 'TCR-1', name: 'Tower crane 1', class_code: 'TOWER', plate: null, fault: null, fault_text: null, fault_id: null, check_due: null };
const facts = (p = {}) => ({ last: '2026-12-24', holiday: null, crews: [{ crew: 'Formwork', trade: 'formwork', firm: null, vendor_id: null, people: 10, wps: '1.2', seen: '2026-12-24' }], came: {}, machines: [crane], pours: [], away: 0, works: [], loads: [], trips: [], checks: [], permits: [], ...p });
const keys = (rows, f) => P.clashes(rows, facts(f), '2026-12-26', 's').map((c) => c.key);

test('tomorrow: two crews need one crane only when their hours touch', () => {
  assert.deepEqual([[row(), row({ from: '17:00', to: '20:00' })], [row(), row({ from: '16:00', to: '20:00' })], [row(), row({ from: '', to: '' })]].map(([a, b]) => P.meets(a, b)), [false, true, true], 'a row without times takes the whole day');
  const a = row({ assets: ['m1'] }), other = { crews: [facts().crews[0], { ...facts().crews[0], crew: 'Rebar' }] };
  assert.deepEqual(keys([a, row({ crew: 'Rebar', assets: ['m1'], from: '13:00', to: '15:00' })], other), ['two-m1']);
  assert.deepEqual(keys([a, row({ crew: 'Rebar', assets: ['m1'], from: '17:00', to: '19:00' })], other), []);
  assert.deepEqual(keys([a], { machines: [{ ...crane, fault: 'WO-1', fault_text: 'Hook block', check_due: '2026-12-20' }] }), ['fault-m1', 'check-m1']);
  assert.deepEqual(keys([row()], { machines: [{ ...crane, fault: 'WO-1' }] }), [], 'a broken machine nobody needs is no clash');
});
test('tomorrow: people, permits, work that waits, and concrete without a crew', () => {
  assert.deepEqual([keys([row({ people: 12 })]), keys([row({ people: 13 })]), keys([row({ people: 8, to: '12:00' }), row({ people: 8, from: '13:00' })]), keys([row({ people: 8 }), row({ people: 8 })])], [[], ['many-Formwork'], [], ['many-Formwork']], 'the same people may work in two places one after the other');
  assert.deepEqual([keys([row({ permit: 'hot' })]), keys([row({ permit: 'hot' })], { permits: [{ id: 'p', number: 'WP-1', kind: 'hot', location: null }] }), keys([row({ work: '' })]), keys([row({ people: 0 })]), keys([row()], { holiday: 'New Year' })], [['permit-0'], [], ['idle'], ['left'], ['holiday']]);
  assert.deepEqual(keys([row({ activity: 'a' })], { works: [{ id: 'a', code: 'A10', name: 'Walls', wps: '1.2', waits: ['drawing'] }] }), ['waits-0']);
  const pour = { id: 'c', number: 'CO-7', at: '09:00:00', crew: null, element: 'kolon', location: 'Block A', grade: 'C30/37', qty: 40 }, gang = { crews: [{ ...facts().crews[0], crew: 'Concrete gang', trade: 'concrete' }], pours: [pour] };
  assert.deepEqual([keys([row({ crew: 'Concrete gang' })], gang), keys([row({ crew: 'Concrete gang', place: 'Block B' })], gang), keys([row({ crew: 'Concrete gang', place: 'Block B', work: 'Pour CO-7' })], gang), keys([row()], { pours: [{ ...pour, crew: 'Formwork' }] })], [[], ['pour-c'], [], []]);
});
test('tomorrow: a new plan starts with the crews of the last day and the work that can go on', () => {
  const works = [{ id: 'a', code: 'A10', name: 'Slab', wps: '1.2', waits: ['material'] }, { id: 'b', code: 'A20', name: 'Walls', wps: '1.2', waits: null }];
  assert.deepEqual(P.startRows(facts({ works })).map((r) => [r.crew, r.people, r.work, r.activity]), [['Formwork', 10, 'Walls', 'b']]);
  assert.deepEqual(P.startRows(facts(), [row({ people: 6, work: 'Stairs' }), row({ people: 3, work: 'Slab' })]).map((r) => [r.people, r.work]), [[7, 'Stairs'], [3, 'Slab']], 'the heads of today, split as before');
  assert.deepEqual(P.told([row(), row({ crew: 'Rebar', people: 5 })], facts({ came: { Formwork: 8, Welders: 2 } })).map((t) => [t.crew, t.plan, t.came]), [['Formwork', 10, 8], ['Rebar', 5, 0], ['Welders', 0, 2]]);
  assert.equal(P.told([row()], facts())[0].came, null, 'before the timesheet nobody is missing');
  const text = P.planText([row({ assets: ['m1'], permit: 'height' }), row({ crew: 'Rebar', people: 0 })], facts(), 'Garden, 26.12.2026', ' Helmets ');
  assert.match(text, /^Garden, 26\.12\.2026\n\nFormwork · 10 people · 08:00–17:00\nWork: Walls\nPlace: Block A\nMachine: Tower crane 1 \(TCR-1\)\nPermit: .+\n\nHelmets$/); assert.equal(P.planText([row()], facts(), 'x', null, 'Rebar'), 'x');
});

test('papers: whom a training is for, and the site with the most gaps first', () => {
  const cell = (state, o = {}) => ({ paper: 'p', state, until: null, booked: null, training: null, asked: null, expected: null, ...o });
  assert.deepEqual(['ok', 'soon', 'expired', 'missing', 'exempt'].map((s) => [G.wants(cell(s)), G.could(cell(s))]), [[false, false], [false, true], [true, true], [true, true], [false, false]]);
  assert.deepEqual([G.wants(cell('missing', { booked: '2026-12-29' })), G.wants(cell('expired', { asked: '2026-12-01' })), G.wants(undefined)], [false, false, false], 'nobody is booked twice');
  const gap = (project_id, paper_id, o) => ({ project_id, paper_id, need: 10, ok: 0, soon: 0, expired: 0, missing: 0, exempt: 0, booked: 0, ...o }), rows = G.gapRows([gap(null, 'a', { missing: 9 }), gap('s1', 'a', { expired: 1 }), gap('s2', 'a', { expired: 2 }), gap('s2', 'b', { missing: 1 })], [{ id: 'a' }, { id: 'b' }]);
  assert.deepEqual(rows.map((r) => [r.id, G.open(r.sum), r.sum.need, r.cells.map((c) => c && G.open(c))]), [['s2', 3, 20, [2, 1]], ['s1', 1, 10, [1, null]], [null, 9, 10, [9, null]]], 'the head office stands last');
  assert.deepEqual([{ day: '2026-12-24' }, { day: today }, { day: '2026-12-26' }, { day: '2026-12-24', held_on: '2026-12-24' }, { day: '2026-12-24', dropped_on: '2026-12-20' }].map((t) => G.trainingState({ held_on: null, dropped_on: null, ...t }, today)), ['late', 'today', 'planned', 'held', 'dropped']);
});

const man = (p = {}) => ({ state: 'on_site', no_ticket: false, permit_bad: false, asked_on: null, expected_on: null, back_on: null, due_on: '2027-03-01', out_on: null, permit_until: null, ticket_out: null, ticket_back: null, leave_from: null, leave_to: null, leave_status: null, ...p });
test('rotation: what is left to arrange, and the days a journey starts with', () => {
  assert.deepEqual(R.todo(man(), today), []);
  assert.deepEqual(R.todo(man({ state: 'late_back', back_on: '2026-12-21' }), today), ['should have been back 4 days ago']); assert.deepEqual(R.todo(man({ state: 'over', due_on: '2026-12-20', permit_bad: true, permit_until: '2026-12-01' }), today), ['due to go home for 5 days', 'the permit ran out on 01.12.2026']);
  assert.deepEqual([man({ no_ticket: true, out_on: '2026-12-30' }), man({ no_ticket: true, ticket_out: 'TK 1' }), man({ no_ticket: true, ticket_back: 'TK 2' }), man({ permit_bad: true, permit_until: '2027-01-10' }), man({ permit_bad: true, asked_on: '2026-12-01', expected_on: '2027-01-05' }), man({ permit_bad: true, asked_on: '2026-12-01', expected_on: '2026-12-20' })].map((p) => R.todo(p, today).join()),
    ['no ticket yet, leaves on 30.12.2026', 'the way back has no ticket', 'the way out has no ticket', 'the permit ends on 10.01.2027', '', 'the new permit was expected on 20.12.2026'], 'a renewal that runs is nothing to do until its day');
  assert.deepEqual([R.firstDays(man(), { days_home: 21 }, today), R.firstDays(man({ due_on: '2026-12-01' }), { days_home: 14 }, today), R.firstDays(man({ leave_from: '2027-01-10', leave_to: '2027-01-24', leave_status: 'approved' }), { days_home: 21 }, today), R.firstDays(man({ leave_from: '2027-01-10', leave_to: '2027-01-24', leave_status: 'pending' }), undefined, today)].map((d) => [d.out, d.back, d.leave]),
    [['2027-03-01', '2027-03-22', false], ['2026-12-28', '2027-01-11', false], ['2027-01-10', '2027-01-25', true], ['2027-03-01', '2027-03-15', false]]);
  assert.deepEqual([R.lasts(null, '2027-01-01', 60), R.lasts('2027-03-02', '2027-01-01', 60), R.lasts('2027-03-01', '2027-01-01', 60)], [true, true, false]); assert.deepEqual(R.weekDays(today, 3), ['2026-12-25', '2027-01-01', '2027-01-08']);
});

test('severance: the books agree within one percent', () => {
  const s = (p) => ({ ...S.sumBurden([]), ...p });
  assert.deepEqual([S.booksFit(s({ severance: 1000, booked: 990 })), S.booksFit(s({ severance: 1000, booked: 989 })), S.booksFit(s({ severance: 0, booked: 0 })), S.booksFit(s({ severance: 0, booked: 5 }))], [true, false, true, false]);
  assert.deepEqual([S.missing({ severance: 100.1, booked: 40.05 }), S.missing({ severance: 10, booked: 12 }), S.owed({ severance: 0.1, notice: 0.2, leave_pay: 0.3 })], [60.05, -2, 0.6]); assert.deepEqual([S.service(364), S.service(365), S.service(4 * 365 + 220)], [{ years: 0, months: 11 }, { years: 1, months: 0 }, { years: 4, months: 7 }]);
  const all = S.sumBurden([s({ people: 2, severance: 10.1, at_end: 5, soon: 1 }), s({ people: 3, severance: 20.2, at_end: null, no_pay: 4 })]); assert.deepEqual([all.people, all.severance, all.at_end, all.soon, all.no_pay], [5, 30.3, 5, 1, 4]);
});

const month = (p = {}) => ({ project_id: 's', vendor_id: 'v', month: '2026-11', sheet: 600, days: 25, gate: 600, gate_days: 25, sheet_gate: 600, lunch: null, sheet_lunch: null, claim: null, agreed: null, ...p });
test('man-days: the figure of the firm first, then the gate, then the lunches', () => {
  assert.deepEqual([month(), month({ claim: 603 }), month({ claim: 607 }), month({ claim: 590 }), month({ gate: 560 }), month({ gate: 560, claim: 640 }), month({ lunch: 700, sheet_lunch: 600 }), month({ lunch: 680, sheet_lunch: 600 }), month({ claim: 640, agreed: 610 })].map(M.manState), ['open', 'fits', 'more', 'less', 'gate', 'more', 'eaten', 'open', 'agreed'], 'one percent is a counting error');
  assert.deepEqual([M.above(null, 5), M.above(5, 0), M.above(6, 5)?.toFixed(2)], [null, null, '0.20']);
  const day = (d, sheet, gate) => ({ vendor_id: 'v', day: d, sheet, gate, lunch: null }), odd = M.oddDays([day('2026-11-03', 20, 19), day('2026-11-04', 20, 15), day('2026-11-05', null, 9), day('2026-11-06', 40, 52)]); assert.deepEqual(odd.map((d) => [d.day, d.diff]), [['2026-11-06', 12], ['2026-11-04', -5]]);
  const text = M.askNames({ firm: 'Mason', site: 'Garden', month: 'Nov 26', m: month({ claim: 640, gate: 598, sheet_gate: 600 }), odd }); assert.match(text, /^To Mason\n/); assert.match(text, /Your list shows 640\.00 man-days for this month, our timesheets show 600\.00\./); assert.match(text, /- 06\.11\.2026: timesheet 40, gate 52/); assert.match(M.askNames({ firm: 'Mason', site: 'G', month: 'N', m: month(), odd: [] }), /Please send us your own list/);
});

test('read and understood: who is late stands first', () => {
  const doc = (number, need, done, late, due_on = null) => ({ document_id: number, number, title: number, need, done, late, due_on });
  assert.deepEqual([doc('a', 0, 0, 0), doc('b', 3, 3, 0), doc('c', 3, 1, 0), doc('d', 3, 1, 1)].map(D.readState), ['none', 'done', 'open', 'late']);
  assert.deepEqual(D.sortReads([doc('b', 3, 3, 0), doc('c', 3, 1, 0, '2026-12-30'), doc('e', 3, 1, 0, '2026-12-28'), doc('d', 3, 1, 1, '2026-12-20'), doc('a', 0, 0, 0)]).map((d) => d.number)[0], 'd'); assert.deepEqual(D.sortReads([doc('c', 3, 1, 0, '2026-12-30'), doc('e', 3, 1, 0, '2026-12-28')]).map((d) => d.number), ['e', 'c']);
});
