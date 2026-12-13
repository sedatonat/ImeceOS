// Task Management (Jira mantığı) · T-01…T-08 · ayrıntı: claude/task-management-jira.md
// Burada yalnız saf yardımcılar var (istemci ve sunucu ortak). Veritabanı işleri lib/tasks-server.ts'te.

export type Cat = 'TODO' | 'IN_PROGRESS' | 'DONE';
export type Status = { code: string; name: string; name_en: string; category: Cat; color: string | null; sort: number };
export type Transition = {
  id: string; workflow_code: string; from_status: string | null; to_status: string; name: string;
  conditions: string[]; validators: string[]; post: string[]; screen: string | null; approval: { label: string; rule: string }[] | null; sort: number;
};
export type WorkType = { code: string; name: string; level: number; workflow_code: string; icon: string | null; sort: number };
export type Workflow = { code: string; name: string; version: number; statuses: string[]; initial: string; note: string | null };
export type Space = {
  id: string; key: string; name: string; category: 'central' | 'project' | 'site' | 'personal'; project_id: string | null; department: string | null;
  team_code: string | null; lead_id: string | null; wip: Record<string, number>; cycles: boolean; seq: number; description: string | null; archived_at: string | null;
};
export type Item = {
  id: string; space_id: string; seq: number; key: string; type_code: string; parent_id: string | null; title: string; description: string | null;
  status: string; resolution: string | null; priority: 'highest' | 'high' | 'normal' | 'low'; assignee_id: string | null; reporter_id: string | null;
  start_date: string | null; due_date: string | null; estimate_min: number | null; rank: number; confidential: boolean; labels: string[];
  recurrence_id: string | null; meeting_id: string | null; source: string | null; source_ref: string | null;
  created_at: string; updated_at: string; resolved_at: string | null; archived_at: string | null;
};

export const PRIORITY: [Item['priority'], string, string][] = [
  ['highest', 'En yüksek', 'text-danger'], ['high', 'Yüksek', 'text-warn'], ['normal', 'Normal', 'text-muted'], ['low', 'Düşük', 'text-muted'],
];
export const prioLabel = (p?: string | null) => PRIORITY.find((x) => x[0] === p)?.[1] ?? '—';
export const prioTone = (p?: string | null) => PRIORITY.find((x) => x[0] === p)?.[2] ?? 'text-muted';

export const CAT_TONE: Record<Cat, string> = { TODO: 'border-border text-muted', IN_PROGRESS: 'border-accent/60 text-accent', DONE: 'border-ok/60 text-ok' };
export const statusTone = (s?: Status | null) =>
  !s ? 'border-border text-muted'
    : s.color === 'warn' ? 'border-warn/60 text-warn'
    : s.color === 'gold' ? 'border-gold/60 text-gold'
    : CAT_TONE[s.category];

export const SPACE_CAT: [Space['category'], string][] = [['central', 'Merkez'], ['project', 'Proje ekibi'], ['site', 'Saha'], ['personal', 'Kişisel']];
/** Departman kısaltmaları (İngilizce taban, G-07). Space anahtarı: <işno>-<departman> (T-06). */
export const DEPTS: [string, string][] = [
  ['PRC', 'Satın alma'], ['LOG', 'Lojistik'], ['WH', 'Ambar'], ['QC', 'Kalite'], ['HSE', 'İSG'], ['DSN', 'Tasarım'], ['PLN', 'Planlama'],
  ['SITE', 'Saha'], ['CTR', 'Sözleşme'], ['FIN', 'Maliyet · finans'], ['BID', 'Teklif'], ['EQP', 'Makina ekipman'], ['DCC', 'Doküman'], ['PM', 'Proje yönetimi'], ['SCM', 'SCM · genel'],
];
export const deptLabel = (d?: string | null) => DEPTS.find((x) => x[0] === d)?.[1] ?? d ?? '—';

export const SPACE_ROLES: [string, string, string][] = [
  ['admin', 'Yönetici', 'Alan ayarları, üyeler, iş akışı onayları'],
  ['lead', 'Lider', 'Atama, yeniden açma, iptal, onay adımı'],
  ['member', 'Üye', 'Görev açar, düzenler, ilerletir'],
  ['contributor', 'Katkıda bulunan', 'Yalnız kendine atanan görevi ilerletir'],
  ['viewer', 'İzleyici', 'Yalnız görür'],
  ['external', 'Dış taraf', 'Taşeron / tedarikçi / işveren: yalnız kendine bağlı görevler (T-07)'],
];

export const LINK_TYPES: [string, string, string][] = [
  ['blocks', 'engelliyor', 'şunun yüzünden bekliyor'], ['relates', 'ilişkili', 'ilişkili'], ['duplicates', 'mükerrer', 'mükerreri var'], ['clones', 'kopyası', 'kopyalandı'],
];
export const RECORD_TYPES: [string, string][] = [
  ['WPS', 'WPS'], ['CC', 'Maliyet kodu'], ['ITM', 'Malzeme kodu'], ['MR', 'Talep (MR)'], ['RFQ', 'Teklif talebi'], ['PO', 'Sipariş'], ['SHP', 'Sevkiyat'],
  ['TRP', 'Sefer'], ['NCR', 'NCR'], ['MRR', 'Kabul raporu'], ['VAR', 'Varyasyon'], ['DOC', 'Doküman'], ['ACTV', 'Plan aktivitesi'], ['EQ', 'Ekipman'], ['PRJ', 'Proje'],
];
/** Kayıt bağlantısının ERP'deki sayfası (varsa). */
export function recordHref(t: string, ref: string): string | null {
  const q = encodeURIComponent(ref);
  switch (t) {
    case 'MR': return `/app/requisitions?q=${q}`;
    case 'RFQ': return `/app/rfq?q=${q}`;
    case 'PO': return `/app/orders?q=${q}`;
    case 'SHP': return `/app/shipments?q=${q}`;
    case 'NCR': return `/app/site/ncr?q=${q}`;
    case 'WPS': case 'CC': return `/app/wps?q=${q}`;
    case 'EQ': return `/app/equipment/assets/${q}`;
    case 'DOC': return `/app/dcc/documents?q=${q}`;
    default: return null;
  }
}

export const CONDITION_TEXT: Record<string, string> = {
  assignee_or_lead: 'Atanan kişi, alan lideri veya yöneticisi',
  lead: 'Yalnız alan lideri / yöneticisi',
  current_approver: 'Yalnız sıradaki onaylayıcı (vekili dahil)',
  no_approval_needed: 'Bu tipte onay adımı yoksa',
};
export const VALIDATOR_TEXT: Record<string, string> = {
  comment_required: 'Gerekçe / not zorunlu',
  subtasks_done: 'Tüm alt görevler bitmiş olmalı',
  checklist_done: 'Checklist tamamlanmış olmalı',
  wps_cc: 'WPS ve maliyet kodu bağlı olmalı',
};
export const POST_TEXT: Record<string, string> = {
  set_start: 'Başlangıç tarihi boşsa bugün',
  start_approvals: 'Onay adımlarını başlat, onaylayıcılara bildir',
  reset_approvals: 'Onay adımlarını sıfırla, atanana bildir',
  resolution_done: 'Çözüm = Tamamlandı · tekrar eden ise sonrakini aç',
  resolution_cancelled: 'Çözüm = İptal',
  resolution_skipped: 'Çözüm = Yapılmadı',
  clear_resolution: 'Çözümü temizle',
  notify_lead: 'Alan liderine bildir',
  notify_reporter: 'Talep sahibine bildir',
  assign_me: 'Geçişi yapanı ata',
};
export const SCREEN_TEXT: Record<string, string> = { hold: 'Bekleme nedeni', reject: 'Gerekçe', resolve: 'Çözüm notu' };
export const RESOLUTION: Record<string, string> = { done: 'Tamamlandı', cancelled: 'İptal', skipped: 'Yapılmadı', duplicate: 'Mükerrer' };
export const FREQ: [string, string][] = [['daily', 'Günlük'], ['weekly', 'Haftalık'], ['biweekly', 'İki haftada bir'], ['monthly', 'Aylık'], ['last_workday', 'Ayın son iş günü']];
export const WEEKDAYS: [string, string][] = [['1', 'Pzt'], ['2', 'Sal'], ['3', 'Çar'], ['4', 'Per'], ['5', 'Cum'], ['6', 'Cmt'], ['7', 'Paz']];

// ───────── Tarih ─────────
export const todayTR = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
export const addDays = (d: string, n: number) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const isLate = (i: Pick<Item, 'due_date' | 'resolved_at'>, t = todayTR()) => !i.resolved_at && !!i.due_date && i.due_date < t;
export const staleDays = (i: Pick<Item, 'updated_at'>) => Math.floor((Date.now() - Date.parse(i.updated_at)) / 864e5);
const wd = (d: string) => String(((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7) + 1); // Pzt=1

/** Tekrar kuralı bu gün görev açar mı? */
export function recursOn(r: { freq: string; weekdays: string; last_run: string | null; created_at?: string }, d: string): boolean {
  if (r.last_run === d) return false;
  if (r.freq === 'daily') return r.weekdays.includes(wd(d));
  if (r.freq === 'weekly') return r.weekdays.includes(wd(d)) && (!r.last_run || r.last_run <= addDays(d, -6));
  if (r.freq === 'biweekly') return r.weekdays.includes(wd(d)) && (!r.last_run || r.last_run <= addDays(d, -13));
  const work = (x: string) => ['1', '2', '3', '4', '5'].includes(wd(x));
  if (r.freq === 'monthly') { // ayın ilk iş günü
    let x = d.slice(0, 8) + '01';
    while (!work(x)) x = addDays(x, 1);
    return x === d;
  }
  if (r.freq === 'last_workday') { // ayın son iş günü
    let x = addDays(addDays(d.slice(0, 8) + '01', 32).slice(0, 8) + '01', -1);
    while (!work(x)) x = addDays(x, -1);
    return x === d;
  }
  return false;
}
export const freqText = (r: { freq: string; weekdays: string; at_time: string }) => {
  const days = r.weekdays.split('').map((c) => WEEKDAYS.find((w) => w[0] === c)?.[1]).filter(Boolean).join(' ');
  const f = FREQ.find((x) => x[0] === r.freq)?.[1] ?? r.freq;
  return ['daily', 'weekly', 'biweekly'].includes(r.freq) ? `${f} · ${days} · ${r.at_time}` : `${f} · ${r.at_time}`;
};

// ───────── TQL (Jira JQL'in sade karşılığı) ─────────
// Örnek: space = IST01-PRC AND statusCategory != Done AND assignee = currentUser() AND due < endOfWeek() ORDER BY due
// Alanlar: space, type, status, statusCategory, assignee, reporter, priority, due, created, updated, label, wps, cc, record, text, parent, resolution
// Operatörler: = != IN NOT IN ~ > < >= <= IS EMPTY IS NOT EMPTY
// Fonksiyonlar: currentUser() now() startOfWeek() endOfWeek() startOfMonth() endOfMonth() ve -7d / +3d gibi göreli günler
export type Clause = { f: string; op: string; v: string[] };
export type Tql = { clauses: Clause[]; order?: { f: string; desc: boolean }; error?: string };
export const TQL_FIELDS = ['space', 'type', 'status', 'statuscategory', 'assignee', 'reporter', 'priority', 'due', 'created', 'updated', 'label', 'wps', 'cc', 'record', 'text', 'parent', 'resolution', 'key'];

export function parseTql(q: string): Tql {
  const src = q.trim();
  if (!src) return { clauses: [] };
  let body = src, order: Tql['order'];
  const om = src.match(/\s*ORDER\s+BY\s+([a-zA-Z]+)(\s+(ASC|DESC))?\s*$/i);
  if (om) { body = src.slice(0, om.index); order = { f: om[1].toLowerCase(), desc: (om[3] ?? '').toUpperCase() === 'DESC' }; }
  if (/\bOR\b/i.test(body)) return { clauses: [], order, error: 'OR henüz desteklenmiyor; IN (a, b) kullanın.' };
  const parts = body.split(/\s+AND\s+/i).map((s) => s.trim()).filter(Boolean);
  const clauses: Clause[] = [];
  for (const p of parts) {
    const m = p.match(/^([a-zA-Z]+)\s*(!=|>=|<=|=|>|<|~|\bNOT\s+IN\b|\bIN\b|\bIS\s+NOT\b|\bIS\b)\s*(.+)$/i);
    if (!m) return { clauses: [], order, error: `Anlaşılmadı: “${p}”` };
    const f = m[1].toLowerCase();
    if (!TQL_FIELDS.includes(f)) return { clauses: [], order, error: `Bilinmeyen alan: ${m[1]}. Alanlar: ${TQL_FIELDS.join(', ')}` };
    const op = m[2].toUpperCase().replace(/\s+/g, ' ');
    let raw = m[3].trim();
    let v: string[];
    if (op === 'IN' || op === 'NOT IN') { raw = raw.replace(/^\(|\)$/g, ''); v = raw.split(',').map((x) => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean); }
    else v = [raw.replace(/^["']|["']$/g, '')];
    clauses.push({ f, op, v });
  }
  return { clauses, order };
}

/** Göreli tarih ve fonksiyonları çözer. */
export function resolveDate(v: string, t = todayTR()): string {
  const s = v.toLowerCase();
  const day = (new Date(t + 'T00:00:00Z').getUTCDay() + 6) % 7; // Pzt=0
  if (s === 'now()' || s === 'today()') return t;
  if (s === 'startofweek()') return addDays(t, -day);
  if (s === 'endofweek()') return addDays(t, 6 - day);
  if (s === 'startofmonth()') return t.slice(0, 8) + '01';
  if (s === 'endofmonth()') return addDays(addDays(t.slice(0, 8) + '01', 32).slice(0, 8) + '01', -1);
  const m = s.match(/^([+-]?\d+)d$/);
  if (m) return addDays(t, Number(m[1]));
  return v;
}

export type Ctx = {
  me: string; spaces: Record<string, Space>; statuses: Record<string, Status>; people: Record<string, string>;
  records: Record<string, { record_type: string; record_ref: string }[]>; keyOf: Record<string, string>;
};
const norm = (s: string) => s.toLocaleLowerCase('tr-TR');
/** Bellekte filtre (görev sayısı on binler mertebesine çıkana kadar yeterli; sonra SQL'e çevrilir). */
export function runTql(items: Item[], q: Tql, c: Ctx): Item[] {
  const t = todayTR();
  const val = (i: Item, f: string): string[] => {
    switch (f) {
      case 'space': return [c.spaces[i.space_id]?.key ?? ''];
      case 'type': return [i.type_code];
      case 'status': return [i.status, c.statuses[i.status]?.name ?? '', c.statuses[i.status]?.name_en ?? ''];
      case 'statuscategory': return [c.statuses[i.status]?.category ?? ''];
      case 'assignee': return [i.assignee_id ?? '', c.people[i.assignee_id ?? ''] ?? ''];
      case 'reporter': return [i.reporter_id ?? '', c.people[i.reporter_id ?? ''] ?? ''];
      case 'priority': return [i.priority];
      case 'due': return [i.due_date ?? ''];
      case 'created': return [i.created_at.slice(0, 10)];
      case 'updated': return [i.updated_at.slice(0, 10)];
      case 'label': return i.labels;
      case 'wps': return (c.records[i.id] ?? []).filter((r) => r.record_type === 'WPS').map((r) => r.record_ref);
      case 'cc': return (c.records[i.id] ?? []).filter((r) => r.record_type === 'CC').map((r) => r.record_ref);
      case 'record': return (c.records[i.id] ?? []).map((r) => r.record_ref);
      case 'text': return [i.title, i.description ?? '', i.key];
      case 'parent': return [i.parent_id ? c.keyOf[i.parent_id] ?? '' : ''];
      case 'resolution': return [i.resolution ?? ''];
      case 'key': return [i.key];
    }
    return [];
  };
  const want = (v: string, f: string) => {
    if (v.toLowerCase() === 'currentuser()') return c.me;
    if (['due', 'created', 'updated'].includes(f)) return resolveDate(v, t);
    if (f === 'statuscategory') { const x = v.toLowerCase().replace(/\s/g, ''); return x === 'todo' ? 'TODO' : x === 'inprogress' ? 'IN_PROGRESS' : x === 'done' ? 'DONE' : v; }
    return v;
  };
  const eq = (a: string, b: string, f: string) => (f === 'wps' ? a === b || a.startsWith(b + '.') : norm(a) === norm(b));
  const out = items.filter((i) => q.clauses.every(({ f, op, v }) => {
    const have = val(i, f).filter((x) => x !== undefined);
    const W = v.map((x) => want(x, f));
    switch (op) {
      case '=': return have.some((h) => eq(h, W[0], f));
      case '!=': return !have.some((h) => eq(h, W[0], f));
      case 'IN': return have.some((h) => W.some((w) => eq(h, w, f)));
      case 'NOT IN': return !have.some((h) => W.some((w) => eq(h, w, f)));
      case '~': return have.some((h) => norm(h).includes(norm(W[0])));
      case '>': return have.some((h) => !!h && h > W[0]);
      case '<': return have.some((h) => !!h && h < W[0]);
      case '>=': return have.some((h) => !!h && h >= W[0]);
      case '<=': return have.some((h) => !!h && h <= W[0]);
      case 'IS': return W[0].toUpperCase() === 'EMPTY' ? have.every((h) => !h) : false;
      case 'IS NOT': return W[0].toUpperCase() === 'EMPTY' ? have.some((h) => !!h) : false;
    }
    return true;
  }));
  if (q.order) {
    const f = q.order.f, d = q.order.desc ? -1 : 1;
    const k = (i: Item) => f === 'rank' ? String(i.rank).padStart(20, '0') : f === 'priority' ? String(PRIORITY.findIndex((p) => p[0] === i.priority)) : f === 'key' ? `${c.spaces[i.space_id]?.key}-${String(i.seq).padStart(8, '0')}` : (val(i, f)[0] ?? '');
    out.sort((a, b) => (k(a) < k(b) ? -d : k(a) > k(b) ? d : 0));
  }
  return out;
}

export const TQL_EXAMPLES: [string, string][] = [
  ['Bana atanan açık işler', 'assignee = currentUser() AND statusCategory != Done ORDER BY due'],
  ['Bu hafta biten', 'statusCategory != Done AND due <= endOfWeek() ORDER BY due'],
  ['Geciken', 'statusCategory != Done AND due < now() ORDER BY due'],
  ['Onayda bekleyen', 'status = IN_REVIEW'],
  ['HVAC iş paketi (alt WPS dahil)', 'wps = 03.02.04 AND statusCategory != Done'],
  ['Bir siparişe bağlı işler', 'record = PO-2026-0418'],
  ['Toplantı aksiyonları', 'type = ACT AND statusCategory != Done ORDER BY due'],
];

// ───────── Pano (Jira Board) · 0027 ─────────
export type BoardCol = { name: string; statuses: string[]; min: number | null; max: number | null };
export type Board = {
  id: string; space_id: string | null; name: string; filter: string; admins: string[]; columns: BoardCol[];
  constraint_type: 'none' | 'count' | 'count_nosub'; swimlane: 'none' | 'query' | 'story' | 'assignee' | 'epic' | 'space';
  swimlane_queries: { name: string; tql: string }[]; card_color: 'none' | 'type' | 'priority' | 'assignee' | 'query';
  card_colors: { tql: string; color: string }[]; card_fields: string[]; days_in_column: boolean;
  quick_filters: { name: string; tql: string; description?: string }[];
  working_days: { tz: string; days: number[]; off: string[] }; hide_done_days: number; estimation: string;
};
/** Board settings sol menüsü (Jira ile aynı sıra). */
export const BOARD_TABS: [string, string][] = [
  ['details', 'Ayrıntılar'], ['working-days', 'Çalışma günleri'], ['estimation', 'Tahmin'], ['columns', 'Kolonlar'],
  ['swimlanes', 'Kulvarlar'], ['card-colors', 'Kart renkleri'], ['card-layout', 'Kart düzeni'], ['quick-filters', 'Hızlı filtreler'],
];
export const CONSTRAINTS: [Board['constraint_type'], string][] = [['none', 'Yok'], ['count', 'İş sayısı'], ['count_nosub', 'İş sayısı (alt görevler hariç)']];
export const SWIMLANES: [Board['swimlane'], string, string][] = [
  ['query', 'Sorgu', 'Her kulvar bir TQL sorgusu; hiçbirine uymayanlar “Diğer” kulvarında.'],
  ['story', 'Ana görev', 'Alt görevler ana görevinin altında; alt görevi olmayanlar kendi kulvarında.'],
  ['assignee', 'Atanan', 'Her kişi bir kulvar; atanmamışlar en altta.'],
  ['epic', 'Epic', 'Her epic bir kulvar; epic’i olmayanlar en altta.'],
  ['space', 'Alan', 'Pano birden fazla alanı gösteriyorsa her alan bir kulvar.'],
  ['none', 'Yok', 'Kulvar yok.'],
];
export const CARD_COLORS: [Board['card_color'], string][] = [['type', 'İş tipi'], ['priority', 'Öncelik'], ['assignee', 'Atanan'], ['query', 'Sorgu'], ['none', 'Yok']];
/** Kartta gösterilebilecek ek alanlar (Card layout: en fazla 3). */
export const CARD_FIELDS: [string, string][] = [['due', 'Son tarih'], ['priority', 'Öncelik'], ['labels', 'Etiketler'], ['wps', 'WPS'], ['record', 'Bağlı kayıt'], ['reporter', 'Raporlayan'], ['created', 'Oluşturulma'], ['start', 'Başlangıç'], ['estimate', 'Tahmin']];
export const GROUP_BY: [string, string][] = [['none', 'Yok'], ['assignee', 'Atanan'], ['epic', 'Epic'], ['priority', 'Öncelik'], ['label', 'Etiket'], ['type', 'İş tipi'], ['subtask', 'Alt görev']];
export const HIDE_DONE: [number, string][] = [[0, 'Hiçbir zaman'], [1, '1 gün'], [7, '1 hafta'], [14, '2 hafta'], [30, '4 hafta'], [60, '8 hafta']];
export const TYPE_COLOR: Record<string, string> = { INI: '#9d7cd8', EPC: '#bb9af7', TSK: '#7aa2f7', ACT: '#2ac3de', REQ: '#e0af68', APR: '#ff9e64', EXP: '#f7768e', WDN: '#73daca', ISS: '#db4b4b', MLS: '#c0caf5', SUB: '#565f89' };
export const PRIO_COLOR: Record<string, string> = { highest: '#db4b4b', high: '#ff9e64', normal: '#7aa2f7', low: '#9ece6a' };
export const hueOf = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return `hsl(${h} 50% 50%)`; };
/** Kolonun kategorisi: Jira'daki gibi ilk kolon "yeni", son kolon "bitti", aradakiler "devam". */
export const colTone = (i: number, n: number) => (i === 0 ? 'TODO' : i === n - 1 ? 'DONE' : 'IN_PROGRESS');
