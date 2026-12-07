// NCR saha akışı: aşamalar, bağlantı türleri, / komutları ve görünüm yardımcıları.
// Akış: QR ile lokasyon → sohbet ile kayıt → detay (sohbetin özeti) → genel görünüm (yaşam döngüsü).

export const NCR_MOD = 'saha/ncr';
export const NCR_BASE = '/app/saha/ncr';

/** Yaşam döngüsü: her aşamanın sahibi ve geçiş koşulu (koşullar actions.ts'te uygulanır). */
export const STAGES: { key: string; label: string; owner: string; need?: string }[] = [
  { key: 'draft', label: 'Taslak', owner: 'Tespit eden', need: 'Başlık ve lokasyon girilir, NCR açılınca sorumlulara bildirilir.' },
  { key: 'open', label: 'Tespit · kök neden', owner: 'Kalite ekibi', need: 'Kök neden yazılınca düzeltici faaliyete geçer.' },
  { key: 'action', label: 'Düzeltici faaliyet', owner: 'Sorumlu firma / ekip', need: 'Düzeltici faaliyet ve en az bir kapanış kanıtı yüklenince doğrulamaya gider.' },
  { key: 'verify', label: 'Doğrulama', owner: 'Kalite ekibi', need: 'Doğrulama notu girilince kapanış onayına gider.' },
  { key: 'approval', label: 'Kapanış onayı', owner: 'Müşavir / işveren', need: 'Onaylayan kişi girilince kapanır.' },
  { key: 'closed', label: 'Kapalı', owner: '—' },
];
export const stageIdx = (s: string) => Math.max(0, STAGES.findIndex((x) => x.key === s));
export const stageLabel = (s: string) => (s === 'void' ? 'İptal' : STAGES.find((x) => x.key === s)?.label ?? s);
export const NEXT: Record<string, string> = { draft: 'open', open: 'action', action: 'verify', verify: 'approval', approval: 'closed' };
export const BACK: Record<string, string> = { action: 'open', verify: 'action', approval: 'verify' };

export const SEVERITY: [string, string][] = [['minor', 'Minör'], ['major', 'Majör'], ['critical', 'Kritik']];
export const sevLabel = (s?: string | null) => SEVERITY.find(([k]) => k === s)?.[1] ?? '—';
export const sevCls = (s?: string | null) => (s === 'critical' ? 'border-danger/60 text-danger' : s === 'major' ? 'border-warn/60 text-warn' : 'border-border text-muted');
export const CATEGORY: [string, string][] = [['workmanship', 'İşçilik'], ['material', 'Malzeme'], ['design', 'Tasarım / çizim'], ['method', 'Yöntem / prosedür'], ['hse', 'İSG ile ilgili'], ['other', 'Diğer']];
export const LOC_KIND: [string, string][] = [['block', 'Blok'], ['floor', 'Kat'], ['unit', 'Daire / bağımsız bölüm'], ['room', 'Mahal'], ['zone', 'Bölge / aks'], ['equipment', 'Ekipman']];

export const LINK_TYPES: { key: 'po' | 'meeting' | 'task' | 'wps'; label: string; cmd: string; dot: string }[] = [
  { key: 'po', label: 'Sipariş', cmd: '/sipariş', dot: 'bg-accent' },
  { key: 'meeting', label: 'Toplantı maddesi', cmd: '/toplantı', dot: 'bg-muted' },
  { key: 'task', label: 'Görev', cmd: '/görev', dot: 'bg-ok' },
  { key: 'wps', label: 'WPS', cmd: '/wps', dot: 'bg-gold' },
];
export const linkLabel = (t: string) => LINK_TYPES.find((x) => x.key === t)?.label ?? t;

/** Sohbet satırındaki komutlar. Türkçe ve İngilizce yazımı kabul edilir. */
export const CMDS: Record<string, 'po' | 'meeting' | 'task' | 'wps' | 'cost' | 'assign' | 'severity' | 'title' | 'due' | 'mention'> = {
  'sipariş': 'po', siparis: 'po', po: 'po',
  'toplantı': 'meeting', toplanti: 'meeting', meeting: 'meeting',
  'görev': 'task', gorev: 'task', task: 'task', jira: 'task',
  wps: 'wps',
  maliyet: 'cost', cost: 'cost', cc: 'cost',
  ata: 'assign', assign: 'assign',
  'önem': 'severity', onem: 'severity', severity: 'severity',
  'başlık': 'title', baslik: 'title', title: 'title',
  termin: 'due', due: 'due',
  '@': 'mention',
};
export const CMD_HINTS = ['/ata', '@kişi', '/sipariş', '/toplantı', '/görev', '/wps', '/maliyet', '/önem majör', '/termin 2026-12-01'];

/** "Derz boşluğu /sipariş 0412 /wps 03.04" → { text, cmds }. "/ata X" sorumlu atar, "@Ad" kişiyi bildirimle çağırır (not metninde kalır). */
export function parseLine(line: string) {
  const cmds: { cmd: string; arg: string }[] = [];
  const re = /(?<=^|\s)([\/@])([\p{L}\d_]+)(?:\s+([^\/@]+))?/gu;
  let text = line;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    if (m[1] === '@') { cmds.push({ cmd: 'mention', arg: m[2] }); continue; } // bahsetme metinden silinmez
    const key = m[2].toLocaleLowerCase('tr-TR');
    const arg = (m[3] ?? '').trim();
    if (CMDS[key]) { cmds.push({ cmd: CMDS[key], arg }); text = text.replace(m[0], ' '); }
  }
  return { text: text.replace(/\s+/g, ' ').trim(), cmds };
}

export const mediaKind = (mime: string) => (mime.startsWith('image/') ? 'photo' : mime.startsWith('video/') ? 'video' : mime.startsWith('audio/') ? 'audio' : 'file');
export const KIND_LABEL: Record<string, string> = { photo: 'Fotoğraf', video: 'Video', audio: 'Ses kaydı', file: 'Dosya', text: 'Not', system: 'Sistem' };
