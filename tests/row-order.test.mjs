// The database gives rows in another order after one of them was changed. A list whose rows carry a form, a box or a
// button of their own therefore asks for an order, or is sorted: otherwise the row jumps away under the reader's hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('../src/', import.meta.url));
const walk = (n, f) => { f(n); ts.forEachChild(n, (c) => walk(c, f)); };
/** A question to the database that brings several rows and names no order. */
const unordered = (q) => /\bfrom\('\w+'\)/.test(q) && !/\.order\(|\.sort\(|\.maybeSingle\(|\.single\(|head: true|\.rpc\(/.test(q) && q.match(/\bfrom\('(\w+)'\)/)[1];

/** The names a page gives to rows without an order: { data: lines } = await …, [{ data: a }, { data: b }] = await Promise.all([…, …]). */
function rowsOf(sf) {
  const names = new Map();
  const note = (name, q) => { const table = name && unordered(q); if (table) names.set(name, table); };
  const nameIn = (n) => (ts.isIdentifier(n) ? n.text : ts.isObjectBindingPattern(n) ? n.elements.find((e) => (e.propertyName ?? e.name).getText() === 'data')?.name.getText() : null);
  walk(sf, (n) => {
    if (!ts.isVariableDeclaration(n) || !n.initializer || !/\.select\(/.test(n.initializer.getText())) return;
    if (!ts.isArrayBindingPattern(n.name)) return note(nameIn(n.name), n.initializer.getText());
    let list = null;
    walk(n.initializer, (x) => { if (!list && ts.isArrayLiteralExpression(x) && x.elements.length === n.name.elements.length) list = x; });
    if (list) n.name.elements.forEach((e, i) => { if (ts.isBindingElement(e)) note(nameIn(e.name), list.elements[i].getText()); });
  });
  return names;
}

test('rows with a form, a box or a button of their own stand in a lasting order', () => {
  const found = [];
  for (const f of readdirSync(root, { recursive: true }).filter((x) => x.endsWith('.tsx'))) {
    const t = readFileSync(path.join(root, f), 'utf8');
    if (!/\.select\(/.test(t) || !/<form|ActionButton/.test(t)) continue;
    const sf = ts.createSourceFile(f, t, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX), names = rowsOf(sf);
    walk(sf, (n) => {
      if (!ts.isCallExpression(n) || !ts.isPropertyAccessExpression(n.expression) || n.expression.name.text !== 'map') return;
      const list = n.expression.expression.getText(), name = list.match(/^[([.\s]*(\w+)/)?.[1];
      if (!names.has(name) || /\.sort\(/.test(list) || !/<form|<input|defaultValue|ActionButton/.test(n.arguments[0]?.getText() ?? '')) return;
      if (new RegExp(`\\b${name}[^;\\n]{0,40}\\.sort\\(`).test(t)) return;
      found.push(`${f}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1} ${name} (${names.get(name)})`);
    });
  }
  assert.deepEqual(found, [], 'give the question an .order(…) that ends with a unique column, or sort the rows');
});
