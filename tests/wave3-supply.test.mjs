// Wave 3 · supply: MR stock / duplicate check, lessons learned match, expiry (FEFO, buckets, shelf life). Pure functions.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const s = await import('../src/lib/mr-supply.ts');
const l = await import('../src/lib/lessons.ts');
const e = await import('../src/lib/expiry.ts');

test('MR supply: all zero gives no hit, free stock 12 gives one hit', () => {
  assert.deepEqual(s.supplyHits({ open_mr_qty: 0, open_po_qty: 0, free_qty_project: 0, free_qty_central: 0 }), []);
  assert.deepEqual(s.supplyHits(null), []);
  assert.deepEqual(s.supplyHits({ open_mr_qty: 0, open_po_qty: '0', free_qty_project: '12', free_qty_central: null }), [{ kind: 'own_stock', qty: 12, ref: 'free_qty_project' }]);
  assert.equal(s.supplyHits({ open_mr_qty: 3, open_po_qty: 5, free_qty_project: 0, free_qty_central: 2 }).length, 3);
});

test('MR supply: a reason is needed only when there is a hit', () => {
  assert.equal(s.needsReason({ free_qty_project: 12 }), true);
  assert.equal(s.needsReason({ free_qty_project: 12, stock_check_reason: '  ' }), true);
  assert.equal(s.needsReason({ free_qty_project: 12, stock_check_reason: 'reserved for unit 2' }), false);
  assert.equal(s.needsReason({ free_qty_project: 0 }), false);
});

test('lessons: category match, vendor match, drafts left out', () => {
  const L = [
    { id: 'a', status: 'published', category_codes: ['PIPE'], vendor_id: null },
    { id: 'b', status: 'published', category_codes: [], vendor_id: 'v1' },
    { id: 'c', status: 'draft', category_codes: ['PIPE'], vendor_id: 'v1' },
    { id: 'd', status: 'review', category_codes: ['PIPE'] },
    { id: 'e', status: 'embedded', category_codes: ['valve'] },
  ];
  assert.deepEqual(l.matchLessons(L, { categoryCodes: ['pipe'] }).map((x) => x.id), ['a']);
  assert.deepEqual(l.matchLessons(L, { vendorIds: ['v1'] }).map((x) => x.id), ['b']);
  assert.deepEqual(l.matchLessons(L, { categoryCodes: ['VALVE', null], vendorIds: ['v1'] }).map((x) => x.id), ['b', 'e']);
  assert.deepEqual(l.matchLessons(L, {}), []);
});

test('lessons: codes and 5 whys from form text', () => {
  assert.deepEqual(l.parseCodes('pipe, valve; PIPE\nflange'), ['PIPE', 'VALVE', 'FLANGE']);
  assert.deepEqual(l.parseWhys('1. late drawing\n\n2) no check\nc\nd\ne\nf'), ['late drawing', 'no check', 'c', 'd', 'e']);
});

test('expiry: FEFO order, undated last, stable', () => {
  const lots = [{ id: 1, expiry_date: '2027-05-01' }, { id: 2, expiry_date: null }, { id: 3, expiry_date: '2026-01-01' }, { id: 4, expiry_date: '2027-05-01' }];
  assert.deepEqual(e.fefoOrder(lots).map((x) => x.id), [3, 1, 4, 2]);
});

test('expiry: bucket boundaries 30 / 60 / 90', () => {
  assert.equal(e.expiryBucket(-1), 'expired');
  assert.equal(e.expiryBucket(0), '30');
  assert.equal(e.expiryBucket(30), '30');
  assert.equal(e.expiryBucket(31), '60');
  assert.equal(e.expiryBucket(60), '60');
  assert.equal(e.expiryBucket(61), '90');
  assert.equal(e.expiryBucket(90), '90');
  assert.equal(e.expiryBucket(91), 'later');
  assert.equal(e.expiryBucket(null), 'later');
});

test('expiry: shelf life warning when expiry is before project end', () => {
  assert.equal(e.shelfLifeWarning('2027-01-01', '2027-06-30'), true);
  assert.equal(e.shelfLifeWarning('2027-06-30', '2027-06-30'), false);
  assert.equal(e.shelfLifeWarning('2028-01-01', '2027-06-30'), false);
  assert.equal(e.shelfLifeWarning('', '2027-06-30'), false);
  assert.equal(e.shelfLifeWarning('2027-01-01', null), false);
});

test('expiry: earlier lot of the same material is detected', () => {
  const a = { key: 'X', expiry_date: '2027-01-01' }, b = { key: 'X', expiry_date: '2026-06-01' }, c = { key: 'Y', expiry_date: '2025-01-01' };
  const same = (p, q) => p.key === q.key;
  assert.equal(e.earlierLotExists(a, [a, b, c], same), true);
  assert.equal(e.earlierLotExists(b, [a, b, c], same), false);
});

test('lessons: prefilled draft link', () => {
  const h = l.lessonDraftHref({ source: 'ncr', source_ref: 'NCR-2026-0001', title: 'Weld & paint', vendor_id: null });
  assert.equal(h, '/app/site/ders?yeni=1&f_source=ncr&f_source_ref=NCR-2026-0001&f_title=Weld+%26+paint');
});
