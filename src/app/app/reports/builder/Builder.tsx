'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Download, Plus, X } from 'lucide-react';
import { Pill } from '@/components/ui';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import type { Choice, RRule } from '@/lib/report-builder';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { removeReport, saveReport } from './actions';

type Opt = [string, string];
type C = { key: string; label: string; type: string; options?: Opt[]; ops: Opt[] };
type Props = {
  choice: Choice; page: number; pages: number; openId: string; openName: string; openShared: boolean; mine: boolean; canSave: boolean; canShare: boolean;
  sources: { key: string; title: string; about: string }[]; columns: C[]; saved: { id: string; name: string; about: string; shared: boolean; by: string }[];
  projects: { id: string; name: string }[]; periods: Opt[]; grains: Opt[]; aggs: Opt[]; children: ReactNode;
};
const query = (c: Partial<Choice>, extra: Record<string, string> = {}) => {
  const q = new URLSearchParams();
  Object.entries({ ...c, cols: c.cols?.join(','), sum: c.sum?.join(','), rules: c.rules?.length ? JSON.stringify(c.rules) : '', ...extra }).forEach(([k, v]) => { if (v !== undefined && (v !== '' || k === 'sum')) q.set(k, String(v)); });
  return q.toString();
};
const Opts = ({ of }: { of: Opt[] }) => <>{of.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</>;
const Group = ({ title, children }: { title: string; children: ReactNode }) => <fieldset className="space-y-2 border-t border-border px-4 py-3 first:border-t-0"><legend className="float-left mb-2 w-full text-[13px] font-semibold">{title}</legend><div className="clear-left space-y-2">{children}</div></fieldset>;

export default function Builder(p: Props) {
  const router = useRouter();
  const [busy, start] = useTransition();
  // What the user has just set; the results follow as soon as the server has them.
  const [c, setC] = useState(p.choice);
  const [name, setName] = useState(p.openName), [shared, setShared] = useState(p.openShared), [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null);
  const incoming = JSON.stringify(p.choice);
  // Rules that are not filled in yet are not in the address; they stay on screen while the results refresh.
  useEffect(() => setC((old) => { const next = JSON.parse(incoming) as Choice; return next.src === old.src ? { ...next, rules: [...next.rules, ...old.rules.filter((r) => unfinished(r))] } : next; }), [incoming]);
  useEffect(() => { setName(p.openName); setShared(p.openShared); }, [p.openId, p.openName, p.openShared]);
  const go = (next: Choice, extra: Record<string, string> = {}) => { setC(next); start(() => router.replace(`?${query({ ...next, rules: next.rules.filter((r) => !unfinished(r)) }, { ...(p.openId ? { id: p.openId } : {}), ...extra })}`, { scroll: false })); };
  const set = (patch: Partial<Choice>) => go({ ...c, ...patch });
  const col = (k: string) => p.columns.find((x) => x.key === k);
  const dates = p.columns.filter((x) => x.type === 'date'), nums = p.columns.filter((x) => x.type === 'num');
  const rule = (i: number, patch: Partial<RRule>, send = true) => { const rules = c.rules.map((r, j) => (j === i ? { ...r, ...patch } : r)); if (send) set({ rules }); else setC({ ...c, rules }); };
  const move = (i: number, by: number) => { const cols = [...c.cols]; [cols[i], cols[i + by]] = [cols[i + by], cols[i]]; set({ cols }); };
  const save = (asNew: boolean) => start(async () => {
    const r = await saveReport({ id: asNew ? '' : p.openId, name, shared, choice: { ...c, rules: c.rules.filter((x) => !unfinished(x)) } });
    if (r.error) { setMsg({ text: r.error, bad: true }); return; }
    setMsg({ text: tx('Saved'), bad: false });
    router.replace(`?id=${r.id}`, { scroll: false });
  });
  const icon = 'rounded p-1 text-muted hover:bg-surface-2 hover:text-ink disabled:opacity-30';
  const usesDate = col(c.by)?.type === 'date' || col(c.split)?.type === 'date';
  return (
    <div>
      <PageTitle title={p.openName || tx('Build your own report')} sub={tx('Choose the records, then what to see. The result changes as you choose.')}>
        <a className="btn-ghost" href={`/api/report-builder?${query({ ...c, rules: c.rules.filter((r) => !unfinished(r)) })}`}><Download aria-hidden className="h-4 w-4" />{tx('Excel')}</a>
      </PageTitle>
      <div className="grid gap-5 p-4 sm:p-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        <aside className="space-y-5">
          <section className="card overflow-hidden">
            <Group title={tx('Records')}>
              <select className="input" aria-label={tx('Records')} value={c.src} onChange={(e) => { setMsg(null); start(() => router.replace(`?src=${e.target.value}${c.prj ? `&prj=${c.prj}` : ''}`, { scroll: false })); }}>{p.sources.map((s) => <option key={s.key} value={s.key}>{s.title}</option>)}</select>
              <p className="text-[12px] text-muted">{p.sources.find((s) => s.key === c.src)?.about}</p>
              <select className="input" aria-label={tx('Project')} value={c.prj} onChange={(e) => set({ prj: e.target.value })}><option value="">{tx('All projects')}</option>{p.projects.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
            </Group>
            <Group title={tx('Period')}>
              <select className="input" aria-label={tx('Period')} value={c.per} onChange={(e) => set({ per: e.target.value })}><Opts of={p.periods} /></select>
              {c.per !== 'all' && dates.length > 1 && <select className="input" aria-label={tx('By which date')} value={c.dc} onChange={(e) => set({ dc: e.target.value })}>{dates.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}</select>}
              {c.per === 'custom' && <div className="grid grid-cols-2 gap-2"><DateField className="input" aria-label={tx('From')} value={c.from} onChange={(e) => set({ from: e.target.value })} /><DateField className="input" aria-label={tx('To')} value={c.to} onChange={(e) => set({ to: e.target.value })} /></div>}
            </Group>
            <Group title={tx('Only these')}>
              {c.rules.length > 1 && <select className="input" aria-label={tx('How rules work together')} value={c.op} onChange={(e) => set({ op: e.target.value as Choice['op'] })}><option value="and">{tx('All rules must hold')}</option><option value="or">{tx('One rule is enough')}</option></select>}
              {c.rules.map((r, i) => {
                const x = col(r.c), empty = r.o === 'nu' || r.o === 'nn';
                return (
                  <div key={i} className="space-y-1.5 rounded-lg border border-border p-2">
                    <div className="flex gap-1.5">
                      <select className="input" aria-label={tx('Column')} value={r.c} onChange={(e) => rule(i, { c: e.target.value, o: col(e.target.value)!.ops[0][0], v: '' })}>{p.columns.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</select>
                      <button type="button" className={icon} aria-label={tx('Take out this rule')} onClick={() => set({ rules: c.rules.filter((_, j) => j !== i) })}><X aria-hidden className="h-4 w-4" /></button>
                    </div>
                    <div className={`grid gap-1.5 ${empty ? '' : 'grid-cols-2'}`}>
                      <select className="input" aria-label={tx('Rule')} value={r.o} onChange={(e) => rule(i, { o: e.target.value })}><Opts of={x?.ops ?? []} /></select>
                      {!empty && (x?.type === 'select' || x?.type === 'bool'
                        ? <select className="input" aria-label={tx('Value')} value={r.v} onChange={(e) => rule(i, { v: e.target.value })}><option value="">{tx('Choose')}</option>{x.type === 'bool' ? <><option value="true">{tx('Yes')}</option><option value="false">{tx('No')}</option></> : <Opts of={x.options ?? []} />}</select>
                        : x?.type === 'date' ? <DateField aria-label={tx('Value')} value={r.v} onChange={(e) => rule(i, { v: e.target.value }, true)} />
                        : <input className="input" aria-label={tx('Value')} inputMode={x?.type === 'num' ? 'decimal' : undefined} value={r.v} onChange={(e) => rule(i, { v: e.target.value }, false)} onBlur={() => set({})} onKeyDown={(e) => { if (e.key === 'Enter') set({}); }} />)}
                    </div>
                  </div>);
              })}
              {c.rules.length < 12 && <button type="button" className="btn-ghost w-full" onClick={() => setC({ ...c, rules: [...c.rules, { c: p.columns[0].key, o: p.columns[0].ops[0][0], v: '' }] })}><Plus aria-hidden className="h-4 w-4" />{tx('Add a rule')}</button>}
            </Group>
            {c.view === 'table' ? (
              <>
                <Group title={tx('Group by')}>
                  <select className="input" aria-label={tx('Group by')} value={c.by} onChange={(e) => set({ by: e.target.value, split: c.split === e.target.value ? '' : c.split })}>{p.columns.filter((x) => x.type !== 'num').map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select>
                  <select className="input" aria-label={tx('Then by')} value={c.split} onChange={(e) => set({ split: e.target.value })}><option value="">{tx('No second group')}</option>{p.columns.filter((x) => x.type !== 'num' && x.key !== c.by).map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select>
                  {usesDate && <select className="input" aria-label={tx('Length of a period')} value={c.grain} onChange={(e) => set({ grain: e.target.value })}><Opts of={p.grains} /></select>}
                </Group>
                <Group title={tx('Numbers')}>
                  {nums.length > 0 && c.sum.length > 0 && <select className="input" aria-label={tx('How to add up')} value={c.agg} onChange={(e) => set({ agg: e.target.value })}><Opts of={p.aggs} /></select>}
                  {nums.map((x) => <label key={x.key} className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={c.sum.includes(x.key)} disabled={!c.sum.includes(x.key) && c.sum.length >= 4} onChange={(e) => set({ sum: e.target.checked ? [...c.sum, x.key] : c.sum.filter((k) => k !== x.key) })} />{x.label}</label>)}
                  <p className="text-[12px] text-muted">{tx('The number of records is always shown. The chart shows the first number.')}</p>
                </Group>
              </>
            ) : (
              <Group title={tx('Columns')}>
                <ol className="space-y-0.5">
                  {c.cols.map((k, i) => (
                    <li key={k} className="flex items-center text-[13px]"><span className="min-w-0 flex-1 truncate">{col(k)?.label}</span>
                      <button type="button" className={icon} disabled={!i} aria-label={tx('Move {c} up', { c: col(k)?.label })} onClick={() => move(i, -1)}><ArrowUp aria-hidden className="h-3.5 w-3.5" /></button>
                      <button type="button" className={icon} disabled={i === c.cols.length - 1} aria-label={tx('Move {c} down', { c: col(k)?.label })} onClick={() => move(i, 1)}><ArrowDown aria-hidden className="h-3.5 w-3.5" /></button>
                      <button type="button" className={icon} disabled={c.cols.length === 1} aria-label={tx('Take out {c}', { c: col(k)?.label })} onClick={() => set({ cols: c.cols.filter((x) => x !== k) })}><X aria-hidden className="h-3.5 w-3.5" /></button>
                    </li>))}
                </ol>
                {c.cols.length < p.columns.length && <select className="input" value="" aria-label={tx('Add a column')} onChange={(e) => set({ cols: [...c.cols, e.target.value] })}><option value="">{tx('Add a column')}</option>{p.columns.filter((x) => !c.cols.includes(x.key)).map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select>}
              </Group>
            )}
          </section>
        </aside>

        <div className="min-w-0 space-y-5">
          <section className="card overflow-hidden" aria-busy={busy}>
            <div className="flex flex-wrap items-center gap-3 border-b border-border p-3">
              <div className="seg" role="group" aria-label={tx('View')}>
                <button type="button" aria-pressed={c.view === 'table'} className={c.view === 'table' ? 'on' : ''} onClick={() => set({ view: 'table' })}>{tx('Totals and chart')}</button>
                <button type="button" aria-pressed={c.view === 'list'} className={c.view === 'list' ? 'on' : ''} onClick={() => set({ view: 'list' })}>{tx('Record list')}</button>
              </div>
              <span role="status" className="text-[12px] text-muted">{busy ? tx('Updating…') : ''}</span>
            </div>
            <div className={busy ? 'opacity-50 transition-opacity' : 'transition-opacity'}>{p.children}</div>
            {p.choice.view === 'list' && p.pages > 1 && (
              <div className="flex justify-end gap-2 border-t border-border p-3">
                <button type="button" className="btn-ghost" disabled={p.page <= 1} onClick={() => go(c, { p: String(p.page - 1) })}>{tx('Previous')}</button>
                <button type="button" className="btn-ghost" disabled={p.page >= p.pages} onClick={() => go(c, { p: String(p.page + 1) })}>{tx('Next')}</button>
              </div>)}
          </section>

          {p.canSave && (
            <section className="card p-4">
              <h2 className="text-[15px] font-semibold">{tx('Keep this report')}</h2>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <input className="input !w-72 max-w-full" aria-label={tx('Name of the report')} placeholder={tx('Name of the report')} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
                {p.canShare && <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />{tx('Everyone in the company can open it')}</label>}
                {p.mine && <button type="button" className="btn-gold" disabled={busy || !name.trim()} onClick={() => save(false)}>{tx('Save changes')}</button>}
                <button type="button" className={p.mine ? 'btn-ghost' : 'btn-gold'} disabled={busy || !name.trim()} onClick={() => save(true)}>{p.mine ? tx('Save as new') : tx('Save')}</button>
                {msg && <span role="status" className={`text-[13px] ${msg.bad ? 'text-danger' : 'text-ok'}`}>{msg.text}</span>}
              </div>
              <p className="mt-2 text-[12px] text-muted">{tx('Only the questions are kept, not the numbers. Everyone sees the records they are allowed to see.')}</p>
            </section>)}

          <section className="card overflow-hidden">
            <h2 className="border-b border-border p-4 text-[15px] font-semibold">{tx('Saved reports')}</h2>
            {p.saved.length ? (
              <ul className="divide-y divide-border">
                {p.saved.map((r) => (
                  <li key={r.id} className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 ${r.id === p.openId ? 'bg-surface-2' : ''}`}>
                    <button type="button" className="min-w-0 flex-1 text-start text-[14px] text-gold hover:underline" onClick={() => { setMsg(null); start(() => router.push(`?id=${r.id}`)); }}>{r.name}</button>
                    <span className="text-[12px] text-muted">{r.about}{r.by && ` · ${r.by}`}</span>
                    {r.shared && <Pill tone="info">{tx('Shared')}</Pill>}
                    {!r.by && <form action={removeReport}><input type="hidden" name="id" value={r.id} /><ConfirmButton title={tx('Delete this report?')} className="text-[12px] text-danger">{tx('Delete')}</ConfirmButton></form>}
                  </li>))}
              </ul>
            ) : <p className="p-4 text-[13px] text-muted">{tx('No report saved yet.')}</p>}
          </section>
        </div>
      </div>
    </div>
  );
}
const unfinished = (r: RRule) => r.o !== 'nu' && r.o !== 'nn' && !r.v.trim();
