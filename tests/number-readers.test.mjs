// Numbers, days and list values that arrive as text: advanced search, a list brought in from a spreadsheet, checklists.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { applyGrid, ruleExpr } = await import('../src/lib/grid.ts');
const { SHEETS, readSheet } = await import('../src/lib/sheet.ts');
const { findWords, searchWords } = await import('../src/lib/find-words.ts');
const { itemFails, itemsToText, limits, parseItems } = await import('../src/lib/qaqc.ts');

const none = (key) => `and(${key}.is.null,${key}.not.is.null)`;

test('advanced search: a number, a day and a status are typed as they are shown', () => {
  const num = { key: 'net', label: 'Net', type: 'num' }, day = { key: 'due', label: 'Due', type: 'date' };
  const status = { key: 'st', label: 'Status', type: 'select', options: [['wait', 'Waiting for approval'], ['ok', 'Approved'], ['no', 'Refused']] };
  const say = (c, o, v) => ruleExpr({ c: c.key, o, v }, c);
  assert.equal(say(num, 'gt', '1,250'), 'net.gt.1250');
  assert.equal(say(num, 'cs', '1,250.5'), say(num, 'eq', '1250.5'), '"contains" means "equals"');
  assert.equal(Number(say(num, 'eq', '98.039').split('.eq.')[1]), 98.039);
  assert.equal(say(num, 'gt', 'many'), none('net'), 'what cannot be read finds nothing');
  assert.equal(say(num, 'eq', ''), null, 'an empty line is left out');
  assert.equal(say(num, 'nu', ''), 'net.is.null');
  assert.equal(say(day, 'eq', '24.12.2026'), 'and(due.gte.2026-12-24,due.lt.2026-12-25)', 'the whole day');
  assert.equal(say(day, 'gt', '31.12.2026'), 'due.gte.2027-01-01');
  assert.equal(say(day, 'lt', '2026-12-24'), 'due.lt.2026-12-24');
  assert.equal(say(day, 'eq', 'soon'), none('due'));
  assert.equal(say(status, 'cs', 'appro'), 'st.in.("wait","ok")');
  assert.equal(say(status, 'eq', 'approved'), 'st.in.("ok")');
  assert.equal(say(status, 'ne', 'Refused'), 'st.not.in.("no")');
  assert.equal(say(status, 'eq', 'nowhere'), none('st'));
  assert.equal(say({ key: 'on', label: 'On', type: 'bool' }, 'eq', 'yes'), 'on.in.("true")');
  assert.equal(say({ key: 'name', label: 'Name' }, 'cs', 'pump, 5"'), 'name.ilike.*pump  5"*');
});

test('the box above a column reads its number the same way', () => {
  const asked = []; const q = new Proxy({}, { get: (_, k) => (...a) => { asked.push([k, ...a]); return q; } });
  const def = { table: 't', columns: [{ key: 'net', label: 'Net', type: 'num' }], sort: 'net' };
  applyGrid(q, def, { f_net: '1,250' }); applyGrid(q, def, { f_net: 'x' });
  assert.deepEqual(asked.filter(([k]) => k === 'gte' || k === 'or'), [['gte', 'net', 1250], ['or', none('net')]]);
});

test('the search box finds the words in any order, each in some text column', () => {
  const asked = []; const q = new Proxy({}, { get: (_, k) => (...a) => { asked.push([k, ...a]); return q; } });
  const def = { table: 't', columns: [{ key: 'no', label: 'No' }, { key: 'name', label: 'Name', type: 'text' }, { key: 'net', label: 'Net', type: 'num' }], sort: 'no' };
  applyGrid(q, def, { q: '  20005  (pump) ' });
  assert.deepEqual(asked.filter(([k]) => k === 'or').map((a) => a[1]), ['no.ilike.*20005*,name.ilike.*20005*', 'no.ilike.*pump*,name.ilike.*pump*']);
  asked.length = 0; applyGrid(q, def, { q: ' , ' }); assert.equal(asked.filter(([k]) => k === 'or').length, 0);
});

test('a search outside the lists goes by words too, with a condition of its own for each word', () => {
  const asked = []; const q = new Proxy({}, { get: (_, k) => (...a) => { asked.push([k, ...a]); return q; } });
  findWords(q, ' beton,  (C35) 100% ', ['name', 'code'], (w) => (/^\d+$/.test(w) ? `no.eq.${w}` : undefined));
  assert.deepEqual(asked, [['or', 'name.ilike.%beton%,code.ilike.%beton%'], ['or', 'name.ilike.%C35%,code.ilike.%C35%'], ['or', 'name.ilike.%100%,code.ilike.%100%,no.eq.100']]);
  asked.length = 0; for (const x of [undefined, null, '', ' ,% ']) assert.equal(findWords(q, x, ['name']), q); assert.equal(asked.length, 0, 'nothing typed leaves the list as it is');
  assert.equal(searchWords('a b c d e f g h').length, 6);
});

test('a definition list from a spreadsheet: numbers follow the file, a wrong one stops the whole list', () => {
  const [sheet, col] = Object.values(SHEETS).flatMap((s) => s.cols.filter((c) => c.type === 'num').map((c) => [s, c]))[0];
  const rows = (v) => [sheet.cols.map((c) => c.label), sheet.cols.map((c) => (c === col ? v : c.type ? '' : 'x'))];
  assert.equal(readSheet(sheet, rows('1.250'), 'tr').records[0][col.key], 1250);
  assert.equal(readSheet(sheet, rows('1.25'), 'en').records[0][col.key], 1.25);
  assert.equal(readSheet(sheet, rows('12,125'), 'tr').records[0][col.key], 12.125);
  for (const v of ['12.125', '-3', 'abc']) { const r = readSheet(sheet, rows(v), 'tr'); assert.equal(r.records.length, 0, v); assert.equal(r.errors.length, 1, v); }
});

test('checklists: limits are written in the reader’s language and come back unchanged', () => {
  const items = parseItems('Bolt torque | number | 40 | 62.5 | Nm | !\nSurface clean | check');
  assert.deepEqual([items[0].min, items[0].max, items[0].crit], [40, 62.5, true]);
  assert.deepEqual(parseItems(itemsToText(items)), items);
  assert.equal(limits(items[0]), '≥ 40 · ≤ 62.5 Nm');
  assert.equal(itemFails(items[0], { i: 0, v: '62.5' }), false);
  assert.equal(itemFails(items[0], { i: 0, v: '63' }), true);
  assert.equal(itemFails(items[0], { i: 0, v: 'about 50' }), null, 'no number, no verdict');
  assert.ok(Number.isNaN(parseItems('Torque | number | forty')[0].min), 'the save refuses it');
});
