import { tx, L } from './tx';
import { LC } from './tx-labels';

// NCR site flow: stages, link types, / commands and view helpers.
// Flow: location by QR → record by chat → detail (summary of the chat) → overview (life cycle).

export const NCR_MOD = 'saha/ncr';
export const NCR_BASE = '/app/site/ncr';

/** Life cycle: owner and transition condition of each stage (conditions are enforced in actions.ts). */
export const STAGES: { key: string; label: string; owner: string; need?: string }[] = LC([
  { key: 'draft', label: 'Draft', owner: 'Reporter (finder)', need: 'Title and location are entered; opening the NCR notifies those responsible.' },
  { key: 'open', label: 'Finding · root cause', owner: 'Quality team', need: 'Moves to corrective action once the root cause is written.' },
  { key: 'action', label: 'Corrective action', owner: 'Responsible company / team', need: 'Goes to verification once the corrective action and at least one closure evidence are uploaded.' },
  { key: 'verify', label: 'Verification', owner: 'Quality team', need: 'Goes to closure approval once a verification note is entered.' },
  { key: 'approval', label: 'Closure approval', owner: 'Consultant / employer', need: 'Closes once the approving person is entered.' },
  { key: 'closed', label: 'Closed (NCR)', owner: '—' },
]);
export const stageIdx = (s: string) => Math.max(0, STAGES.findIndex((x) => x.key === s));
export const stageLabel = (s: string) => (s === 'void' ? tx('Cancelled') : STAGES.find((x) => x.key === s)?.label ?? s);
export const NEXT: Record<string, string> = { draft: 'open', open: 'action', action: 'verify', verify: 'approval', approval: 'closed' };
export const BACK: Record<string, string> = { action: 'open', verify: 'action', approval: 'verify' };

export const SEVERITY: [string, string][] = LC([['minor', 'Minor'], ['major', 'Major'], ['critical', 'Critical']]);
export const sevLabel = (s?: string | null) => SEVERITY.find(([k]) => k === s)?.[1] ?? '—';
export const sevCls = (s?: string | null) => (s === 'critical' ? 'border-danger/60 text-danger' : s === 'major' ? 'border-warn/60 text-warn' : 'border-border text-muted');
export const CATEGORY: [string, string][] = LC([['workmanship', 'Workmanship'], ['material', 'Material'], ['design', 'Design / drawing'], ['method', 'Method / procedure'], ['hse', 'HSE related'], ['other', 'Other']]);
export const LOC_KIND: [string, string][] = LC([['block', 'Block (building)'], ['floor', 'Floor'], ['unit', 'Flat / independent unit'], ['room', 'Room / space'], ['zone', 'Zone / axis'], ['equipment', 'Equipment']]);

export const LINK_TYPES: { key: 'po' | 'meeting' | 'task' | 'wps'; label: string; cmd: string; dot: string }[] = LC([
  { key: 'po', label: 'Order (PO)', cmd: '/po', dot: 'bg-accent' },
  { key: 'meeting', label: 'Meeting item', cmd: '/meeting', dot: 'bg-muted' },
  { key: 'task', label: 'Task', cmd: '/task', dot: 'bg-ok' },
  { key: 'wps', label: 'WPS', cmd: '/wps', dot: 'bg-gold' },
]);
export const linkLabel = (t: string) => LINK_TYPES.find((x) => x.key === t)?.label ?? t;

/** Commands in a chat line. Turkish and English spellings are both accepted. */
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
export const CMD_HINTS = L(['/assign', '@person', '/po', '/meeting', '/task', '/wps', '/cost', '/severity major', '/due 2026-12-01']);

/** "Joint gap /po 0412 /wps 03.04" → { text, cmds }. "/assign X" sets the responsible, "@Name" mentions a person with a notification (stays in the note). */
export function parseLine(line: string) {
  const cmds: { cmd: string; arg: string }[] = [];
  const re = /(?<=^|\s)([\/@])([\p{L}\d_]+)(?:\s+([^\/@]+))?/gu;
  let text = line;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    if (m[1] === '@') { cmds.push({ cmd: 'mention', arg: m[2] }); continue; } // a mention is not removed from the text
    const key = m[2].toLocaleLowerCase('tr-TR');
    const arg = (m[3] ?? '').trim();
    if (CMDS[key]) { cmds.push({ cmd: CMDS[key], arg }); text = text.replace(m[0], ' '); }
  }
  return { text: text.replace(/\s+/g, ' ').trim(), cmds };
}

export const mediaKind = (mime: string) => (mime.startsWith('image/') ? 'photo' : mime.startsWith('video/') ? 'video' : mime.startsWith('audio/') ? 'audio' : 'file');
export const KIND_LABEL: Record<string, string> = LC({ photo: 'Photo', video: 'Video', audio: 'Voice recording', file: 'File', text: 'Note', system: 'System' });
