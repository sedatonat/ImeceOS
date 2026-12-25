// A button that deletes for good what somebody typed or uploaded names it and asks first (DeleteButton, ConfirmButton).
// One press on "Delete" in a row of boxes used to be enough to lose a budget line.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('../src/', import.meta.url));
const walk = (n, f) => { f(n); ts.forEachChild(n, (c) => walk(c, f)); };
const parsed = readdirSync(root, { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => [f, readFileSync(path.join(root, f), 'utf8')])
  .filter(([, t]) => /\.delete\(\)|<button|ActionButton/.test(t)).map(([f, t]) => [f, ts.createSourceFile(f, t, ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)]);

/** Links, memberships and settings of a value or two: one choice puts them back. */
const LIGHT = new Set(['dropDraft', 'removeAdminEmail', 'removeAssignee', 'removeAuthorised', 'removeDelegation', 'removeEvidence', 'removeLevel', 'removeLink', 'removeMember', 'removeMinDays', 'removeOverride', 'removePushById',
  'removeRecord', 'removeRfqMember', 'deleteMatchTolerance', 'setMember', 'setProjectOrg', 'takeProfile']);

test('a button that deletes something typed or uploaded asks first', () => {
  const deleting = new Set();
  for (const [, sf] of parsed) walk(sf, (n) => {
    const name = ts.isFunctionDeclaration(n) ? n.name?.text : ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer && (ts.isArrowFunction(n.initializer) || ts.isCallExpression(n.initializer)) ? n.name.text : null;
    if (name && /\.delete\(\)/.test(n.getText())) deleting.add(name);
  });
  assert.ok(deleting.has('deleteBudgetLine') && deleting.has('deleteReg'));
  const found = [];
  for (const [f, sf] of parsed.filter(([x]) => x.endsWith('.tsx'))) walk(sf, (n) => {
    if (!ts.isJsxElement(n) || !['button', 'ActionButton'].includes(n.openingElement.tagName.getText())) return;
    const open = n.openingElement.getText(), words = n.children.map((c) => c.getText()).join('') + (open.match(/aria-label=\{tx\('[^']+/)?.[0] ?? '');
    if (/type="button"/.test(open) || !/tx\('(delete|remove|discard)\b|^\s*[×✕]\s*$|<Trash/i.test(words)) return;
    let form = n.parent; while (form && !(ts.isJsxElement(form) && form.openingElement.tagName.getText() === 'form')) form = form.parent;
    const action = (open.match(/(?:formAction|action)=\{(\w+)/) ?? form?.openingElement.getText().match(/action=\{(\w+)/))?.[1];
    if (deleting.has(action) && !LIGHT.has(action)) found.push(`${f}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1} ${action}`);
  });
  assert.deepEqual(found, [], 'use <DeleteButton what={…}> from @/components/DeleteButton');
});
