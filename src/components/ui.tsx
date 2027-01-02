import Link from 'next/link';
import { Children, Fragment, isValidElement, type ComponentProps, type ReactElement, type ReactNode } from 'react';
import { ChevronRight, Inbox, X } from 'lucide-react';
import { tx, uiLocale } from '@/lib/tx';
import { AnswerSlot } from './Answers';
import { pctText } from '@/lib/format';

/**
 * ImeceOS shared UI kit (UX Board round 44, decisions U-05…U-16).
 * Server components: no client JS needed. So that all pages speak the same language,
 * the status pill, stat card, ring, stepper, property rail, timeline,
 * empty state, status tabs and right-hand side panel live here.
 */

// ── Tone: every status maps to one meaning colour (U-08) ──────────────────────
export type Tone = 'ok' | 'warn' | 'danger' | 'gold' | 'info' | 'muted';
const TONE_TXT: Record<Tone, string> = { ok: 'text-ok', warn: 'text-warn', danger: 'text-danger', gold: 'text-gold', info: 'text-accent', muted: 'text-muted' };
const TONE_BG: Record<Tone, string> = { ok: 'bg-ok', warn: 'bg-warn', danger: 'bg-danger', gold: 'bg-gold', info: 'bg-accent', muted: 'bg-muted' };
const TONE_SOFT: Record<Tone, string> = {
  ok: 'border-ok/40 bg-ok/10 text-ok', warn: 'border-warn/40 bg-warn/10 text-warn', danger: 'border-danger/40 bg-danger/10 text-danger',
  gold: 'border-gold/40 bg-gold/10 text-gold', info: 'border-accent/40 bg-accent/10 text-accent', muted: 'border-border bg-surface-2/60 text-muted',
};

/** Donut breakdown: slices + total in the middle + legend. */
export function Donut({ parts, unit }: { parts: { label: string; v: number; tone: Tone }[]; unit?: string }) {
  const total = parts.reduce((a, p) => a + p.v, 0);
  const r = 52, c = 2 * Math.PI * r;
  let at = 0;
  return (
    <div className="flex flex-col items-center gap-3">
      <span className="relative inline-flex h-32 w-32 items-center justify-center">
        <svg width="128" height="128" className="-rotate-90" aria-hidden>
          <circle cx="64" cy="64" r={r} fill="none" strokeWidth="16" className="stroke-border" />
          {parts.map((p) => { const len = total ? (p.v / total) * c : 0; const el = <circle key={p.label} cx="64" cy="64" r={r} fill="none" strokeWidth="16" stroke="currentColor" className={TONE_TXT[p.tone]} strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-at} />; at += len; return el; })}
        </svg>
        <span className="absolute text-center"><b className="block text-[24px] font-semibold leading-none tabular-nums">{total}</b>{unit && <span className="text-[11px] text-muted">{unit}</span>}</span>
      </span>
      <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-[12px] text-muted">
        {parts.map((p) => <li key={p.label} className="flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-sm ${TONE_BG[p.tone]}`} />{p.label} <b className="tabular-nums text-ink">{p.v}</b></li>)}
      </ul>
    </div>
  );
}

/** Period columns (e.g. monthly amount). Of a long row the phone shows the last six. */
export function Columns({ items }: { items: { label: string; v: number; text: string }[] }) {
  const m = Math.max(1, ...items.map((i) => i.v));
  return (
    <ul className="flex h-44 items-end gap-2 sm:gap-3">
      {items.map((i, n) => (
        <li key={i.label} className={`${items.length > 7 && n < items.length - 6 ? 'hidden sm:flex' : 'flex'} h-full min-w-0 flex-1 flex-col items-center justify-end gap-1`}>
          <span className="max-w-full truncate text-[11px] tabular-nums text-muted">{i.v ? i.text : ''}</span>
          <span title={`${i.label}: ${i.text}`} className="w-full max-w-14 rounded-full bg-gold" style={{ height: `${Math.max(2, (i.v / m) * 72)}%` }} />
          <span className="text-[11px] text-muted">{i.label}</span>
        </li>))}
    </ul>
  );
}

/** Status key to tone: status names of all modules in one table. */
export function toneOf(s?: string | null): Tone {
  const k = String(s ?? '').toLowerCase();
  if (!k) return 'muted';
  if (/^(closed|done|approved|accepted|ok|paid|delivered|signed|received|reconciled|awarded|active|published|returned|arrived|working|valid|completed|resolved|internal_done|poured|unloaded|current|embedded|a)$/.test(k)) return 'ok';
  if (/^(declined|rejected|critical|lti|breakdown|expired|overdue|late|disputed|mismatch|discrepancy|out|suspended|delayed|ret|d|blocked|failed|high|blacklist)$/.test(k)) return 'danger';
  if (/^(waiting|pending|review|verify|approval|investigation|submitted|waiting_client|waiting_load|waiting_pay|off_hire_req|in_review|major|urgent|idle|service|partial|action|so_open|po_open|c|medium|border|disabled)$/.test(k)) return 'warn';
  if (/^(open|in_progress|on_way|on_hire|ordered|assigned|requested|loaded|dispatched|in_transit|loading|expected|checked|planned|wip|b|new|todo)$/.test(k)) return 'gold';
  if (/^(draft|cancelled|void|archived|superseded|demob|minor|low|normal|to_order|routine|passive|merged)$/.test(k)) return 'muted';
  return 'info';
}

/**
 * Shape-coded status dot (Board 48 · U-20). Colour + shape: ok ●, in progress ◐, waiting ▲, rejected/late ■, info ◆, draft ○.
 * A colour-blind user, or a washed-out screen in sunlight, need not read status from colour alone.
 */
export const SDot = ({ tone = 'muted', className = '' }: { tone?: Tone; className?: string }) => <span aria-hidden className={`sdot sdot-${tone} ${TONE_TXT[tone]} ${className}`} />;

export function Pill({ tone = 'muted', children, dot = true, title }: { tone?: Tone; children: ReactNode; dot?: boolean; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium ${TONE_SOFT[tone]}`}>
      {dot && <SDot tone={tone} />}{children}
    </span>
  );
}

/** Stamp (U-22): a final decision looks like a seal — approved, rejected, closed, cancelled. Replaces the status pill in headers. */
export function Damga({ tone = 'ok', children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  // Round 48c: the seal shape was removed (no evidence) → standard status pill
  return <Pill tone={tone} title={title}>{children}</Pill>;
}
/** Shows a stamp for a final status, otherwise a pill. */
export const StatusMark = ({ s, label }: { s?: string | null; label?: string }) => {
  const k = String(s ?? '').toLowerCase();
  const final = /^(closed|approved|accepted|paid|signed|completed|resolved|rejected|declined|cancelled|void|awarded|delivered)$/.test(k);
  return final ? <Damga tone={toneOf(s)}>{label ?? s}</Damga> : <StatusPill s={s} label={label} />;
};
/** Status value + label → pill. */
export const StatusPill = ({ s, label }: { s?: string | null; label?: string }) => <Pill tone={toneOf(s)}>{label ?? s ?? '—'}</Pill>;

// ── Indicators ────────────────────────────────────────────────────────────────
/** Ring gauge (0–100). The progress ring of construction dashboards. */
export function Ring({ value, size = 44, stroke = 5, tone = 'gold', label }: { value: number; size?: number; stroke?: number; tone?: Tone; label?: ReactNode }) {
  const v = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-border" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} className={`${TONE_TXT[tone]}`} stroke="currentColor" />
      </svg>
      <span className="absolute text-[10px] font-semibold tabular-nums">{label ?? pctText(String(Math.round(v)))}</span>
    </span>
  );
}

/** Horizontal ratio bar; use segments for a split bar. */
export function Bar({ value, max = 100, tone = 'gold', segments, h = 6, ticks }: { value?: number; max?: number; tone?: Tone; segments?: { v: number; tone: Tone; label?: string }[]; h?: number; ticks?: boolean }) {
  const total = segments ? segments.reduce((a, s) => a + s.v, 0) || 1 : Math.max(max, 1);
  const parts = segments ?? [{ v: Math.max(0, Math.min(value ?? 0, max)), tone }];
  return (
    <div className={`flex w-full overflow-hidden rounded-full track ${(ticks ?? !segments) && h >= 5 ? 'olcu' : ''}`} style={{ height: h }}>
      {parts.map((s, i) => <span key={i} title={s.label} className={TONE_BG[s.tone]} style={{ width: `${(s.v / total) * 100}%` }} />)}
    </div>
  );
}

/** Mini column chart (last N days etc.). */
export function Spark({ values, tone = 'gold', h = 28 }: { values: number[]; tone?: Tone; h?: number }) {
  const m = Math.max(1, ...values);
  return (
    <span className="flex items-end gap-[2px]" style={{ height: h }}>
      {values.map((v, i) => <span key={i} className={`w-[5px] rounded-sm ${TONE_BG[tone]} ${i === values.length - 1 ? '' : 'opacity-60'}`} style={{ height: `${Math.max(6, (v / m) * 100)}%` }} />)}
    </span>
  );
}

/** Stat card: icon, value, caption, optional ring/bar. Clicking opens the matching filtered list. */
export function Stat({ label, value, sub, icon: Icon, tone, href, ring, bar, spark }: {
  label: string; value: ReactNode; sub?: ReactNode; icon?: any; tone?: Tone; href?: string; ring?: number; bar?: { v: number; max: number; tone?: Tone }; spark?: number[];
}) {
  // The card stays plain; only the figure takes the status colour.
  const big = tone && tone !== 'muted';
  // Sums in several currencies: smaller, and a line never ends between an amount and its currency.
  const parts = typeof value === 'string' && value.includes(' + ') ? value.split(' + ') : null;
  // A long amount gets smaller with the card instead of running out of it.
  const long = typeof value === 'string' && !parts && value.length > 9 && !/ .* /.test(value) ? { fontSize: `clamp(13px, ${Math.round(160 / value.length * 10) / 10}cqi, 26px)` } : undefined;
  const body = (
    <>
      <p className="flex items-center gap-2 text-[12px] font-medium text-muted">{Icon && <Icon size={15} className="shrink-0" />}<span className="truncate">{label}</span></p>
      <div className="mt-1 flex items-end justify-between gap-3 [container-type:inline-size]">
        <p style={long} className={`min-w-0 ${parts ? 'text-[20px]' : 'text-[26px]'} font-semibold leading-tight tabular-nums ${big ? TONE_TXT[tone] : ''}`}>{parts ? parts.map((p, i) => <Fragment key={p}>{i > 0 && ' '}<span className="whitespace-nowrap">{p}{i < parts.length - 1 && ' +'}</span></Fragment>) : value}</p>
        {ring !== undefined && <Ring value={ring} tone={tone ?? 'gold'} />}
        {spark && !long && <Spark values={spark} tone={tone ?? 'gold'} />}
      </div>
      {bar && <div className="mt-2"><Bar value={bar.v} max={bar.max} tone={bar.tone ?? tone ?? 'gold'} /></div>}
      {sub && <p className="mt-1 truncate text-[12px] text-muted">{sub}</p>}
    </>
  );
  const cls = 'card ink block px-4 py-3 transition';
  return href ? <Link href={href} className={`${cls} hover:-translate-y-0.5 hover:border-layer/60`}>{body}</Link> : <div className={cls}>{body}</div>;
}

export const StatGrid = ({ children, cols = 4 }: { children: ReactNode; cols?: 3 | 4 | 5 | 6 }) => (
  <div className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${cols === 3 ? 'xl:grid-cols-3' : cols === 5 ? 'xl:grid-cols-5' : cols === 6 ? 'lg:grid-cols-3 2xl:grid-cols-6' : 'xl:grid-cols-4'}`}>{children}</div>
);

// ── Layout ────────────────────────────────────────────────────────────────────
/**
 * Antet (Board 48 · U-18): the title block of every page, like that of an engineering drawing.
 * Module layer colour on the left; mono path on top (← back · section); title + status; meta row;
 * optional title-block cells (Project · Owner · Rev · Date); description in the "What is this screen for?" disclosure (U-12).
 * PageHead and the module headers (Equipment, QA/QC, Task, DCC) use it.
 */
export function Antet({ title, kicker, back, status, meta, cells, sub, actions, compact }: {
  title: ReactNode; kicker?: ReactNode; back?: { href: string; label: string }; status?: ReactNode; meta?: ReactNode;
  cells?: [ReactNode, ReactNode][]; sub?: ReactNode; actions?: ReactNode; compact?: boolean;
}) {
  const c = (cells ?? []).filter(([, v]) => v !== undefined && v !== null && v !== '');
  return (
    <header className={`antet border-b border-border bg-canvas px-4 sm:px-6 ${compact ? 'py-3' : 'py-4 sm:py-5'}`}>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 ps-1">
        <div className="min-w-0 flex-[1_1_18rem]">
          {(back || kicker) && (
            <p className="kicker flex max-w-3xl items-center gap-1.5 truncate">
              {back && <Link href={back.href} className="hover:text-ink"><span className="flip-rtl inline-block">←</span> {back.label}</Link>}
              {back && kicker && <span aria-hidden className="text-border">/</span>}
              {kicker && <span className="truncate" title={typeof kicker === 'string' ? kicker : undefined}>{kicker}</span>}
            </p>)}
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className={`${compact ? 'text-[18px]' : 'text-[22px]'} font-semibold leading-tight tracking-[-0.01em]`}>{title}</h1>{status}
          </div>
          {meta && <div className={`mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted ${c.length ? 'lg:hidden' : ''}`}>{meta}</div>}
          {sub && <details className="mt-1 max-w-3xl text-[12px] text-muted"><summary className="cursor-pointer select-none hover:text-ink">{tx('What is this screen for?')}</summary><div className="mt-1">{sub}</div></details>}
        </div>
        {c.length > 0 && (
          <dl className="order-last hidden w-full flex-wrap gap-y-2 rounded-xl border border-border bg-surface px-4 py-3 lg:flex">
            {c.map(([k, v], i) => <div key={i} className="antet-cell"><span>{k}</span><span>{v}</span></div>)}
          </dl>)}
        {actions && <HeadActions>{actions}</HeadActions>}
      </div>
    </header>
  );
}

/** Card section with a header. */
export function Section({ title, sub, action, children, className = '', pad = true, n }: { title?: ReactNode; sub?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; pad?: boolean; n?: number }) {
  return (
    <section className={`card ${className}`}>
      {(title || action) && (
        <header className="flex flex-wrap items-center gap-3 border-b border-border/70 px-4 py-3">
          <div className="min-w-0 flex-1 basis-48"><h2 className="flex items-baseline gap-2 text-[14px] font-semibold">{n !== undefined && <span className="font-mono text-[11px] font-medium text-muted">{String(n).padStart(2, '0')}</span>}<span className="min-w-0 sm:truncate">{title}</span></h2>{sub && <p className="text-[12px] text-muted sm:truncate">{sub}</p>}</div>
          {action}
        </header>)}
      <div className={pad ? 'p-4' : ''}>{children}</div>
    </section>
  );
}

/** A section card that folds: open while its fields can be changed, one line once they are only read. */
export const Details = ({ title, sub, open, children }: { title: ReactNode; sub?: ReactNode; open?: boolean; children: ReactNode }) => (
  <details open={open} className="group/fold card">
    <summary className="flex min-h-[48px] cursor-pointer list-none flex-wrap items-center gap-x-2 px-4 py-3 text-[14px] font-semibold"><span aria-hidden className="text-muted transition group-open/fold:rotate-90">›</span>{title}{sub && <span className="text-[12px] font-normal text-muted">{sub}</span>}</summary>
    <div className="border-t border-border/70 p-4">{children}</div>
  </details>
);

/** Names and values in two columns; what is empty is left out. For a record that can only be read, instead of a form with locked boxes. */
export const Facts = ({ rows }: { rows: [ReactNode, ReactNode][] }) => (
  <dl className="grid gap-x-8 gap-y-2.5 text-[13px] sm:grid-cols-2">
    {rows.filter(([, v]) => v !== undefined && v !== null && v !== false && v !== '').map(([k, v], i) => (
      <div key={i} className="grid grid-cols-[130px_minmax(0,1fr)] gap-3"><dt className="text-muted">{k}</dt><dd className="min-w-0 break-words">{v}</dd></div>))}
  </dl>
);

/** Header bar of a section card (Board 44 leftover: section-card layout on permission and admin screens). */
export const SectionBar = ({ title, sub, n, action }: { title: ReactNode; sub?: ReactNode; n?: number; action?: ReactNode }) => (
  <div className="flex items-center gap-3 border-b border-border px-4 py-3">
    <div className="min-w-0 flex-1"><h2 className="flex items-baseline gap-2 truncate text-[14px] font-semibold">{title}{n !== undefined && <span className="rounded-full bg-surface-2 px-1.5 font-mono text-[10px] font-normal text-muted">{n}</span>}</h2>{sub && <p className="text-[12px] text-muted sm:truncate">{sub}</p>}</div>{action}
  </div>
);

/** Three-way match badge (Board 44 leftover): PO · goods receipt (GR) · invoice; each link is shape-coded. */
export function MatchBadge({ po, gr, inv }: { po: Tone; gr: Tone; inv: Tone }) {
  const b = (l: string, t: Tone, tip: string) => <span title={tip} className={`inline-flex items-center gap-1 px-1.5 py-0.5 font-mono text-[10px] ${t === 'ok' ? 'text-ok' : t === 'danger' ? 'text-danger' : t === 'warn' ? 'text-warn' : 'text-muted'}`}><SDot tone={t} />{l}</span>;
  return <span className="inline-flex divide-x divide-border rounded-md border border-border rtl:divide-x-reverse">{b('PO', po, tx('Order item'))}{b('GR', gr, tx('Goods receipt: invoiced ≤ received into warehouse'))}{b('INV', inv, tx('Invoice price within ±1% of PO price'))}</span>;
}

/** The "All →" link in a card header. */
export const More = ({ href, children = tx('All') }: { href: string; children?: ReactNode }) => (
  <Link href={href} className="inline-flex items-center gap-0.5 text-[12px] text-gold hover:underline">{children}<ChevronRight size={13} className="flip-rtl" /></Link>
);

/** Empty state: why it is empty and what to do (U-11). */
export function Empty({ title = tx('No records'), text, action, icon: Icon = Inbox, compact }: { title?: string; text?: ReactNode; action?: ReactNode; icon?: any; compact?: boolean }) {
  return (
    <div className={`flex flex-col items-center justify-center text-center ${compact ? 'py-6' : 'py-12'}`}>
      <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-border bg-surface-2 text-muted"><Icon size={20} /></span>
      <p className="mt-3 text-[14px] font-medium">{title}</p>
      {text && <p className="mt-1 max-w-sm text-[12px] text-muted">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Record detail: content left, sticky property rail right (U-09). On phones the rail drops below. */
export function DetailLayout({ main, rail }: { main: ReactNode; rail: ReactNode }) {
  return (
    <div className="grid gap-5 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 space-y-5">{main}</div>
      <aside className="space-y-4 xl:sticky xl:top-4 xl:self-start">{rail}</aside>
    </div>
  );
}

/** Property list (Linear/Procore style right rail). */
export function Props({ rows, title }: { rows: [ReactNode, ReactNode][]; title?: string }) {
  return (
    <div className="card p-4">
      {title && <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{title}</p>}
      <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-2.5 text-[13px]">
        {rows.filter(([, v]) => v !== undefined && v !== null && v !== false).map(([k, v], i) => (
          <div key={i} className="contents"><dt className="text-muted">{k}</dt><dd className="min-w-0 break-words">{v === '' ? '—' : v}</dd></div>))}
      </dl>
    </div>
  );
}

// ── Process ───────────────────────────────────────────────────────────────────
export type Step = { label: string; sub?: ReactNode; state: 'done' | 'current' | 'todo' | 'bad' | 'skip' };
/** Horizontal stepper (order tracking pattern). Scrolls horizontally on phones. */
export function Stepper({ steps }: { steps: Step[] }) {
  return (
    <ol className="flex gap-1 overflow-x-auto pb-1">
      {steps.map((s, i) => {
        const bar = s.state === 'done' ? 'border-ok' : s.state === 'current' ? 'border-gold' : s.state === 'bad' ? 'border-danger' : 'border-border';
        return (
          <li key={i} aria-current={s.state === 'current' ? 'step' : undefined} className={`${steps.length > 6 ? 'min-w-[92px]' : 'min-w-[104px]'} flex-1 border-t-4 pt-2 ${bar} ${s.state === 'skip' ? 'opacity-40' : ''}`}>
            <span className={`block text-[12px] leading-tight ${s.state === 'current' ? 'font-semibold text-ink' : s.state === 'bad' ? 'font-semibold text-danger' : s.state === 'todo' ? 'text-muted' : ''}`}>{s.state === 'done' ? '✓ ' : s.state === 'bad' ? '! ' : ''}{s.label}</span>
            {s.sub && <span className="mt-0.5 block text-[11px] text-muted">{s.sub}</span>}
          </li>);
      })}
    </ol>
  );
}

/** Step list from a status flow: those before the current status are done, later ones wait; cancelled/rejected are red. */
export function flowSteps(flow: [string, string][], cur?: string | null, opts: { bad?: string[]; skip?: string[] } = {}): Step[] {
  const bad = new Set(opts.bad ?? ['declined', 'rejected', 'cancelled', 'void', 'disputed']);
  const main = flow.filter(([k]) => !bad.has(k) && !(opts.skip ?? []).includes(k));
  const isBad = !!cur && bad.has(cur);
  const idx = main.findIndex(([k]) => k === cur);
  const steps: Step[] = main.map(([, l], i) => ({ label: l, state: isBad ? (i === 0 ? 'done' : 'skip') : idx < 0 ? 'todo' : i < idx ? 'done' : i === idx ? (i === main.length - 1 ? 'done' : 'current') : 'todo' }));
  if (isBad) steps.push({ label: flow.find(([k]) => k === cur)?.[1] ?? String(cur), state: 'bad' });
  return steps;
}

/** Vertical event timeline (activity feed). */
export function Timeline({ items, empty = tx('No activity yet.') }: { items: { when?: ReactNode; who?: ReactNode; text: ReactNode; tone?: Tone }[]; empty?: string }) {
  if (!items.length) return <p className="text-[12px] text-muted">{empty}</p>;
  return (
    <ol className="relative space-y-3 border-s border-border ps-4">
      {items.map((it, i) => (
        <li key={i} className="relative">
          <span className={`absolute -start-[21px] top-1 h-2.5 w-2.5 rounded-full border-2 border-surface ${TONE_BG[it.tone ?? 'muted']}`} />
          <p className="text-[13px] leading-snug">{it.text}</p>
          {(it.when || it.who) && <p className="mt-0.5 text-[11px] text-muted">{it.who}{it.who && it.when ? ' · ' : ''}{it.when}</p>}
        </li>))}
    </ol>
  );
}

// ── Navigation ────────────────────────────────────────────────────────────────
/** Status tabs + counts (order management pattern, U-07). */
export function StatusTabs({ tabs, cur, href }: { tabs: { k: string; l: string; n?: number | null; tone?: Tone }[]; cur: string; href: (k: string) => string }) {
  return (
    <nav aria-label={tx('Status')} className="tabrow gap-1 border-b border-border">
      {tabs.map((t) => {
        const on = t.k === cur;
        return (
          <Link key={t.k} href={href(t.k)} scroll={false} aria-current={on ? 'page' : undefined} className={`-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-[13px] transition ${on ? 'border-layer font-semibold text-ink' : 'border-transparent text-muted hover:text-ink'}`}>
            {t.tone && <SDot tone={t.tone} />}{t.l}
            {t.n !== undefined && t.n !== null && <span className={`rounded-full px-1.5 text-[11px] tabular-nums ${on ? 'bg-gold text-on-gold' : 'bg-surface-2 text-muted'}`}>{t.n.toLocaleString(uiLocale())}</span>}
          </Link>);
      })}
    </nav>
  );
}

/** Removable chips of the active filters. */
export function FilterChips({ chips, clear }: { chips: { label: ReactNode; href: string }[]; clear?: string }) {
  if (!chips.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {chips.map((c, i) => (
        <Link key={i} href={c.href} scroll={false} className="inline-flex items-center gap-1 rounded-lg border border-gold/40 bg-gold/10 px-2.5 py-0.5 text-[12px] text-ink hover:border-gold">{c.label}<X size={12} className="text-muted" /></Link>))}
      {clear && <Link href={clear} scroll={false} className="text-[12px] text-muted hover:text-ink">{tx('Clear')}</Link>}
    </div>
  );
}

/** Quick action tile (module home page). */
export function QuickAction({ href, icon: Icon, label, sub, tone = 'gold' }: { href: string; icon: any; label: string; sub?: string; tone?: Tone }) {
  return (
    <Link href={href} className="group flex items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-3 transition hover:-translate-y-0.5 hover:border-layer/60">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${TONE_SOFT[tone]}`}><Icon size={19} /></span>
      <span className="min-w-0"><span className="block truncate text-[14px] font-medium">{label}</span>{sub && <span className="block truncate text-[12px] text-muted">{sub}</span>}</span>
    </Link>
  );
}

/** "Waiting for you" row (U-05). */
export function ActionRow({ href, title, n, tone = 'warn', sub }: { href: string; title: ReactNode; n: number; tone?: Tone; sub?: ReactNode }) {
  return (
    <Link href={href} className="flex items-center gap-3 rounded-xl px-3 py-2.5 transition hover:bg-surface-2">
      <SDot tone={tone} />
      <span className="min-w-0 flex-1"><span className="block truncate text-[13px]">{title}</span>{sub && <span className="block truncate text-[11px] text-muted">{sub}</span>}</span>
      <span className={`rounded-full px-2 py-0.5 text-[12px] font-semibold tabular-nums ${TONE_SOFT[tone]}`}>{n}</span>
      <ChevronRight size={15} className="flip-rtl text-muted" />
    </Link>
  );
}

/**
 * Right-hand side panel (master-detail). Rendered on the server; opened by ?id= in the address bar,
 * the "close" link removes the parameter. Full screen on phones.
 */
export function SidePanel({ title, sub, close, children, actions, wide }: { title: ReactNode; sub?: ReactNode; close: string; children: ReactNode; actions?: ReactNode; wide?: boolean }) {
  return (
    <>
      <Link href={close} scroll={false} aria-label={tx('Close panel')} className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px]" />
      <aside className={`fixed inset-y-0 end-0 z-50 flex w-full flex-col border-s border-border bg-surface shadow-2xl ${wide ? 'sm:w-[760px]' : 'sm:w-[560px]'}`}>
        <header className="flex items-start gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0 flex-1"><div className="text-[17px] font-semibold leading-tight">{title}</div>{sub && <div className="mt-1 text-[12px] text-muted">{sub}</div>}</div>
          {actions}
          <Link href={close} scroll={false} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-ink" aria-label={tx('Close')}><X size={18} /></Link>
        </header>
        <AnswerSlot />
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </aside>
    </>
  );
}

/**
 * Header actions: at most one primary + two secondary buttons are visible, the rest go into the "More" menu (U-06).
 * Primary: a link / button with the `btn-gold` class, or a form containing a `btn-gold` button; with several,
 * the first counts as primary and the others queue as secondary. Both links and forms can fall into the menu.
 * Order matters: pages list the most used secondary action first. PageHead uses this.
 */
const flat = (n: ReactNode): ReactElement<any>[] =>
  (Children.toArray(n).filter(isValidElement) as ReactElement<any>[]).flatMap((el) => (el.type === Fragment ? flat(el.props.children) : [el]));
const deepHas = (el: ReactElement<any>, re: RegExp): boolean =>
  re.test(String(el.props?.className ?? '')) || flat(el.props?.children).some((c) => deepHas(c, re));

export function HeadActions({ children, visible = 2 }: { children: ReactNode; visible?: number }) {
  const all = flat(children);
  const gold = /\bbtn-gold\b/;
  const primary = all.find((el) => deepHas(el, gold));
  const rest = all.filter((el) => el !== primary);
  const shown = rest.slice(0, visible);
  const hidden = rest.slice(visible);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {shown.map((el, i) => <Fragment key={`s${i}`}>{el}</Fragment>)}
      {hidden.length > 0 && (
        <details className="relative">
          <summary className="btn-ghost cursor-pointer list-none select-none">{tx('More')} · {hidden.length}</summary>
          <div className="head-menu absolute end-0 z-30 mt-1 min-w-[220px] rounded-xl border border-border bg-surface p-1 shadow-xl">
            {hidden.map((el, i) => <div key={i}>{el}</div>)}
          </div>
        </details>)}
      {primary}
    </div>
  );
}

/** Approval chain: vertical steps (MR, PO, invoice, progress payment, DCC review). */
export function ApprovalTrail({ steps, empty = tx('Not sent for approval yet.') }: { steps: { id: string; role: ReactNode; state: 'ok' | 'bad' | 'cur' | 'todo'; who?: ReactNode; note?: ReactNode }[]; empty?: string }) {
  if (!steps.length) return <p className="mt-3 text-[12px] text-muted">{empty}</p>;
  return (
    <ol className="mt-4">
      {steps.map((s, i) => {
        const dot = s.state === 'ok' ? 'border-ok bg-ok text-canvas' : s.state === 'bad' ? 'border-danger bg-danger/15 text-danger' : s.state === 'cur' ? 'border-warn bg-warn/15 text-warn' : 'border-border bg-surface text-muted';
        return (
          <li key={s.id} className="relative flex gap-3 pb-4 last:pb-0">
            {i < steps.length - 1 && <span className={`absolute start-[11px] top-6 h-[calc(100%-20px)] w-0.5 ${s.state === 'ok' ? 'bg-ok' : 'bg-border'}`} />}
            <span className={`relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-[10px] font-bold ${dot}`}>{s.state === 'ok' ? '✓' : s.state === 'bad' ? '!' : i + 1}</span>
            <span className="min-w-0 flex-1">
              <span className={`block text-[13px] ${s.state === 'cur' ? 'font-semibold' : ''}`}>{s.role}</span>
              <span className="block text-[11px] text-muted">{s.who ?? (s.state === 'cur' ? tx('Next in line · awaiting decision') : tx('Still waiting'))}</span>
              {s.note && <span className="mt-1 block rounded-lg bg-surface-2 px-2 py-1 text-[12px]">“{s.note}”</span>}
            </span>
          </li>);
      })}
    </ol>
  );
}

// ── Forms (U-16) ─────────────────────────────────────────────────────────────
/** Numbered form section: title and description left, fields right (Stripe/Linear settings pattern). */
export function FormSection({ n, title, hint, children, cols = 2 }: { n?: number; title: ReactNode; hint?: ReactNode; children: ReactNode; cols?: 1 | 2 | 3 }) {
  return (
    <section className="grid gap-4 border-b border-border/70 py-6 first:pt-0 last:border-0 md:grid-cols-[220px_minmax(0,1fr)]">
      <div>
        <p className="flex items-center gap-2 text-[14px] font-semibold">{n !== undefined && <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gold/15 text-[12px] text-gold">{n}</span>}{title}</p>
        {hint && <p className="mt-1 text-[12px] leading-relaxed text-muted">{hint}</p>}
      </div>
      <div className={`grid gap-3 ${cols === 2 ? 'sm:grid-cols-2' : cols === 3 ? 'sm:grid-cols-3' : ''}`}>{children}</div>
    </section>
  );
}
/** Fields that are seldom needed, folded away: the line says what is inside. Never put a required field here. `open` when one of them already holds something worth seeing. */
export function MoreFields({ title, what, open, children, cols = 2 }: { title?: ReactNode; what: ReactNode; open?: boolean; children: ReactNode; cols?: 1 | 2 | 3 }) {
  return (
    <details open={open} className="group/more border-t border-border/70 py-3 sm:col-span-full">
      <summary className="flex min-h-[36px] cursor-pointer list-none flex-wrap items-center gap-x-2 text-[13px] font-semibold"><span aria-hidden className="text-muted transition group-open/more:rotate-90">›</span>{title ?? tx('More details')}<span className="text-[12px] font-normal text-muted">{what}</span></summary>
      <div className={`mt-3 grid gap-3 ${cols === 2 ? 'sm:grid-cols-2' : cols === 3 ? 'sm:grid-cols-3' : ''}`}>{children}</div>
    </details>
  );
}
/** The values a list offers; null when a part of it draws its own lines and they cannot be seen from here. */
const offered = (n: ReactNode): string[] | null => Children.toArray(n).reduce<string[] | null>((all, c) => {
  if (!all || !isValidElement(c)) return all;
  const { value, children } = c.props as { value?: string | number; children?: ReactNode };
  if (c.type === 'option') return [...all, String(value ?? Children.toArray(children).join(''))];
  const inner = typeof c.type === 'string' || c.type === Fragment ? offered(children) : null;
  return inner && [...all, ...inner];
}, []);
/**
 * A choice list for a stored record. What is stored may no longer be offered (a closed project, someone who left, a supplier on hold):
 * a plain list would then show its first line, and saving would change the record without a word. Here it stays as a line of its own (`now` = its name).
 */
export function Select({ children, now, ...rest }: ComponentProps<'select'> & { now?: string | null }) {
  const list = offered(children), lost = list ? [rest.defaultValue ?? []].flat().map(String).filter((v) => v && !list.includes(v)) : [];
  return <select {...rest}>{lost.map((v) => <option key={v} value={v}>{now ?? (/^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(v) ? tx('As saved (no longer in the list)') : v)}</option>)}{children}</select>;
}
/** Labelled field wrapper. */
export function Field({ label, hint, children, wide, required }: { label: ReactNode; hint?: ReactNode; children: ReactNode; wide?: boolean; required?: boolean }) {
  return (
    <label className={`block ${wide ? 'sm:col-span-full' : ''}`}>
      <span className="label">{label}{required && <span className="text-danger"> *</span>}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-muted">{hint}</span>}
    </label>
  );
}
/** Sticky bottom action bar. On phones it sits above the bottom menu (56 px + safe area) so the save button is not covered. */
export function FormBar({ children, note }: { children: ReactNode; note?: ReactNode }) {
  return (
    <div className="sticky bottom-[calc(56px_+_env(safe-area-inset-bottom))] z-20 md:bottom-0 -mx-4 mt-2 flex flex-wrap items-center gap-2 border-t border-border bg-canvas/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
      {note && <p className="me-auto text-[12px] text-muted">{note}</p>}
      {children}
    </div>
  );
}
/** Wizard step indicator (horizontal, numbered). */
export function WizardSteps({ steps, cur }: { steps: string[]; cur: number }) {
  return <Stepper steps={steps.map((l, i) => ({ label: l, state: i < cur ? 'done' : i === cur ? 'current' : 'todo' }))} />;
}

/** What the person may only read: the fields stay, the buttons that would be refused are not offered. `hide` for a form that only adds. */
export function May({ write, hide, children }: { write: boolean; hide?: boolean; children: ReactNode }) {
  if (write) return <>{children}</>;
  return hide ? null : <fieldset disabled className="only-read">{children}</fieldset>;
}
