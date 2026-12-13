import raw from './modules.json';

export type Item = { n: string; d: string };
export type Dom = { code: string; name: string; desc: string; groups: { g: string; items: Item[] }[] };
export type Field = { key: string; label: string; options?: string[]; kind: 'text' | 'select' | 'date' | 'number' };

export const DOMS = raw as Dom[];
export const flat = (d: Dom) => d.groups.flatMap((g) => g.items.map((it) => ({ ...it, g: g.g })));
export const moduleKey = (d: Dom, it: Item) => `${d.code}/${it.n}`;
export const TOTAL = DOMS.reduce((s, d) => s + flat(d).length, 0);

// Derin uygulanan modüller: kendi ekranına gider.
export const LIVE: Record<string, string> = {
  'Talep (malzeme / hizmet)': '/app/requisitions', 'RFQ ve doküman ekleri': '/app/rfq', 'Teklif karşılaştırma tablosu': '/app/rfq',
  'Satın alma siparişi (PO)': '/app/orders', 'Tedarikçi ve taşeron kartı': '/app/vendors', 'Onay ve iş akışı motoru': '/app/requisitions',
  'Denetim izi': '/admin/audit', 'Kimlik ve yetki': '/admin/users', 'Siparişi verilmemiş talep izleme': '/app/reports?r=mr-bakiye',
};
export const liveFor = (n: string) => {
  if (LIVE[n]) return LIVE[n];
  const s = n.toLocaleLowerCase('tr-TR');
  if (/rutin|tekrarlayan görev|vardiya kontrol/.test(s)) return '/app/routines';
  if (/iş devri|vekalet|izin devri/.test(s)) return '/app/routines/handover';
  if (/koordinasyon|takip kartı|toplantı takib/.test(s)) return '/app/expediting/coordination';
  if (/talimat|predpisan|denetim bulgu/.test(s)) return '/app/site/talimat';
  if (/aksiyon madde|toplantı tutana|mom\b/.test(s)) return '/app/site/aksiyon';
  if (/saha yürüyüş|walk-?down|düzen.temizlik/.test(s)) return '/app/site/yuruyus';
  if (/işverene teslim|handover|teslim tutana/.test(s)) return '/app/site/teslim';
  if (/araç talep|kamyon sipariş|tır sipariş|yurt ?içi nakliye/.test(s)) return '/app/site/arac';
  if (/kiralama|kira süre|iskele kira/.test(s)) return '/app/site/kira';
  if (/boq|metraj|iş kalemi/.test(s)) return '/app/cost/work-items';
  if (/beton sipariş|beton döküm|mikser/.test(s)) return '/app/site/beton';
  if (/atık|çöp/.test(s)) return '/app/site/atik';
  if (/hurda/.test(s)) return '/app/site/hurda';
  if (/boşaltma tutana|unloading/.test(s)) return '/app/site/tup';
  if (/sıcaklık|nem kayd|termohigro/.test(s)) return '/app/site/iklim';
  if (/taşeron malzeme/.test(s)) return '/app/site/taseron';
  if (/öğrenilmiş ders|lessons learned/.test(s)) return '/app/site/ders';
  if (/ambar|stok|envanter|depo/.test(s)) return '/app/warehouse';
  if (/sevkiyat|lojistik|gümrük|konteyner|sefer/.test(s)) return '/app/shipments';
  if (/döviz|kur\b/.test(s)) return '/app/misc/rates';
  if (/tedarikçi (puan|değerlendirme|performans)/.test(s)) return '/app/misc/rating';
  if (/wps|iş paketi/.test(s)) return '/app/wps';
  if (/maliyet kodu/.test(s)) return '/app/misc/cost';
  if (/hakediş|ilerleme ödemesi|taşeron sözleşme/.test(s)) return '/app/cost/progress-payments';
  if (/fatura|3'lü|üçlü eşleş/.test(s)) return '/app/cost/invoices';
  if (/nakit|ödeme planı/.test(s)) return '/app/cost/cash-flow';
  if (/bütçe/.test(s)) return '/app/cost/budget';
  if (/maliyet|eac|taahhüt|kazanılmış değer/.test(s)) return '/app/cost';
  if (/puantaj|adam-saat|işgücü|insan gücü/.test(s)) return '/app/site/puantaj';
  if (/günlük (saha )?rapor|şantiye günlüğü/.test(s)) return '/app/site/daily';
  if (/ekipman|iş makine|makine parkı/.test(s)) return '/app/site/ekipman';
  if (/uygunsuzluk|ncr/.test(s)) return '/app/site/ncr';
  if (/muayene|itp|test ve kontrol/.test(s)) return '/app/site/ir';
  if (/çalışma izni|ptw/.test(s)) return '/app/site/permits';
  if (/isg|iş güvenliği|kaza|ramak kala/.test(s)) return '/app/site/isg';
  if (/doküman|transmittal|çizim kayıt|dcc/.test(s)) return '/app/dcc/documents';
  return null;
};

/** Modül açıklamasından form alanları türetir: "a, b (x, y), c × d" → alanlar; parantez içi virgüllü ise seçim listesi. */
export function fieldsOf(it: Item): Field[] {
  const src = it.d.split(/;/)[0];
  const parts: string[] = [];
  let depth = 0, cur = '';
  for (const ch of src) {
    if (ch === '(') depth++;
    if (ch === ')') depth = Math.max(0, depth - 1);
    if (depth === 0 && /[,×+·/]/.test(ch)) { parts.push(cur); cur = ''; } else cur += ch;
  }
  parts.push(cur);
  const out: Field[] = [];
  parts.map((p) => p.trim()).filter(Boolean).forEach((p, i) => {
    const m = p.match(/^(.*?)\s*\((.*)\)\s*$/);
    let label = (m ? m[1] : p).replace(/^(ve|ile)\s+/i, '').trim();
    const opts = m && m[2].includes(',') ? m[2].split(',').map((x) => x.trim()).filter(Boolean) : undefined;
    if (!label || label.split(/\s+/).length > 6) return;
    label = label.charAt(0).toLocaleUpperCase('tr-TR') + label.slice(1);
    const kind: Field['kind'] = opts ? 'select' : /tarih|vade|süre sonu|bitiş|başlangıç/i.test(label) ? 'date' : /tutar|miktar|adet|oran|puan|bedel|maliyet|saat|gün|yüzde/i.test(label) ? 'number' : 'text';
    out.push({ key: `f${i}`, label: label.slice(0, 48), options: opts, kind });
  });
  return out.slice(0, 8).length ? out.slice(0, 8) : [{ key: 'f0', label: 'Ayrıntı', kind: 'text' }];
}

export const REC_STATUS: Record<string, string> = { open: 'Açık', in_progress: 'Sürüyor', waiting: 'Onay bekliyor', done: 'Tamamlandı', cancelled: 'İptal' };
