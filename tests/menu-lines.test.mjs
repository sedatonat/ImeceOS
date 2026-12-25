// Short menus: pages that belong together share a line, ten lines at first sight, own shortcuts (src/lib/menu-lines.ts, 0171).
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';
const { APPS, appOfPath } = await import('../src/lib/apps.ts');
const { FIRST, foldMenu, litLine, menuLines, pageTabs, starLines } = await import('../src/lib/menu-lines.ts');
const menu = (k) => APPS.find((a) => a.key === k).groups({}), items = (g) => g.flatMap((x) => x.items), hrefs = (l) => l.map((x) => x.href);

test('every tab names a line of the same menu, and no address stands twice', () => {
  for (const a of APPS) {
    const l = items(a.groups({})), main = new Set(l.filter((x) => !x.in).map((x) => x.href));
    assert.deepEqual(l.filter((x) => x.in && !main.has(x.in)).map((x) => x.href), [], a.key);
    assert.equal(new Set(l.map((x) => x.href)).size, l.length, a.key);
    assert.ok(l.every((x) => !x.find || x.in), `${a.key}: a page only for the search needs a page that holds it`);
  }
});
test('no menu shows more than ten lines at first, and nothing gets lost', () => {
  for (const a of APPS) {
    const l = menuLines(a.groups({})), f = foldMenu(l);
    assert.ok(items(f.open).length <= FIRST, a.key);
    assert.equal(items(f.open).length + f.rest.length, items(l).length, a.key);
  }
});
test('tabs stand on the pages of the family, not on a record', () => {
  const g = menu('procurement');
  assert.deepEqual(hrefs(pageTabs(g, '/app/rfq/items')), ['/app/rfq', '/app/rfq/items', '/app/procurement/quotes']);
  assert.deepEqual(pageTabs(g, '/app/rfq/123'), []);
  assert.deepEqual(pageTabs(g, '/app/orders/new'), []);
  assert.equal(litLine(g, '/app/procurement/quotes').href, '/app/rfq');
  assert.equal(litLine(g, '/app/orders/123').href, '/app/orders');
  assert.equal(appOfPath('/app/procurement/quotes').key, 'procurement');
  for (const [k, p] of [['wms', '/app/warehouse/3d'], ['logistics', '/app/tracking']]) assert.deepEqual(pageTabs(menu(k), p), [], p);
});
test('a tab whose main page the reader may not see stands in the menu by itself', () => {
  const g = menu('procurement').map((x) => ({ ...x, items: x.items.filter((it) => it.href !== '/app/rfq') }));
  assert.ok(hrefs(items(menuLines(g))).includes('/app/procurement/quotes'));
});
test('shortcuts come from all modules, in the order they were chosen', () => {
  const menus = Object.fromEntries(APPS.map((a) => [a.key, a.groups({})]));
  assert.deepEqual(hrefs(starLines(menus, ['/app/wms/find', '/app/gone', '/app/rfq'])), ['/app/wms/find', '/app/rfq']);
  assert.ok(!hrefs(items(foldMenu(menuLines(menu('wms')), ['/app/wms/find']).open)).includes('/app/wms/find'));
});

test('0171: the star is kept on the own row, only for pages of the site, at most twelve', async () => {
  const db = await freshDb();
  const mk = async (n) => { const { id } = (await db.query('insert into auth.users(email) values ($1) returning id', [`${n}@example.com`])).rows[0]; await db.query(`insert into profiles(id, email, status) values ($1,$2,'active') on conflict (id) do update set status='active'`, [id, `${n}@example.com`]); return id; };
  const a = await mk('a'), b = await mk('b');
  const star = async (uid, href, on = true) => { await db.query(`select set_config('test.uid', $1, false)`, [uid]); await db.exec('set role authenticated'); try { return (await db.query('select menu_star($1,$2) s', [href, on])).rows[0].s; } finally { await db.exec('reset role'); } };
  assert.deepEqual(await star(a, '/app/rfq'), ['/app/rfq']);
  assert.deepEqual(await star(a, '/app/rfq'), ['/app/rfq']);
  assert.deepEqual(await star(a, '/app/rfq', false), []);
  for (const bad of ['https://example.com', '//example.com', '/login', '/application']) await assert.rejects(star(a, bad), /cannot be a shortcut/);
  for (let i = 0; i < 12; i++) await star(a, `/app/x${i}`);
  await assert.rejects(star(a, '/app/x12'), /at most 12/);
  assert.deepEqual((await db.query('select menu_stars from profiles where id=$1', [b])).rows[0].menu_stars, []);
});
