'use client';
import { useState } from 'react';
import AmountInput from '@/components/AmountInput';
import type { Paper } from '@/lib/cash-desk-server';
import { fmtDay, fmtNum } from '@/lib/format';
import { tx } from '@/lib/tx';

const sum = (list: { amount: number }[]) => Math.round(list.reduce((a, x) => a + x.amount, 0) * 100) / 100;

/** Which open invoices a cheque pays. The amount follows the ticked ones until somebody types it. */
export function usePapers(papers: Paper[], fixed?: number) {
  const [ticked, setTicked] = useState<Record<string, number>>({}), [typed, setTyped] = useState<number | null | undefined>(undefined);
  const chosen = papers.filter((p) => ticked[p.id] !== undefined).map((p) => ({ p, amount: ticked[p.id] })), used = sum(chosen), amount = fixed ?? (typed === undefined ? used || null : typed), rest = Math.round(((amount ?? 0) - used) * 100) / 100;
  const tick = (p: Paper) => setTicked((t) => { const n = { ...t }; if (n[p.id] !== undefined) delete n[p.id]; else n[p.id] = fixed === undefined && typed === undefined ? p.open : Math.min(p.open, Math.max(Math.round(((amount ?? 0) - used) * 100) / 100, 0) || p.open); return n; });
  return { chosen, used, amount, rest, tick, ticked, setAmount: setTyped, part: (id: string, v: number | null) => setTicked((t) => ({ ...t, [id]: v ?? 0 })), clear: () => { setTicked({}); setTyped(undefined); }, json: JSON.stringify(chosen.filter((c) => c.amount > 0).map((c) => ({ kind: c.p.kind, id: c.p.id, amount: c.amount }))) };
}
export function PaperList({ papers, state, currency, today }: { papers: Paper[]; state: ReturnType<typeof usePapers>; currency: string; today: string }) {
  if (!papers.length) return <p className="text-[13px] text-muted">{tx('No open invoice in {c}. The whole amount is kept on account.', { c: currency })}</p>;
  return (
    <div>
      <ul className="max-h-72 divide-y divide-border/60 overflow-y-auto rounded-lg border border-border">{papers.map((p) => { const on = state.ticked[p.id] !== undefined; return (
        <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-3 py-2 text-[13px]">
          <label className="flex min-w-0 items-center gap-2.5"><input type="checkbox" checked={on} onChange={() => state.tick(p)} /><span className="min-w-0"><b className="block truncate font-medium">{p.ref}</b><span className={`block text-[12px] ${p.due_on && p.due_on < today ? 'text-danger' : 'text-muted'}`}>{p.due_on ? tx('due {d}', { d: fmtDay(p.due_on) }) : tx('no due date')}</span></span></label>
          {on ? <AmountInput value={state.ticked[p.id]} onChange={(v) => state.part(p.id, v)} aria-label={tx('Amount for {r}', { r: p.ref })} className="!w-36 text-end" /> : <span className="tabular-nums text-muted">{fmtNum(p.open, 2)}</span>}
        </li>); })}</ul>
      {state.amount !== null && (state.rest < 0 ? <p className="mt-1.5 text-[12px] text-danger">{tx('The chosen invoices are {a} more than the cheque.', { a: `${fmtNum(-state.rest, 2)} ${currency}` })}</p>
        : state.rest > 0 ? <p className="mt-1.5 text-[12px] text-muted">{tx('{a} is not tied to an invoice; it stays on account.', { a: `${fmtNum(state.rest, 2)} ${currency}` })}</p> : null)}
    </div>
  );
}
