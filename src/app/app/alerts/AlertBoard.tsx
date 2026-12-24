'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { AlertOctagon, AlertTriangle, ArrowUp, BellRing, CheckCircle2, ChevronRight, CircleHelp, Info, RefreshCw } from 'lucide-react';
import { Bar, Empty, Pill, Stat, StatGrid } from '@/components/ui';
import { ALERT_PARTS, type AlertLine } from '@/lib/alert-parts';
import type { Alert } from '@/lib/alerts';
import { fmtDay, fmtTime } from '@/lib/format';
import { tx } from '@/lib/tx';

const C = { r: 'bg-danger', a: 'bg-warn', b: 'bg-gold' } as const, TONE = { r: 'danger', a: 'warn', b: 'gold' } as const;
const MIN = 60_000, PARTS = ALERT_PARTS.length, ALL = ALERT_PARTS.map((_, i) => i), part = new Map(ALERT_PARTS.flatMap((keys, i) => keys.map((k) => [k, i] as const)));
type Read = Record<number, AlertLine>;
/** What was read last, for the way back from a record. Lives only as long as the open page. */
let kept: { who: string; at: number; read: Read } | null = null;

/** The alert centre: every process at once, its number as soon as it is read, the chosen list on the right. */
export default function AlertBoard({ titles, who, chosen }: { titles: Alert[]; who: string; chosen?: string }) {
  const [read, setRead] = useState<Read>({}), [at, setAt] = useState<number | null>(null), [busy, setBusy] = useState(true), [key, setKey] = useState(chosen ?? '');
  const list = useRef<HTMLElement>(null), run = useRef<AbortController | null>(null);

  /** Reads all parts, or only `parts` again. Numbers already shown stay until the new ones are there. */
  const load = async (parts?: number[]) => {
    run.current?.abort();
    const me = run.current = new AbortController(), now: Read = {};
    setBusy(true);
    // Nothing chosen yet: the first list with something in it opens, and stays.
    const take = (l: AlertLine) => { now[l.part] = l; setRead((was) => ({ ...was, [l.part]: l })); setKey((k) => k || l.alerts.find((a) => a.rows.length)?.key || ''); };
    try {
      const res = await fetch(`/api/alerts?${new URLSearchParams({ ...(key ? { first: key } : {}), ...(parts ? { parts: parts.join(',') } : {}) })}`, { signal: me.signal });
      if (!res.ok || !res.body) throw new Error(String(res.status));
      const reader = res.body.getReader(), text = new TextDecoder();
      for (let rest = ''; ;) {
        const { value, done } = await reader.read(), lines = (rest + text.decode(value, { stream: !done })).split('\n');
        rest = lines.pop()!;
        for (const l of lines) if (l) take(JSON.parse(l));
        if (done) break;
      }
    } catch { /* what did not arrive is marked below */ }
    if (me.signal.aborted) return;
    const missing = (parts ?? ALL).filter((p) => !now[p]);
    setRead((was) => ({ ...was, ...Object.fromEntries(missing.map((p) => [p, { part: p, alerts: was[p]?.alerts ?? [], lost: true }])) }));
    setAt(Date.now()); setBusy(false);
  };
  useEffect(() => {
    const old = kept && kept.who === who && Date.now() - kept.at < 10 * MIN ? kept : null;
    if (old) { setRead(old.read); setAt(old.at); setBusy(false); }
    if (!old || Date.now() - old.at > MIN) void load(); // a record may have been dealt with in the meantime
    return () => run.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [who]);

  useEffect(() => { if (at && !busy) kept = { who, at, read }; }, [who, at, busy, read]);

  const A = useMemo(() => {
    const known = new Set(titles.map((a) => a.key)), of = (k: string) => read[part.get(k)!]?.alerts.find((a) => a.key === k);
    // A part that was read says itself which processes this person has; before that the headings stand.
    return [...titles.flatMap((a) => of(a.key) ?? (read[part.get(a.key)!] && !read[part.get(a.key)!].lost ? [] : a)), ...Object.values(read).flatMap((l) => l.alerts.filter((a) => !known.has(a.key)))];
  }, [titles, read]);
  const state = (a: Alert): 'wait' | 'lost' | 'ok' => { const l = read[part.get(a.key)!]; return !l ? 'wait' : l.lost && !a.rows.length ? 'lost' : 'ok'; };
  const sel = A.find((a) => a.key === key) ?? A.find((a) => a.rows.length) ?? A[0], groups = Array.from(new Set(A.map((a) => a.group)));
  const count = (l?: 'r' | 'a' | 'b') => A.reduce((s, a) => s + (!l || a.level === l ? a.rows.length : 0), 0), done = Object.keys(read).length, lost = Object.values(read).filter((l) => l.lost).map((l) => l.part), sure = done === PARTS && !lost.length;
  const all = count(), red = count('r'), amber = count('a'), known = Object.values(read).some((l) => !l.lost || l.alerts.length);
  const shown = (n: number) => (known ? n : done ? '?' : '…'); // a zero that nobody has read would be a claim
  const choose = (k: string) => {
    setKey(k); window.history.replaceState(null, '', `?u=${k}`);
    if (window.innerWidth < 1024) list.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  return (
    <div className="space-y-4 p-4 sm:p-6">
      <StatGrid cols={4}>
        <Stat label={tx('Total pending')} value={shown(all)} icon={BellRing} tone={all ? 'warn' : sure ? 'ok' : undefined} />
        <Stat label={tx('Red · overdue')} value={shown(red)} icon={AlertOctagon} tone={red ? 'danger' : sure ? 'ok' : undefined} />
        <Stat label={tx('Amber · due soon')} value={shown(amber)} icon={AlertTriangle} tone={amber ? 'warn' : sure ? 'ok' : undefined} />
        <Stat label={tx('Info')} value={shown(count('b'))} icon={Info} />
      </StatGrid>
      <div className="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-muted" aria-live="polite">
        {done < PARTS ? <><span>{tx('Reading: {n} of {m} areas', { n: done, m: PARTS })}</span><span className="w-40"><Bar value={done} max={PARTS} h={4} /></span></>
          : <><span>{busy ? tx('Reading again…') : at ? tx('As of {t}', { t: fmtTime(new Date(at).toISOString()) }) : ''}</span><button type="button" onClick={() => load()} disabled={busy} className="btn-ghost"><RefreshCw size={14} />{tx('Refresh')}</button></>}
        {lost.length > 0 && !busy && <span className="flex items-center gap-2 text-warn">{tx('Some numbers could not be read and are marked with a question mark.')}<button type="button" onClick={() => load(lost)} className="btn-ghost">{tx('Try again')}</button></span>}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
        <div className="space-y-3">{groups.map((g) => (
          <div key={g} className="card p-1.5"><p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{g}</p>
            {A.filter((a) => a.group === g).map((a) => { const st = state(a); return (
              <button key={a.key} id={`alert-${a.key}`} type="button" onClick={() => choose(a.key)} aria-pressed={sel?.key === a.key} className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-[13px] transition ${sel?.key === a.key ? 'bg-gold/10 font-medium' : 'hover:bg-surface-2'}`}>
                <span className={`h-2 w-2 shrink-0 rounded-full ${a.rows.length ? C[a.level] : 'bg-border'}`} /><span className="min-w-0 flex-1 sm:truncate">{a.title}</span>
                {a.rows.length ? <Pill tone={TONE[a.level]} dot={false}>{a.rows.length}</Pill>
                  : st === 'wait' ? <span className="h-2 w-5 animate-pulse rounded-full bg-border" aria-label={tx('Reading…')} />
                  : st === 'lost' ? <Pill tone="warn" dot={false} title={tx('This number could not be read.')}>?</Pill>
                  : <span className="text-[12px] text-muted/60">0</span>}</button>); })}
          </div>))}</div>
        {sel && (
          <section ref={list} className="card h-fit scroll-mt-20 overflow-hidden lg:sticky lg:top-4">
            <header className="border-b border-border px-4 py-3">
              <div className="flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-full ${sel.rows.length ? C[sel.level] : state(sel) === 'ok' ? 'bg-ok' : 'bg-border'}`} /><p className="text-[16px] font-semibold">{sel.title}</p><span className="flex-1" />{state(sel) === 'ok' && <span className="text-[12px] text-muted">{tx('{n} records', { n: sel.rows.length })}</span>}</div>
              <p className="mt-1 text-[12px] text-muted">{sel.why} · <span className="text-ink">{tx('Owner: {name}', { name: sel.owner })}</span></p>
              <button type="button" onClick={() => document.getElementById(`alert-${sel.key}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })} className="btn-ghost mt-2 lg:hidden"><ArrowUp size={14} />{tx('Back to list')}</button>
            </header>
            {sel.rows.length ? (
              <ul className="max-h-[calc(100vh-320px)] divide-y divide-border/70 overflow-y-auto">{sel.rows.map((r, i) => (
                <li key={i}><Link href={r.href} className="flex items-center gap-3 px-4 py-2.5 transition hover:bg-surface-2/50">
                  <span className="min-w-0 flex-1"><span className="code block truncate text-gold">{r.label}</span><span className="block truncate text-[12px] text-muted">{r.sub}</span></span>
                  {r.when && <span className="shrink-0 text-[11px] text-muted">{/^\d{4}-\d{2}-\d{2}/.test(r.when) ? fmtDay(r.when) : r.when}</span>}<ChevronRight size={15} className="text-muted" />
                </Link></li>))}</ul>
            ) : state(sel) === 'ok' ? <Empty compact icon={CheckCircle2} title={tx('No pending records')} text={tx('Nothing forgotten in this process.')} />
              : state(sel) === 'lost' ? <Empty compact icon={CircleHelp} title={tx('This number could not be read.')} action={<button type="button" onClick={() => load([part.get(sel.key)!])} className="btn-ghost">{tx('Try again')}</button>} />
              : <Empty compact icon={BellRing} title={tx('Reading…')} />}
          </section>)}
      </div>
    </div>
  );
}
