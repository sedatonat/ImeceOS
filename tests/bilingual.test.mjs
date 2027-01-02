// Every interface text must exist in both languages: English in the code (tx/L), Turkish in src/locales/tr.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { freshDb } from './db.mjs';

const { TR } = await import('../src/locales/tr/index.ts');
const root = fileURLToPath(new URL('../', import.meta.url));
const walk = (d) => readdirSync(d).flatMap((f) => { const p = `${d}/${f}`; return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(f) ? [p] : []; });
const files = walk(`${root}src`).filter((f) => !f.includes('/locales/'));

// Text that is the same in both languages: codes and abbreviations (all capitals), units, brand and product
// names, query syntax, file names, and the two-language screens shown before a language can be read.
const SAME = /İmeceOS|İmece|MS Project XML|supabase\/(migrations\/)?(?=\S)|\b[A-Z][A-Z0-9]+s?\b|\b(MS Project XML|kg|km|lt|cm|mm|rev|Rev|Cc|Excel|ImeceOS|GitHub|Incoterms|Primavera|MS Project|AirTag|Kraljic|Procore|Admin|Model|Normal|Risk|Net|Min|min|Max|risk|updated|due|now\(\)|Tag|Transmittal|transmittal|Checklist|Esc|English|Türkçe|AND|ORDER BY|space IN|space =|assignee = currentUser\(\)|updated = -1d|due now\(\)|currentUser\(\), now\(\), endOfWeek\(\)|seed_\w+\.sql|\w+\.sql|IPA-|A10FS\+2|A10, A20SS\+2|40FR|20DC|40DC|40HC|20OT|40OT|20RF|-7d)(?![A-Za-zçğıöşüÇĞİÖŞÜ])/g;
const BILINGUAL = ['src/app/global-error.tsx'];
const ATTRS = /^(placeholder|title|alt|aria-label|label|sub|hint|empty|subtitle|description|kicker|confirm|message|heading|caption)$/;
const ATTR_SAME = /^(TR\.\.|34ABC123|EDOC_COMPANY|Mersin|Program|Gantt|English|Türkçe|.*[0-9].*|space = .*|Teltonika, Apple…|UOS&D)$/;

const LABEL = /^([A-Z][a-z’'-]+|[A-Za-z][A-Za-z’'-]*(,? [A-Za-z’'?.-]+)+|[A-Z“][^<>{}]* [a-z]{2,}[^<>{}]*)$/;
const found = { missing: [], text: [], locale: [], ids: [] };
for (const f of files) {
  const rel = f.slice(root.length);
  const sf = ts.createSourceFile(f, readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const at = (n, s) => `${rel}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1} ${JSON.stringify(s)}`;
  const lits = (e) => !e ? [] : ts.isStringLiteralLike(e) ? [e] : ts.isConditionalExpression(e) ? [...lits(e.whenTrue), ...lits(e.whenFalse)] : ts.isParenthesizedExpression(e) ? lits(e.expression) : [];
  const words = (s) => /\b(PB|KDV)\b/.test(s) || /[A-Za-zçğıöşüÇĞİÖŞÜ]{2,}/.test(s.replace(/&\w+;|-\d+d\b/g, ' ').replace(SAME, ' '));
  const visit = (n) => {
    if (ts.isCallExpression(n) && n.expression.getText() === 'tx')
      for (const l of lits(n.arguments[0])) if (!(l.text in TR) && /[A-Za-z]{2}/.test(l.text)) found.missing.push(at(l, l.text));
    if (!BILINGUAL.includes(rel)) {
      if (ts.isJsxText(n) && words(n.text)) found.text.push(at(n, n.text.trim()));
      if (ts.isJsxAttribute(n) && ATTRS.test(n.name.getText()) && n.initializer)
        for (const l of lits(ts.isStringLiteral(n.initializer) ? n.initializer : n.initializer.expression)) if (words(l.text) && !ATTR_SAME.test(l.text)) found.text.push(at(l, l.text));
    }
    // L() translates every text it reads. A code in capitals is left alone in a list; one in small letters with a space ('open it') would change in Turkish, and nothing would be found under it.
    if (ts.isCallExpression(n) && /^LC?$/.test(n.expression.getText()) && n.arguments.length) {
      const look = (m) => {
        const first = ts.isArrayLiteralExpression(m) && m.elements.length > 1 && ts.isArrayLiteralExpression(m.parent) ? m.elements[0] : ts.isPropertyAssignment(m) && ts.isArrayLiteralExpression(m.parent.parent) && /^(k|key|code|id|kind|stage|status|type|value)$/.test(m.name.getText()) ? m.initializer : null;
        if (first && ts.isStringLiteralLike(first) && /^[a-z]+ /.test(first.text)) found.ids.push(at(first, first.text));
        ts.forEachChild(m, look);
      };
      look(n.arguments[0]);
      // Its labels need a Turkish row like every tx() text. Functions in the list are not translated, `en` holds the English name on purpose, class names are no words.
      const label = (m) => {
        if (ts.isArrowFunction(m) || ts.isFunctionExpression(m) || (ts.isCallExpression(m) && m !== n) || (ts.isPropertyAssignment(m) && m.name.getText() === 'en')) return;
        if (ts.isStringLiteralLike(m) && !(ts.isPropertyAssignment(m.parent) && m.parent.name === m) && !(m.text in TR) && LABEL.test(m.text) && !/(^| )(text|border|bg)-|^(As-built|GPS tracker|Lowbed|Video|Epic|NDT · penetrant \(PT\)|NO rev REV .*)$/.test(m.text)) found.missing.push(at(m, m.text));
        ts.forEachChild(m, label);
      };
      label(n.arguments[0]);
    }
    // Dates and numbers shown to the user follow uiLocale(). Search / sort folding with a fixed locale is fine.
    if (ts.isCallExpression(n) && /\.toLocale(Date|Time)?String$/.test(n.expression.getText())) {
      const [loc, opt] = n.arguments;
      if (loc && ts.isStringLiteral(loc) && opt && /weekday|month: '(short|long)'/.test(opt.getText())) found.locale.push(at(n, n.getText()));
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
}

test('every tx() text has a Turkish row', () => assert.deepEqual(found.missing, []));
test('no screen text is written outside tx()', () => assert.deepEqual(found.text, []));
test('codes in label lists stay codes', async () => {
  assert.deepEqual(found.ids, []);
  const { L } = await import('../src/lib/tx.ts'), had = globalThis.document;
  globalThis.document = { documentElement: { lang: 'tr' } };
  try {
    const pairs = L([['PO', 'PO'], ['draft', 'Draft']]), items = L([{ key: 'HSE', label: 'HSE' }]);
    assert.deepEqual(pairs.map(([k, l]) => [k, l]), [['PO', TR.PO], ['draft', TR.Draft]]);
    assert.deepEqual([items[0].key, items[0].label], ['HSE', TR.HSE]);
    assert.equal(L({ PO: 'PO' }).PO, TR.PO);
  } finally { globalThis.document = had; }
});
test('day and month names follow the user language', () => assert.deepEqual(found.locale, []));

test('English: one thing is written in the singular, percent signs follow the language', async () => {
  const { tx } = await import('../src/lib/tx.ts'), { pctText } = await import('../src/lib/format.ts'), had = globalThis.document;
  const one = (k, v = {}) => tx(k, { n: 1, ...v }, 'en');
  assert.deepEqual([one('{n} people, {h} hours', { h: 1 }), one('{n} guarantee letters end earlier'), one('{n} drawings got their days from the work programme.'), one('{n} rows without a name were left out.')],
    ['1 person, 1 hour', '1 guarantee letter ends earlier', '1 drawing got its days from the work programme.', '1 row without a name was left out.']);
  assert.equal(tx('{n} guarantee letters end earlier', { n: 2 }, 'en'), '2 guarantee letters end earlier');
  try {
    globalThis.document = { documentElement: { lang: 'en' } }; assert.equal(pctText(35), '35.00%');
    globalThis.document = { documentElement: { lang: 'tr' } }; assert.deepEqual([pctText(35), pctText('-0,6')], ['%35,00', '-%0,6']);
  } finally { globalThis.document = had; }
});

test('every database error message has a Turkish text', async () => {
  const { database } = await import('../src/locales/tr/database.ts');
  const db = await freshDb();
  const { rows } = await db.query("select prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname not in ('pg_catalog', 'information_schema')");
  const strip = (k) => k.replace(/^[A-Z]{2,8}: /, '');
  const have = new Set(Object.keys(database).map(strip));
  const missing = rows.flatMap((r) => [...r.prosrc.matchAll(/raise exception\s+(?:using\s+message\s*=\s*)?'((?:[^']|'')*)'/gi)])
    .map((m) => m[1].replace(/''/g, "'")).filter((k) => /[a-z]{3}/.test(k) && !have.has(strip(k)));
  assert.deepEqual([...new Set(missing)], []);
});
