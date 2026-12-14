// Wave 3 · control (0095): ISO 6346 check digit, Incoterms, PO milestone state, DREV / INVAPP / POACK helpers.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { checkDigit, isValid } = await import('../src/lib/iso6346.ts');
const { parseIncoterm, responsibilities, CONTAINER_UNSUITED } = await import('../src/lib/incoterms.ts');
const { milestoneState, MILESTONE_TEMPLATES, templateDate } = await import('../src/lib/milestones.ts');
const { revisionRate, avgDays, daysBetween, lineDateMoves } = await import('../src/lib/kpi-control.ts');

test('ISO 6346: standard example is valid', () => {
  assert.equal(checkDigit('CSQU305438'), 3);
  assert.equal(isValid('CSQU3054383'), true);
});
test('ISO 6346: a changed last digit is invalid', () => assert.equal(isValid('CSQU3054384'), false));
test('ISO 6346: lower case and spaces are normalised', () => assert.equal(isValid('csqu 305438 3'), true));
test('ISO 6346: wrong pattern is false', () => {
  for (const x of ['ABC', 'CSQX3054383', 'CSQU305438', '1SQU3054383', '', null]) assert.equal(isValid(x), false, String(x));
});

test('Incoterms: parse from free text', () => {
  assert.equal(parseIncoterm('DAP Mersin'), 'DAP');
  assert.equal(parseIncoterm('fob'), 'FOB');
  assert.equal(parseIncoterm('xyz'), null);
  assert.equal(parseIncoterm('N/A'), null);
  assert.equal(parseIncoterm('DAPX'), null);
});
test('Incoterms: DDP seller clears import, EXW buyer does everything', () => {
  assert.equal(responsibilities('DDP').importClearance, 'seller');
  const e = responsibilities('EXW');
  assert.deepEqual([e.mainCarriage, e.insurance, e.exportClearance, e.importClearance, e.unloading], ['buyer', 'buyer', 'buyer', 'buyer', 'buyer']);
  assert.equal(responsibilities('DPU').unloading, 'seller');
  assert.equal(responsibilities('CIF').insurance, 'seller');
  assert.equal(responsibilities('CFR').insurance, 'buyer');
  assert.equal(responsibilities('bogus'), null);
  assert.equal(CONTAINER_UNSUITED.FOB, 'FCA');
});

test('milestoneState: each state', () => {
  const today = '2026-12-14';
  assert.equal(milestoneState({ planned_date: '2026-11-01', actual_date: '2026-11-03' }, today), 'done');
  assert.equal(milestoneState({ planned_date: '2026-12-01' }, today), 'late');
  assert.equal(milestoneState({ planned_date: '2026-12-01', forecast_date: '2026-12-20' }, today), 'ok');
  assert.equal(milestoneState({ planned_date: '2027-01-10', forecast_date: '2027-02-01' }, today, '2027-01-15'), 'at_risk');
  assert.equal(milestoneState({ planned_date: '2027-01-10' }, today, '2027-01-15'), 'ok');
  assert.equal(milestoneState({}, today), 'ok');
});
test('milestone templates count back from the delivery date', () => {
  assert.ok(MILESTONE_TEMPLATES.equipment.steps.some((s) => s.kind === 'fat'));
  assert.equal(templateDate('2027-03-31', 30), '2027-03-01');
  assert.equal(templateDate(null, 30), null);
});

test('revisionRate', () => {
  assert.deepEqual(revisionRate([{ moved: true }, { moved: false }, { moved: false }, { moved: true }]), { moved: 2, total: 4, pct: 50 });
  assert.deepEqual(revisionRate([]), { moved: 0, total: 0, pct: null });
});
test('avgDays ignores nulls', () => {
  assert.equal(avgDays([2, null, 4, undefined, NaN]), 3);
  assert.equal(avgDays([null]), null);
  assert.equal(daysBetween('2026-12-01', '2026-12-11'), 10);
  assert.equal(daysBetween(null, '2026-12-11'), null);
});
test('lineDateMoves: header date governs, first entry is not a move, slip = last new − first old', () => {
  const lines = [
    { id: 'a', po_id: 'P1', ros_date: '2027-01-01', po_delivery_date: '2027-02-01' },
    { id: 'b', po_id: 'P2', ros_date: '2027-01-01', po_delivery_date: null },
    { id: 'c', po_id: 'P3', ros_date: null, po_delivery_date: null },
    { id: 'd', po_id: 'P4', ros_date: '2027-01-05', po_delivery_date: null },
  ];
  const log = [
    { po_id: 'P1', line_id: null, field: 'delivery_date', old_value: '2027-01-10', new_value: '2027-01-20', changed_at: '2026-10-01' },
    { po_id: 'P1', line_id: null, field: 'delivery_date', old_value: '2027-01-20', new_value: '2027-02-01', changed_at: '2026-11-01' },
    { po_id: 'P2', line_id: 'b', field: 'ros_date', old_value: null, new_value: '2027-01-01', changed_at: '2026-10-01' },
    { po_id: 'P4', line_id: 'd', field: 'ros_date', old_value: '2027-01-15', new_value: '2027-01-05', changed_at: '2026-10-01' },
  ];
  const r = Object.fromEntries(lineDateMoves(lines, log).map((x) => [x.id, x]));
  assert.equal(r.c, undefined); // no date: not in the denominator
  assert.deepEqual([r.a.moved, r.a.slip], [true, 22]);
  assert.deepEqual([r.b.moved, r.b.slip], [false, null]);
  assert.deepEqual([r.d.moved, r.d.slip], [true, -10]);
});
