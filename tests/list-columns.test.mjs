// A search list has up to forty columns; the screen first draws the few that are read every day, and the column
// button shows how many more there are. Here: the first ones exist, there are few of them, and a choice is kept.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { GRIDS } = await import('../src/lib/grids.ts');
const { gridColumns } = await import('../src/lib/grid.ts');

test('the first columns of every list exist and are few', () => {
  for (const [k, g] of Object.entries(GRIDS)) {
    if (g.columns.length > 10) assert.ok(g.first, `${k}: ${g.columns.length} columns and no short list`);
    for (const f of g.first ?? []) assert.ok(g.columns.some((c) => c.key === f && !c.hidden), `${k}: no column ${f}`);
    assert.ok((g.first ?? []).length <= 11, `${k}: the short list is long`);
  }
});

test('a choice is remembered, and a column that filters or sorts is never out of sight', () => {
  const g = GRIDS.po, keys = (...a) => gridColumns(g, ...a).cols.map((c) => c.key);
  assert.deepEqual(keys(), g.first);
  assert.equal(keys('-').length, g.columns.length, 'every column was asked for');
  assert.ok(!keys('title').includes('title') && keys('title').includes('remarks'), 'only the chosen column is away');
  assert.ok(keys(undefined, { f_remarks: 'x' }).includes('remarks') && keys(undefined, { s: 'gross_total' }).includes('gross_total'));
  assert.equal(gridColumns(g, g.columns.map((c) => c.key).join('.')).cols.length, g.columns.length, 'an empty table is never drawn');
});
