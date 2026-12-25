// Amounts of money read "2,887,590.50" or "2,887,590", never "2,887,590.5"; the percent sign stands where the language puts it.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const { fmtMoney, pctText } = await import('../src/lib/format.ts');
const root = fileURLToPath(new URL('../src/', import.meta.url));
const files = readdirSync(root, { recursive: true }).filter((f) => /\.tsx?$/.test(f));
const walk = (n, f) => { f(n); ts.forEachChild(n, (c) => walk(c, f)); };
const each = (f, see) => {
  const t = readFileSync(path.join(root, f), 'utf8'), sf = ts.createSourceFile(f, t, ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  walk(sf, (n) => see(n, () => `${f}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1} ${n.getText().slice(0, 70)}`));
};

test('an amount has no decimals or at least two', () => {
  const plain = (v, d) => fmtMoney(v, d).replace(/[.,]/g, (c) => (c === '.' ? '.' : ','));
  assert.match(plain(2887590.5), /^2.887.590[.,]50$/);
  assert.match(plain(2887590), /^2.887.590$/);
  assert.match(plain(12.3456, 4), /^12[.,]3456$/);
  assert.match(plain(12.5, 4), /^12[.,]50$/);
  assert.match(plain(12.001), /^12$/, 'less than half a cent is a whole amount');
  assert.match(plain(-590.5), /^-590[.,]50$/);
  assert.equal(fmtMoney(null), '—');
  assert.equal(fmtMoney(''), '—');
  assert.equal(fmtMoney(0), '0');
});

test('amounts are written with fmtMoney', () => {
  const wrong = [];
  for (const f of files) each(f, (n, at) => {
    if (!ts.isCallExpression(n) || n.expression.getText() !== 'fmtNum') return;
    const [a, d] = n.arguments.map((x) => x.getText());
    if (/^[013]$/.test(d ?? '')) return; // rounded on purpose, or a quantity
    const price = /price/.test(a), money = /amount|payable|balance|(net|gross|quote|est|plan)_total|provision|budget/.test(a);
    if (price || (money && !/qty|pct|weight|hours|\* 100/.test(a))) wrong.push(at());
  });
  assert.deepEqual(wrong, [], 'use fmtMoney() of src/lib/format.ts');
});

test('the percent sign is written by pctText or stands in a translated text', () => {
  const wrong = [];
  for (const f of files) each(f, (n, at) => {
    if (ts.isJsxText(n) && n.text.startsWith('%') && ts.isJsxExpression(n.parent.children[n.parent.children.indexOf(n) - 1] ?? n)) wrong.push(at());
    if (ts.isTemplateSpan(n) && n.literal.text.startsWith('%') && /fmtNum|toLocaleString|toFixed|\bnum\(/.test(n.expression.getText()) && !/^lib\/(format|supply-chain)\.ts$/.test(f)) wrong.push(at());
  });
  assert.deepEqual(wrong, [], 'use pctText() of src/lib/format.ts: %35 in Turkish, 35% in English');
  assert.ok(['%35', '35%'].includes(pctText(35)));
});

test('the money columns of lists and reports are marked', () => {
  const wrong = [];
  for (const f of ['lib/grids.ts', 'lib/grids-wh.ts', 'lib/report-defs.ts', 'lib/report-builder.ts']) {
    const t = readFileSync(path.join(root, f), 'utf8');
    for (const m of t.matchAll(/\bn\('(\w*(?:price|amount|_total))', '[^']*'(?:, \d)?\)(?!, money)|\{ key: '(\w*(?:price|amount|_total))', label: '[^']*', type: 'num'(?!, money)/g)) wrong.push(`${f} ${m[1] ?? m[2]}`);
  }
  assert.deepEqual(wrong, []);
});
