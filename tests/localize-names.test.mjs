// Only whole values are swapped for their English names.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const code = ts.transpileModule(readFileSync(new URL('../src/lib/localize-names.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
const { localizeJson } = await import(`data:text/javascript,${encodeURIComponent(code)}`);

test('whole names are replaced, texts containing them are not', () => {
  const out = localizeJson(JSON.stringify([{ name: 'Nehir Köprüsü' }, { note: 'Nehir Köprüsü kazıkları' }]), [['Nehir Köprüsü', 'River Bridge']]);
  assert.deepEqual(JSON.parse(out), [{ name: 'River Bridge' }, { note: 'Nehir Köprüsü kazıkları' }]);
});
