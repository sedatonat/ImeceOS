import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const M = await import('../src/lib/minstock.ts');
const near = (a, b, e = 1e-3) => assert.ok(Math.abs(a - b) < e, `${a} ≈ ${b}`);

test('EOQ uses S and H; falls back to the legacy rule when inputs are missing', () => {
  near(M.eoq(1000, 100, 5), 200);
  assert.equal(M.eoq(1000, null, 5), null);
  assert.equal(M.eoq(1000, 100, 0), null);
  assert.equal(M.eoq(0, 100, 5), null);
  near(M.holdingCost(40, 25), 10);
  assert.equal(M.holdingCost(40, 25, 3), 3);
  assert.equal(M.holdingCost(null, 25), null);
  const rule = { min_qty: 10, lead_days: 5, daily_usage: 2, policy: 'eoq', reorder_qty: 0 };
  const old = M.minStockPlan(rule, { on_hand: 0 });
  assert.equal(old.q, Math.ceil(Math.max(Math.round(Math.sqrt(2 * 2 * 365 * 50)), 20)));
  assert.equal(old.eoqFallback, true);
  const neu = M.minStockPlan(rule, { on_hand: 0 }, { S: 100, H: 2 });
  assert.equal(neu.q, Math.round(Math.sqrt(2 * 730 * 100 / 2)));
  assert.equal(neu.eoqFallback, false);
  assert.equal(M.minStockPlan({ ...rule, policy: 'fixed', reorder_qty: 7 }, { on_hand: 0 }).q, 7);
});

test('z from service level and safety stock', () => {
  near(M.zForService(95), 1.6449, 1e-3);
  near(M.zForService(0.98), 2.0537, 1e-3);
  near(M.zForService(90), 1.2816, 1e-3);
  near(M.zForService(50), 0, 1e-6);
  near(M.safetyStock(2, 10, 3, 9, 0), 18);           // 2·sqrt(9·9)
  near(M.safetyStock(1, 10, 0, 4, 2), 20);           // 1·sqrt(100·4)
  assert.equal(M.safetyStock(1.6, 0, 0, 10, 0), 0);
  const s = M.suggestMin({ d: 10, sd: 3, L: 9, abc: 'B' });
  assert.equal(s.level, 95);
  assert.equal(s.ss, Math.ceil(1.6449 * 9));
  assert.equal(s.rop, Math.ceil(90 + 1.6449 * 9 - 1e-9) );
  assert.equal(M.suggestMin({ d: 0 }), null);
  assert.equal(M.suggestMin({ d: 1, sd: 1, L: 1, abc: 'A', levels: { A: 90 } }).level, 90);
});

test('ABC 80/15/5 by annual value', () => {
  assert.deepEqual(M.abcClasses([700, 100, 100, 50, 30, 20, 0]), ['A', 'A', 'B', 'B', 'C', 'C', 'C']);
  assert.deepEqual(M.abcClasses([0, 0]), ['C', 'C']);
  assert.deepEqual(M.abcClasses([10]), ['A']);
});

test('stock health and count suggestion', () => {
  const h = M.stockHealth({ onHand: 90, cons90: 90, cons365: 360, daysSinceIssue: 3 });
  assert.equal(h.cover, 90); assert.equal(h.turns, 4); assert.equal(h.dead, false);
  assert.equal(M.stockHealth({ onHand: 5, cons90: 0, cons365: 0, daysSinceIssue: 200 }).dead, true);
  assert.equal(M.stockHealth({ onHand: 5, cons90: 0, cons365: 0, daysSinceIssue: null, daysSinceReceipt: 30 }).dead, false);
  assert.equal(M.countDue('A', 40), -10);
  assert.equal(M.countDue('C', 10), 355);
  assert.equal(M.countDue('B', null), 0);
  assert.equal(M.countDue('A', 10, { A: 7 }), -3);
});
