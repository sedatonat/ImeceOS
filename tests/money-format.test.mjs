// Every figure reads "2,887,590.50", with thousands separators and two decimals (the owner's rule of 2027-01-02); what is counted is whole; the percent sign stands where the language puts it.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const { decimalInput, fmtMoney, fmtNum, fmtRate, pctText } = await import('../src/lib/format.ts');
const root = fileURLToPath(new URL('../src/', import.meta.url));
const files = readdirSync(root, { recursive: true }).filter((f) => /\.tsx?$/.test(f));
const walk = (n, f) => { f(n); ts.forEachChild(n, (c) => walk(c, f)); };
const each = (f, see) => {
  const t = readFileSync(path.join(root, f), 'utf8'), sf = ts.createSourceFile(f, t, ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  walk(sf, (n) => see(n, () => `${f}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1} ${n.getText().slice(0, 70)}`));
};

test('every figure has thousands separators and two decimals', () => {
  const plain = (v, d) => fmtMoney(v, d).replace(/[.,]/g, (c) => (c === '.' ? '.' : ','));
  assert.match(plain(2887590.5), /^2.887.590[.,]50$/);
  assert.match(plain(2887590), /^2.887.590[.,]00$/);
  assert.match(plain(12.3456, 4), /^12[.,]35$/);
  assert.match(plain(0.0345, 4), /^0[.,]0345$/, 'a very small unit price is not rounded away');
  assert.match(plain(-590.5), /^-590[.,]50$/);
  assert.equal(fmtMoney(null), '—');
  assert.equal(fmtMoney(''), '—');
  assert.match(fmtMoney(0), /^0[.,]00$/);
  assert.match(fmtNum(1250), /^1[.,]250[.,]00$/);
  assert.match(fmtNum(0.004, 3), /^0[.,]004$/);
  assert.match(fmtNum(1250, 0), /^1[.,]250$/, 'what is counted stays whole');
  assert.match(fmtRate(37.2), /^37[.,]2000$/, 'a rate of exchange has four');
  assert.match(decimalInput(5757.5), /^5[.,]757[.,]50$/);
  assert.match(decimalInput(0.123456), /^0[.,]123456$/, 'a box never rounds what is stored');
});

test('an amount is never written as a whole number', () => {
  const wrong = [];
  for (const f of files) each(f, (n, at) => {
    if (!ts.isCallExpression(n) || n.expression.getText() !== 'fmtNum') return;
    const [a, d] = n.arguments.map((x) => x.getText());
    if (d !== '0' || /i\.amount/.test(a)) return; // what is counted; i.amount of the KPI page is a number of days
    if (/price|amount|payable|balance|(net|gross|quote|est|plan)_total|provision|budget|qty|weight|hours/.test(a)) wrong.push(at());
  });
  assert.deepEqual(wrong, [], 'leave the 0 out: amounts, prices and quantities have two decimals');
});

test('the percent sign is written by pctText or stands in a translated text', () => {
  const wrong = [];
  for (const f of files) each(f, (n, at) => {
    if (ts.isJsxText(n) && n.text.startsWith('%') && ts.isJsxExpression(n.parent.children[n.parent.children.indexOf(n) - 1] ?? n)) wrong.push(at());
    if (ts.isTemplateSpan(n) && n.literal.text.startsWith('%') && /fmtNum|toLocaleString|toFixed|\bnum\(/.test(n.expression.getText()) && !/^lib\/(format|supply-chain)\.ts$/.test(f)) wrong.push(at());
  });
  assert.deepEqual(wrong, [], 'use pctText() of src/lib/format.ts: %35 in Turkish, 35% in English');
  assert.ok(['%35,00', '35.00%'].includes(pctText(35)));
});

test('the money columns of lists and reports are marked', () => {
  const wrong = [];
  for (const f of ['lib/grids.ts', 'lib/grids-wh.ts', 'lib/report-defs.ts', 'lib/report-builder.ts']) {
    const t = readFileSync(path.join(root, f), 'utf8');
    for (const m of t.matchAll(/\bn\('(\w*(?:price|amount|_total))', '[^']*'(?:, \d)?\)(?!, money)|\{ key: '(\w*(?:price|amount|_total))', label: '[^']*', type: 'num'(?!, money)/g)) wrong.push(`${f} ${m[1] ?? m[2]}`);
  }
  assert.deepEqual(wrong, []);
});
