// A refused save must leave nothing behind: what the person typed is checked before the first row is written.
// Otherwise the rows above the wrong one are stored, or an empty record stays and the next try makes a second one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import ts from 'typescript';

const root = new URL('../src/', import.meta.url);
const WRITE = /^(insert|update|upsert|delete)$/, ASIDE = /audit|_history|_events|notifications/;

const walk = (n, f) => { f(n); ts.forEachChild(n, (c) => walk(c, f)); };
/** Writes to a table of the database: `supabase.from('x').insert(...)`. */
const isWrite = (n) => ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && WRITE.test(n.expression.name.text)
  && /\bfrom\(\s*['"`]/.test(n.expression.expression.getText()) && !ASIDE.test(n.expression.expression.getText());
/** `if (...) fail(tx(...))` with its condition, unless it passes on what the database answered. */
function refusal(n, top) {
  if (!ts.isCallExpression(n) || n.expression.getText() !== 'fail' || !/^(tx\(|['"`])/.test(n.arguments[0]?.getText() ?? '')) return null;
  let q = n; while (q !== top && !ts.isIfStatement(q)) q = q.parent;
  return ts.isIfStatement(q) && !/error|\bok\b|^e\d?$/i.test(q.expression.getText()) ? { n, why: q.expression.getText() } : null;
}
/** A typed number, which is refused when it cannot be read. */
const reading = (n) => (ts.isCallExpression(n) && /^(num|N|readNumber|between)$/.test(n.expression.getText()) && n.arguments.length > 0 && !/^\d/.test(n.arguments[0].getText()) ? { n, why: n.getText().slice(0, 60) } : null);
const names = (n) => { const out = []; walk(n, (x) => { if ((ts.isBindingElement(x) || ts.isVariableDeclaration(x)) && ts.isIdentifier(x.name)) out.push(x.name.text); }); return out; };

/** Checks that come too late in one source text: `line: condition`. */
export function late(text, file = 'x.ts') {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true), out = new Set();
  const line = (n) => sf.getLineAndCharacterOfPosition(n.getStart()).line + 1;
  walk(sf, (n) => {
    // a loop over the typed rows that writes one row and may refuse the next
    if (ts.isForOfStatement(n) || ts.isForStatement(n) || ts.isForInStatement(n)) {
      let write = false; const stops = [];
      walk(n.statement, (m) => { write ||= isWrite(m); const r = refusal(m, n) ?? reading(m); if (r) stops.push(r); });
      if (write) stops.forEach((r) => out.add(`${line(r.n)}: ${r.why}`));
    }
    // a check in a later statement of the same block, on something known before the write
    if (ts.isBlock(n)) {
      let since = null;
      for (const st of n.statements) {
        if (since) {
          const known = (text) => since.some((x) => new RegExp(`(^|[^\\w.])${x}\\b`).test(text));
          walk(st, (m) => { const r = refusal(m, st); if (r && !known(r.why)) out.add(`${line(r.n)}: ${r.why}`); const t = reading(m); if (t) out.add(`${line(t.n)}: ${t.why}`); });
          if (/\bawait\b/.test(st.getText()) || known(st.getText())) since.push(...names(st)); // what was read afterwards may be checked afterwards
        }
        else if (!ts.isIfStatement(st) && !ts.isSwitchStatement(st) && !ts.isReturnStatement(st)) { let w = false; walk(st, (m) => { w ||= isWrite(m); }); if (w) since = names(st); }
      }
    }
  });
  return [...out];
}

test('the search itself', () => {
  const act = (body) => `export async function save(f) { ${body} }`;
  assert.deepEqual(late(act("if (!f.get('a')) fail(tx('A')); const { error } = await s.from('t').insert({}); if (error) fail(error.message);")), []);
  assert.equal(late(act("const { error } = await s.from('t').insert({}); if (!f.get('a')) fail(tx('A'));")).length, 1, 'the record is there already');
  assert.equal(late(act("await s.from('t').insert({}); const a = f.get('a'), b = f.get('b'); if (a > b) fail(tx('A after B'));")).length, 1, 'read from the form too late');
  assert.deepEqual(late(act("const { data } = await s.from('t').update({}).select('id'); if (!data?.length) fail(tx('You may not.'));")), [], 'what the write itself answered');
  assert.equal(late(act("for (const l of lines) { if (v(l) > 100) fail(tx('Too much')); await s.from('t').update({}).eq('id', l.id); }")).length, 1);
  assert.deepEqual(late(act("for (const l of lines) if (v(l) > 100) fail(tx('Too much')); for (const l of lines) await s.from('t').update({}).eq('id', l.id);")), []);
  assert.equal(late(act("await s.from('t').insert({}); await s.from('l').insert({ qty: num(f, 'qty') });")).length, 1, 'a number that cannot be read is refused too');
  assert.equal(late(act("for (const id of ids) await s.from('t').update({ qty: readNumber(f.get(id)) }).eq('id', id);")).length, 1);
  assert.deepEqual(late(act("const qty = num(f, 'qty'); await s.from('t').insert({}); await s.from('l').insert({ qty });")), []);
});

test('no action refuses a typed value after it has begun to write', () => {
  const found = readdirSync(root, { recursive: true }).filter((f) => /\.tsx?$/.test(f))
    .flatMap((f) => { const t = readFileSync(new URL(f, root), 'utf8'); return /\bfail\(/.test(t) ? late(t, f).map((x) => `${f}:${x}`) : []; });
  assert.deepEqual(found, []);
});
