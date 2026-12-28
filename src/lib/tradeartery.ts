// The firm list is TradeArtery's (tradeartery.com, the supplier directory). ImeceOS mirrors it, and a firm opened here is written there first-hand.
// Read: /data/tedarikci.js (public file). Write: one file per firm into the site's own repository; the site publishes it by itself in a minute or two.
// The file name, the Turkish mailbox words and the one-letter fields below are what the source site uses (matching data).
// Note: tests import this file directly (with tests/load.mjs).
import { tx } from './tx';
import { todayIst } from './day';
import { normName, similarity } from './vendors';

export const SOURCE = 'tradeartery';
const SITE = 'https://tradeartery.com';
const REPO = 'https://api.github.com/repos/sedatonat/tradeartery/contents/data/tedarikci/eklenen';
export const firmPage = (id: string) => `${SITE}/tedarikci/?f=${encodeURIComponent(id)}`;
/** New firms can be written to TradeArtery. Without the key the list is only read and a new firm stays in ImeceOS. */
export const directoryConnected = () => !!process.env.TRADEARTERY_TOKEN;

export type Firm = { id: string; name: string; category: string; country: string; city: string; website: string; phone: string; materials: string; brands: string; kinds: string; legal_name: string; address: string };
/** `moved`: old id → id of the firm it was merged into. */
export type Directory = { firms: Firm[]; categories: Record<string, [string, string]>; moved: Record<string, string> };

export function parseDirectory(js: string): Directory {
  const a = js.indexOf('{'), z = js.lastIndexOf('}');
  if (a < 0 || z < a) return { firms: [], categories: {}, moved: {} };
  const d = JSON.parse(js.slice(a, z + 1)), t = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  // order of a row: id, name, category, country, city, district, lat, lon, precision, source, website, phone, materials, brands, kinds, own category, legal name, address
  const firms = (d.f as any[][]).map((r) => ({
    id: String(r[0]), name: String(r[1]), category: String(r[2]), country: d.u[r[3]] ?? '', city: d.s[r[4]] ?? '', website: /^https?:/i.test(t(r[10])) ? t(r[10]) : '', phone: t(r[11]),
    materials: t(r[12]), brands: t(r[13]), kinds: t(r[14]), legal_name: t(r[16]), address: t(r[17]),
  }));
  return { firms, categories: d.kat ?? {}, moved: d.y ?? {} };
}

let kept: { at: number; dir: Directory } | null = null;
/** The list as it is on the site now; `fresh` skips the copy kept for a minute. */
export async function readDirectory(fresh = false): Promise<Directory> {
  if (!fresh && kept && Date.now() - kept.at < 60_000) return kept.dir;
  const r = await fetch(`${SITE}/data/tedarikci.js`, { cache: 'no-store', signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(tx('TradeArtery cannot be reached right now. Try again in a few minutes.'));
  const dir = parseDirectory(await r.text());
  if (!dir.firms.length) throw new Error(tx('The TradeArtery list came back empty; no sync was done.'));
  kept = { at: Date.now(), dir };
  return dir;
}

/** Version mark of the list on the site; it changes with every publish. Null: the site cannot be reached. */
export async function directoryMark(): Promise<string | null> {
  try {
    const r = await fetch(`${SITE}/data/tedarikci.js`, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(10000) });
    return r.ok ? r.headers.get('etag') : null;
  } catch { return null; }
}

/** Firms of the directory that may be the one meant: the name contains every word written, or is nearly the same. Best first. */
export function lookUp(firms: Firm[], name: string, max = 8): { firm: Firm; same: number }[] {
  const n = normName(name), words = n.split(' ').filter(Boolean);
  if (!words.length) return [];
  return firms.map((firm) => {
    const m = normName(firm.name), near = Math.abs(m.length - n.length) <= n.length * 0.4 ? similarity(firm.name, name) : 0;
    return { firm, same: words.every((w) => m.includes(w)) ? Math.max(near, 0.7) : near };
  }).filter((x) => x.same >= 0.7).sort((a, b) => b.same - a.same || a.firm.name.localeCompare(b.firm.name, 'tr')).slice(0, max);
}

const REGIONS = 'AE AF AL AM AR AT AU AZ BA BD BE BG BH BR BY CA CH CL CN CO CY CZ DE DK DZ EE EG ES ET FI FR GB GE GH GR HK HR HU ID IE IL IN IQ IR IS IT JO JP KE KG KR KW KZ LB LT LU LV LY MA MD ME MK MN MT MX MY NG NL NO NZ OM PE PH PK PL PT QA RO RS RU SA SD SE SG SI SK SN SY TH TJ TM TN TR TW TZ UA UG US UZ VN YE ZA'.split(' ');
const OWN: Record<string, string> = { TR: 'Türkiye', US: 'USA', GB: 'UK' };
const plain = (s: string) => s.toLocaleLowerCase('tr-TR').replace(/ı/g, 'i').normalize('NFD').replace(/\p{M}/gu, '').trim();
/** Country as the directory writes it: "TR", "Turkey", "Almanya" → "Türkiye", "Germany". Null: not a country we know. */
export function directoryCountry(text: string): string | null {
  const t = plain(text), en = new Intl.DisplayNames('en', { type: 'region' }), tr = new Intl.DisplayNames('tr', { type: 'region' });
  const c = REGIONS.find((r) => [r, OWN[r] ?? '', en.of(r)!, tr.of(r)!].some((x) => x && plain(x) === t)) ?? ({ turkey: 'TR', turkiye: 'TR', abd: 'US', ingiltere: 'GB' } as Record<string, string>)[t];
  return c ? OWN[c] ?? en.of(c)! : null;
}

const BOXES = ['info', 'sales', 'contact', 'office', 'mail', 'admin', 'support', 'hello', 'export', 'import', 'iletisim', 'bilgi', 'satis', 'pazarlama', 'ihracat', 'ithalat', 'muhasebe', 'genel', 'kurumsal', 'destek', 'order', 'purchasing', 'service', 'servis', 'post', 'sekreter', 'santral', 'merkez', 'teklif', 'uretim', 'fabrika', 'marketing', 'company', 'firma', 'sirket', 'teknik', 'musteri'];
/** Corporate mailbox only; addresses carrying a person's name are not taken. */
export const corporateEmail = (e: string) => (e.includes('@') && BOXES.some((k) => e.split('@')[0].toLowerCase().startsWith(k)) ? e : null);
/** Turkish and Russian mobile numbers are not shared; switchboard and landline are. */
export const landline = (p: string) => { const d = p.replace(/\D/g, ''); return !/^(90|0|090)?5\d{9}$/.test(d) && !/^[78]?9\d{9}$/.test(d); };

const noMail = (s: string | null | undefined) => (s ?? '').replace(/\s*[\w.+-]+@[\w.-]+/g, '').trim();
/** What the public directory gets of a vendor. Tax number, contact person, e-mail, payment terms and notes never leave ImeceOS. */
export function toShare(v: Record<string, any>) {
  const web = noMail(v.website);
  return {
    n: noMail(v.name), c: String(v.category_codes?.[0] ?? 'diger').toLowerCase(), u: directoryCountry(v.country ?? '') ?? '', s: noMail(v.city),
    w: /^https?:\/\//i.test(web) ? web : '', t: v.phone && landline(v.phone) ? noMail(v.phone) : '', m: noMail(v.materials), b: noMail(v.brands), y: v.vendor_type === 'subcontractor' ? 't' : 's',
  };
}
export const firmId = (name: string) => plain(name).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '') || 'firma';

/** Writes one firm to TradeArtery. 'taken': a firm with this id was already sent. */
export async function sendFirm(id: string, vendor: Record<string, any>): Promise<'sent' | 'taken' | 'failed'> {
  const content = Buffer.from(`${JSON.stringify(toShare(vendor))}\n`, 'utf8').toString('base64');
  try {
    const r = await fetch(`${REPO}/${id}.json`, {
      method: 'PUT', cache: 'no-store', signal: AbortSignal.timeout(20000),
      headers: { Authorization: `Bearer ${process.env.TRADEARTERY_TOKEN?.trim()}`, Accept: 'application/vnd.github+json', 'User-Agent': 'imeceos' },
      body: JSON.stringify({ message: `Yeni firma: ${id}`, content }),
    });
    return r.ok ? 'sent' : r.status === 422 ? 'taken' : 'failed';
  } catch { return 'failed'; }
}

/** Fingerprint of a directory row: if it changed, the vendor is written again. Null on a vendor: not seen in the directory yet. */
export const hashOf = (f: Firm) => Object.values(f).join('|');

export function toRow(f: Firm) {
  return {
    name: f.name, vendor_type: f.kinds === 't' ? 'subcontractor' : 'supplier', city: f.city || null, country: f.country || null, category_codes: f.category ? [f.category.toUpperCase()] : [],
    brands: f.brands || null, materials: f.materials || null, website: f.website || null, phone: f.phone || null, legal_name: f.legal_name || null, address: f.address || null,
    source: SOURCE, source_id: f.id, source_hash: hashOf(f), source_synced_at: new Date().toISOString(),
  };
}
const nameKey = (s: string) => s.toLocaleLowerCase('tr-TR').replace(/[^\p{L}\p{N}]+/gu, '');
const COLS = ['name', 'vendor_type', 'city', 'country', 'category_codes', 'brands', 'materials', 'website', 'phone', 'legal_name', 'address', 'source', 'source_id', 'source_hash', 'source_synced_at'];

async function allVendors(db: any, orgId: string) {
  const out: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('vendors').select(`id, status, ${COLS.join(', ')}`).eq('org_id', orgId).order('id').range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}
/** What to write to an existing record: an empty value deletes nothing; filled contact data (e.g. loaded from Excel) is kept. */
export function patchFor(own: Record<string, any>, row: Record<string, any>) {
  const keep = ['phone', 'legal_name', 'address', 'website'];
  const extra = ['website', 'brands', 'materials', 'source', 'source_id', 'source_hash', 'source_synced_at'];
  return Object.fromEntries(Object.entries(row).filter(([k, v]) =>
    v !== null && !(Array.isArray(v) && !v.length) && !(keep.includes(k) && own[k]) && (own.status === 'candidate' || extra.includes(k))));
}

export type SyncResult = { total: number; added: number; updated: number; linked: number; removed: number; failed: number; sent: number };

/** What a sync has to write. Pure: no network, no database. */
export function plan(dir: Directory, have: any[]) {
  const now = (v: any) => dir.moved[v.source_id] ?? v.source_id;
  const bySource = new Map<string, any>(), byName = new Map<string, any>(), sourced = have.filter((v) => v.source === SOURCE);
  for (const v of sourced) if (now(v) !== v.source_id && !bySource.has(now(v))) bySource.set(now(v), v);
  for (const v of sourced) if (now(v) === v.source_id) bySource.set(v.source_id, v); // the record that already carries the new id comes first
  for (const v of have) if (!v.source && v.status !== 'merged') byName.set(nameKey(v.name), v);
  const add: any[] = [], change: { own: any; patch: Record<string, any> }[] = [];
  let linked = 0;
  for (const f of dir.firms) {
    let own = bySource.get(f.id);
    if (own && own.source_id === f.id && own.source_hash === hashOf(f)) continue;
    const key = nameKey(f.name);
    if (!own && (own = byName.get(key))) { byName.delete(key); linked++; }
    if (own) change.push({ own, patch: patchFor(own, toRow(f)) }); else add.push(toRow(f));
  }
  const ids = new Set(dir.firms.map((f) => f.id)), used = new Set(bySource.values());
  // Candidates that left the directory, and the second record of two firms merged there. If the list is far smaller than expected (broken publish) nothing is touched.
  const gone = sourced.filter((v) => v.status === 'candidate' && v.source_hash && (!ids.has(now(v)) || !used.has(v)));
  // Opened here, not in the directory yet: sent again.
  const waiting = sourced.filter((v) => !v.source_hash && !ids.has(now(v)));
  return { add, change, linked, waiting, gone: gone.length < sourced.length * 0.2 ? gone : [] };
}

/**
 * Mirrors the directory into an organization's vendors.
 * Manually entered data of activated (non-candidate) records is untouched; only directory fields are updated.
 */
export async function syncTradeArtery(db: any, orgId: string): Promise<SyncResult> {
  const dir = await readDirectory(true);
  const { add, change, linked, waiting, gone } = plan(dir, await allVendors(db, orgId));
  const res: SyncResult = { total: dir.firms.length, added: 0, updated: 0, linked: 0, removed: 0, failed: 0, sent: 0 };
  const parts = <T,>(l: T[]) => Array.from({ length: Math.ceil(l.length / 500) }, (_, i) => l.slice(i * 500, i * 500 + 500));
  for (const l of parts(change)) {
    const { error } = await db.from('vendors').upsert(l.map(({ own, patch }) => ({ ...Object.fromEntries(COLS.map((c) => [c, own[c]])), ...patch, id: own.id, org_id: orgId })), { onConflict: 'id' });
    if (error) res.failed += l.length; else res.updated += l.length;
  }
  for (const l of parts(add)) {
    const { error } = await db.from('vendors').insert(l.map((r) => ({ ...r, org_id: orgId, status: 'candidate' })));
    if (error) res.failed += l.length; else res.added += l.length;
  }
  if (!res.failed) { res.linked = linked; res.updated -= linked; }
  for (const l of parts(gone).flatMap((x) => [x.slice(0, 250), x.slice(250)]).filter((x) => x.length)) {
    const { error } = await db.from('vendors').update({ status: 'passive', status_reason: tx('Removed from the TradeArtery directory'), status_date: todayIst() }).in('id', l.map((v) => v.id));
    if (!error) res.removed += l.length;
  }
  if (directoryConnected()) for (const v of waiting.slice(0, 20)) if (await sendFirm(v.source_id, v) === 'sent') res.sent++;
  return res;
}
