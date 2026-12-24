// The API refuses a joined read without a word when a column is missing, when two tables are not linked, or when they are linked in more than one way and the
// read does not name the link: the page then looks empty. Every `.from('a').select('…, b(…)')` in the source is compared with the database here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { freshDb } from './db.mjs';

const db = await freshDb();
const all = async (sql) => (await db.query(sql)).rows;
const names = (keys, rel) => `array(select attname::text from unnest(${keys}) with ordinality k(a, n) join pg_attribute on attrelid = ${rel} and attnum = k.a order by k.n)`;
const links = await all(`select conname as name, conrelid::regclass::text as a, ${names('conkey', 'conrelid')} as cols, confrelid::regclass::text as b from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace`);
const keys = new Map((await all(`select conrelid::regclass::text as t, ${names('conkey', 'conrelid')} as cols from pg_constraint where contype = 'p' and connamespace = 'public'::regnamespace`)).map((r) => [r.t, r.cols]));
const columns = new Map((await all(`select c.relname as t, array_agg(a.attname::text) as cols from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'p') group by 1`)).map((r) => [r.t, new Set(r.cols)]));
// A view is linked through the tables it reads, once per column.
const reads = new Map((await all(`select v.relname as v, array_agg(distinct t.relname::text) as t from pg_class v join pg_rewrite r on r.ev_class = v.oid join pg_depend d on d.objid = r.oid join pg_class t on t.oid = d.refobjid and t.oid <> v.oid where v.relkind in ('v', 'm') and v.relnamespace = 'public'::regnamespace group by 1`)).map((r) => [r.v, r.t]));
const tables = (t) => [t, ...(reads.get(t) ?? []).flatMap(tables)], has = (t, cols) => cols.every((c) => columns.get(t)?.has(c));

/** The links between two tables the API may choose from: each foreign key in either direction, and tables whose key joins the two. */
function between(from, to, hint) {
  const out = new Map(), a = tables(from), b = tables(to), id = (f) => (reads.has(from) || reads.has(to) ? `${f.b} ${f.cols}` : f.name);
  for (const f of links) {
    if (a.includes(f.a) && b.includes(f.b) && has(from, f.cols) || from !== to && a.includes(f.b) && b.includes(f.a) && has(to, f.cols)) out.set(id(f), [f.name, f.cols.join()]);
    if (f.b === from && keys.has(f.a)) for (const g of links) if (g.a === f.a && g.b === to && g !== f && [...f.cols, ...g.cols].every((c) => keys.get(f.a).includes(c))) out.set(`${f.a} ${f.name} ${g.name}`, [f.a, f.name, g.name]);
  }
  return [...out.values()].filter((x) => !hint || x.includes(hint));
}
/** 'a, b(c, d(e))' → ['a', 'b(c, d(e))'] */
const parts = (text) => { const out = ['']; let deep = 0; for (const ch of text) { deep += ch === '(' ? 1 : ch === ')' ? -1 : 0; if (ch === ',' && !deep) out.push(''); else out[out.length - 1] += ch; } return out.filter(Boolean); };
function faults(table, select) {
  if (!columns.has(table)) return [`no table ${table}`];
  return parts(select).flatMap((part) => {
    const join = /^(?:\.\.\.)?(?:[^:!(]+:)?(\w+)((?:!\w+)*)\((.*)\)$/.exec(part);
    if (join && !/^(count|sum|avg|min|max)$/.test(join[1])) {
      const [, name, extra, inner] = join, hint = extra.split('!').find((x) => x && x !== 'inner' && x !== 'left');
      const column = columns.has(name) ? null : links.find((f) => tables(table).includes(f.a) && (f.cols.join() === name || f.name === name)); // joined by the name of its column
      const to = column?.b ?? name, found = column ? 1 : between(table, name, hint).length;
      return found === 1 ? faults(to, inner) : [`${table} → ${name}: ${found ? `${found} links, name one (${name}!link)` : 'no link'}`];
    }
    const col = part.replace(/^[^:>]+:(?!:)/, '').replace(/::\w+$/, '').replace(/\.?(count|sum|avg|min|max)\(\)$/, '').split('->')[0];
    return !/^\w+$/.test(col) || col === 'count' || columns.get(table).has(col) ? [] : [`no column ${table}.${col}`];
  });
}

const root = new URL('../src/', import.meta.url), found = [];
for (const file of readdirSync(root, { recursive: true }).filter((f) => /\.tsx?$/.test(f))) {
  const text = readFileSync(new URL(file, root), 'utf8');
  for (const m of text.matchAll(/\.from\(\s*['"`](\w+)['"`]\s*\)/g)) {
    const after = text.slice(m.index + m[0].length).split(/\.from\(/, 1)[0].slice(0, 4000), s = /\.select\(\s*(?:(['"`])([^]*?)\1|([A-Za-z_]\w*))/.exec(after);
    const select = s?.[2] ?? (s?.[3] && new RegExp(`(?:const|let)\\s+${s[3]}(?::[^=]+)?\\s*=\\s*(['"\`])([^]*?)\\1`).exec(text)?.[2]);
    if (select) found.push({ where: `${file}:${text.slice(0, m.index).split('\n').length}`, table: m[1], select: select.replace(/\$\{[^}]*\}|\s+/g, '') });
  }
}

test('the check sees a missing column, a missing link and a link that is not named', () => {
  assert.deepEqual(faults('dc_wf_doc_steps', 'id,dc_reviews(number)'), ['dc_wf_doc_steps → dc_reviews: 2 links, name one (dc_reviews!link)']);
  assert.deepEqual(faults('dc_wf_doc_steps', 'id,w:dc_reviews!dc_wf_doc_steps_review_id_fkey!inner(number,projects(job))'), ['no column projects.job']);
  assert.deepEqual(faults('projects', 'id,notify_rules(event)'), ['projects → notify_rules: no link']);
});

test('every read in the source names existing columns and one link per join', () => {
  assert.ok(found.length > 2000, `${found.length} reads`);
  assert.deepEqual(found.flatMap((r) => faults(r.table, r.select).map((f) => `${r.where} ${f}`)), []);
});
