import { numberInput, parseNumber, parseSmall } from './number';
import { tx, uiLocale } from './tx';
import { LC } from './tx-labels';
/** QA/QC module (board decision 47) · constants and helpers. Data model: supabase/migrations/0028_qaqc.sql */

export const QC = '/app/qaqc';

export const DISC: [string, string][] = LC([['CIV', 'Civil works'], ['STR', 'Reinforced concrete / steel'], ['ARC', 'Architectural'], ['MEC', 'Mechanical'], ['PIP', 'Piping'], ['HVAC', 'HVAC'], ['ELE', 'Electrical'], ['INS', 'Instrument works'], ['GEN', 'General']]);
export const discLabel = (d?: string | null) => DISC.find(([k]) => k === d)?.[1] ?? d ?? '—';

export const KIND: Record<string, { l: string; short: string; prefix: string; desc: string }> = LC({
  WIR: { l: 'Work inspection', short: 'WIR', prefix: 'WIR', desc: 'Inspection of completed work by the consultant / Quality (Work Inspection Request).' },
  MIR: { l: 'Material acceptance', short: 'MIR', prefix: 'MIR', desc: 'Acceptance of material arriving on site against the approved sample and certificate (Material Inspection Request).' },
  TEST: { l: 'Test request', short: 'TEST', prefix: 'TRQ', desc: 'Witnessed test: pressure, cube, NDT, insulation, loop (Test request).' },
  SURV: { l: 'Surveillance', short: 'SURV', prefix: 'SVL', desc: 'Planned surveillance / record check.' },
});

export const INSP_STATUS: Record<string, { l: string; tone: 'muted' | 'warn' | 'gold' | 'ok' | 'danger' | 'info' }> = LC({
  DRAFT: { l: 'Draft', tone: 'muted' }, HOLD_REQUEST: { l: 'Hold override approval', tone: 'danger' }, SUBMITTED: { l: 'Sent', tone: 'warn' }, SCHEDULED: { l: 'Date set', tone: 'gold' },
  INSPECTED: { l: 'Inspected', tone: 'info' }, AWAIT_WET: { l: 'Waiting for wet signature', tone: 'warn' }, CLOSED: { l: 'Closed out', tone: 'ok' }, CANCELLED: { l: 'Cancelled', tone: 'muted' },
});
export const INSP_FLOW: [string, string][] = LC([['DRAFT', 'Draft'], ['SUBMITTED', 'Sent'], ['SCHEDULED', 'Date set'], ['INSPECTED', 'Inspection'], ['CLOSED', 'Closed out']]);
/** A record requiring a wet signature gets a "Wet signature" step in the flow (Q-23). */
export const inspFlow = (wet: boolean): [string, string][] => (wet ? [...INSP_FLOW.slice(0, 4), ['AWAIT_WET', tx('Wet signature')], INSP_FLOW[4]] : INSP_FLOW);
/** Record types where a wet-signed form can be made mandatory (project setting, Q-23). */
export const WET_KINDS: [string, string][] = LC([['WIR', 'Work inspection (WIR)'], ['MIR', 'Material acceptance (MIR)'], ['TEST', 'Witnessed test'], ['SURV', 'Surveillance'], ['CERT', 'Handover certificate / minutes']]);
/** Invitation (Q-22). */
export const INVITE_STATUS: Record<string, { l: string; tone: 'muted' | 'warn' | 'ok' | 'danger' }> = LC({
  PENDING: { l: 'Awaiting registration', tone: 'warn' }, ACCEPTED: { l: 'Account opened', tone: 'ok' }, CANCELLED: { l: 'Cancelled', tone: 'muted' }, SKIPPED: { l: 'Skipped', tone: 'danger' },
});
/** DCC company type → display name and QA/QC party. */
export const ORG_KIND: Record<string, { l: string; party: string }> = LC({
  consultant: { l: 'Consultant', party: 'CONSULTANT' }, client: { l: 'Employer', party: 'CLIENT' }, authority: { l: 'Authority / 3rd party / lab', party: 'THIRD' },
  contractor: { l: 'Contractor', party: 'CONTRACTOR' }, subcontractor: { l: 'Subcontractor', party: 'CONTRACTOR' }, vendor: { l: 'Vendor', party: 'CONTRACTOR' },
  other: { l: 'Other', party: 'CONTRACTOR' }, home: { l: 'Home company', party: 'QC' },
});

/** Consultant code (Gulf / Saudi practice: A Approved · B Approved as noted · C Rejected / revise & re-inspect). */
export const RESULT: Record<string, { l: string; tone: 'ok' | 'warn' | 'danger'; desc: string }> = LC({
  A: { l: 'A · Approved', tone: 'ok', desc: 'Accepted; proceed to the next activity.' },
  B: { l: 'B · Approved with notes', tone: 'warn', desc: 'Accepted; comments are tracked as punch items.' },
  C: { l: 'C · Rejected', tone: 'danger', desc: 'Rectification and re-inspection required; the hold point stays open.' },
});

/** ITP intervention codes (per party). */
export const POINT: Record<string, { l: string; c: string; desc: string }> = LC({
  H: { l: 'H', c: 'bg-danger/15 text-danger border-danger/40', desc: 'Hold · stop: no work without approval' },
  W: { l: 'W', c: 'bg-warn/15 text-warn border-warn/40', desc: 'Witness · invited; work continues if absent' },
  R: { l: 'R', c: 'bg-accent/15 text-accent border-accent/40', desc: 'Review · record review' },
  S: { l: 'S', c: 'bg-surface-2 text-muted border-border', desc: 'Surveillance · random checks' },
  P: { l: 'P', c: 'bg-gold/15 text-gold border-gold/40', desc: 'Perform · does the work / prepares the record' },
  '-': { l: '·', c: 'border-transparent text-muted/50', desc: 'No intervention' },
});
/** Parties (Q-17): the user's party comes from the DCC company membership (qc_party). */
export const PARTY: Record<string, string> = LC({ QC: 'Quality (QC)', CONSULTANT: 'Consultant', CLIENT: 'Employer', THIRD: '3rd party / authority', CONTRACTOR: 'Contractor / subcontractor' });
export const DECISION: Record<string, { l: string; tone: 'ok' | 'warn' | 'danger' | 'muted' }> = LC({ A: { l: 'A · Approved', tone: 'ok' }, B: { l: 'B · Approved with notes', tone: 'warn' }, C: { l: 'C · Rejected', tone: 'danger' }, NOSHOW: { l: 'Did not attend (W)', tone: 'muted' } });
export const PARTIES: [string, string][] = LC([['p_contractor', 'Contractor / subcontractor'], ['p_qc', 'Quality (QC)'], ['p_consultant', 'Consultant'], ['p_client', 'Employer'], ['p_third', '3rd party / lab']]);
export const isHold = (a: any) => ['p_qc', 'p_consultant', 'p_client', 'p_third'].some((k) => a?.[k] === 'H');
export const PHASE: Record<string, string> = LC({ BEFORE: 'Before starting', DURING: 'During execution', AFTER: 'After completion' });

export const ITP_STATUS: Record<string, { l: string; tone: 'muted' | 'warn' | 'ok' | 'danger' }> = LC({
  DRAFT: { l: 'Draft', tone: 'muted' }, SUBMITTED: { l: 'With consultant for approval', tone: 'warn' }, APPROVED: { l: 'Approved (A)', tone: 'ok' },
  APPROVED_NOTES: { l: 'Approved with notes (B)', tone: 'ok' }, REJECTED: { l: 'Rejected with code C', tone: 'danger' }, SUPERSEDED: { l: 'Superseded', tone: 'muted' },
});

export const FORM_TYPE: Record<string, string> = LC({ WIR: 'Work inspection', MIR: 'Material acceptance', TEST: 'Test', SURV: 'Surveillance', ITR_A: 'ITR-A (construction check)', ITR_B: 'ITR-B (pre-commissioning)', PUNCHWALK: 'Handover punch walk' });
export const ITEM_KIND: Record<string, string> = LC({ check: 'Pass / fail', number: 'Measured value', text: 'Text', photo: 'Photo' });
export type CItem = { t: string; k: 'check' | 'number' | 'text' | 'photo'; min?: number | null; max?: number | null; u?: string | null; crit?: boolean };
export type Answer = { i: number; v: string; note?: string };

/** Does an answer meet the item? null = cannot be evaluated (empty / NA / text). */
export function itemFails(it: CItem, a?: Answer): boolean | null {
  if (!a || a.v === '' || a.v === 'na') return null;
  if (it.k === 'check') return a.v === 'nok';
  if (it.k === 'number') {
    const v = parseSmall(a.v);   // stored as plain text by recordResult
    if (v === null || Number.isNaN(v)) return null;
    return (it.min != null && v < it.min) || (it.max != null && v > it.max);
  }
  return null;
}
export const limits = (it: CItem) => [it.min != null ? `≥ ${numberInput(it.min)}` : '', it.max != null ? `≤ ${numberInput(it.max)}` : ''].filter(Boolean).join(' · ') + (it.u ? ` ${it.u}` : '');

/** Line syntax "text | type | min | max | unit | !" (template editor). A limit that cannot be read becomes NaN: the action refuses it. */
export function parseItems(src: string): CItem[] {
  return src.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const [t, k, min, max, u, c] = l.split('|').map((x) => x.trim());
    const kind = (['check', 'number', 'text', 'photo'].includes(k) ? k : k === 'ölçüm' ? 'number' : k === 'foto' ? 'photo' : 'check') as CItem['k'];
    return { t: t.replace(/^!\s*/, ''), k: kind, min: parseNumber(min), max: parseNumber(max), u: u || null, crit: c === '!' || c === 'kritik' || t.startsWith('!') };
  });
}
export const itemsToText = (items: CItem[]) => items.map((it) => [it.crit ? `! ${it.t}` : it.t, it.k, numberInput(it.min), numberInput(it.max), it.u ?? ''].join(' | ').replace(/( \| )+$/, '')).join('\n');

// ── Punch ────────────────────────────────────────────────────────────────────
export const PUNCH_CAT: Record<string, { l: string; c: string; desc: string }> = LC({
  A: { l: 'A', c: 'border-danger/60 text-danger', desc: 'Must be closed before handover / mechanical completion (safety, function, test)' },
  B: { l: 'B', c: 'border-warn/60 text-warn', desc: 'Must be closed before commissioning / provisional acceptance' },
  C: { l: 'C', c: 'border-border text-muted', desc: 'Cosmetic; can also be closed after handover' },
});
export const PUNCH_STATUS: Record<string, { l: string; tone: 'muted' | 'warn' | 'gold' | 'ok' | 'danger' }> = LC({
  DRAFT: { l: 'Draft', tone: 'muted' }, OPEN: { l: 'Work pending', tone: 'gold' }, DISPUTED: { l: 'Disputed', tone: 'danger' },
  READY: { l: 'Awaiting check', tone: 'warn' }, NOT_ACCEPTED: { l: 'Not accepted', tone: 'danger' }, CLOSED: { l: 'Closed out', tone: 'ok' }, VOID: { l: 'Cancelled', tone: 'muted' },
});
export const PUNCH_OPEN = ['DRAFT', 'OPEN', 'DISPUTED', 'READY', 'NOT_ACCEPTED'];
/** Ball in court (Procore). */
export const ballInCourt = (p: any) => (['OPEN', 'NOT_ACCEPTED'].includes(p.status) ? tx('company') : p.status === 'READY' ? tx('the approver') : p.status === 'DISPUTED' ? tx('punch manager') : p.status === 'DRAFT' ? tx('originator') : '—');
export const PUNCH_NEXT: Record<string, [string, string, string][]> = LC({
  DRAFT: [['OPEN', 'Send to the company', 'btn-gold']],
  OPEN: [['READY', 'Fixed · ready for check', 'btn-gold'], ['DISPUTED', 'Raise dispute', 'btn-ghost']],
  NOT_ACCEPTED: [['READY', 'Ready for re-check', 'btn-gold'], ['DISPUTED', 'Raise dispute', 'btn-ghost']],
  DISPUTED: [['OPEN', 'Reject dispute · back to company', 'btn-ghost'], ['VOID', 'Accept · cancel', 'btn-danger']],
  READY: [['CLOSED', 'Accept · close', 'btn-gold'], ['NOT_ACCEPTED', 'Do not accept', 'btn-danger']],
  CLOSED: [['OPEN', 'Reopen', 'btn-ghost']],
});

// ── Test ─────────────────────────────────────────────────────────────────────
export const TEST_TYPE: Record<string, { l: string; days?: number; spec?: string; unit?: string; min?: number }> = LC({
  SLUMP: { l: 'Slump (fresh concrete)', unit: 'mm' },
  CUBE7: { l: 'Cube strength · 7 days', days: 7, unit: 'MPa' },
  CUBE28: { l: 'Cube strength · 28 days', days: 28, unit: 'MPa', min: 37, spec: 'C30/37 · fck,cube ≥ 37 MPa' },
  CORE: { l: 'Core', unit: 'MPa' },
  COMPACTION: { l: 'Fill compaction', unit: '%', min: 95, spec: '≥ 95% Proctor' },
  NDT_RT: { l: 'NDT · radiography (RT)' }, NDT_UT: { l: 'NDT · ultrasonic (UT)' }, NDT_MT: { l: 'NDT · magnetic particle (MT)' }, NDT_PT: { l: 'NDT · penetrant (PT)' },
  HYDRO: { l: 'Hydrostatic test', unit: 'bar' }, PNEU: { l: 'Pneumatic test', unit: 'bar' },
  IR_TEST: { l: 'Insulation resistance', unit: 'MΩ', min: 100, spec: '≥ 100 MΩ @1000 V' }, LOOP: { l: 'Loop / function test' },
  PULL: { l: 'Pull-out (anchor)', unit: 'kN' }, OTHER: { l: 'Other' },
});
export const TEST_RESULT: Record<string, { l: string; tone: 'muted' | 'ok' | 'danger' }> = LC({ PENDING: { l: 'Pending', tone: 'muted' }, PASS: { l: 'Conforming', tone: 'ok' }, FAIL: { l: 'Not passed', tone: 'danger' } });

// ── Calibration ──────────────────────────────────────────────────────────────
export const CAL_STATE: Record<string, { l: string; tone: 'ok' | 'warn' | 'danger' | 'muted' }> = LC({
  VALID: { l: 'Valid', tone: 'ok' }, EXPIRING: { l: 'Expiring', tone: 'warn' }, EXPIRED: { l: 'Expired · locked', tone: 'danger' }, MISSING: { l: 'No calibration', tone: 'danger' }, OUT: { l: 'Out of service', tone: 'muted' },
});
export const INSTR_STATUS: Record<string, string> = LC({ IN_USE: 'In use', STORE: 'In store', AT_CAL: 'Out for calibration', LOST: 'Missing (lost)', SCRAPPED: 'Scrapped' });

// ── Audit / CAR ────────────────────────────────────────────────────────────
export const AUDIT_KIND: Record<string, string> = LC({ INTERNAL: 'Internal audit', SUBCON: 'Subcontractor audit', SUPPLIER: 'Vendor audit', CLIENT: 'Employer audit', CERT: 'Certification audit' });
export const AUDIT_STATUS: Record<string, { l: string; tone: 'muted' | 'gold' | 'warn' | 'ok' }> = LC({ PLANNED: { l: 'Date set', tone: 'gold' }, DONE: { l: 'Carried out', tone: 'warn' }, REPORTED: { l: 'Report issued', tone: 'warn' }, CLOSED: { l: 'Closed out', tone: 'ok' }, CANCELLED: { l: 'Cancelled', tone: 'muted' } });
export const GRADE: Record<string, { l: string; c: string }> = LC({ MAJOR: { l: 'Major', c: 'border-danger/60 text-danger' }, MINOR: { l: 'Minor', c: 'border-warn/60 text-warn' }, OBS: { l: 'Observation', c: 'border-border text-muted' }, OFI: { l: 'Opportunity for improvement', c: 'border-accent/50 text-accent' } });
export const CAR_STATUS: Record<string, { l: string; tone: 'gold' | 'warn' | 'ok' }> = LC({ OPEN: { l: 'Open (CAR)', tone: 'gold' }, ACTION: { l: 'In action', tone: 'warn' }, VERIFY: { l: 'Verification of effectiveness', tone: 'warn' }, CLOSED: { l: 'Closed out', tone: 'ok' } });
export const CAR_NEXT: Record<string, string> = { OPEN: 'ACTION', ACTION: 'VERIFY', VERIFY: 'CLOSED' };

// ── Completions ──────────────────────────────────────────────────────────────
export const CERT: Record<string, { l: string; desc: string }> = LC({
  MC: { l: 'MC · Mechanical completion', desc: 'No open A punch, pending inspection or open major/critical NCR.' },
  RFC: { l: 'RFC · Ready for commissioning', desc: 'MC signed; no open A/B punch.' },
  RFSU: { l: 'RFSU · Ready for start-up', desc: 'RFC signed; no open A/B punch.' },
  PHO: { l: 'Partial handover', desc: 'Building section: no open A/B punch, inspection or NCR.' },
  PAC: { l: 'Provisional acceptance', desc: 'No open A/B punch; the C list is attached to the minutes.' },
  FAC: { l: 'Final acceptance', desc: 'Provisional acceptance signed; no open punch at all.' },
});
export const CERT_STATUS: Record<string, { l: string; tone: 'muted' | 'warn' | 'ok' | 'danger' }> = LC({ DRAFT: { l: 'Draft', tone: 'muted' }, SUBMITTED: { l: 'Awaiting employer signature', tone: 'warn' }, SIGNED: { l: 'Signed', tone: 'ok' }, REJECTED: { l: 'Rejected', tone: 'danger' }, VOID: { l: 'Cancelled', tone: 'muted' } });
/** Handover unit (Q-21): chosen per project; each node of the chosen location type becomes a subsystem. */
export const HANDOVER_UNIT: Record<string, { l: string; kind?: string }> = LC({ BLOCK: { l: 'Block (building)', kind: 'block' }, FLOOR: { l: 'Floor', kind: 'floor' }, UNIT: { l: 'Flat / independent unit', kind: 'unit' }, ZONE: { l: 'Zone / axis', kind: 'zone' }, SYSTEM: { l: 'System (defined manually)' } });
export const SYS_KIND: Record<string, string> = LC({ BUILDING: 'Building', PROCESS: 'Process', UTILITY: 'Utility', INFRA: 'Infrastructure' });
export const CERT_ORDER: Record<string, string[]> = { BUILDING: ['PHO', 'PAC', 'FAC'], INFRA: ['PHO', 'PAC', 'FAC'], PROCESS: ['MC', 'RFC', 'RFSU', 'PAC', 'FAC'], UTILITY: ['MC', 'RFC', 'RFSU', 'PAC', 'FAC'] };

// ── Shared ────────────────────────────────────────────────────────────────────
export const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
export const addDays = (d: string, n: number) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const dayOf = (ts?: string | null) => (ts ? new Date(ts).toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' }) : '');
export const hm = (ts?: string | null) => (ts ? new Date(ts).toLocaleTimeString(uiLocale(), { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' }) : '');
export const dt = (ts?: string | null) => (ts ? new Date(ts).toLocaleString(uiLocale(), { timeZone: 'Europe/Istanbul', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : null);
export const pjName = (p?: any) => (p ? `${p.job_no} · ${String(p.name).replace(/\s*\(demo\)$/, '')}` : '—');

/** First time pass rate (Procore Inspection Item Pass Rate): first inspections rated A/B ÷ concluded first inspections. */
export function ftr(rows: { attempt: number; result: string | null }[]) {
  const first = rows.filter((r) => r.attempt === 1 && r.result);
  const pass = first.filter((r) => r.result === 'A' || r.result === 'B').length;
  return { n: first.length, pass, rate: pct(pass, first.length) };
}
