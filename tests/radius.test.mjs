import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? files(join(d, e.name)) : /\.(tsx|css)$/.test(e.name) ? [join(d, e.name)] : []);

test('corner sizes come from src/app/radius.css only', () => {
  const bad = files('src').filter((f) => !f.endsWith('radius.css'))
    .filter((f) => /rounded(-[a-z]+)?-\[\d+px\]|\.btn[^{]*\{[^}]*border-radius:\s*\d/.test(readFileSync(f, 'utf8')));
  assert.deepEqual(bad, []);
});
