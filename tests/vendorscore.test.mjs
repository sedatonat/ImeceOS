// Vendor scorecard (no price), KPI target status and risk levels: pure functions.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const v = await import('../src/lib/vendorscore.ts');

test('quality: PPM and NCR lower the score; no data gives null', () => {
  assert.equal(v.qualityScore({ received_qty: 0, ncr_count: 0 }), null);
  assert.equal(v.qualityScore({ received_qty: 100, ppm: 0, ncr_count: 0 }), 100);
  assert.equal(v.qualityScore({ received_qty: 100, ppm: 1000, ncr_count: 2 }), 80);
  assert.equal(v.qualityScore({ received_qty: 100, ppm: 0, ncr_count: 20 }), 60);
  assert.equal(v.qualityScore({ received_qty: 1, ppm: 1e6, ncr_count: 0 }), 0);
});

test('delivery: OTIF preferred over on-time', () => {
  assert.equal(v.deliveryScore({ otif_pct: 70, on_time_pct: 90 }), 70);
  assert.equal(v.deliveryScore({ on_time_pct: 90 }), 90);
  assert.equal(v.deliveryScore({}), null);
});

test('ratings 1–5 map to 0–100', () => {
  assert.equal(v.ratingScore([1]), 0);
  assert.equal(v.ratingScore([5, 5]), 100);
  assert.equal(v.ratingScore([3]), 50);
  assert.equal(v.ratingScore([]), null);
  assert.equal(v.ratingScore([0, 9]), null);
});

test('weighted score re-normalises missing criteria and sets the band', () => {
  const w = { ...v.DEFAULT_WEIGHTS };
  const a = v.weightedScore({ quality: 100, delivery: 50 }, w);
  assert.equal(a.score, 75); assert.equal(a.band, 'approved'); assert.deepEqual(a.used, ['quality', 'delivery']);
  assert.equal(v.weightedScore({}, w).score, null);
  assert.equal(v.weightedScore({ quality: 90, delivery: 90, hse: 90 }, w).band, 'preferred');
  assert.equal(v.weightedScore({ quality: 40 }, w).band, 'watch');
  assert.equal(v.weightedScore({ quality: 100, hse: 0 }, { ...w, hse: 0 }).score, 100);
});

test('band edges', () => {
  assert.equal(v.band(85), 'preferred'); assert.equal(v.band(84.9), 'approved'); assert.equal(v.band(60), 'approved'); assert.equal(v.band(59.9), 'watch'); assert.equal(v.band(null), null);
});

test('weights: category row beats company default, which beats built-in', () => {
  const rows = [
    { category_code: null, w_quality: 50, w_delivery: 50, w_hse: 0, w_documents: 0, w_service: 0, band_preferred: 90, band_approved: 70 },
    { category_code: 'PIP', w_quality: 10, w_delivery: 10, w_hse: 10, w_documents: 10, w_service: 60, band_preferred: 80, band_approved: 50 },
  ];
  assert.equal(v.pickWeights(rows, ['pip']).service, 60);
  assert.equal(v.pickWeights(rows, ['ELE']).quality, 50);
  assert.equal(v.pickWeights([], ['ELE']).quality, 30);
});

test('scorecard combines facts and ratings', () => {
  const s = v.scorecard({ received_qty: 10, ppm: 0, ncr_count: 0, otif_pct: 80 }, [{ criterion: 'hse', score: 5 }, { criterion: 'service', score: 1 }]);
  assert.equal(s.parts.quality, 100); assert.equal(s.parts.delivery, 80); assert.equal(s.parts.hse, 100); assert.equal(s.parts.service, 0); assert.equal(s.parts.documents, null);
  assert.equal(s.score, Math.round(((30 * 100 + 30 * 80 + 15 * 100 + 10 * 0) / 85) * 10) / 10);
});

test('RAG against a target, both directions', () => {
  assert.equal(v.rag(92, 90), 'g'); assert.equal(v.rag(85, 90), 'a'); assert.equal(v.rag(70, 90), 'r');
  assert.equal(v.rag(10, 14, 'lower', 3), 'g'); assert.equal(v.rag(16, 14, 'lower', 3), 'a'); assert.equal(v.rag(20, 14, 'lower', 3), 'r');
  assert.equal(v.rag(null, 90), null); assert.equal(v.rag(50, null), null);
});

test('stdev, quarter and risk level', () => {
  assert.equal(v.stdev([5]), null);
  assert.equal(v.stdev([2, 4, 4, 4, 5, 5, 7, 9]).toFixed(3), '2.138');
  assert.equal(v.quarterOf(new Date(2026, 10, 3)), '2026-Q4');
  assert.equal(v.riskLevel(25), 'high'); assert.equal(v.riskLevel(8), 'medium'); assert.equal(v.riskLevel(4), 'low');
});
