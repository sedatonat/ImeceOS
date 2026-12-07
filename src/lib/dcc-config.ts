import type { SupabaseClient } from '@supabase/supabase-js';
import { MAIL_TYPES, type Tone } from '@/lib/dcc';

// DCC proje ayarları (Aconex › Setup): listeler, yazışma türleri, inceleme sonuç setleri, alan etiketleri.
// Proje kaydı varsa o, yoksa varsayılan (project_id boş) kullanılır.

export type LItem = { code: string; label: string; color: Tone | null };
export type MField = { key: string; label: string; type: 'text' | 'textarea' | 'select' | 'yesno' | 'date' | 'number' | 'list'; options?: string[]; list?: string; required?: boolean };
export type MType = { code: string; label: string; en: string | null; description: string | null; response: string; days: number; reply_type: string | null; transmittal: boolean; fields: MField[]; active: boolean; sort: number };
export type RLabel = { code: string; label: string; color: Tone; doc_status?: string | null };
export type RSet = { id: string; project_id: string | null; name: string; is_default: boolean; labels: RLabel[]; auto_doc_status: boolean; entry_doc_status: string | null };

export const LIST_KEYS: [string, string][] = [
  ['reason_for_issue', 'Gönderim nedeni (Reason for Issue)'], ['doc_status', 'Doküman durumu (Status)'], ['doc_type', 'Doküman türü (Type)'], ['discipline', 'Disiplin (Discipline)'],
  ['category', 'Kategori (Category)'], ['print_size', 'Baskı boyutu (Print Size)'],
];
export const ATTR_KEYS = { mail: ['mail_attr1', 'mail_attr2', 'mail_attr3', 'mail_attr4'], doc: ['doc_attr1', 'doc_attr2', 'doc_attr3', 'doc_attr4'] } as const;

export async function loadCfg(s: SupabaseClient, projectId?: string | null) {
  const [{ data: lists }, { data: types }, { data: sets }] = await Promise.all([
    s.from('dc_lists').select('project_id, list_key, code, label, color, sort, active').eq('active', true).order('sort').order('label'),
    s.from('dc_mail_types').select('*').order('sort'),
    s.from('dc_review_sets').select('*').order('created_at'),
  ]);
  const by = new Map<string, LItem[]>();
  const keys = Array.from(new Set((lists ?? []).map((l) => l.list_key)));
  for (const k of keys) {
    const proj = (lists ?? []).filter((l) => l.list_key === k && projectId && l.project_id === projectId);
    const base = (lists ?? []).filter((l) => l.list_key === k && !l.project_id);
    by.set(k, (proj.length ? proj : base).map((l) => ({ code: l.code, label: l.label, color: (l.color as Tone) ?? null })));
  }
  const mtypes: MType[] = (types ?? []).length
    ? (types ?? []).map((t: any) => ({ ...t, fields: Array.isArray(t.fields) ? t.fields : [] }))
    : MAIL_TYPES.map((m, i) => ({ code: m.code, label: m.label, en: m.en, description: m.desc, response: m.resp, days: m.days, reply_type: m.reply, transmittal: !!m.docs, fields: [], active: true, sort: i }));
  const rsets: RSet[] = (sets ?? []) as any;
  const defSet = rsets.find((x) => x.project_id === projectId && x.is_default) ?? rsets.find((x) => !x.project_id && x.is_default) ?? rsets[0] ?? null;
  const list = (k: string) => by.get(k) ?? [];
  const lbl = (k: string, code?: string | null) => (code ? list(k).find((x) => x.code === code)?.label ?? code : '—');
  const color = (k: string, code?: string | null) => (code ? list(k).find((x) => x.code === code)?.color ?? null : null);
  const attr = (k: string) => list('label').find((x) => x.code === k)?.label ?? k.replace(/^(mail|doc)_attr/, 'Özellik ');
  const mtype = (c?: string | null) => mtypes.find((m) => m.code === c);
  const set = (id?: string | null) => rsets.find((x) => x.id === id) ?? defSet;
  return { list, lbl, color, attr, mtypes: mtypes.filter((m) => m.active), allTypes: mtypes, mtype, sets: rsets, defSet, set };
}
export type Cfg = Awaited<ReturnType<typeof loadCfg>>;

/** Sonuç etiketi ve rengi; set yoksa A–D varsayılanı. */
export function outcomeOf(set: RSet | null | undefined, code?: string | null): RLabel | null {
  if (!code) return null;
  return set?.labels.find((l) => l.code === code) ?? { code, label: code, color: 'muted' };
}
/** Setteki en kötü (listede en alttaki) sonuç. */
export function lowest(set: RSet | null | undefined, codes: (string | null | undefined)[]) {
  const v = codes.filter(Boolean) as string[];
  if (!v.length) return null;
  const order = (set?.labels ?? []).map((l) => l.code);
  return v.reduce((a, b) => (order.indexOf(b) > order.indexOf(a) ? b : a));
}
/** Red sonucu: setin son etiketi (Aconex: yalnız son etiket "If Rejected" koşulunu tetikler). */
export const isReject = (set: RSet | null | undefined, code?: string | null) => !!code && !!set?.labels.length && set.labels[set.labels.length - 1].code === code;
