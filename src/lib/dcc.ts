// DCC (Document Control Centre) · sabitler ve görünüm yardımcıları. Aconex + Trimble Viewpoint For Projects modeli.
// Kodlar İngilizce (G-07); ekranda Türkçe karşılığı görünür.

export const DCC_BASE = '/app/dcc';
export const DCC_MOD = {
  home: 'dcc', mail: 'dcc/mail', docs: 'dcc/documents', reviews: 'dcc/reviews', workflows: 'dcc/reviews', supplier: 'dcc/supplier', settings: 'dcc/settings',
} as const;

/** Yazışma türleri. reply: bu türe cevap verilirken önerilen tür. resp/days: varsayılan cevap beklentisi. */
export type MailType = { code: string; label: string; en: string; desc: string; resp: '' | 'reply' | 'action' | 'approval' | 'info'; days: number; reply: string; docs?: boolean };
export const MAIL_TYPES: MailType[] = [
  { code: 'TRN', label: 'Transmittal', en: 'Transmittal', desc: 'Kayıt defterindeki dokümanları revizyonuyla gönderir; alıcının kayıt defterine düşer.', resp: '', days: 10, reply: 'RES', docs: true },
  { code: 'RFI', label: 'Bilgi talebi (RFI)', en: 'Request for Information', desc: 'Cevap bekleyen soru. Süre geçince gecikmiş görünür.', resp: 'reply', days: 7, reply: 'RES' },
  { code: 'TQ', label: 'Teknik sorgu (TQ)', en: 'Technical Query', desc: 'Tasarım / şartname yorumu; mühendislik cevabı beklenir.', resp: 'reply', days: 5, reply: 'RES' },
  { code: 'SI', label: 'Saha talimatı (SI)', en: 'Site Instruction', desc: 'İşveren / müşavirden yükleniciye talimat; yerine getirilmesi beklenir.', resp: 'action', days: 7, reply: 'RES' },
  { code: 'LET', label: 'Resmi yazı / mektup', en: 'Letter', desc: 'Sözleşmesel yazışma; numarası ve tarihi delildir.', resp: '', days: 14, reply: 'LET' },
  { code: 'NOT', label: 'Duyuru', en: 'Notice', desc: 'Projedeki tüm firmalara ya da seçilen alıcılara duyuru; panoda sabitlenebilir.', resp: 'info', days: 0, reply: 'GEN' },
  { code: 'MOM', label: 'Toplantı tutanağı', en: 'Minutes of Meeting', desc: 'Toplantı kararları ve aksiyonları.', resp: 'info', days: 3, reply: 'GEN' },
  { code: 'VOR', label: 'Değişiklik talebi (VOR)', en: 'Variation Order Request', desc: 'Kapsam / fiyat değişikliği; onay beklenir.', resp: 'approval', days: 14, reply: 'RES' },
  { code: 'SUB', label: 'Onay sunumu (malzeme / numune)', en: 'Submittal', desc: 'Malzeme, numune, katalog onayı.', resp: 'approval', days: 10, reply: 'RES', docs: true },
  { code: 'RES', label: 'Cevap', en: 'Response', desc: 'Bir yazıya resmi cevap; üst yazının sürecini kapatır.', resp: '', days: 0, reply: 'RES' },
  { code: 'GEN', label: 'Genel yazışma', en: 'General correspondence', desc: 'Günlük iletişim.', resp: '', days: 0, reply: 'GEN' },
];
export const mailType = (c?: string | null) => MAIL_TYPES.find((m) => m.code === c);
export const mailTypeLabel = (c?: string | null) => mailType(c)?.label ?? c ?? '—';

export const RESPONSE: [string, string][] = [['', 'Cevap gerekmez'], ['reply', 'Cevap bekleniyor'], ['action', 'İşlem bekleniyor'], ['approval', 'Onay bekleniyor'], ['info', 'Bilgi için']];
export const respLabel = (r?: string | null) => RESPONSE.find(([k]) => k === (r ?? ''))?.[1] ?? '—';
export const needsResponse = (r?: string | null) => r === 'reply' || r === 'action' || r === 'approval';

/** Yayın amacı (purpose of issue). */
export const PURPOSE: [string, string][] = [['IFR', 'İnceleme için (IFR)'], ['IFA', 'Onay için (IFA)'], ['IFC', 'Uygulama için (IFC)'], ['IFI', 'Bilgi için (IFI)'], ['IFT', 'İhale için (IFT)'], ['AB', 'As-built']];
export const purposeLabel = (p?: string | null) => PURPOSE.find(([k]) => k === p)?.[1] ?? p ?? '—';

/** İnceleme kodu. */
export const CODES: { code: 'A' | 'B' | 'C' | 'D'; label: string; long: string; cls: string }[] = [
  { code: 'A', label: 'A · onaylı', long: 'Onaylandı, olduğu gibi uygulanabilir', cls: 'border-ok/60 text-ok' },
  { code: 'B', label: 'B · notlu onay', long: 'Notlar işlenerek uygulanabilir; sonraki revizyonda düzeltilir', cls: 'border-gold/60 text-gold' },
  { code: 'C', label: 'C · revize et', long: 'Reddedildi; revize edilip tekrar gönderilmeli, sahada uygulanmaz', cls: 'border-danger/60 text-danger' },
  { code: 'D', label: 'D · bilgi için', long: 'İncelenmedi / bilgi için alındı', cls: 'border-border text-muted' },
];
export const codeOf = (c?: string | null) => CODES.find((x) => x.code === c);
/** Birden çok kararın sonucu: en kötü kod (C > B > A); hepsi D ise D. */
export const worstCode = (cs: (string | null | undefined)[]) => {
  const v = cs.filter(Boolean) as string[];
  if (!v.length) return null;
  if (v.includes('C')) return 'C';
  if (v.includes('B')) return 'B';
  if (v.includes('A')) return 'A';
  return 'D';
};

export const STATE: Record<string, { label: string; cls: string }> = {
  wip: { label: 'Çalışma (WIP)', cls: 'border-border text-muted' },
  current: { label: 'Güncel', cls: 'border-ok/50 text-ok' },
  superseded: { label: 'Yerine geçti', cls: 'border-border text-muted line-through' },
  void: { label: 'İptal', cls: 'border-danger/50 text-danger' },
};

export const DISC: [string, string][] = [['CIV', 'İnşaat'], ['STR', 'Çelik / yapı'], ['ARC', 'Mimari'], ['MEC', 'Mekanik'], ['PIP', 'Borulama'], ['ELE', 'Elektrik'], ['INS', 'Enstrümantasyon'], ['HVAC', 'HVAC'], ['FPR', 'Yangın'], ['GEN', 'Genel']];
export const discLabel = (d?: string | null) => DISC.find(([k]) => k === d)?.[1] ?? d ?? '—';
export const DOC_TYPES: [string, string][] = [['DWG', 'Çizim'], ['SPC', 'Şartname'], ['CAL', 'Hesap'], ['MS', 'Yöntem açıklaması'], ['ITP', 'Muayene ve test planı'], ['RPT', 'Rapor'], ['LST', 'Liste'], ['DS', 'Veri föyü (datasheet)'], ['CAT', 'Katalog'], ['MAN', 'Kullanım / bakım kılavuzu'], ['CRT', 'Sertifika'], ['PRC', 'Prosedür'], ['SCH', 'İş programı'], ['MOD', 'Model (IFC / RVT)'], ['COR', 'Yazışma eki']];
export const typeLabel = (t?: string | null) => DOC_TYPES.find(([k]) => k === t)?.[1] ?? t ?? '—';

export const ORG_KINDS: [string, string][] = [['home', 'Ana firma (biz)'], ['client', 'İşveren'], ['consultant', 'Müşavir / denetim'], ['contractor', 'Yüklenici'], ['subcontractor', 'Taşeron'], ['vendor', 'Tedarikçi'], ['authority', 'Resmi kurum'], ['other', 'Diğer']];
export const orgKindLabel = (k?: string | null) => ORG_KINDS.find(([x]) => x === k)?.[1] ?? k ?? '—';
export const ORG_ROLES: [string, string][] = [['member', 'Üye'], ['controller', 'Doküman kontrolcüsü'], ['admin', 'Firma yöneticisi']];

/** VDRL kalem durumu. */
export const VDR_STATUS: Record<string, { label: string; cls: string }> = {
  expected: { label: 'Bekleniyor', cls: 'border-border text-muted' },
  submitted: { label: 'Sunuldu', cls: 'border-accent/60 text-accent' },
  in_review: { label: 'İncelemede', cls: 'border-warn/60 text-warn' },
  returned: { label: 'Revize istendi (C)', cls: 'border-danger/60 text-danger' },
  accepted: { label: 'Kabul (A/B)', cls: 'border-ok/60 text-ok' },
  info: { label: 'Bilgi için (D)', cls: 'border-border text-muted' },
  cancelled: { label: 'İptal', cls: 'border-border text-muted line-through' },
};
/** Bir PO'ya standart tedarikçi doküman listesi (tek tıkla eklenir). */
export const VDRL_TEMPLATE: { code: string; title: string; doc_type: string; required_for: 'IFA' | 'IFI'; weeks: number }[] = [
  { code: 'V01', title: 'Genel yerleşim çizimi (GA)', doc_type: 'DWG', required_for: 'IFA', weeks: 2 },
  { code: 'V02', title: 'Teknik veri föyü', doc_type: 'DS', required_for: 'IFA', weeks: 2 },
  { code: 'V03', title: 'Muayene ve test planı (ITP)', doc_type: 'ITP', required_for: 'IFA', weeks: 3 },
  { code: 'V04', title: 'İmalat programı', doc_type: 'SCH', required_for: 'IFI', weeks: 2 },
  { code: 'V05', title: 'Malzeme sertifikaları (EN 10204 3.1)', doc_type: 'CRT', required_for: 'IFA', weeks: 8 },
  { code: 'V06', title: 'Kullanım ve bakım kılavuzu (O&M)', doc_type: 'MAN', required_for: 'IFA', weeks: 12 },
  { code: 'V07', title: 'İmalat dosyası (MDR)', doc_type: 'RPT', required_for: 'IFA', weeks: 14 },
];

export const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
export const addDays = (d: string, n: number) => new Date(new Date(d + 'T12:00:00Z').getTime() + n * 86400000).toISOString().slice(0, 10);
export const daysLate = (due?: string | null) => (due ? Math.round((new Date(today() + 'T12:00:00Z').getTime() - new Date(due + 'T12:00:00Z').getTime()) / 86400000) : 0);
export const pad = (n: number, w = 6) => String(n).padStart(w, '0');
export const like = (s: string) => `%${s.replace(/[%_,()*]/g, ' ').trim()}%`;
export const fileSize = (b?: number | null) => (!b ? '' : b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

// ───────── Aconex durumları ─────────
export type Tone = 'ok' | 'warn' | 'danger' | 'gold' | 'info' | 'muted';
export const TONE: Record<string, string> = {
  ok: 'border-ok/60 text-ok', warn: 'border-warn/60 text-warn', danger: 'border-danger/60 text-danger', gold: 'border-gold/60 text-gold', info: 'border-accent/60 text-accent', muted: 'border-border text-muted',
};
export const toneCls = (t?: string | null) => TONE[t ?? 'muted'] ?? TONE.muted;

/** Aconex mail durumları (alıcı başına): Outstanding · Overdue · Partial · N/A · Responded · Closed-Out. */
export const MAIL_ST: Record<string, { label: string; en: string; tone: Tone }> = {
  outstanding: { label: 'Bekliyor', en: 'Outstanding', tone: 'warn' },
  overdue: { label: 'Gecikti', en: 'Overdue', tone: 'danger' },
  partial: { label: 'Kısmi', en: 'Partial', tone: 'warn' },
  na: { label: 'Gerekmiyor', en: 'N/A', tone: 'muted' },
  responded: { label: 'Cevaplandı', en: 'Responded', tone: 'ok' },
  closed: { label: 'Kapatıldı', en: 'Closed-Out', tone: 'muted' },
  draft: { label: 'Taslak', en: 'Draft', tone: 'muted' },
};
/** Bir alıcının bu yazıdaki durumu: To + cevap tarihi varsa Outstanding/Overdue/Responded; Cc ya da tarih yoksa N/A. */
export function aconexRcp(r: { kind: string; responded_at?: string | null }, m: { due_date?: string | null; closed_at?: string | null; response_type?: string | null }) {
  if (m.closed_at) return 'closed';
  if (r.kind !== 'to' || !m.due_date || !needsResponse(m.response_type)) return 'na';
  if (r.responded_at) return 'responded';
  return m.due_date < today() ? 'overdue' : 'outstanding';
}
/** Yazının genel durumu (gönderen tarafı). */
export function aconexMail(m: { status?: string; due_date?: string | null; closed_at?: string | null; response_type?: string | null }, rcps: { kind: string; responded_at?: string | null }[]) {
  if (m.status === 'draft') return 'draft';
  if (m.closed_at) return 'closed';
  if (!m.due_date || !needsResponse(m.response_type)) return 'na';
  const to = rcps.filter((r) => r.kind === 'to');
  const done = to.filter((r) => r.responded_at).length;
  if (to.length && done === to.length) return 'responded';
  if (m.due_date < today()) return 'overdue';
  return done ? 'partial' : 'outstanding';
}

/** İş akışı (Aconex Workflows): iş akışı, adım ve doküman-adım durumları. */
export const WF_ST: Record<string, { label: string; tone: Tone }> = {
  active: { label: 'Devam ediyor', tone: 'warn' }, completed: { label: 'Tamamlandı', tone: 'ok' }, terminated: { label: 'Sonlandırıldı', tone: 'muted' },
};
export const STEP_ST: Record<string, { label: string; tone: Tone }> = {
  not_started: { label: 'Başlamadı', tone: 'muted' }, in_progress: { label: 'İncelemede', tone: 'warn' }, overdue: { label: 'Gecikti', tone: 'danger' },
  completed: { label: 'Tamamlandı', tone: 'ok' }, skipped: { label: 'Atlandı', tone: 'muted' }, terminated: { label: 'Sonlandırıldı', tone: 'muted' },
};
export const stepSt = (x: { status: string; date_due?: string | null }) => (x.status === 'in_progress' && x.date_due && x.date_due < today() ? 'overdue' : x.status);

/** Tedarikçi dokümanı sunum durumu (Aconex Supplier Documents). */
export const SD_ST: Record<string, { label: string; en: string; tone: Tone; bar: string }> = {
  not_started: { label: 'Başlamadı', en: 'Not Started', tone: 'muted', bar: 'bg-muted/50' },
  submission_required: { label: 'Sunum bekleniyor', en: 'Submission Required', tone: 'warn', bar: 'bg-warn' },
  submitted: { label: 'Sunuldu · incelemede', en: 'Submitted', tone: 'info', bar: 'bg-accent' },
  canceled: { label: 'İptal', en: 'Canceled', tone: 'muted', bar: 'bg-border' },
  completed: { label: 'Tamamlandı', en: 'Completed', tone: 'ok', bar: 'bg-ok' },
};
export const SD_PKG: Record<string, { label: string; tone: Tone }> = { draft: { label: 'Taslak', tone: 'muted' }, active: { label: 'Aktif', tone: 'ok' }, closed: { label: 'Kapalı', tone: 'muted' } };

/** Kayıt defteri yükleme satırı durumu (Aconex enhanced upload). */
export const UP_ST: Record<string, { label: string; tone: Tone }> = {
  new: { label: 'Yeni', tone: 'info' }, update: { label: 'Yeni revizyon', tone: 'gold' }, missing: { label: 'Eksik bilgi', tone: 'danger' }, ready: { label: 'Kayda hazır', tone: 'ok' }, placeholder: { label: 'Yer tutucu', tone: 'muted' },
};

/** Doküman olayları (Event Log). */
export const EVENT: Record<string, string> = {
  registered: 'Kayda alındı', superseded: 'Yeni revizyon', edited: 'Bilgileri değiştirildi', viewed: 'Görüntülendi', downloaded: 'İndirildi', transmitted: 'Transmittal ile gönderildi',
  received: 'Transmittal ile alındı', workflow: 'İş akışına girdi', reviewed: 'İnceleme sonucu', locked: 'Kilitlendi', unlocked: 'Kilit açıldı', no_longer_in_use: 'Kullanımdan kaldırıldı', restored: 'Yeniden kullanımda', placeholder: 'Yer tutucu oluşturuldu', version_restored: 'Eski sürüm güncel yapıldı',
};

/** Alıcı satırının durumu (Aconex mantığı): cevap gerekiyorsa beklemede / gecikti / cevaplandı; değilse okundu / okunmadı. */
export function rcpStatus(r: { kind: string; read_at?: string | null; responded_at?: string | null }, m: { response_type?: string | null; due_date?: string | null; closed_at?: string | null }) {
  if (r.kind === 'to' && needsResponse(m.response_type)) {
    if (r.responded_at) return { key: 'responded', label: 'Cevaplandı', cls: 'border-ok/60 text-ok' };
    if (m.closed_at) return { key: 'closed', label: 'Kapatıldı', cls: 'border-border text-muted' };
    if (m.due_date && m.due_date < today()) return { key: 'overdue', label: `Gecikti ${daysLate(m.due_date)} g`, cls: 'border-danger/60 text-danger' };
    return { key: 'outstanding', label: 'Bekliyor', cls: 'border-warn/60 text-warn' };
  }
  return r.read_at ? { key: 'read', label: 'Okundu', cls: 'border-border text-muted' } : { key: 'unread', label: 'Okunmadı', cls: 'border-gold/60 text-gold' };
}
/** Yazının genel durumu: alıcılardan herhangi biri bekliyorsa bekliyor; hepsi cevapladıysa tamam. */
export function mailStatus(m: { response_type?: string | null; due_date?: string | null; closed_at?: string | null; status?: string }, rcps: { kind: string; responded_at?: string | null }[]) {
  if (m.status === 'draft') return { key: 'draft', label: 'Taslak', cls: 'border-border text-muted' };
  if (!needsResponse(m.response_type)) return { key: 'na', label: respLabel(m.response_type), cls: 'border-border text-muted' };
  if (m.closed_at) return { key: 'closed', label: 'Kapatıldı', cls: 'border-border text-muted' };
  const to = rcps.filter((r) => r.kind === 'to');
  const open = to.filter((r) => !r.responded_at).length;
  if (to.length && !open) return { key: 'responded', label: 'Cevaplandı', cls: 'border-ok/60 text-ok' };
  if (m.due_date && m.due_date < today()) return { key: 'overdue', label: `Gecikti ${daysLate(m.due_date)} g`, cls: 'border-danger/60 text-danger' };
  return { key: 'outstanding', label: open < to.length ? `Kısmi (${to.length - open}/${to.length})` : 'Bekliyor', cls: 'border-warn/60 text-warn' };
}
