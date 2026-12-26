// A choice list of a stored record never changes it without a word: what is stored may no longer be offered (a closed project, someone who left, another currency).
// `Select` (components/ui.tsx) keeps such a value as a line of its own; a plain <select> would show its first line and save that.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : e.name.endsWith('.tsx') ? [join(d, e.name)] : []));

test('lists of people, projects, firms and currencies on an edit form keep what is stored', () => {
  const bad = [];
  for (const f of files('src').filter((x) => !x.endsWith('components/ui.tsx'))) {
    const s = readFileSync(f, 'utf8');
    for (const m of s.matchAll(/<select\b(?:(?!<\/select>)[\s\S])*?defaultValue=\{((?:[^{}]|\{[^{}]*\})*)\}/g)) {
      const from = m[1];
      if (/^\s*(?!sp\b|searchParams\b|q\b)[a-z]\w*(\?|!)?\.(\w+_id|currency|assigned_to|incoterm_code|cost_type)\s*(\?\?\s*(''|'\w+'|\[\]))?\s*$/i.test(from)) bad.push(`${f}:${s.slice(0, m.index).split('\n').length} ${from}`);
    }
  }
  assert.deepEqual(bad, [], 'use <Select> from @/components/ui here');
});
