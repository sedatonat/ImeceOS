'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Check, CircleHelp, Hourglass, OctagonX } from 'lucide-react';
import { Empty, Pill, Stat, StatGrid, type Tone } from '@/components/ui';
import { fmtDate, fmtNum } from '@/lib/format';
import { bar, kept, keptShare, KIND, KINDS, monday, OWNER, readiness, REASON, REASONS, STATE, suggestTarget, summary, weeksFrom, type Activity, type Kind, type Pledge, type State } from '@/lib/lookahead';
import { addDays } from '@/lib/schedule';
import { shortDay } from '@/lib/supply-chain';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { Drawer, Facts, useUrlState } from '../../supply-chain/parts';
import { promise, setConstraint, setReason, withdraw } from './actions';

type Project = { id: string; job: string; name: string };
const TONE: Record<State, Tone> = { clear: 'ok', open: 'warn', blocked: 'danger', unchecked: 'muted' };
const ICON: Record<State, typeof Check> = { clear: Check, open: Hourglass, blocked: OctagonX, unchecked: CircleHelp };
const CELL: Record<State, string> = { clear: 'border-ok/40 bg-ok/10 text-ok', open: 'border-warn/40 bg-warn/10 text-warn', blocked: 'border-danger bg-danger text-white', unchecked: 'border-border bg-surface-2 text-muted' };
const BAR: Record<State, string> = { clear: 'bg-ok', open: 'bg-warn', blocked: 'bg-danger', unchecked: 'bg-muted' };
const pct = (n: number) => tx('{n}%', { n: fmtNum(n, 0) });

/** View A: one row per activity with its six constraints and a six-week bar. View B: the promises, week by week. */
export default function Lookahead({ projects, current, activities, pledges, today, canClear, canPromise }: { projects: Project[]; current: string; activities: Activity[]; pledges: Pledge[]; today: string; canClear: boolean; canPromise: boolean }) {
  const router = useRouter();
  const [view, setView] = useUrlState('v', 'a');
  const [only, setOnly] = useUrlState('f');
  const [open, setOpen] = useState<{ id: string; kind: Kind } | null>(null);
  const [plan, setPlan] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null);
  const [busy, start] = useTransition();
  const run = (job: () => Promise<{ error?: string }>, done: string, then?: () => void) => start(async () => {
    const r = await job();
    setMsg({ text: r.error ?? done, bad: !!r.error });
    if (!r.error) then?.();
  });
  const weeks = weeksFrom(today), last = addDays(monday(today), -7), sum = summary(activities), share = keptShare(pledges, last);
  const shown = only ? activities.filter((a) => readiness(a) === only) : activities;
  const cur = open && activities.find((a) => a.id === open.id), planned = plan ? activities.find((a) => a.id === plan) : undefined;
  const name = projects.find((p) => p.id === current)?.name ?? '';
  const tab = (k: string, label: string) => <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)} className={view === k ? 'btn-gold' : 'btn-ghost'}>{label}</button>;
  if (!projects.length) return <div><PageTitle title={tx('6-week work plan')} /><div className="p-6"><Empty title={tx('No project has a work schedule yet')} text={tx('Create or import a schedule first.')} /></div></div>;
  return (
    <div>
      <PageTitle title={tx('6-week work plan')} sub={tx('Only work with nothing in its way is promised.')}>
        <div className="flex gap-1.5" role="group" aria-label={tx('View')}>{tab('a', tx('Constraints'))}{tab('b', tx('Weeks'))}</div>
        <select className="input w-auto max-w-full" value={current} aria-label={tx('Project')} onChange={(e) => router.push(`?p=${e.target.value}${view === 'a' ? '' : `&v=${view}`}`)}>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.job} · {p.name}</option>)}
        </select>
      </PageTitle>
      <div className="space-y-5 p-4 sm:p-6">
        <StatGrid cols={4}>
          <Stat label={tx('Ready to start')} value={`${sum.ready} / ${activities.length}`} sub={tx('all six constraints are clear')} tone={sum.ready ? 'ok' : undefined} />
          <Stat label={tx('Open constraints')} value={sum.open} sub={tx('{a} stop the work, {b} not checked yet', { a: sum.blocked, b: sum.unchecked })} tone={sum.blocked ? 'danger' : undefined} />
          <Stat label={tx('Holds the most work')} value={sum.top ? KIND[sum.top.k] : '—'} sub={sum.top ? tx('{n} activities, {o} clears it', { n: sum.top.n, o: OWNER[sum.top.k] }) : tx('no open constraint')} />
          <Stat label={tx('Promises kept last week')} value={share === null ? '—' : pct(share)} sub={share === null ? tx('nothing was promised') : tx('{a} of {b} promises', { a: pledges.filter((p) => p.week === last && kept(p)).length, b: pledges.filter((p) => p.week === last).length })} tone={share !== null && share < 70 ? 'warn' : undefined} />
        </StatGrid>

        {view === 'a' ? (
          <section className="card overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 border-b border-border p-4">
              <h2 className="me-auto text-[16px] font-semibold">{name}</h2>
              {(['clear', 'open', 'blocked', 'unchecked'] as State[]).map((s) => { const n = activities.filter((a) => readiness(a) === s).length; return <button key={s} type="button" aria-pressed={only === s} disabled={!n} onClick={() => setOnly(only === s ? '' : s)} className={only === s ? 'btn-gold' : 'btn-ghost'}>{s === 'clear' ? tx('Ready') : STATE[s]} {n}</button>; })}
            </div>
            {!shown.length ? <Empty compact title={tx('No unfinished work in these six weeks')} /> : (
              <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={tx('Constraints')}>
                <table className="tbl min-w-[1040px]">
                  <thead><tr><th className="min-w-[210px]">{tx('Work item')}</th>{KINDS.map((k) => <th key={k} className="!px-1 !text-center">{KIND[k]}</th>)}
                    <th className="w-[36%]"><span className="grid grid-cols-6">{weeks.map((w) => <span key={w}>{shortDay(w)}</span>)}</span></th></tr></thead>
                  <tbody>{shown.map((a) => {
                    const b = bar(a, today), r = readiness(a);
                    return (
                      <tr key={a.id}>
                        <td><span className="block font-medium">{a.name}</span><span className={`block text-[12px] ${b?.late ? 'text-danger' : 'text-muted'}`}>{tx('{c}, {p} done, due {d}', { c: a.code, p: pct(a.progress), d: shortDay(a.finish) })}</span>
                          {r === 'clear' && canPromise && <button type="button" className="mt-1 text-[12px] text-gold hover:underline" onClick={() => setPlan(a.id)}>{tx('Promise for a week')}</button>}</td>
                        {KINDS.map((k) => { const c = a.c[k], I = ICON[c.s]; return (
                          <td key={k} className="!px-1 text-center"><button type="button" onClick={() => { setMsg(null); setOpen({ id: a.id, kind: k }); }} aria-label={`${a.name}, ${KIND[k]}: ${STATE[c.s]}`} title={`${KIND[k]}: ${STATE[c.s]}`} className={`inline-flex h-11 w-11 items-center justify-center rounded-lg border ${CELL[c.s]}`}><I size={17} aria-hidden /></button></td>); })}
                        <td><div className="relative h-7 overflow-hidden rounded-md bg-surface-2">
                          <span aria-hidden className="absolute inset-0 grid grid-cols-6 divide-x divide-border">{weeks.map((w) => <span key={w} />)}</span>
                          {b && <span className={`absolute inset-y-1.5 rounded-sm ${BAR[r]}`} style={{ insetInlineStart: `${b.left}%`, width: `${b.width}%` }} />}
                          <span aria-hidden className="absolute inset-y-0 w-0.5 bg-gold" style={{ insetInlineStart: `${((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7 + 0.5) / 42 * 100}%` }} />
                        </div></td>
                      </tr>);
                  })}</tbody>
                </table>
              </div>)}
            <p className="flex flex-wrap gap-x-5 gap-y-1 border-t border-border px-4 py-3 text-[12px] text-muted">{(Object.keys(STATE) as State[]).map((s) => { const I = ICON[s]; return <span key={s} className="inline-flex items-center gap-1.5"><I size={14} aria-hidden />{STATE[s]}</span>; })}<span>{tx('Material, chosen drawings and previous work come from the records. A due date in red has passed.')}</span></p>
          </section>
        ) : (
          <>
            <div className="overflow-x-auto pb-2" tabIndex={0} role="region" aria-label={tx('Weeks')}>
              <div className="grid min-w-[1140px] grid-cols-6 gap-3.5">
                {weeks.map((w) => { const list = pledges.filter((p) => p.week === w); return (
                  <section key={w} className="min-h-[220px] rounded-xl border border-border bg-surface-2/60 p-3">
                    <h2 className="flex justify-between gap-2 pb-2 text-[13px] font-semibold"><span>{tx('Week of {d}', { d: shortDay(w) })}</span><span className="font-normal text-muted">{tx('{n} works', { n: list.length })}</span></h2>
                    <div className="space-y-2.5">{list.map((p) => { const a = activities.find((x) => x.id === p.activity), r = a ? readiness(a) : 'clear', ok = kept(p) || !a; return (
                      <article key={p.id} className="card p-3 text-[13px]">
                        <Pill tone={ok ? 'ok' : TONE[r]}>{ok ? tx('Done') : r === 'clear' ? tx('Ready') : STATE[r]}</Pill>
                        <h3 className="mt-2 font-semibold">{p.name}</h3>
                        <p className="text-muted">{tx('promised {a}, now {b}', { a: pct(p.target), b: a ? pct(a.progress) : pct(100) })}</p>
                        {a && !ok && KINDS.filter((k) => a.c[k].s !== 'clear').map((k) => <button key={k} type="button" className="btn-ghost mt-2 w-full !justify-between" onClick={() => { setMsg(null); setOpen({ id: a.id, kind: k }); }}><span>{KIND[k]}</span><span>{STATE[a.c[k].s]}</span></button>)}
                        {canPromise && <button type="button" disabled={busy} className="mt-2 text-[12px] text-muted hover:text-danger" onClick={() => run(() => withdraw(p.id), tx('The promise was withdrawn.'))}>{tx('Withdraw')}</button>}
                      </article>); })}
                      {!list.length && <p className="py-6 text-center text-[13px] text-muted">{tx('Nothing promised')}</p>}</div>
                  </section>); })}
              </div>
            </div>
            <div className="grid items-start gap-5 lg:grid-cols-2">
              <section className="card p-4"><h2 className="text-[16px] font-semibold">{tx('Ready, not promised yet')}</h2>
                <ul className="mt-2 divide-y divide-border text-[13px]">{activities.filter((a) => readiness(a) === 'clear' && !pledges.some((p) => p.activity === a.id && p.week >= weeks[0])).map((a) => <li key={a.id} className="flex items-center gap-3 py-2.5"><span className="min-w-0 flex-1"><b className="block font-medium">{a.name}</b><span className="text-muted">{tx('{p} done, due {d}', { p: pct(a.progress), d: shortDay(a.finish) })}</span></span>{canPromise && <button type="button" className="btn-ghost" onClick={() => setPlan(a.id)}>{tx('Promise')}</button>}</li>)}</ul>
                {!activities.some((a) => readiness(a) === 'clear' && !pledges.some((p) => p.activity === a.id && p.week >= weeks[0])) && <p className="mt-2 text-[13px] text-muted">{tx('Clear all constraints of a work and it appears here.')}</p>}</section>
              <section className="card p-4"><h2 className="text-[16px] font-semibold">{tx('Last week')}</h2>
                <ul className="mt-2 divide-y divide-border text-[13px]">{pledges.filter((p) => p.week === last).map((p) => <li key={p.id} className="flex flex-wrap items-center gap-3 py-2.5"><span className="min-w-0 flex-1"><b className="block font-medium">{p.name}</b><span className="text-muted">{tx('promised {a}, reached {b}', { a: pct(p.target), b: p.reached === null ? '—' : pct(p.reached) })}</span></span>
                  {kept(p) ? <Pill tone="ok">{tx('Kept')}</Pill> : <select className="input w-auto" disabled={!canPromise || busy} value={p.reason ?? ''} aria-label={tx('Reason, {n}', { n: p.name })} onChange={(e) => run(() => setReason(p.id, e.target.value), tx('The reason was saved.'))}><option value="">{tx('Why not?')}</option>{REASONS.map((x) => <option key={x} value={x}>{REASON[x]}</option>)}</select>}</li>)}</ul>
                {!pledges.some((p) => p.week === last) && <p className="mt-2 text-[13px] text-muted">{tx('nothing was promised')}</p>}</section>
            </div>
          </>)}
      </div>
      <div role="status">{(busy || (msg && !open && !plan)) && <p className={`card ink fixed bottom-20 end-4 z-50 max-w-[420px] px-4 py-3 text-[13px] sm:bottom-6 sm:end-6 ${msg?.bad && !busy ? 'text-danger' : ''}`}>{busy ? tx('Saving…') : msg?.text}</p>}</div>
      {cur && open && <ConstraintDrawer key={`${cur.id}${open.kind}`} a={cur} kind={open.kind} project={name} projectId={current} can={canClear} busy={busy} error={msg?.bad ? msg.text : ''} onClose={() => setOpen(null)}
        onSave={(s, note) => run(() => setConstraint(cur.id, open.kind, s, note), s === 'clear' && KINDS.every((k) => k === open.kind || cur.c[k].s === 'clear') ? tx('{n} is now ready to start.', { n: cur.name }) : tx('Saved'), () => setOpen(null))} />}
      {planned && <PromiseDrawer key={planned.id} a={planned} weeks={weeks} today={today} project={name} busy={busy} error={msg?.bad ? msg.text : ''} onClose={() => setPlan(null)}
        onSave={(w, t) => run(() => promise(planned.id, w, t), tx('{n} was promised for the week of {d}.', { n: planned.name, d: shortDay(w) }), () => setPlan(null))} />}
    </div>
  );
}

function ConstraintDrawer({ a, kind, project, projectId, can, busy, error, onClose, onSave }: { a: Activity; kind: Kind; project: string; projectId: string; can: boolean; busy: boolean; error: string; onClose: () => void; onSave: (s: 'clear' | 'open' | 'blocked' | null, note: string) => void }) {
  const c = a.c[kind], [note, setNote] = useState(c.note ?? '');
  const fromRecords = kind === 'material' || kind === 'previous' || (kind === 'drawing' && c.n !== undefined);
  return (
    <Drawer title={`${KIND[kind]}: ${a.name}`} sub={`${a.code} · ${project}`} onClose={onClose}>
      <Facts rows={[
        [tx('Status'), <Pill key="s" tone={TONE[c.s]}>{STATE[c.s]}</Pill>],
        [tx('Who clears it'), OWNER[kind]],
        [tx('Due date of the work'), fmtDate(a.finish)],
        ...(kind === 'material' && c.n !== undefined ? [[tx('Material not in the warehouse'), c.n ? tx('{n} lines of work package {w}', { n: c.n, w: a.wps ?? '—' }) : tx('none')] as [string, string]] : []),
        ...(kind === 'drawing' ? [[tx('Drawings not finished'), <span key="d">{c.n === undefined ? tx('nobody has chosen them yet') : c.n ? tx('{n} drawings', { n: c.n }) : tx('none')} · <Link href={`/app/design/list?p=${projectId}&activity=${a.id}`} className="text-gold hover:underline">{can ? tx('Choose the drawings') : tx('Show them')}</Link></span>] as [string, React.ReactNode]] : []),
        ...(kind === 'previous' && c.n !== undefined ? [[tx('Previous work not finished'), c.n ? tx('{n} activities', { n: c.n }) : tx('none')] as [string, string]] : []),
        [tx('Source'), c.auto ? tx('From the records') : c.s === 'unchecked' ? '—' : [c.by, c.at && fmtDate(c.at)].filter(Boolean).join(', ') || '—'],
      ]} />
      {can && (
        <div className="mt-6 space-y-3">
          <label className="block"><span className="label">{tx('Note')}</span><textarea className="input mt-1" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></label>
          <div className="flex flex-wrap gap-2">
            {c.s !== 'clear' && <button type="button" disabled={busy} className="btn-gold" onClick={() => onSave('clear', note)}>{tx('Clear the constraint')}</button>}
            {c.s !== 'open' && <button type="button" disabled={busy} className="btn-ghost" onClick={() => onSave('open', note)}>{tx('Held up')}</button>}
            {c.s !== 'blocked' && <button type="button" disabled={busy} className="btn-ghost" onClick={() => onSave('blocked', note)}>{tx('Stops the work')}</button>}
          </div>
          {!c.auto && c.s !== 'unchecked' && <button type="button" disabled={busy} className="text-[13px] text-muted hover:text-ink" onClick={() => onSave(null, '')}>{fromRecords ? tx('Go by the records again') : tx('Back to not checked')}</button>}
        </div>)}
      {error && <p role="alert" className="mt-4 text-[13px] text-danger">{error}</p>}
    </Drawer>
  );
}

function PromiseDrawer({ a, weeks, today, project, busy, error, onClose, onSave }: { a: Activity; weeks: string[]; today: string; project: string; busy: boolean; error: string; onClose: () => void; onSave: (week: string, target: number) => void }) {
  const [week, setWeek] = useState(weeks[0]), [own, setOwn] = useState<number | null>(null);
  const target = own ?? suggestTarget(a, week, today);
  return (
    <Drawer title={tx('Promise: {n}', { n: a.name })} sub={`${a.code} · ${project}`} onClose={onClose}>
      <Facts rows={[[tx('Done so far'), pct(a.progress)], [tx('Due date of the work'), fmtDate(a.finish)]]} />
      <label className="mt-6 block"><span className="label">{tx('Week')}</span><select className="input mt-1" value={week} onChange={(e) => { setWeek(e.target.value); setOwn(null); }}>{weeks.map((w) => <option key={w} value={w}>{tx('Week of {d}', { d: shortDay(w) })}</option>)}</select></label>
      <label className="mt-4 block"><span className="label">{tx('Total progress by Sunday: {n}', { n: pct(target) })}</span><input type="range" className="mt-2 w-full accent-gold" min={Math.min(100, Math.floor(a.progress) + 1)} max={100} value={target} onChange={(e) => setOwn(Number(e.target.value))} /></label>
      <button type="button" disabled={busy} className="btn-gold mt-5" onClick={() => onSave(week, target)}>{tx('Promise')}</button>
      {error && <p role="alert" className="mt-4 text-[13px] text-danger">{error}</p>}
    </Drawer>
  );
}
