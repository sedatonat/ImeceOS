// Wave 3 · procurement: vendor usability, award reason, COI, quote rule, order splitting, vendor documents,
// prequalification and bid ranking. Pure functions only (the database rules are smoke-tested on the database).
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { vendorBlockReason } = await import('../src/lib/vendors.ts');
const { rankBids, awardReasonNeeded } = await import('../src/lib/bid-eval.ts');
const { canScore } = await import('../src/lib/coi.ts');
const { effectivePolicy, quoteRuleCheck, splitSuspects } = await import('../src/lib/quote-policy.ts');
const { validDoc, expiringDocs } = await import('../src/lib/vendor-docs.ts');
const { prequalSuggestion, DEFAULT_CHECKS } = await import('../src/lib/prequal.ts');

const today = '2026-12-14';

test('W3-01 vendor usability: blank approval date is approved; passive and expired are blocked', () => {
  assert.equal(vendorBlockReason({ status: 'active', approved_until: null }, today), null);
  assert.deepEqual(vendorBlockReason({ status: 'passive', approved_until: null }, today), { kind: 'status', status: 'passive' });
  assert.deepEqual(vendorBlockReason({ status: 'active', approved_until: '2026-12-13' }, today), { kind: 'expired', date: '2026-12-13' });
  assert.equal(vendorBlockReason({ status: 'active', approved_until: today }, today), null);
  assert.equal(vendorBlockReason({ status: 'approved', approved_until: null }, today), null, 'legacy seed status counts as active');
});

test('W3-03 award reason: lowest selected → none; second selected → it; split award', () => {
  const ranking = [{ vendor_id: 'v1', rank: 1 }, { vendor_id: 'v2', rank: 2 }, { vendor_id: 'v3', rank: 3 }];
  assert.deepEqual(awardReasonNeeded(ranking, ['v1']), []);
  assert.deepEqual(awardReasonNeeded(ranking, ['v2']), ['v2']);
  assert.deepEqual(awardReasonNeeded(ranking, ['v1', 'v3']), ['v3']);
});

test('W3-06 COI: declaration required; conflict blocks only that vendor', () => {
  assert.equal(canScore(null, 'v1', true), false);
  assert.equal(canScore(null, 'v1', false), true);
  const d = { has_conflict: true, conflict_vendor_ids: ['v1'] };
  assert.equal(canScore(d, 'v1', true), false);
  assert.equal(canScore(d, 'v2', true), true);
  assert.equal(canScore({ has_conflict: false, conflict_vendor_ids: [] }, 'v1', true), true);
});

const policy = { currency: 'TRY', threshold_amount: 1000, min_quotes: 3, split_window_days: 30, exempt_bidding_types: ['framework', 'client_nominated'], active: true };

test('W3-04 effective policy: project row wins, else company, else none', () => {
  const p = { ...policy, project_id: 'p1', threshold_amount: 5 };
  assert.equal(effectivePolicy(policy, p), p);
  assert.equal(effectivePolicy(policy, null), policy);
  assert.equal(effectivePolicy(null, null), null);
});

test('W3-04 quote rule', () => {
  assert.deepEqual(quoteRuleCheck({ total: 5000, quotes: 0, hasRfq: false, biddingType: 'framework', policy }), { ok: true, need: null }, 'exempt type passes');
  assert.deepEqual(quoteRuleCheck({ total: 999, quotes: 0, hasRfq: false, biddingType: 'competitive', policy }), { ok: true, need: null }, 'below threshold passes');
  assert.deepEqual(quoteRuleCheck({ total: 1000, quotes: 2, hasRfq: true, biddingType: 'competitive', policy }), { ok: false, need: 'below_min_quotes' });
  assert.deepEqual(quoteRuleCheck({ total: 1000, quotes: 3, hasRfq: true, biddingType: 'competitive', policy }), { ok: true, need: null });
  assert.deepEqual(quoteRuleCheck({ total: 2000, quotes: 0, hasRfq: false, biddingType: 'competitive', policy }), { ok: false, need: 'no_rfq' });
  assert.deepEqual(quoteRuleCheck({ total: 2000, quotes: 0, hasRfq: false, policy: null }), { ok: true, need: null }, 'no policy = no rule');
  assert.deepEqual(quoteRuleCheck({ total: 2000, quotes: 0, hasRfq: false, policy: { ...policy, active: false } }), { ok: true, need: null });
});

test('W3-04 split suspects: three orders of 40% each within 20 days are flagged', () => {
  const pos = [
    { id: 'a', vendor_id: 'v', commodity: 'GEN', date: '2026-11-01', total: 400 },
    { id: 'b', vendor_id: 'v', commodity: 'GEN', date: '2026-11-10', total: 400 },
    { id: 'c', vendor_id: 'v', commodity: 'GEN', date: '2026-11-20', total: 400 },
    { id: 'd', vendor_id: 'w', commodity: 'GEN', date: '2026-11-20', total: 400 },
    { id: 'e', vendor_id: 'v', commodity: 'GEN', date: '2026-06-01', total: 400 },
  ];
  assert.deepEqual(splitSuspects(pos, policy).sort(), ['a', 'b', 'c']);
  assert.deepEqual(splitSuspects(pos.map((p) => ({ ...p, bidding_type: 'framework' })), policy), []);
  assert.deepEqual(splitSuspects(pos, null), []);
});

test('W3-07 vendor documents: company NDA covers any RFQ; RFQ NDA only its own; expired is not valid', () => {
  const company = [{ kind: 'nda', scope: 'company', valid_until: '2027-01-01' }];
  assert.equal(validDoc(company, 'nda', { rfq_id: 'r1' }, today), true);
  assert.equal(validDoc(company, 'nda', { rfq_id: 'r2', project_id: 'p' }, today), true);
  const rfq = [{ kind: 'nda', scope: 'rfq', rfq_id: 'r1', valid_until: null }];
  assert.equal(validDoc(rfq, 'nda', { rfq_id: 'r1' }, today), true);
  assert.equal(validDoc(rfq, 'nda', { rfq_id: 'r2' }, today), false);
  assert.equal(validDoc([{ kind: 'nda', scope: 'company', valid_until: '2026-12-13' }], 'nda', { rfq_id: 'r1' }, today), false);
  assert.equal(validDoc(company, 'code_of_conduct', { rfq_id: 'r1' }, today), false);
  const ex = expiringDocs([{ kind: 'iso9001', valid_until: '2027-06-01' }, { kind: 'nda', valid_until: '2027-01-05' }, { kind: 'ce', valid_until: '2026-12-01' }, { kind: 'tse', valid_until: null }], 30, today);
  assert.deepEqual(ex.map((d) => d.kind), ['ce', 'nda']);
});

test('W3-08 prequalification suggestion', () => {
  const all = DEFAULT_CHECKS.map((k) => ({ check_code: k, result: 'ok' }));
  assert.equal(prequalSuggestion(all, DEFAULT_CHECKS), 'approved');
  assert.equal(prequalSuggestion(all.slice(1), DEFAULT_CHECKS), 'incomplete');
  assert.equal(prequalSuggestion(all.map((c) => (c.check_code === 'references' ? { ...c, result: 'nok' } : c)), DEFAULT_CHECKS), 'conditional');
  assert.equal(prequalSuggestion(all.map((c) => (c.check_code === 'financials' ? { ...c, result: 'nok' } : c)), DEFAULT_CHECKS), 'rejected');
});

test('W3-16 bid rank: ties share a rank; a single bid has spread 0; gap to best in %', () => {
  const r = rankBids([{ vendor_id: 'a', total: 100 }, { vendor_id: 'b', total: 100 }, { vendor_id: 'c', total: 150 }, { vendor_id: 'd', total: 0 }]);
  assert.deepEqual(r.rows.map((x) => x.rank), [1, 1, 3, null]);
  assert.deepEqual(r.rows.map((x) => x.diffPct), [0, 0, 50, null]);
  assert.equal(r.spreadPct, 50);
  assert.equal(r.best, 100);
  const one = rankBids([{ vendor_id: 'a', total: 80 }]);
  assert.equal(one.spreadPct, 0);
  assert.equal(one.rows[0].rank, 1);
});
