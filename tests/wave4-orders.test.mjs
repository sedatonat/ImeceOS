import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const { missingSteps, stepProgress, planCondition, claimAgeBucket, scopeCheck, isClaimOpen } = await import('../src/lib/contract.ts');

const T = (code, o = {}) => ({ code, name_en: code, name_tr: code, owner_role: 'procurement', sort: 10, required: true, before_approval: true, is_signed_marker: false, active: true, ...o });

test('missingSteps lists required before-approval steps that are not done, in order', () => {
  const t = [T('a', { sort: 2 }), T('b', { sort: 1 }), T('c', { before_approval: false }), T('d', { required: false }), T('e', { active: false })];
  assert.deepEqual(missingSteps(t, ['a']).map((x) => x.code), ['b']);
  assert.deepEqual(missingSteps(t, []).map((x) => x.code), ['b', 'a']);
});

test('stepProgress counts required steps and the signed marker', () => {
  const t = [T('a'), T('s', { is_signed_marker: true }), T('o', { required: false })];
  assert.deepEqual(stepProgress(t, ['a']), { done: 1, total: 2, signed: false });
  assert.deepEqual(stepProgress(t, ['a', 's']), { done: 2, total: 2, signed: true });
});

test('planCondition mirrors the database reasons', () => {
  assert.equal(planCondition({ trigger_type: 'date' }, false), null);
  assert.ok(planCondition({ trigger_type: 'milestone' }, false));
  assert.ok(planCondition({ trigger_type: 'milestone', milestone_id: 'm', milestone_actual: null }, false));
  assert.equal(planCondition({ trigger_type: 'milestone', milestone_id: 'm', milestone_actual: '2026-01-01' }, false), null);
  assert.ok(planCondition({ trigger_type: 'delivery' }, false));
  assert.equal(planCondition({ trigger_type: 'delivery' }, true), null);
  assert.ok(planCondition({ trigger_type: 'acceptance' }, true));
  assert.equal(planCondition({ trigger_type: 'acceptance', accepted_at: '2026-01-01' }, false), null);
});

test('claim ageing buckets and open states', () => {
  assert.equal(claimAgeBucket(0), '0_30');
  assert.equal(claimAgeBucket(30), '0_30');
  assert.equal(claimAgeBucket(31), '31_60');
  assert.equal(claimAgeBucket(90), '61_90');
  assert.equal(claimAgeBucket(91), '90_plus');
  assert.ok(isClaimOpen('open') && isClaimOpen('agreed'));
  assert.ok(!isClaimOpen('offset') && !isClaimOpen('written_off'));
});

test('scopeCheck allows up to the remaining requisition quantity, or anything with a deviation', () => {
  assert.deepEqual(scopeCheck({ mrQty: 10, orderedElsewhere: 6, thisQty: 4 }), { ok: true, remaining: 4 });
  assert.equal(scopeCheck({ mrQty: 10, orderedElsewhere: 6, thisQty: 5 }).ok, false);
  assert.equal(scopeCheck({ mrQty: 10, orderedElsewhere: 6, thisQty: 5, hasDeviation: true }).ok, true);
});
