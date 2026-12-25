// A number stands in its box the way the reader writes numbers, so that saving it again gives the same number:
// 98.039 from the database is "98,039" for a Turkish reader. And every typed number is read by src/lib/number.ts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('../src/', import.meta.url));
const files = readdirSync(root, { recursive: true }).filter((f) => /\.tsx?$/.test(f));
const text = (f) => readFileSync(path.join(root, f), 'utf8');
const walk = (n, f) => { f(n); ts.forEachChild(n, (c) => walk(c, f)); };
const parse = (f, t) => ts.createSourceFile(f, t, ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
const lineOf = (sf, n) => sf.getLineAndCharacterOfPosition(n.getStart()).line + 1;

/** Fields that an action file reads as numbers: num(f, 'qty'), between(f, 'days', …), readNumber(str(f, 'rate')), a short name of the file's own
 *  (`const w = (f, k) => … num(f, k)`), moneyIn(f, 'amount'), a list (`for (const k of ['labor_hours', …]) … num(f, k)`). Names built per row stand with their beginning: "a_". */
const fieldsOf = new Map();
function numbersOf(f) {
  if (fieldsOf.has(f)) return fieldsOf.get(f);
  const t = text(f), names = new Set();
  const own = [...t.matchAll(/const (\w+) = \(f: FormData, k: string\) => [^\n]*\b(?:num|moneyIn)\(f, k\)/g)].map((m) => m[1]);
  const read = `\\b(?:${['num', 'moneyIn', 'N', 'between', 'readNumber\\((?:str|S)', 'num\\(str', ...own].join('|')})\\((?:f|fd|form), `;
  for (const m of t.matchAll(new RegExp(`${read}'(\\w+)'`, 'g'))) names.add(m[1]);
  for (const m of t.matchAll(new RegExp(`${read}(?:\`([^\`$]+)\\$\\{|'([^']+)' \\+)`, 'g'))) names.add(m[1] ?? m[2]);
  for (const m of t.matchAll(/for \(const (\w+) of \[([^\]]*)\](?: as const)?\)([^\n]*)/g)) if (new RegExp(`${read}${m[1]}\\)`).test(m[3])) for (const k of m[2].matchAll(/'(\w+)'/g)) names.add(k[1]);
  for (const m of t.matchAll(/\.startsWith\([`']([^`'$]+)(?:\$\{[^`]*)?[`']\)([^\n]*(?:\n[^\n]*)?)/g)) if (new RegExp(`${read}k\\)`).test(m[2])) names.add(m[1]);
  fieldsOf.set(f, names);
  return names;
}
/** The name of a box, or its beginning when it is built per row: {`a_${l.id}`} is "a_". */
const nameOf = (raw) => /^[`'][^`'$]*(?=\$\{|' \+)/.exec(raw)?.[0].slice(1) ?? raw.replace(/^['"]|['"]$/g, '');
/** The files with actions that a page brings in. */
const actionsOf = (f, t) => [...t.matchAll(/from '((?:@\/|\.{1,2}\/)[^']*actions)'/g)].map(([, s]) => {
  const base = s.startsWith('@/') ? s.slice(2) : path.posix.join(path.posix.dirname(f), s);
  return [`${base}.ts`, `${base}.tsx`].find((x) => existsSync(path.join(root, x)));
}).filter(Boolean);

const SHOWN = /\b(numberInput|amountInput)\(/;
/** Values that need no writing style: a fixed whole number, or text that the reader typed a moment ago (the address of the page). */
const PLAIN = /^(['"]?\d+['"]?|(sp|searchParams|g)\b.*|\w+ \? '\d+' : '\d+'|.*=== '\w+' \? '\d+' : '\d+')$/;
/** Digits that are no quantity: tax and identity numbers, a month. */
const CODES = /tckn|vkn|_no$|^ay$/;

test('a box with a stored number shows it in the language of the reader', () => {
  const raw = [];
  for (const f of files.filter((x) => x.endsWith('.tsx'))) {
    const t = text(f); if (!/<input|<textarea/.test(t)) continue;
    const numeric = new Set(actionsOf(f, t).flatMap((a) => [...numbersOf(a)]));
    const sf = parse(f, t);
    walk(sf, (n) => {
      if (!(ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n)) || n.tagName.getText() !== 'input') return;
      const a = Object.fromEntries(n.attributes.properties.filter(ts.isJsxAttribute).map((x) => [x.name.getText(), !x.initializer ? '' : ts.isJsxExpression(x.initializer) ? x.initializer.expression?.getText() ?? '' : `'${x.initializer.text}'`]));
      const name = nameOf(a.name ?? ''), value = a.defaultValue;
      if (/number/.test(a.type ?? '')) { // the browser's own number box: whole numbers only, it writes decimals its own way
        if (/any|\d*\.\d/.test(a.step ?? '')) raw.push(`${f}:${lineOf(sf, n)} ${name}: use inputMode="decimal" instead of type="number"`);
        return;
      }
      if (!value || /hidden|checkbox|radio|date|time/.test(a.type ?? '') || SHOWN.test(value) || PLAIN.test(value) || CODES.test(name)) return;
      if (/decimal|numeric/.test(a.inputMode ?? '') || numeric.has(name)) raw.push(`${f}:${lineOf(sf, n)} ${name} = ${value.slice(0, 60)}`);
    });
  }
  assert.deepEqual(raw, [], 'use numberInput() of src/lib/number.ts');
});

/** Boxes with money. In the English interface "100.000" would be read as a hundred by num(); moneyIn() knows that an amount has two decimals at most. Unit prices (also the price of a litre, fuel_amount), percentages and rates of exchange may have three: they stay with num(). */
const MONEY = new RegExp(`^(${['amount', 'other_deductions', 'ordering_cost', 'winner_amount', 'vendor_balance', 'our_balance', 'withholding', 'retention', 'wage', 'tax', 'sgk_floor', 'sgk_ceiling', 'severance_ceiling', 'revenue_amount', 'rom_revenue', 'rom_cost',
  'refund', 'provision', 'price_escalation', 'premium', 'paid_amount', 'original_amount', 'opening_amount', 'net_amount', 'net', 'min_wage_gross', 'min_amount', 'list_rent', 'list_price', 'interest', 'hour_cost', 'etc_amount', 'est_amount', 'escalation_amount', 'deposit',
  'deductions', 'debit', 'credit', 'day_price', 'cost_impact', 'cost_amount', 'cost', 'cost_est', 'certified_amount', 'budget', 'budget_from', 'bond_amount', 'approved_changes', 'amount_fc', 'advances', 'advance_deduction', 'advance_amount', 'advance_recovery', 'additions',
  'actual_amount', 'base', 'manual_value', 'fee', 'gate_threshold', 'labour_rate', 'purchase_cost', 'deduct_amount', 'rate_day', 'rate_hour', 'rate_month', 'rate_standby_hour', '(cost|charge|upto|br_upto)_\\$.*', '\\w+_amount'].join('|')})$`);

test('an amount of money is read as money', () => {
  const plain = [];
  for (const f of files) { const t = text(f); for (const m of t.matchAll(/\b(?:num|N|between)\((?:f|fd|form), ?['`]([^'`]+)['`]/g)) if (MONEY.test(m[1]) && m[1] !== 'fuel_amount') plain.push(`${f}:${t.slice(0, m.index).split('\n').length} ${m[1]}`); }
  assert.deepEqual(plain, [], 'use moneyIn() of src/lib/form.ts');
});

test('typed numbers are read in one place', () => {
  const own = [];
  for (const f of files) {
    if (/^lib\/(number|fx-tcmb)\.ts$/.test(f)) continue; // the central bank's file is written by a machine, always with a point
    const t = text(f);
    for (const m of t.matchAll(/\.replace\((?:','|\/,\/g?), ?'\.'\)/g)) own.push(`${f}:${t.slice(0, m.index).split('\n').length} ${m[0]}`);
    if (!/FormData/.test(t)) continue;
    const sf = parse(f, t);
    // a choice from a list may be read with Number(); a box that somebody typed into may not
    walk(sf, (n) => { if (ts.isCallExpression(n) && /^(Number|parseFloat|parseInt)$/.test(n.expression.getText()) && /\b(f|fd|form|data|formData)\.get\(/.test(n.arguments[0]?.getText() ?? '')) own.push(`${f}:${lineOf(sf, n)} ${n.getText().slice(0, 60)}`); });
  }
  assert.deepEqual(own, [], 'use parseNumber, parseMoney or parseSmall of src/lib/number.ts, or num() of src/lib/form.ts');
});
