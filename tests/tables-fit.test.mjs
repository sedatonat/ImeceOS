// A phone is 390 px wide. A table wider than its card pushed 40 kinds of pages sideways, and a grid that names its
// columns only for wider screens grew as wide as the widest thing in it. So: every table stands in a box that scrolls
// by itself, and the style sheet keeps grids and boxes in tables at a width that can be read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import ts from 'typescript';

const files = (dir) => readdirSync(dir).flatMap((n) => { const p = `${dir}/${n}`; return statSync(p).isDirectory() ? files(p) : p.endsWith('.tsx') ? [p] : []; });
const nameOf = (el) => el.openingElement.attributes.properties.find((a) => a.name?.getText() === 'className')?.initializer?.getText() ?? '';
// Tables of fixed, narrow content: a calendar month, two columns of names and values, the last awards.
const NARROW = ['src/app/app/mod/hse/page.tsx', 'src/app/app/dcc/supplier/[id]/page.tsx', 'src/components/ApprovalSummary.tsx'];

test('every table stands in a box that scrolls sideways', () => {
  const missing = [];
  for (const f of files('src').filter((x) => !NARROW.includes(x))) {
    const text = readFileSync(f, 'utf8'); if (!text.includes('<table')) continue;
    const sf = ts.createSourceFile(f, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const walk = (x) => {
      if (ts.isJsxElement(x) && x.openingElement.tagName.getText() === 'table') {
        let p = x.parent; while (p && !ts.isJsxElement(p)) p = p.parent;
        if (!p || !nameOf(p).includes('overflow')) missing.push(`${f}:${sf.getLineAndCharacterOfPosition(x.getStart()).line + 1}`);
      }
      ts.forEachChild(x, walk);
    };
    walk(sf);
  }
  assert.deepEqual(missing, [], 'Put the table in <div className="overflow-x-auto">');
});

test('the style sheet keeps grids inside the screen and boxes in tables readable', () => {
  const css = readFileSync('src/app/globals.css', 'utf8');
  assert.match(css, /:where\(\.grid\) \{ grid-auto-columns: minmax\(0, 1fr\); \}/);
  assert.match(css, /\.tbl :is\(td, th\) > select\.input:not\(\[class\*="w-"\]\) \{ min-width: 8em; \}/);
  assert.match(css, /\.tbl :is\(td, th\) > input\.input:not\(\[class\*="w-"\], \[type="checkbox"\], \[type="radio"\]\) \{ min-width: 6em; \}/);
});
