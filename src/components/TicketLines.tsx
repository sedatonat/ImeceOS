'use client';
import { useState } from 'react';
import { HardHat, Package, Tractor, X } from 'lucide-react';
import { fmtNum } from '@/lib/format';
import { LINE_KIND, type LineKind } from '@/lib/site-day';
import { notNumber, parseNumber } from '@/lib/number';
import { tx } from '@/lib/tx';

export type LineDraft = { kind: LineKind; what: string; people: string; qty: string; unit: string };
export const ready = (l: LineDraft) => !!l.what.trim() && (parseNumber(l.qty) ?? 0) > 0;
/** What the database takes: numbers instead of typed text, and no empty lines. */
export const clean = (rows: LineDraft[]) => rows.filter(ready).map((l) => ({ kind: l.kind, what: l.what.trim(), people: l.kind === 'material' ? null : parseNumber(l.people) || 1, qty: parseNumber(l.qty), unit: l.kind === 'material' ? l.unit.trim() || 'pcs' : 'h' }));
/** Said by the browser when the form is sent: a line with a name but without a usable amount would be left out in silence. */
const wrong = (l: LineDraft, text: string) => { const n = parseNumber(text); return Number.isNaN(n) ? notNumber(text) : l.what.trim() && !(n !== null && n > 0) ? tx('The quantity must be greater than zero.') : ''; };
const ICON = { labour: HardHat, machine: Tractor, material: Package };
const blank = (kind: LineKind): LineDraft => ({ kind, what: '', people: kind === 'material' ? '' : '1', qty: '', unit: kind === 'material' ? '' : 'h' });

/** People, machines and material of one piece of extra work: who or what, how many, how long. `big`: finger-sized boxes for the phone. */
export default function TicketLines({ start, onChange, big, people = [] }: { start?: LineDraft[]; onChange?: (rows: LineDraft[]) => void; big?: boolean; people?: string[] }) {
  const [rows, setRows] = useState<LineDraft[]>(start?.length ? start : [blank('labour')]);
  const set = (next: LineDraft[]) => { setRows(next); onChange?.(next); }, change = (i: number, o: Partial<LineDraft>) => set(rows.map((r, k) => (k === i ? { ...r, ...o } : r)));
  const box = `input ${big ? '!min-h-[48px] !text-[16px]' : ''}`, digits = (v: string) => v.replace(/[^\d.,]/g, '');
  const hours = clean(rows).filter((l) => l.kind === 'labour').reduce((a, l) => a + l.people! * l.qty!, 0);
  return (
    <div className="space-y-2">
      <input type="hidden" name="lines" value={JSON.stringify(clean(rows))} />
      {people.length > 0 && <datalist id="ticket-people">{people.map((p) => <option key={p} value={p} />)}</datalist>}
      <ul className="space-y-2">{rows.map((r, i) => { const I = ICON[r.kind]; return (
        <li key={i} className="rounded-xl border border-border bg-canvas p-2.5">
          <div className="flex items-center gap-2"><I size={16} className="shrink-0 text-muted" aria-hidden /><input aria-label={r.kind === 'labour' ? tx('Trade or name') : r.kind === 'machine' ? tx('Which machine') : tx('Which material')} list={r.kind === 'labour' && people.length ? 'ticket-people' : undefined} value={r.what} maxLength={160}
            onChange={(e) => change(i, { what: e.target.value })} className={`${box} min-w-0 flex-1`} placeholder={r.kind === 'labour' ? tx('Trade, e.g. formwork carpenter') : r.kind === 'machine' ? tx('Machine, e.g. backhoe loader') : tx('Material, e.g. cement')} />
            <button type="button" aria-label={tx('Remove the line {v0}', { v0: r.what || i + 1 })} onClick={() => set(rows.filter((_, k) => k !== i))} className={`grid shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-danger ${big ? 'h-12 w-12' : 'h-8 w-8'}`}><X size={16} /></button></div>
          <div className="mt-2 flex flex-wrap items-center gap-2 ps-6 text-[13px] text-muted">
            {r.kind !== 'material' && <><input ref={(e) => e?.setCustomValidity(r.people.trim() ? wrong(r, r.people) : '')} inputMode="decimal" aria-label={r.kind === 'labour' ? tx('How many people') : tx('How many machines')} value={r.people} onFocus={(e) => e.target.select()} onChange={(e) => change(i, { people: digits(e.target.value) })} className={`${box} !w-20 text-end`} /><span>{r.kind === 'labour' ? tx('people ×') : tx('machines ×')}</span></>}
            <input ref={(e) => e?.setCustomValidity(wrong(r, r.qty))} inputMode="decimal" aria-label={r.kind === 'material' ? tx('Amount used') : tx('Hours of each')} value={r.qty} onFocus={(e) => e.target.select()} onChange={(e) => change(i, { qty: digits(e.target.value) })} className={`${box} !w-24 text-end`} />
            {r.kind === 'material' ? <input aria-label={tx('Unit')} value={r.unit} maxLength={20} onChange={(e) => change(i, { unit: e.target.value })} className={`${box} !w-24`} placeholder={tx('Unit')} /> : <span>{tx('hours')}{ready(r) && (parseNumber(r.people) || 1) !== 1 ? ` = ${fmtNum((parseNumber(r.people) || 1) * parseNumber(r.qty)!, 1)}` : ''}</span>}
          </div>
        </li>); })}</ul>
      <div className="flex flex-wrap items-center gap-2">{(['labour', 'machine', 'material'] as const).map((k) => { const I = ICON[k]; return <button key={k} type="button" onClick={() => set([...rows, blank(k)])} className={`btn-ghost inline-flex items-center gap-1.5 ${big ? 'relief-sm min-h-[44px]' : ''}`}><I size={14} aria-hidden />+ {LINE_KIND[k]}</button>; })}
        {hours > 0 && <span className="text-[13px] text-muted">{tx('{n} man-hours', { n: fmtNum(hours, 1) })}</span>}</div>
    </div>
  );
}
