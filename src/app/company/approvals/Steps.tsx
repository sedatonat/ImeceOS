'use client';
import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import { amountInput } from '@/lib/format';
import { tx } from '@/lib/tx';
import { setApprovals } from '../actions';

type Row = { role: string; from: number };

/** The steps of one kind of document, in their order. */
export default function Steps({ kind, own, roles, start }: { kind: string; own: boolean; roles: { code: string; name: string }[]; start: Row[] }) {
  const [rows, setRows] = useState(start.map((r, i) => ({ ...r, id: i })));
  const set = (id: number, role: string) => setRows(rows.map((r) => (r.id === id ? { ...r, role } : r)));
  return (
    <form action={setApprovals} className="mt-3 space-y-2">
      <input type="hidden" name="plan" value="own" /><input type="hidden" name="kind" value={kind} />
      {rows.map((r, i) => (
        <div key={r.id} className="flex flex-wrap items-center gap-2 text-[13px]">
          <span className="w-5 tabular-nums text-muted">{i + 1}.</span>
          <select name="role" required value={r.role} onChange={(e) => set(r.id, e.target.value)} aria-label={tx('Role')} className="input w-56 max-w-full">
            <option value="">—</option>{roles.map((x) => <option key={x.code} value={x.code} disabled={x.code !== r.role && rows.some((y) => y.role === x.code)}>{x.name}</option>)}
          </select>
          {kind === 'receipt' ? <input type="hidden" name="from" value="" />
            : <input name="from" inputMode="decimal" defaultValue={r.from ? amountInput(r.from) : ''} placeholder={tx('from any amount')} aria-label={tx('From this amount (TRY)')} title={tx('From this amount (TRY)')} className="input w-40 text-end" />}
          <button type="button" onClick={() => setRows(rows.filter((x) => x.id !== r.id))} className="btn-ghost !px-2.5" aria-label={tx('Remove')} title={tx('Remove')}><X size={16} /></button>
        </div>))}
      <div className="flex flex-wrap gap-2 pt-1">
        {rows.length < 8 && <button type="button" className="btn-ghost" onClick={() => setRows([...rows, { role: '', from: 0, id: Math.max(-1, ...rows.map((r) => r.id)) + 1 }])}><Plus size={16} aria-hidden />{tx('Add a step')}</button>}
        <button className="btn-gold">{tx('Save')}</button>
        {own && <button name="common" value="1" formNoValidate className="btn-ghost">{tx('Back to the common steps')}</button>}
      </div>
    </form>
  );
}
