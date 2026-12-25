// The side menu draws a circle for an icon it does not know: every name in the menu must stand in its list.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
const known = new Set(read('components/Sidebar.tsx').match(/^const I = \{([^}]*)\}/m)[1].split(',').map((x) => x.split(':')[0].trim()).filter(Boolean));

test('every icon of the menu is known to the side menu', () => {
  const names = ['lib/apps.ts', 'app/app/layout.tsx'].flatMap((f) => [...read(f).matchAll(/icon: '([A-Za-z0-9]+)'/g)].map((m) => m[1]));
  assert.ok(names.length > 80, 'the names are found');
  assert.deepEqual([...new Set(names)].filter((n) => !known.has(n)), []);
});
