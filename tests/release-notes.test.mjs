import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { RELEASES, latestRev, shouldNotify, readSeen, writeSeen } = await import('../src/lib/release-notes.ts');
const { TR } = await import('../src/locales/tr/index.ts');

test('release list is newest first, revs unique, dates ISO, Turkish present', () => {
  for (let i = 1; i < RELEASES.length; i++) {
    assert.ok(RELEASES[i - 1].rev > RELEASES[i].rev);
    assert.ok(RELEASES[i - 1].date >= RELEASES[i].date);
  }
  for (const r of RELEASES) { assert.match(r.date, /^\d{4}-\d{2}-\d{2}$/); assert.ok(TR[r.note], r.note); }
  assert.equal(latestRev(), RELEASES[0].rev);
});

test('first visit only records; a newer rev notifies once', () => {
  assert.equal(shouldNotify(8, null), false);
  assert.equal(shouldNotify(8, 8), false);
  assert.equal(shouldNotify(8, 7), true);
  assert.equal(shouldNotify(8, 9), false);
  assert.equal(shouldNotify(8, 7, []), false);
});

test('seen rev round-trips through storage', () => {
  const m = new Map();
  const store = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v) };
  assert.equal(readSeen(store), null);
  writeSeen(8, store);
  assert.equal(m.get('imeceos.release.seenRev'), '8');
  assert.equal(readSeen(store), 8);
  assert.equal(readSeen({ getItem: () => { throw new Error('x'); } }), null);
});
