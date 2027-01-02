// Project names are data in one language; with the English interface the English names (0091) are shown instead.
// Catalog texts (WPS, cost codes, checklists …) follow the interface language too (src/locales/catalog.ts).
// Done where rows are read, so every screen follows without its own code. Only whole values are replaced.
import { CATALOG, SEEDED_EN, WEATHER, type Pair } from '../locales/catalog';
import { SYSTEM_EN } from '../locales/system';

export type NamePair = [string, string];

export function localizeJson(json: string, pairs: NamePair[]) {
  return pairs.reduce((s, [from, to]) => s.split(JSON.stringify(from)).join(JSON.stringify(to)), json);
}

const SOURCES = [['projects', 'name,name_en,group_name,group_name_en'], ['lg_project', 'name,name_en']];

// Only these columns can hold catalog text. Codes, statuses, person and vendor fields, mail and report text are never touched.
const KEYS = new Set(('name label grp_name title description note department owner family formula overlap_note work_type activity reference criteria method frequency record '
  + 'recipients timing starts basis reason_for_issue purpose procedure control_text evidence_text auto_note owner_role checker_role checklist checked_items tasks items t weather').split(' '));
// Free text on real records too: a single word there ("Beton" as an order title) is left as typed.
const FREE = new Set(['title', 'description', 'note']);
// Catalog tables (and the places catalog lines are copied to). They are stored in Turkish: what an English user saves
// from a translated form is turned back, so editing does not change the data and code matching on it keeps working.
const CATALOG_TABLES = new Set(('wps_nodes cost_codes work_items category_codes commodity_codes divisions material_groups units fin_cost_types tm_levels tm_statuses tm_work_types '
  + 'tm_transitions tm_workflows tm_spaces tm_boards access_roles access_profiles org_units teams kpi_definitions qc_root_causes qc_systems qc_checklists qc_itps qc_itp_activities '
  + 'eq_classes eq_pm_plans eq_inspections dc_lists dc_mail_types dc_wf_templates dc_review_steps dc_orgs hr_holidays hr_certificates notify_rules core_retention_rules '
  + 'profiles routine_templates routine_runs acc_accounts acc_cash_accounts acc_posting_rules warehouses site_locations budget_items daily_reports').split(' '));

// Free texts of the demo records (src/locales/demo.ts): translated for English users only, whole values only.
const DEMO_KEYS = /^(title|name|why|does|says|both_for|split_rule|tell_who|justification|payment_terms|delivery_location|label|note|notes|remarks|description|body|comment|text|subject|summary|reason|cause|action|location|area|activity|scope|observation|recommendation|lesson|purpose|sign|minutes|answer|goods|trouble|place|from_place|to_place|origin|destination|pickup|drop_point|provider|crews?|yard|company|model|work_done|planned_tomorrow|delays|weather|wind|reference|actions|items?|t|tasks|checklist|issued_by|forum|law|key_points|collateral|papers|remark|next_what|other_party|result|facts|given_by|instruction|consequence|issuer|holder|detail|points|defect|source|what|work|section|question|asked_by|signer_role|reported_by|person|closed|manufacturer|material_info|responsible|fix|gap_fix|supplier|use_for|next_why|contact|drawn_by|zone|zone_name|office|point|sub|(to|requested|inspector|receiver)_name|.+_(note|notes|reason|cause|title|text|description|action))$/;
const DEMO_NOT = new Set(['feedback', 'vendors']); // what people really typed, and company records (their status reason and note excepted)
// Feedback: only the listed demo entries (src/locales/demo-feedback.ts) are translated, never by pattern.
let demo: Promise<Demo> | undefined;
type Demo = (value: string, key: string, table?: string) => string;

/** The demo text translator; the dictionary is downloaded only when the English interface needs it. */
export function englishDemo(): Promise<Demo> {
  return (demo ??= Promise.all([import('../locales/demo'), import('../locales/demo-feedback')]).then(([{ demoTranslator, BY_COLUMN }, { FEEDBACK_EN }]) => {
    const feedback = new Map(FEEDBACK_EN);
    const t = demoTranslator(dicts().en.words);
    const seen = new Map<string, string>(); // the same values repeat row after row
    return (value, key, table = '') => {
      if (table === 'feedback') return /^(title|body|release_note)$/.test(key) ? feedback.get(value) ?? value : value;
      if ((DEMO_NOT.has(table) && !(table === 'vendors' && /^(notes|status_reason)$/.test(key))) || !(DEMO_KEYS.test(key) || (key === 'name_tr' && table === 'acc_posting_rules'))) return value;
      const own = BY_COLUMN[key]?.(value);
      if (own) return own;
      let out = seen.get(value);
      if (out === undefined) seen.set(value, (out = t(value) ?? value));
      return out;
    };
  }));
}

/** English → the stored text, for every value this page was shown translated. */
export type Shown = Map<string, string>;

/** Translates the demo texts of a JSON text and remembers each replacement in `shown`. */
export function localizeDemo(json: string, t: Demo, shown: Shown, table = '') {
  let changed = false;
  const walk = (v: unknown, key: string, from: string): unknown => {
    if (typeof v === 'string') {
      const out = t(v, key, from);
      if (out !== v) { changed = true; shown.set(out, v); }
      return out;
    }
    if (Array.isArray(v)) return v.map((x) => walk(x, key, from));
    if (v === null || typeof v !== 'object') return v;
    // An embedded row (`vendors(name)`) carries its table name as the key.
    const inner = DEMO_NOT.has(key) ? key : from;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k, inner)]));
  };
  const out = walk(JSON.parse(json), '', table);
  return changed ? JSON.stringify(out) : json;
}

/** A value saved exactly as it was shown goes back to the stored text: opening and saving a form changes nothing. */
export function restore<T>(value: T, shown: Shown): T {
  if (typeof value === 'string') return (shown.get(value) ?? shown.get(value.replace(/\r\n/g, '\n')) ?? value) as T;
  if (Array.isArray(value)) return value.map((x) => restore(x, shown)) as T;
  if (value === null || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(Object.entries(value).map(([k, x]) => [k, restore(x, shown)])) as T;
}

const restoreJson = (json: string, shown: Shown) => {
  try {
    const before = JSON.parse(json);
    const after = JSON.stringify(restore(before, shown));
    return after === JSON.stringify(before) ? json : after;
  } catch {
    return json;
  }
};

/** Shown → stored for every text that differs between a row as it was shown and the same row as it is stored. */
function pairUp(seen: unknown, stored: unknown, shown: Shown) {
  if (typeof seen === 'string') { if (typeof stored === 'string' && seen !== stored) shown.set(seen, stored); return; }
  if (seen === null || typeof seen !== 'object' || stored === null || typeof stored !== 'object') return;
  for (const [k, v] of Object.entries(seen)) pairUp(v, (stored as Record<string, unknown>)[k], shown);
}

const hasWords = (v: unknown): boolean => (typeof v === 'string' ? /\p{L}{2}/u.test(v) : v !== null && typeof v === 'object' && Object.values(v).some(hasWords));
const mayTranslate = (key: string) => KEYS.has(key) || DEMO_KEYS.test(key) || key === 'group_name';

/** Where to read the rows a save is about to overwrite, with only the texts it sends. Null: nothing is overwritten. */
export function rowsBefore(url: string, method: string, prefer: string, body: unknown): { url: string; texts: string[] } | null {
  const rows = (Array.isArray(body) ? body : [body]) as Record<string, unknown>[], at = new URL(url), find = new URLSearchParams();
  const texts = [...new Set(rows.flatMap((r) => Object.keys(r).filter((k) => mayTranslate(k) && hasWords(r[k]))))];
  if (!texts.length) return null;
  if (method === 'PATCH') at.searchParams.forEach((v, k) => { if (!/^(select|columns|order|limit|offset)$/.test(k)) find.append(k, v); });
  else if (prefer.includes('merge-duplicates')) {
    for (const k of (at.searchParams.get('on_conflict') ?? 'id').split(',')) {
      const values = [...new Set(rows.map((r) => r[k]))];
      if (values.length <= 40 && !mayTranslate(k) && values.every((v) => v !== null && v !== undefined)) find.set(k, `in.(${values.map((v) => JSON.stringify(String(v))).join(',')})`);
    }
  }
  if (![...find.keys()].length) return null;
  find.set('select', texts.join(','));
  find.set('limit', '1000');
  return { url: `${at.origin}${at.pathname}?${find}`, texts };
}

// In the browser one memory serves every client of the tab, and also what is posted to our own server
// (server actions and API routes save with a server client that never saw the translation).
const tabShown: Shown = new Map();
let guarded = false;
function guardPosts() {
  if (guarded || typeof window === 'undefined') return;
  guarded = true;
  const send = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (tabShown.size && url.origin === window.location.origin && init?.body && init.method && init.method !== 'GET') {
      const body = init.body;
      if (typeof body === 'string') init = { ...init, body: restoreJson(body, tabShown) };
      else if (body instanceof FormData) {
        const next = new FormData();
        // Server actions send their arguments as JSON text fields next to the plain form fields.
        body.forEach((v, k) => next.append(k, typeof v !== 'string' ? v : /^[[{"]/.test(v) ? restoreJson(v, tabShown) : restore(v, tabShown)));
        init = { ...init, body: next };
      }
    }
    return send(input, init);
  };
}

type Dict = { words: Map<string, string>; weather: Map<string, string>; patterns: [RegExp, (m: RegExpExecArray, d: Dict) => string | undefined][] };

/** Map from the first element of each pair to the second; the first pair listed wins. */
const toMap = (pairs: Pair[]) => new Map([...pairs].reverse());
const flip = (pairs: Pair[]): Pair[] => pairs.map(([a, b]) => [b, a]);
const system = Object.entries(SYSTEM_EN) as Pair[];
const all = [...system, ...CATALOG, ...SEEDED_EN];

// Names that carry a number or a record name.
const fill = (template: string, m: RegExpExecArray, d: Dict) => {
  let missing = false;
  const out = template.replace(/\{(\d)(\??)\}/g, (_, i, word) => {
    const v = word ? d.words.get(m[+i]) : m[+i];
    if (v === undefined) missing = true;
    return v ?? '';
  });
  return missing ? undefined : out;
};
const SHAPES: [RegExp, string, RegExp, string][] = [ // {n} = as it is, {n?} = looked up
  [/^Şantiye ambarı (\d+)$/, 'Site warehouse {1}', /^Site warehouse (\d+)$/, 'Şantiye ambarı {1}'],
  [/^(Kalite|Saha yönetimi|Şantiye satın alma) · (\d+)$/, '{1?} · {2}', /^(Quality|Site management|Site procurement) · (\d+)$/, '{1?} · {2}'],
  [/^(\d+) · (Saha|Satın alma|Lojistik|Malzeme onayı|Tasarım çizimi onayı)$/, '{1} · {2?}', /^(\d+) · (Site|Procurement|Logistics|Material approval|Design drawing approval)$/, '{1} · {2?}'],
  [/^(\d+) Şantiye ve mühendislik$/, '{1} Site and engineering', /^(\d+) Site and engineering$/, '{1} Şantiye ve mühendislik'],
  [/^([A-Z0-9-]+) panosu$/, '{1} board', /^([A-Z0-9-]+) board$/, '{1} panosu'],
  [/^(.+) periyodik bakım$/, '{1?} periodic maintenance', /^(.+) periodic maintenance$/, '{1?} periyodik bakım'],
  [/^(.+) yıllık genel bakım$/, '{1?} annual overhaul', /^(.+) annual overhaul$/, '{1?} yıllık genel bakım'],
];
const extra: Pair[] = [['Saha yönetimi', 'Site management'], ['Şantiye satın alma', 'Site procurement'], ['Malzeme onayı', 'Material approval'], ['Tasarım çizimi onayı', 'Design drawing approval']];
const shapes = (from: 0 | 2): Dict['patterns'] => SHAPES.map((s) => [s[from] as RegExp, (m, d) => fill(s[from + 1] as string, m, d)]);

let cache: { en: Dict; tr: Dict; stored: Dict } | undefined;
const dicts = () => (cache ??= {
  en: { words: toMap([...all, ...extra]), weather: toMap(WEATHER), patterns: shapes(0) }, // shown to English users
  tr: { words: toMap([...flip(SEEDED_EN)]), weather: new Map(), patterns: [] }, // shown to Turkish users
  stored: { words: toMap(flip([...all, ...extra])), weather: toMap(flip(WEATHER)), patterns: shapes(2) }, // saved by English users
});

function one(s: string, key: string, d: Dict): string {
  if (key === 'weather') return d.weather.get(s) ?? s;
  if (FREE.has(key) && !s.includes(' ')) return s;
  const hit = d.words.get(s);
  if (hit !== undefined) return hit;
  if (s.includes('\n')) return s.split('\n').map((line) => d.words.get(line.trim()) ?? line).join('\n'); // checklists: one item per line
  for (const [re, make] of d.patterns) {
    const m = re.exec(s);
    const out = m && make(m, d);
    if (out) return out;
  }
  return s;
}

/** Translates the catalog values of a JSON text (never the keys). `lang`: 'en' / 'tr' when reading, 'stored' when saving. */
export function localizeCatalog(json: string, lang: 'en' | 'tr' | 'stored', table = '') {
  const d = dicts()[lang];
  let changed = false;
  const walk = (v: unknown, key: string): unknown => {
    if (typeof v === 'string') {
      if (!KEYS.has(key) && !(key === 'name_tr' && table === 'acc_posting_rules')) return v;
      const out = one(v, key, d);
      if (out !== v) changed = true;
      return out;
    }
    if (Array.isArray(v)) return v.map((x) => walk(x, key));
    if (v === null || typeof v !== 'object') return v;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]));
  };
  const out = walk(JSON.parse(json), '');
  return changed ? JSON.stringify(out) : json;
}

/** Database functions that save a whole form: where the texts lie that the form had shown, as [table, argument that holds the key, column of the key]. */
export const FORMS: Record<string, [table: string, arg: string, column?: string][]> = {
  acc_statement_note: [['acc_statement_lines', 'p_line']], fin_final_point: [['fin_final_points', 'p.id']], fin_final_save: [['fin_finals', 'p.id']], fin_final_agree: [['fin_finals', 'p.id']],
  cp_meter_save: [['cp_meters', 'p.id']], cp_meter_bill_save: [['cp_meter_bills', 'p.id']], qc_effect_save: [['ncr', 'p_ids']], re_floor_save: [['re_floors', 'p_building', 'building_id']], it_sub_save: [['it_subs', 'p.id']], it_sub_decide: [['it_subs', 'p_sub']],
  cm_permit_save: [['cm_permits', 'p.id']], cm_permit_set_save: [['cm_permit_sets', 'p.id']], cm_permit_step: [['cm_permits', 'p_id']],
  ct_damage_save: [['ct_damages', 'p.id']], ct_policy_save: [['ct_policies', 'p.paper_id', 'paper_id']],
  fb_load_save: [['fb_loads', 'p.id']], fb_piece_save: [['fb_pieces', 'p_id']], fn_loan_note: [['fn_loans', 'p_id']], fn_loan_save: [['fn_loans', 'p_id']],
  hr_training_save: [['hr_trainings', 'p.id']], hr_trip_save: [['hr_trips', 'p.id']], hr_renewal_save: [['hr_renewals', 'p.employee', 'employee_id']], dc_read_crew: [['dc_reads', 'p_id']],
  hse_scaffold_save: [['hse_scaffolds', 'p.id']], la_complaint_save: [['la_complaints', 'p.id']], lg_stay_save: [['lg_stays', 'p.id'], ['lg_stay_items', 'p.id', 'stay_id']],
  po_return_save: [['po_returns', 'p_doc', 'doc_id']], wh_handed_save: [['wh_handed', 'p_id']],
  jv_save: [['jv_ventures', 'p.id'], ['jv_partners', 'p.id', 'venture_id']], jv_call_save: [['jv_calls', 'p.id']], jv_move_save: [['jv_moves', 'p.id']], jv_matter_save: [['jv_matters', 'p.id']],
};

/** A fetch for the Supabase client: translates names and catalog texts in data responses into the interface language. `ask` sends the requests. */
export function localizedFetch(english: () => boolean, ask: typeof fetch = (...a) => fetch(...a)): typeof fetch {
  let pairs: Promise<NamePair[]> | undefined; // read once per client
  const load = async (base: string, headers: HeadersInit | undefined) => {
    // The pages of a supplier may not read these lists, and asking would only leave a refusal in the console.
    if (typeof location !== 'undefined' && location.pathname.startsWith('/supplier')) return [];
    const h = new Headers(headers);
    ['content-type', 'prefer', 'range', 'accept'].forEach((k) => h.delete(k));
    const found: NamePair[] = [];
    const lists = await Promise.all(SOURCES.map(([table, columns]) => ask(`${base}/rest/v1/${table}?select=${columns}`, { headers: h, cache: 'no-store' })));
    for (const res of lists) {
      if (!res.ok) continue; // columns not there yet, or no access
      for (const r of (await res.json()) as Record<string, string | null>[]) {
        if (r.name && r.name_en) found.push([r.name, r.name_en]);
        if (r.group_name && r.group_name_en) found.push([r.group_name, r.group_name_en]);
      }
    }
    return [...new Map(found)];
  };
  // On the server a client lives for one request: what it read translated is turned back when it writes.
  const shown: Shown = typeof window === 'undefined' ? new Map() : tabShown;
  guardPosts();
  /** The text of an answer as this reader sees it. */
  const translate = async (raw: string, en: boolean, base: string, headers: HeadersInit | undefined, table: string, seen: Shown) => {
    let text = raw;
    if (en) {
      text = localizeJson(text, await (pairs ??= load(base, headers)));
      text = localizeDemo(text, await englishDemo(), seen, table); // before the catalog, which works line by line
    }
    return localizeCatalog(text, en ? 'en' : 'tr', table);
  };
  // A form rendered on the server shows translated texts, but its save is another request that has not seen them.
  // So the row is read once more before it is overwritten: a text that comes back as it was shown keeps its stored form.
  const keepStored = async (url: string, init: RequestInit, base: string, table: string): Promise<RequestInit> => {
    try {
      const h = new Headers(init.headers), body = JSON.parse(init.body as string), before = rowsBefore(url, init.method!, h.get('prefer') ?? '', body);
      if (!before) return init;
      ['content-type', 'content-profile', 'prefer', 'range', 'accept'].forEach((k) => h.delete(k));
      const res = await ask(before.url, { headers: h, cache: 'no-store' });
      if (!res.ok) return init;
      const raw = await res.text(), stored = JSON.parse(raw) as Record<string, unknown>[], seen = JSON.parse(await translate(raw, true, base, init.headers, table, new Map())) as Record<string, unknown>[];
      const back = new Map(before.texts.map((k) => { const m: Shown = new Map(); stored.forEach((r, i) => pairUp(seen[i][k], r[k], m)); return [k, m]; }));
      if (![...back.values()].some((m) => m.size)) return init;
      const row = (r: Record<string, unknown>) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, back.has(k) ? restore(v, back.get(k)!) : v]));
      return { ...init, body: JSON.stringify(Array.isArray(body) ? body.map(row) : row(body)) };
    } catch {
      return init;
    }
  };
  // The same for a form that is saved through a database function: its record is read as it was shown, and `shown` then turns the texts back.
  const readForm = async (name: string, init: RequestInit, base: string) => {
    const body = JSON.parse(init.body as string) as Record<string, unknown>, h = new Headers(init.headers);
    ['content-type', 'content-profile', 'prefer', 'range', 'accept'].forEach((k) => h.delete(k));
    await Promise.all((FORMS[name] ?? []).map(async ([table, arg, column = 'id']) => {
      const key = arg.split('.').reduce<unknown>((v, k) => (v as Record<string, unknown> | null)?.[k], body);
      if (!key) return; // a new record: nothing was shown
      try {
        const res = await ask(`${base}/rest/v1/${table}?select=*&${column}=eq.${encodeURIComponent(String(key))}`, { headers: h, cache: 'no-store' });
        if (res.ok) await translate(await res.text(), true, base, init.headers, table, shown);
      } catch { /* the save itself says what is wrong */ }
    }));
  };
  return async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    const at = url.indexOf('/rest/v1/'), base = url.slice(0, at);
    const table = at < 0 ? '' : url.slice(at + 9).split('?')[0];
    const en = at >= 0 && english();
    if (en && typeof init?.body === 'string' && (init.method === 'POST' || init.method === 'PATCH' || init.method === 'PUT')) {
      if (table.startsWith('rpc/')) await readForm(table.slice(4), init, base);
      else if (init.method !== 'PUT') init = await keepStored(url, init, base, table);
      if (shown.size) init = { ...init, body: restoreJson(init.body as string, shown) }; // tables and RPC arguments
      if (CATALOG_TABLES.has(table) && init.method !== 'PUT') init = { ...init, body: localizeCatalog(init.body as string, 'stored', table) };
    }
    const res = await ask(input, init);
    if (at < 0 || !res.ok || res.status === 204 || !res.headers.get('content-type')?.includes('json')) return res;
    try {
      const raw = await res.clone().text(), text = await translate(raw, en, base, init?.headers, table, shown);
      if (text === raw) return res;
      const headers = new Headers(res.headers);
      headers.delete('content-length');
      headers.delete('content-encoding');
      return new Response(text, { status: res.status, statusText: res.statusText, headers });
    } catch {
      return res;
    }
  };
}
