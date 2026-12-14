// Only whole values are swapped for their English names.
import test from 'node:test';
import assert from 'node:assert/strict';
import './load.mjs';

const { localizeJson } = await import('../src/lib/localize-names.ts');

test('whole names are replaced, texts containing them are not', () => {
  const out = localizeJson(JSON.stringify([{ name: 'Nehir Köprüsü' }, { note: 'Nehir Köprüsü kazıkları' }]), [['Nehir Köprüsü', 'River Bridge']]);
  assert.deepEqual(JSON.parse(out), [{ name: 'River Bridge' }, { note: 'Nehir Köprüsü kazıkları' }]);
});
