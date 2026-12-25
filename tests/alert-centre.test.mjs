// The alert centre is read in parts: no alert may be missing from them or read twice, and its headings need no database.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

// what only the server has: the page cache and the signed-in person
const text = (code) => `data:text/javascript,${encodeURIComponent(code)}`;
const stand = { react: text('export const cache = (f) => f; export default {};'), session: text('export const requireActive = async () => ({}), requireUser = requireActive, requireAdmin = requireActive, getProfile = async () => null; export const displayName = () => "";') };
registerHooks({ resolve(spec, ctx, next) { const s = spec === 'react' ? stand.react : /(^|\/)session$/.test(spec) ? stand.session : null; return s ? { url: s, shortCircuit: true } : next(/^next\/(navigation|headers|server|cache|link)$/.test(spec) ? `${spec}.js` : spec, ctx); } });
const { ALERT_PARTS } = await import('../src/lib/alert-parts.ts'), { alertTitles } = await import('../src/lib/alert-titles.ts');

const lib = new URL('../src/lib/', import.meta.url), all = ALERT_PARTS.flat();
const written = readdirSync(lib).filter((f) => f.endsWith('.ts')).flatMap((f) => [...readFileSync(new URL(f, lib), 'utf8').matchAll(/\bkey: '([a-z0-9-]+)', group: [^,]+, level:/g)].map((m) => m[1]));

test('every alert stands in exactly one part', () => {
  assert.equal(new Set(all).size, all.length);
  assert.deepEqual([...new Set(written)].sort(), [...all].sort());
});

test('the headings come without the database, and each has a place', async () => {
  const titles = await alertTitles(), keys = titles.map((a) => a.key);
  assert.equal(new Set(keys).size, keys.length); assert.ok(titles.every((a) => a.title && a.group && a.why && a.owner && !a.rows.length));
  assert.deepEqual(keys.filter((k) => !all.includes(k)), []);
  // these say something only when there is a bank, a camp or a property; their heading comes with their part
  assert.deepEqual(all.filter((k) => !keys.includes(k)), ['finans-taksit', 'finans-akreditif', 'finans-limit', 'finans-mektup', 'kamp-yatak', 'yemek-fatura', 'kamp-yansit', 'emlak-gec', 'emlak-kira', 'emlak-borc', 'emlak-ayir']);
});
