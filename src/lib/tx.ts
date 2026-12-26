// UI text. Code holds English; other languages live in src/locales. Works in server and client components,
// route handlers and server actions without hooks: tx('Save'), tx('{n} records', { n }).
// Call it while rendering or handling a request, never at module top level (the language is per request).
import { requestAsyncStorage } from 'next/dist/client/components/request-async-storage.external.js';
import { TR } from '../locales/tr/index';
import { SYSTEM_EN } from '../locales/system';

export type Lang = 'en' | 'tr';

export function uiLang(): Lang {
  if (typeof document !== 'undefined') return document.documentElement.lang === 'tr' ? 'tr' : 'en';
  return requestAsyncStorage?.getStore()?.cookies.get('lang')?.value === 'tr' ? 'tr' : 'en';
}

// English nouns that follow a count in UI texts; used to write "1 record" instead of "1 records".
const NOUNS = ('accidents accounts actions activities approvals areas assets beds bidders bids bills bins boards boxes buyers calls candidates cards causes certificates changes characters charges checks cheques claims clients codes collections comments companies conformances conformities containers copies crews damages dates days decisions defects deliveries dependencies devices documents drawings emails entries events exceptions fields files findings firms floors groups guarantees homes hours incidents injuries inspections instalments instructions interfaces invitations invoices items jobs joints kinds labels lanes leases letters lines litres loads locations machines materials meals measures meetings members minutes misses modules months names NCRs needs nights numbers observations offers ones openings operators orders packages papers participants partners parts passengers payments people periods permits photos pieces places points pours prints products projects promises questions quotes racks records reports requests requisitions reserves results returns risks roles rooms routines rows rules scaffolds scans seats shipments signatures sites slips spaces statements steps stores subcontractors subcontracts submissions subtasks suggestions suppliers systems tables talks tanks tasks tenants tenders tests texts things tickets times tools topics trips types units users vehicles vendors visits vouchers warehouses warnings weeks welders welds wins workflows workers works years zones').split(' ');
const PEOPLE = /^(bidders|buyers|candidates|firms|members|operators|participants|passengers|people|subcontractors|suppliers|tenants|users|vendors|welders|workers)$/;
const ONE = (w: string) => (w === 'people' ? 'person' : w.endsWith('ies') ? `${w.slice(0, -3)}y` : /(ss|x)es$/.test(w) ? w.slice(0, -2) : w.slice(0, -1));
// The verb that may follow: "1 record has", "1 line differs", "1 row without a name was".
const VERBS: Record<string, string> = { are: 'is', carry: 'carries', differ: 'differs', end: 'ends', follow: 'follows', go: 'goes', have: 'has', lapse: 'lapses', lie: 'lies', make: 'makes', need: 'needs', stand: 'stands', stop: 'stops', wait: 'waits', were: 'was' };
// No backslashes here: the production minifier corrupted "\b" in a template string.
const COUNTED = new RegExp('^((?:(?!(?:of|vs|in|to|and) )[A-Za-z]+[ -]){0,2}?)(' + NOUNS.join('|') + ')(?![A-Za-z])(?:( that| (?:without|of|from|in|on|with)(?: (?:a|the|this))? [a-z]+(?: [a-z]+)?)? (' + Object.keys(VERBS).join('|') + ')(?![A-Za-z]))?');

/** Makes the noun after "{name}" singular when that value is 1. Only the English template is touched, never the values. */
function singular(text: string, vars: Record<string, unknown>): string {
  return text.split(/(\{\w+\} )/).map((part, i, parts) => {
    const name = i > 0 ? /^\{(\w+)\} $/.exec(parts[i - 1])?.[1] : undefined, m = name && String(vars[name]) === '1' ? COUNTED.exec(part) : null;
    if (!m) return part;
    const rest = part.slice(m[0].length);
    return `${m[1]}${ONE(m[2])}${m[3] ?? ''}${m[4] ? ` ${VERBS[m[4]]}` : ''}${PEOPLE.test(m[2]) ? rest : rest.replace(' their ', ' its ').replace(' they are ', ' it is ')}`;
  }).join('');
}

export function tx(en: string, vars?: Record<string, string | number | null | undefined>, lang: Lang = uiLang()): string {
  const s = lang === 'tr' ? TR[en] ?? en : vars ? singular(en, vars) : en;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k] ?? '') : m)) : s;
}

/** BCP 47 locale for toLocaleString and sorting. */
export const uiLocale = () => (uiLang() === 'tr' ? 'tr-TR' : 'en-GB');

// In a list of pairs or objects the first word, or the key, is a code the program looks for. Written in capitals ('PO', 'HSE') it may also be a word of the dictionary: it stays as it is.
const CODE = /^[A-Z][A-Z0-9_]*$/, CODE_PLACE = /^(0|k|key|code|id|kind|stage|status|type|value)$/;

/** For module-level label constants: write them in English, strings are translated each time they are read. */
export function L<T>(value: T, words = false, inList = false): T { // words: lowercase values are labels too
  // Lowercase one-word strings are ids ('draft', 'none'), not labels: never translate them here.
  if (typeof value === 'string') return (!words && /^[a-z][a-z0-9_-]*$/.test(value) ? value : tx(value)) as T;
  if (value === null || typeof value !== 'object') return value;
  // Same object in, same proxy out, so identity checks and React dependency lists keep working.
  const cache = words ? wordProxies : labelProxies;
  let p = cache.get(value as object);
  if (!p) cache.set(value as object, (p = new Proxy(value as object, { get: (o, k, r) => {
    const v = Reflect.get(o, k, r);
    if (typeof v === 'function' || (inList && typeof v === 'string' && typeof k === 'string' && CODE_PLACE.test(k) && CODE.test(v))) return v;
    return L(v, words, Array.isArray(o));
  } })));
  return p as T;
}
const labelProxies = new WeakMap<object, object>(), wordProxies = new WeakMap<object, object>();

/** Catalog rows that carry both names (name_en, name_tr). */
export const localName = (r: { name_en?: string | null; name_tr?: string | null }) => (uiLang() === 'tr' ? r.name_tr : r.name_en) || r.name_tr || r.name_en || '';

/** A seeded catalog text (equipment class, status, discipline …) in the user's language. */
export function sys(s: string | null | undefined, lang: Lang = uiLang()): string {
  if (!s) return s ?? '';
  return (lang === 'tr' ? TR[s] : SYSTEM_EN[s]) ?? s;
}
