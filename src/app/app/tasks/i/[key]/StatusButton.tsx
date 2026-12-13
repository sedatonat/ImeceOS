'use client';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronDown, Network, X } from 'lucide-react';
import { transition } from '../../actions';
import { tx } from '@/lib/tx';

export type Tr = { id: string; name: string; to: string; toName: string; toCat: string; ok: boolean; why?: string; note: string | null; steps: number };
type St = { code: string; name: string; category: string };
type Edge = { from: string | null; to: string; name: string };

const tone = (c: string) => (c === 'DONE' ? 'bg-ok text-white' : c === 'IN_PROGRESS' ? 'bg-accent text-white' : 'bg-surface-2 text-ink border border-border');
const chip = (c: string) => (c === 'DONE' ? 'border-ok/60 text-ok' : c === 'IN_PROGRESS' ? 'border-accent/60 text-accent' : 'border-border text-muted');

/**
  * Jira status button: on click lists only the transitions allowed from this status, as transition name → target status.
  * Below, "View workflow": read-only diagram and "this item can move to".
 */
export default function StatusButton({ itemKey, status, trs, wfName, statuses, edges }: { itemKey: string; status: St; trs: Tr[]; wfName: string; statuses: St[]; edges: Edge[] }) {
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState<Tr | null>(null);
  const [wf, setWf] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const c = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', c);
    return () => document.removeEventListener('pointerdown', c);
  }, [open]);
  const allowed = trs.filter((t) => t.ok);

  return (
    <div ref={ref} className="relative inline-block">
      <button onClick={() => setOpen(!open)} className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-semibold ${tone(status.category)}`}>{status.name}<ChevronDown size={14} /></button>
      {open && (
        <div className="absolute start-0 top-full z-40 mt-1 w-80 rounded-xl border border-border bg-surface p-1.5 text-[13px] shadow-2xl">
          {trs.map((t) => (
            <form key={t.id} action={t.ok && !t.note ? transition : undefined} onSubmit={(e) => { if (!t.ok) { e.preventDefault(); return; } if (t.note) { e.preventDefault(); setOpen(false); setAsk(t); } }}>
              <input type="hidden" name="key" value={itemKey} /><input type="hidden" name="transition" value={t.id} />
              <button disabled={!t.ok} title={t.ok ? undefined : t.why} className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start ${t.ok ? 'hover:bg-surface-2' : 'cursor-not-allowed opacity-45'}`}>
                <span className="min-w-0 flex-1 truncate">{t.name}{t.steps ? <span className="text-[11px] text-muted"> · {tx('{n} approval steps', { n: t.steps })}</span> : null}</span>
                <ArrowRight size={13} className="shrink-0 text-muted" /><span className={`shrink-0 rounded border px-1.5 text-[11px] font-semibold uppercase ${chip(t.toCat)}`}>{t.toName}</span>
              </button>
              {!t.ok && t.why && <p className="px-2 pb-1 text-[11px] text-muted">{t.why}</p>}
            </form>))}
          {!trs.length && <p className="px-2 py-1.5 text-muted">{tx('No transitions from this status.')}</p>}
          <div className="mt-1 border-t border-border pt-1">
            <button onClick={() => { setOpen(false); setWf(true); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start hover:bg-surface-2"><Network size={14} />{tx('View workflow')}</button>
          </div>
        </div>)}

      {ask && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onClick={() => setAsk(null)}>
          <form action={transition} className="card w-full max-w-md p-5" onClick={(e) => e.stopPropagation()}>
            <input type="hidden" name="key" value={itemKey} /><input type="hidden" name="transition" value={ask.id} />
            <p className="kicker">{itemKey}</p>
            <h3 className="mt-1 text-[17px] font-semibold">{ask.name} → {ask.toName}</h3>
            <label className="mt-3 block"><span className="label">{ask.note} *</span><textarea name="comment" autoFocus required rows={3} className="input" /></label>
            <div className="mt-4 flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={() => setAsk(null)}>{tx('Cancel')}</button><button className="btn-gold">{ask.name}</button></div>
          </form>
        </div>)}

      {wf && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 sm:pt-12" onClick={() => setWf(false)}>
          <div className="card w-full max-w-4xl p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center"><h3 className="text-[18px] font-semibold">{wfName}</h3><span className="flex-1" /><button onClick={() => setWf(false)} aria-label={tx('Close')}><X size={18} /></button></div>
            <div className="mt-3 grid gap-4 sm:grid-cols-2 text-[13px]">
              <div><p className="label">{tx('Present status')}</p><span className={`rounded border px-1.5 py-0.5 text-[11px] font-semibold uppercase ${chip(status.category)}`}>{status.name}</span></div>
              <div><p className="label">{tx('This item can move to')}</p><div className="flex flex-wrap gap-1">{allowed.length ? Array.from(new Set(allowed.map((t) => t.toName))).map((n) => { const t = allowed.find((x) => x.toName === n)!; return <span key={n} className={`rounded border px-1.5 py-0.5 text-[11px] font-semibold uppercase ${chip(t.toCat)}`}>{n}</span>; }) : <span className="text-muted">—</span>}</div></div>
            </div>
            <div className="mt-4 overflow-x-auto rounded-lg border border-border bg-canvas p-4">
              <div className="flex flex-wrap items-center gap-2">{statuses.map((s, n) => (
                <span key={s.code} className="flex items-center gap-2">
                  <span className={`rounded-md border-2 px-3 py-1.5 text-[12px] font-semibold uppercase ${s.code === status.code ? 'border-gold text-gold' : chip(s.category)}`}>{s.name}</span>
                  {n < statuses.length - 1 && <ArrowRight size={14} className="text-muted" />}
                </span>))}</div>
              <table className="tbl mt-4"><thead><tr><th>{tx('Transition')}</th><th>{tx('From')}</th><th>{tx('To status')}</th></tr></thead>
                <tbody>{edges.map((e, n) => <tr key={n} className={e.from === status.code || (!e.from) ? '' : 'opacity-60'}><td>{e.name}</td><td>{e.from ? statuses.find((s) => s.code === e.from)?.name ?? e.from : tx('Any status')}</td><td>{statuses.find((s) => s.code === e.to)?.name ?? e.to}</td></tr>)}</tbody></table>
            </div>
            <p className="mt-3 text-[12px] text-muted">{tx('Only the site admin edits workflows: Settings › Workflows.')}</p>
          </div>
        </div>)}
    </div>
  );
}
