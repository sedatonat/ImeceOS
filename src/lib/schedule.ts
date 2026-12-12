// İş programı hesapları (saf fonksiyonlar, veritabanı yok): kritik yol (ileri / geri geçiş), ilerleme, S-eğrisi,
// kazanılmış değer, LTIFR / TRIR, bildirim süresi ve CSV / MS Project XML / P6 XER içe aktarma.
// Takvim günü kullanılır; bitiş günü dahildir (3 günlük iş 1'inde başlar, 3'ünde biter). Süre 0 = kilometre taşı.
// Bu dosya testlerde doğrudan Node ile çalışır: yalnız tip silme ile çalışan TypeScript (enum yok, '@/' içe aktarma yok).

export type LinkType = 'FS' | 'SS' | 'FF';
export type SchedAct = { id: string; code?: string; start?: string | null; finish?: string | null; duration?: number | null };
export type SchedLink = { pred: string; succ: string; type?: LinkType; lag?: number };
export type CpmRow = { id: string; es: number; ef: number; ls: number; lf: number; float: number; critical: boolean; start: string; finish: string; lateStart: string; lateFinish: string };
export type CpmResult = { rows: Map<string, CpmRow>; start: string; finish: string; critical: string[]; order: string[] };

const DAY = 864e5;
export const dayNo = (iso: string) => Math.round(Date.parse(iso.slice(0, 10) + 'T00:00:00Z') / DAY);
export const isoOf = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);
export const addDays = (iso: string, n: number) => isoOf(dayNo(iso) + n);
export const diffDays = (a: string, b: string) => dayNo(a) - dayNo(b);

/** Aktivitenin süresi (gün): verilmişse o, yoksa başlangıç–bitiş arası (dahil), o da yoksa 1. */
export function durationOf(a: SchedAct): number {
  if (a.duration !== null && a.duration !== undefined && Number.isFinite(Number(a.duration))) return Math.max(0, Math.round(Number(a.duration)));
  if (a.start && a.finish) return Math.max(0, diffDays(a.finish, a.start) + 1);
  return 1;
}

/** Döngüyü bulur: döngüdeki aktivite kimlikleri, döngü yoksa null. */
export function findCycle(ids: string[], links: SchedLink[]): string[] | null {
  const out = new Map<string, string[]>(ids.map((i) => [i, []]));
  for (const l of links) out.get(l.pred)?.push(l.succ);
  const state = new Map<string, 0 | 1 | 2>();
  const path: string[] = [];
  const visit = (v: string): string[] | null => {
    state.set(v, 1); path.push(v);
    for (const w of out.get(v) ?? []) {
      if (state.get(w) === 1) return path.slice(path.indexOf(w));
      if (!state.get(w)) { const c = visit(w); if (c) return c; }
    }
    state.set(v, 2); path.pop();
    return null;
  };
  for (const i of ids) if (!state.get(i)) { const c = visit(i); if (c) return c; }
  return null;
}

/**
 * Kritik yol (CPM). İleri geçiş: en erken başlangıç / bitiş; geri geçiş: en geç başlangıç / bitiş; bolluk = LS − ES.
 * Öncülü olmayan aktivite kendi başlangıç tarihinde başlar (yoksa proje başlangıcında). Döngü varsa hata verir.
 * İç gösterim: gün numarası, ES dahil, EF hariç (EF = ES + süre).
 */
export function cpm(acts: SchedAct[], links: SchedLink[], opts: { start?: string } = {}): CpmResult {
  const ids = acts.map((a) => a.id);
  const known = new Set(ids);
  const L = links.filter((l) => known.has(l.pred) && known.has(l.succ) && l.pred !== l.succ);
  const cyc = findCycle(ids, L);
  if (cyc) {
    const code = new Map(acts.map((a) => [a.id, a.code ?? a.id]));
    throw new Error(`Bağımlılık döngüsü: ${[...cyc, cyc[0]].map((i) => code.get(i)).join(' → ')}`);
  }
  const dur = new Map(acts.map((a) => [a.id, durationOf(a)]));
  const preds = new Map<string, SchedLink[]>(ids.map((i) => [i, []]));
  const succs = new Map<string, SchedLink[]>(ids.map((i) => [i, []]));
  for (const l of L) { preds.get(l.succ)!.push(l); succs.get(l.pred)!.push(l); }

  // Topolojik sıra (Kahn); girdi sırası korunur.
  const indeg = new Map(ids.map((i) => [i, preds.get(i)!.length]));
  const queue = ids.filter((i) => indeg.get(i) === 0);
  const order: string[] = [];
  while (queue.length) {
    const v = queue.shift()!;
    order.push(v);
    for (const l of succs.get(v)!) { indeg.set(l.succ, indeg.get(l.succ)! - 1); if (indeg.get(l.succ) === 0) queue.push(l.succ); }
  }

  const starts = acts.filter((a) => a.start && !preds.get(a.id)!.length).map((a) => dayNo(a.start!));
  const allStarts = acts.filter((a) => a.start).map((a) => dayNo(a.start!));
  const p0 = opts.start ? dayNo(opts.start) : starts.length ? Math.min(...starts) : allStarts.length ? Math.min(...allStarts) : dayNo(new Date().toISOString());
  const byId = new Map(acts.map((a) => [a.id, a]));
  const ES = new Map<string, number>(), EF = new Map<string, number>();
  for (const v of order) {
    const d = dur.get(v)!;
    const a = byId.get(v)!;
    let es = preds.get(v)!.length ? -Infinity : a.start ? Math.max(dayNo(a.start), p0) : p0;
    for (const l of preds.get(v)!) {
      const lag = l.lag ?? 0, t = l.type ?? 'FS';
      const c = t === 'SS' ? ES.get(l.pred)! + lag : t === 'FF' ? EF.get(l.pred)! + lag - d : EF.get(l.pred)! + lag;
      es = Math.max(es, c);
    }
    if (!Number.isFinite(es)) es = p0;
    ES.set(v, es); EF.set(v, es + d);
  }
  const pf = order.length ? Math.max(...order.map((v) => EF.get(v)!)) : p0;
  const LS = new Map<string, number>(), LF = new Map<string, number>();
  for (const v of [...order].reverse()) {
    const d = dur.get(v)!;
    let lf = succs.get(v)!.length ? Infinity : pf;
    for (const l of succs.get(v)!) {
      const lag = l.lag ?? 0, t = l.type ?? 'FS';
      const c = t === 'SS' ? LS.get(l.succ)! - lag + d : t === 'FF' ? LF.get(l.succ)! - lag : LS.get(l.succ)! - lag;
      lf = Math.min(lf, c);
    }
    LF.set(v, lf); LS.set(v, lf - d);
  }
  const rows = new Map<string, CpmRow>();
  const fin = (ef: number, es: number) => isoOf(ef > es ? ef - 1 : es);
  for (const v of order) {
    const es = ES.get(v)!, ef = EF.get(v)!, ls = LS.get(v)!, lf = LF.get(v)!;
    const float = ls - es;
    rows.set(v, { id: v, es, ef, ls, lf, float, critical: float <= 0, start: isoOf(es), finish: fin(ef, es), lateStart: isoOf(ls), lateFinish: fin(lf, ls) });
  }
  return { rows, start: isoOf(p0), finish: isoOf(pf > p0 ? pf - 1 : p0), critical: order.filter((v) => rows.get(v)!.critical), order };
}

// ───────────── İlerleme ─────────────
/** Tarihte planlanan ilerleme (%): başlangıç–bitiş arasında doğrusal. */
export function plannedPct(start: string | null | undefined, finish: string | null | undefined, date: string): number {
  if (!start || !finish) return 0;
  if (date < start) return 0;
  if (date >= finish) return 100;
  const total = diffDays(finish, start) + 1;
  return Math.min(100, Math.max(0, ((diffDays(date, start) + 1) / total) * 100));
}
/** Ağırlıklı ilerleme (%). Ağırlık toplamı 0 ise eşit ağırlık. */
export function weighted(rows: { weight?: number | string | null; pct: number }[]): number {
  if (!rows.length) return 0;
  const w = rows.map((r) => Math.max(0, Number(r.weight ?? 1) || 0));
  const tw = w.reduce((a, x) => a + x, 0);
  if (tw <= 0) return rows.reduce((a, r) => a + r.pct, 0) / rows.length;
  return rows.reduce((a, r, i) => a + r.pct * w[i], 0) / tw;
}
export type ProgAct = { id: string; weight?: number | string | null; start?: string | null; finish?: string | null; bl_start?: string | null; bl_finish?: string | null; progress?: number | string | null };
export type ProgEntry = { activity_id: string; as_of: string; pct: number | string };

/** Aktivitenin tarihteki kümülatif ilerlemesi (o tarihe kadar girilen son değer). */
export function actualAt(entries: ProgEntry[], id: string, date: string): number {
  let best: ProgEntry | null = null;
  for (const e of entries) if (e.activity_id === id && e.as_of <= date && (!best || e.as_of > best.as_of)) best = e;
  return best ? Number(best.pct) : 0;
}
/** Proje planlanan ilerlemesi: baz plan varsa onun tarihleri, yoksa güncel tarihler. */
export function plannedProject(acts: ProgAct[], date: string, useBaseline = true): number {
  return weighted(acts.map((a) => ({ weight: a.weight, pct: plannedPct(useBaseline && a.bl_start ? a.bl_start : a.start, useBaseline && a.bl_finish ? a.bl_finish : a.finish, date) })));
}
export function actualProject(acts: ProgAct[], entries?: ProgEntry[], date?: string): number {
  return weighted(acts.map((a) => ({ weight: a.weight, pct: entries && date ? actualAt(entries, a.id, date) : Number(a.progress ?? 0) })));
}
/** Program S-eğrisi: haftalık noktalar; gerçekleşen bugünden sonrası için null. */
export function sCurve(acts: ProgAct[], entries: ProgEntry[], opts: { today: string; step?: number; useBaseline?: boolean }): { date: string; planned: number; actual: number | null }[] {
  const ub = opts.useBaseline ?? true;
  const s = acts.map((a) => (ub && a.bl_start ? a.bl_start : a.start)).filter(Boolean) as string[];
  const f = acts.map((a) => (ub && a.bl_finish ? a.bl_finish : a.finish)).filter(Boolean) as string[];
  if (!s.length || !f.length) return [];
  const from = s.sort()[0], to = [...f, opts.today].sort().pop()!;
  const step = opts.step ?? 7;
  const pts: { date: string; planned: number; actual: number | null }[] = [];
  for (let d = addDays(from, -1); ; d = addDays(d, step)) {
    const last = d >= to;
    const date = last ? to : d;
    pts.push({ date, planned: plannedProject(acts, date, ub), actual: date <= opts.today ? actualProject(acts, entries, date) : null });
    if (last || pts.length > 520) break;
  }
  return pts;
}
/** Kazanılmış değer: BAC × planlanan % = PV, BAC × gerçekleşen % = EV; AC gerçekleşen maliyet. */
export function earnedValue(bac: number, plannedPct: number, actualPct: number, ac: number) {
  const pv = (bac * plannedPct) / 100, ev = (bac * actualPct) / 100;
  const spi = pv > 0 ? ev / pv : null, cpi = ac > 0 ? ev / ac : null;
  return { bac, pv, ev, ac, sv: ev - pv, cv: ev - ac, spi, cpi, eac: cpi ? bac / cpi : null };
}
/** Geciken aktivite: bitişi geçmiş ama bitmemiş, ya da başlangıcı geçmiş ama hiç başlamamış. */
export function isLate(a: { start?: string | null; finish?: string | null; progress?: number | string | null }, today: string): boolean {
  const p = Number(a.progress ?? 0);
  return p < 100 && ((!!a.finish && a.finish < today) || (!!a.start && a.start < today && p <= 0));
}
/** Baz plana göre bitiş sapması (gün; artı = gecikme). */
export const varianceDays = (finish?: string | null, blFinish?: string | null) => (finish && blFinish ? diffDays(finish, blFinish) : null);

// ───────────── İSG oranları ─────────────
/** LTIFR = LTI × 1.000.000 / adam-saat; TRIR = (LTI + tıbbi müdahale) × 200.000 / adam-saat. */
export function safetyRates(manHours: number, lti: number, recordable: number) {
  return { ltifr: manHours > 0 ? (lti * 1e6) / manHours : null, trir: manHours > 0 ? (recordable * 2e5) / manHours : null };
}

// ───────────── Değişiklik bildirim süresi (FIDIC 20.2.1: 28 gün) ─────────────
export type NoticeState = 'none' | 'ok' | 'soon' | 'late' | 'given' | 'given_late';
export function noticeState(aware: string | null | undefined, days: number | null | undefined, given: string | null | undefined, today: string, soonDays = 7): { due: string | null; left: number | null; state: NoticeState } {
  if (!aware) return { due: null, left: null, state: 'none' };
  const due = addDays(aware, Number(days ?? 28));
  if (given) return { due, left: null, state: given > due ? 'given_late' : 'given' };
  const left = diffDays(due, today);
  return { due, left, state: left < 0 ? 'late' : left <= soonDays ? 'soon' : 'ok' };
}

// ───────────── İçe aktarma ─────────────
export type ImpAct = { code: string; name: string; start: string | null; finish: string | null; duration: number | null; progress: number | null; weight: number | null; responsible: string | null; wps: string | null };
export type ImpLink = { pred: string; succ: string; type: LinkType; lag: number };
export type Imported = { activities: ImpAct[]; links: ImpLink[]; warnings: string[] };

/** "2026-03-05", "05.03.2026", "5/3/2026", "2026-03-05T08:00:00" → ISO; okunamazsa null. */
export function readDate(v?: string | null): string | null {
  const s = String(v ?? '').trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2,4})/);
  if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  return null;
}
const readNum = (v?: string | null) => { const s = String(v ?? '').trim().replace('%', '').replace(',', '.'); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; };

/** Öncül yazımı: "A10", "A10FS+2", "A20 SS -1", "A30FF" — virgül ya da noktalı virgülle ayrılır. */
export function parsePredecessors(text?: string | null): { code: string; type: LinkType; lag: number }[] {
  return String(text ?? '').split(/[;,]/).map((x) => x.trim()).filter(Boolean).map((x) => {
    const m = x.match(/^(.+?)\s*(FS|SS|FF)?\s*([+-]\s*\d+)?\s*(?:d|g|gün)?$/i);
    if (!m) return { code: x, type: 'FS' as LinkType, lag: 0 };
    return { code: m[1].trim(), type: (m[2] ?? 'FS').toUpperCase() as LinkType, lag: m[3] ? Number(m[3].replace(/\s/g, '')) : 0 };
  });
}
export const predText = (l: { code: string; type: LinkType; lag: number }) => `${l.code}${l.type !== 'FS' || l.lag ? l.type : ''}${l.lag ? (l.lag > 0 ? '+' : '') + l.lag : ''}`;

/** Basit CSV ayrıştırıcı (tırnak içinde ayırıcı olabilir). Ayırıcı ; , ya da sekme — başlık satırından seçilir. */
export function csvRows(text: string): string[][] {
  const t = text.replace(/^﻿/, '');
  const head = t.split(/\r?\n/, 1)[0] ?? '';
  const sep = [';', '\t', ','].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const rows: string[][] = [];
  let row: string[] = [], cur = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"' && t[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; continue; }
    if (c === '"') q = true;
    else if (c === sep) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

const COLS: Record<string, string[]> = {
  code: ['code', 'kod', 'wbs', 'wps', 'activity id', 'aktivite kodu', 'id'], name: ['name', 'ad', 'aktivite', 'activity name', 'task name', 'tanım'],
  start: ['start', 'başlangıç', 'baslangic'], finish: ['finish', 'bitiş', 'bitis', 'end'], duration: ['duration', 'süre', 'sure'],
  weight: ['weight', 'ağırlık', 'agirlik'], responsible: ['responsible', 'sorumlu', 'owner'], progress: ['progress', 'ilerleme', '% complete', 'percent complete'],
  pred: ['predecessors', 'öncüller', 'onculler', 'öncül', 'predecessor'], wps: ['wps_code', 'wps kodu'],
};
/** CSV: kod; ad; başlangıç; bitiş; süre; ağırlık; sorumlu; ilerleme; öncüller ("A10FS+2, A20SS"). */
export function parseCsvSchedule(text: string): Imported {
  const rows = csvRows(text);
  const warnings: string[] = [];
  if (rows.length < 2) return { activities: [], links: [], warnings: ['Dosyada başlık satırı ve en az bir aktivite olmalı.'] };
  const h = rows[0].map((x) => x.trim().toLocaleLowerCase('tr-TR'));
  const col = (k: string) => h.findIndex((x) => COLS[k].includes(x));
  const ix = Object.fromEntries(Object.keys(COLS).map((k) => [k, col(k)])) as Record<string, number>;
  if (ix.code < 0 || ix.name < 0) return { activities: [], links: [], warnings: ['"kod" ve "ad" sütunları gerekli.'] };
  const g = (r: string[], k: string) => (ix[k] >= 0 ? (r[ix[k]] ?? '').trim() : '');
  const activities: ImpAct[] = [], links: ImpLink[] = [];
  rows.slice(1).forEach((r, i) => {
    const code = g(r, 'code'), name = g(r, 'name');
    if (!code || !name) { warnings.push(`Satır ${i + 2}: kod ya da ad boş, atlandı.`); return; }
    activities.push({ code, name, start: readDate(g(r, 'start')), finish: readDate(g(r, 'finish')), duration: readNum(g(r, 'duration')), weight: readNum(g(r, 'weight')), responsible: g(r, 'responsible') || null, progress: readNum(g(r, 'progress')), wps: g(r, 'wps') || null });
    for (const p of parsePredecessors(g(r, 'pred'))) links.push({ pred: p.code, succ: code, type: p.type, lag: p.lag });
  });
  return { activities, links, warnings };
}

const tag = (xml: string, t: string) => { const m = xml.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`)); return m ? unxml(m[1].trim()) : null; };
const unxml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/** MS Project XML: Task (UID, Name, WBS, Start, Finish, Milestone, PercentComplete, Summary) ve PredecessorLink. */
export function parseMsProjectXml(xml: string): Imported {
  const warnings: string[] = [];
  const tasksBlock = xml.match(/<Tasks>([\s\S]*?)<\/Tasks>/)?.[1] ?? '';
  const tasks = tasksBlock.match(/<Task>[\s\S]*?<\/Task>/g) ?? [];
  if (!tasks.length) return { activities: [], links: [], warnings: ['MS Project XML içinde <Task> bulunamadı.'] };
  const codeOf = new Map<string, string>();
  const activities: ImpAct[] = [];
  const rawLinks: { predUid: string; succUid: string; type: string; lag: number }[] = [];
  for (const t of tasks) {
    const uid = tag(t, 'UID') ?? '';
    if (uid === '0' || tag(t, 'Summary') === '1') continue;   // proje özeti ve özet görevler programa çubuk olarak girmez
    const name = tag(t, 'Name');
    if (!name) continue;
    const code = tag(t, 'WBS') || tag(t, 'OutlineNumber') || `T${tag(t, 'ID') ?? uid}`;
    codeOf.set(uid, code);
    const start = readDate(tag(t, 'Start')), finish = readDate(tag(t, 'Finish'));
    const ms = tag(t, 'Milestone') === '1';
    activities.push({ code, name, start, finish: ms ? start : finish, duration: ms ? 0 : null, progress: readNum(tag(t, 'PercentComplete')), weight: null, responsible: null, wps: null });
    for (const pl of t.match(/<PredecessorLink>[\s\S]*?<\/PredecessorLink>/g) ?? []) {
      // Type: 0 FF, 1 FS, 2 SF, 3 SS · LinkLag: dakikanın onda biri (8 saatlik gün = 4800)
      rawLinks.push({ predUid: tag(pl, 'PredecessorUID') ?? '', succUid: uid, type: tag(pl, 'Type') ?? '1', lag: Math.round(Number(tag(pl, 'LinkLag') ?? 0) / 4800) });
    }
  }
  const links: ImpLink[] = [];
  for (const l of rawLinks) {
    const pred = codeOf.get(l.predUid), succ = codeOf.get(l.succUid);
    if (!pred || !succ) continue;
    if (l.type === '2') { warnings.push(`${pred} → ${succ}: SF bağı desteklenmiyor, FS olarak alındı.`); }
    links.push({ pred, succ, type: l.type === '0' ? 'FF' : l.type === '3' ? 'SS' : 'FS', lag: l.lag });
  }
  return { activities, links, warnings };
}

/** Primavera P6 XER: TASK ve TASKPRED tabloları (sekmeyle ayrılmış %T / %F / %R satırları). */
export function parseXer(text: string): Imported {
  const tables = new Map<string, Record<string, string>[]>();
  let cur = '', fields: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const p = line.split('\t');
    if (p[0] === '%T') { cur = p[1]; tables.set(cur, []); }
    else if (p[0] === '%F') fields = p.slice(1);
    else if (p[0] === '%R' && cur) tables.get(cur)!.push(Object.fromEntries(fields.map((f, i) => [f, p[i + 1] ?? ''])));
  }
  const tasks = tables.get('TASK') ?? [];
  if (!tasks.length) return { activities: [], links: [], warnings: ['XER içinde TASK tablosu bulunamadı.'] };
  const codeOf = new Map<string, string>();
  const activities: ImpAct[] = tasks.map((t) => {
    const code = t.task_code || t.task_id;
    codeOf.set(t.task_id, code);
    const ms = /Mile/i.test(t.task_type ?? '');
    const start = readDate(t.act_start_date || t.target_start_date || t.early_start_date);
    const finish = readDate(t.act_end_date || t.target_end_date || t.early_end_date);
    return { code, name: t.task_name || code, start, finish: ms ? (start ?? finish) : finish, duration: ms ? 0 : null, progress: readNum(t.phys_complete_pct), weight: null, responsible: null, wps: null };
  });
  const warnings: string[] = [];
  const links: ImpLink[] = [];
  for (const r of tables.get('TASKPRED') ?? []) {
    const pred = codeOf.get(r.pred_task_id), succ = codeOf.get(r.task_id);
    if (!pred || !succ) continue;
    const t = String(r.pred_type ?? 'PR_FS').replace('PR_', '');
    if (t === 'SF') warnings.push(`${pred} → ${succ}: SF bağı desteklenmiyor, FS olarak alındı.`);
    links.push({ pred, succ, type: t === 'SS' ? 'SS' : t === 'FF' ? 'FF' : 'FS', lag: Math.round(Number(r.lag_hr_cnt || 0) / 8) });
  }
  return { activities, links, warnings };
}

/** Dosya adına / içeriğine göre biçimi seçer. */
export function parseScheduleFile(name: string, text: string): Imported {
  const n = name.toLowerCase();
  if (n.endsWith('.xer') || text.startsWith('ERMHDR')) return parseXer(text);
  if (n.endsWith('.xml') || /<Project[\s>]/.test(text.slice(0, 2000))) return parseMsProjectXml(text);
  return parseCsvSchedule(text);
}
