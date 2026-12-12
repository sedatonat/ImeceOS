// TradeArtery tedarikçi rehberinden (herkese açık sayfalar) tedarikçi eşitleme.
// Liste: /tedarikci/data/index.js · ayrıntı: /tedarikci/f/<kimlik>/. Sayfalardan kişisel iletişim bilgisi alınmaz; dolu iletişim alanının üstüne yazılmaz.
// Not: testler ve ilk yükleme bu dosyayı doğrudan içe aktarır; göreli (uzantısız) import eklemeyin.

export const SOURCE = 'tradeartery';
export const BASE = 'https://tradeartery.com/tedarikci';
export type Entry = { i: string; n: string; c: string; l?: string; y?: string; t?: string; m?: string; b?: string };

export function parseIndex(js: string): Entry[] {
  const a = js.indexOf('['), z = js.lastIndexOf(']');
  return a < 0 || z < a ? [] : JSON.parse(js.slice(a, z + 1));
}

const ENT: Record<string, string> = { amp: '&', quot: '"', lt: '<', gt: '>', '#x27': "'", '#39': "'", nbsp: ' ' };
const text = (s: string) => s.replace(/<[^>]+>/g, ' ').replace(/&(#x27|#39|amp|quot|lt|gt|nbsp);/g, (_, k) => ENT[k]).replace(/\s+/g, ' ').trim();

const BOXES = ['info', 'sales', 'contact', 'office', 'mail', 'admin', 'support', 'hello', 'export', 'import', 'iletisim', 'bilgi', 'satis', 'pazarlama', 'ihracat', 'ithalat', 'muhasebe', 'genel', 'kurumsal', 'destek', 'order', 'purchasing', 'service', 'servis', 'post', 'sekreter', 'santral', 'merkez', 'teklif', 'uretim', 'fabrika', 'marketing', 'company', 'firma', 'sirket', 'teknik', 'musteri'];
/** Yalnız kurumsal posta kutusu; kişi adı taşıyan adres alınmaz. */
export const corporateEmail = (e: string) => (e.includes('@') && BOXES.some((k) => e.split('@')[0].toLowerCase().startsWith(k)) ? e : null);
/** TR cep numarası alınmaz; santral ve sabit hat kalır. */
export const landline = (p: string) => { const d = p.replace(/\D/g, '').replace(/^(90|0)/, ''); return !(d.length === 10 && d.startsWith('5')); };

export function parsePage(html: string) {
  const box = html.slice(Math.max(0, html.indexOf('class="box contact"')));
  const contact = box.slice(0, box.indexOf('</div>'));
  const links = Array.from(contact.matchAll(/href="([^"]+)"/g), (m) => m[1].replace(/&amp;/g, '&'));
  const kv = new Map(Array.from(html.matchAll(/<dt>([\s\S]*?)<\/dt><dd>([\s\S]*?)<\/dd>/g), (m) => [text(m[1]), text(m[2])]));
  const email = links.filter((l) => l.startsWith('mailto:')).map((l) => corporateEmail(l.slice(7))).find(Boolean) ?? null;
  const phone = Array.from(contact.matchAll(/href="tel:[^"]*"[^>]*>([^<]+)</g), (m) => text(m[1])).find(landline) ?? null;
  return { website: links.find((l) => /^https?:/i.test(l)) ?? null, email, phone, legal_name: kv.get('Ticari unvan') ?? null, address: kv.get('Adres') ?? null };
}

/** Liste satırındaki alanların parmak izi: değiştiyse ayrıntı sayfası yeniden okunur. */
export const hashOf = (e: Entry) => [e.n, e.c, e.l, e.y, e.t, e.m, e.b].map((x) => x ?? '').join('|');

export function toRow(e: Entry, d: ReturnType<typeof parsePage>) {
  return {
    name: e.n, vendor_type: e.t?.trim() === 'SubCon' ? 'subcontractor' : 'supplier',
    city: e.l || null, country: e.y || null, category_codes: e.c ? [e.c.toUpperCase()] : [],
    brands: e.b || null, materials: e.m || null, ...d,
    source: SOURCE, source_id: e.i, source_hash: hashOf(e), source_synced_at: new Date().toISOString(),
  };
}

const get = async (url: string) => {
  const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`${url} → ${r.status}`);
  return r.text();
};
const nameKey = (s: string) => s.toLocaleLowerCase('tr-TR').replace(/[^\p{L}\p{N}]+/gu, '');

async function allVendors(db: any, orgId: string) {
  const out: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('vendors').select('id, name, status, source, source_id, source_hash, source_synced_at, email, phone, legal_name, address, website').eq('org_id', orgId).order('id').range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

/** Var olan kayda yazılacaklar: boş gelen alan silmez; dolu iletişim bilgisi (ör. Excel'den yüklenen) korunur. */
export function patchFor(own: Record<string, any>, row: Record<string, any>) {
  const keep = ['email', 'phone', 'legal_name', 'address', 'website'];
  const extra = ['website', 'brands', 'materials', 'source', 'source_id', 'source_hash', 'source_synced_at'];
  return Object.fromEntries(Object.entries(row).filter(([k, v]) =>
    v !== null && !(Array.isArray(v) && !v.length) && !(keep.includes(k) && own[k]) && (own.status === 'candidate' || extra.includes(k))));
}

export type SyncResult = { total: number; added: number; updated: number; linked: number; removed: number; failed: number; left: number };

/**
 * Bir kuruluşun tedarikçilerini rehberle eşitler. Her çalışmada en çok `maxNew` yeni ve `refresh` eski kayıt okunur.
 * Etkinleştirilmiş (aday olmayan) kayıtların elle girilmiş bilgisine dokunulmaz; yalnız rehber alanları güncellenir.
 */
export async function syncTradeArtery(db: any, orgId: string, { maxNew = 200, refresh = 80 } = {}): Promise<SyncResult> {
  const list = parseIndex(await get(`${BASE}/data/index.js`));
  if (!list.length) throw new Error('TradeArtery listesi boş geldi; eşitleme yapılmadı.');
  const have = await allVendors(db, orgId);
  const bySource = new Map(have.filter((v) => v.source === SOURCE).map((v) => [v.source_id, v]));
  const byName = new Map(have.filter((v) => !v.source && v.status !== 'merged').map((v) => [nameKey(v.name), v]));

  const fresh = list.filter((e) => !bySource.has(e.i));
  const changed = list.filter((e) => bySource.has(e.i) && bySource.get(e.i).source_hash !== hashOf(e));
  const stale = list.filter((e) => bySource.has(e.i) && bySource.get(e.i).source_hash === hashOf(e))
    .sort((a, b) => String(bySource.get(a.i).source_synced_at).localeCompare(String(bySource.get(b.i).source_synced_at))).slice(0, refresh);
  const todo = [...changed.slice(0, maxNew), ...fresh.slice(0, maxNew), ...stale];

  const res: SyncResult = { total: list.length, added: 0, updated: 0, linked: 0, removed: 0, failed: 0, left: Math.max(0, fresh.length - maxNew) + Math.max(0, changed.length - maxNew) };
  for (let i = 0; i < todo.length; i += 8) {
    await Promise.all(todo.slice(i, i + 8).map(async (e) => {
      try {
        const row = toRow(e, parsePage(await get(`${BASE}/f/${encodeURIComponent(e.i)}/`)));
        const own = bySource.get(e.i) ?? byName.get(nameKey(e.n));
        const q = own
          ? db.from('vendors').update(patchFor(own, row)).eq('id', own.id)
          : db.from('vendors').insert({ ...row, org_id: orgId, status: 'candidate' });
        const { error } = await q;
        if (error) throw new Error(error.message);
        if (!own) res.added++; else if (bySource.has(e.i)) res.updated++; else res.linked++;
      } catch { res.failed++; }
    }));
  }
  // Rehberden kaldırılan adaylar pasife alınır. Liste beklenenden çok küçükse (bozuk yayın) dokunulmaz.
  const ids = new Set(list.map((e) => e.i));
  const gone = have.filter((v) => v.source === SOURCE && v.status === 'candidate' && !ids.has(v.source_id));
  if (gone.length && gone.length < bySource.size * 0.2) {
    const { error } = await db.from('vendors').update({ status: 'passive', status_reason: 'TradeArtery rehberinden kaldırıldı', status_date: new Date().toISOString().slice(0, 10) }).in('id', gone.map((v) => v.id));
    if (!error) res.removed = gone.length;
  }
  return res;
}
