// The start page of the reports: every report stands in one group with the question it answers, a look-alike leads to the fuller report, and the addresses exist.
import './load.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { REPORT_KEYS } = await import('../src/lib/report-defs.ts');
const { REPORTS } = await import('../src/lib/reports.ts');
const { APPS } = await import('../src/lib/apps.ts');
const { hasWords } = await import('../src/lib/find-words.ts');
const { ASKED, GROUPS, MODULE_REPORTS, SAME, aboutReport, groupOf, reportHref, reportLines } = await import('../src/lib/report-list.ts');

const all = [...REPORT_KEYS, ...REPORTS.map((r) => r.key)];
const pages = new Set(APPS.flatMap((a) => a.groups({}).flatMap((g) => g.items.map((i) => i.href))));
const inLang = (lang, f) => { globalThis.document = { documentElement: { lang } }; try { return f(); } finally { delete globalThis.document; } };

for (const lang of ['en', 'tr']) test(`every report stands once in a group, with its question (${lang})`, () => inLang(lang, () => {
  const lines = reportLines('Designer'), keys = lines.map((l) => l.key);
  assert.deepEqual([...keys].sort(), [...all.filter((k) => !SAME[k]), 'designer'].sort());
  for (const l of lines) {
    assert.ok(l.title && l.about, `${l.key} has no title or no question`);
    assert.equal(groupOf(l.key), l.group, l.key);
    assert.ok(GROUPS.some(([k]) => k === l.group), `${l.key}: group ${l.group}`);
  }
  for (const k of REPORT_KEYS.filter((x) => !SAME[x])) assert.ok(aboutReport(k), k);
}));
test('a look-alike leads to a report that is still listed', () => {
  for (const [from, to] of Object.entries(SAME)) {
    assert.ok(all.includes(from), from);
    assert.ok(all.includes(to) && !SAME[to], `${from} → ${to}`);
  }
});
test('the questions and the summaries lead to pages that exist', () => {
  const listed = new Set(reportLines('Designer').map((l) => reportHref(l.key)));
  for (const { href } of ASKED) assert.ok(href.startsWith('/app/reports?') ? listed.has(href) : pages.has(href.split('?')[0]), href);
  for (const href of MODULE_REPORTS) assert.ok(pages.has(href), href);
  assert.equal(new Set(ASKED.map((a) => a.href)).size, ASKED.length);
});
test('the search finds words in any order and without the marks of Turkish letters', () => {
  assert.ok(hasWords('Sipariş satırları · Fatura', 'fatura siparis'));
  assert.ok(hasWords('IŞIK', 'isik') && hasWords('İhale', 'ihale'));
  assert.ok(!hasWords('Sipariş satırları', 'siparis odeme'));
  assert.ok(hasWords('Anything', '  '));
});
