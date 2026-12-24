'use client';
import { useState } from 'react';
import { GripVertical, Plus, Trash2 } from 'lucide-react';
import { tx } from '@/lib/tx';

type Col = { name: string; statuses: string[]; min: number | null; max: number | null };
type St = { code: string; name: string; category: string; count: number };

const catTone = (c: string) => (c === 'DONE' ? 'border-ok/60 bg-ok/10 text-ok' : c === 'IN_PROGRESS' ? 'border-accent/60 bg-accent/10 text-accent' : 'border-border bg-surface text-muted');

/**
  * Columns and statuses (Jira: Columns › Map statuses to columns).
  * Unmapped statuses on the left; drag a status box between columns. Columns reorder by dragging and rename in place.
 */
export function ColumnsEditor({ initial, statuses, constraint, readOnly }: { initial: Col[]; statuses: St[]; constraint: string; readOnly: boolean }) {
  const [cols, setCols] = useState<Col[]>(initial);
  const [ct, setCt] = useState(constraint);
  const [drag, setDrag] = useState<{ s?: string; c?: number } | null>(null);
  const mapped = new Set(cols.flatMap((c) => c.statuses));
  const S = Object.fromEntries(statuses.map((s) => [s.code, s]));
  const unmapped = statuses.filter((s) => !mapped.has(s.code));
  const moveStatus = (code: string, to: number | -1) => setCols((cs) => cs.map((c, i) => ({ ...c, statuses: i === to ? [...c.statuses.filter((x) => x !== code), code] : c.statuses.filter((x) => x !== code) })));
  const moveCol = (from: number, to: number) => setCols((cs) => { const a = [...cs]; const [x] = a.splice(from, 1); a.splice(to, 0, x); return a; });
  const onDrop = (to: number | -1) => { if (readOnly || !drag) return; if (drag.s) moveStatus(drag.s, to); else if (drag.c != null && to >= 0) moveCol(drag.c, to); setDrag(null); };
  const box = (code: string) => {
    const s = S[code];
    return (
      <div key={code} draggable={!readOnly} onDragStart={() => setDrag({ s: code })} className={`cursor-grab rounded-md border px-2 py-1.5 text-[12px] ${catTone(s?.category ?? '')}`}>
        <span className="font-semibold">{s?.name ?? code}</span><span className="block text-[11px] opacity-80">{tx('{n} items (column)', { n: s?.count ?? 0 })}</span>
      </div>);
  };
  return (
    <div>
      <input type="hidden" name="columns" value={JSON.stringify(cols)} />
      <section className="mb-5">
        <p className="font-semibold">{tx('Column constraint')}</p>
        <p className="mt-0.5 text-[13px] text-muted">{tx('Minimum / maximum number of items per column. The column is coloured when exceeded (Kanban WIP limit).')}</p>
        <select name="constraint_type" value={ct} onChange={(e) => setCt(e.target.value)} disabled={readOnly} className="input mt-2 w-72">
          <option value="none">{tx('None')}</option><option value="count">{tx('Item count')}</option><option value="count_nosub">{tx('Item count (excluding subtasks)')}</option>
        </select>
      </section>
      <p className="font-semibold">{tx('Map statuses to columns')}</p>
      <p className="mt-0.5 text-[13px] text-muted">{tx('Drag a status and drop it into a column. Items in the unmapped statuses on the left do not show on the board. The first column counts as “new”, the last as “done”.')}</p>
      <div className="mt-3 flex gap-3 overflow-x-auto pb-3">
        <div onDragOver={(e) => e.preventDefault()} onDrop={() => onDrop(-1)} className="w-52 shrink-0 rounded-lg border border-dashed border-border bg-canvas p-2">
          <p className="text-[12px] font-semibold">{tx('Unmapped statuses')}</p>
          <p className="mb-2 text-[11px] text-muted">{tx('Items in these statuses do not show on the board.')}</p>
          <div className="space-y-1.5">{unmapped.length ? unmapped.map((s) => box(s.code)) : <p className="text-[11px] text-muted">{tx('All statuses are mapped.')}</p>}</div>
        </div>
        {cols.map((c, i) => (
          <div key={i} onDragOver={(e) => e.preventDefault()} onDrop={() => onDrop(i)}
            className={`w-52 shrink-0 rounded-lg border-t-4 bg-surface p-2 ${i === 0 ? 'border-t-muted' : i === cols.length - 1 ? 'border-t-ok' : 'border-t-accent'}`}>
            <div className="mb-2 flex items-center gap-1">
              <span draggable={!readOnly} onDragStart={() => setDrag({ c: i })} className="cursor-grab text-muted" title={tx('Drag column')}><GripVertical size={14} /></span>
              <input value={c.name} disabled={readOnly} onChange={(e) => setCols((cs) => cs.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 text-[12px] font-semibold uppercase hover:border-border focus:border-gold focus:outline-none" />
              {!readOnly && <button type="button" onClick={() => setCols((cs) => cs.filter((_, j) => j !== i))} title={tx('Delete column (its statuses become unmapped)')} className="text-muted hover:text-danger"><Trash2 size={13} /></button>}
            </div>
            {ct !== 'none' && (
              <div className="mb-2 grid grid-cols-2 gap-1 text-[11px]">
                <label className="block"><span className="text-warn">Min</span><input type="number" min={0} disabled={readOnly} value={c.min ?? ''} onChange={(e) => setCols((cs) => cs.map((x, j) => (j === i ? { ...x, min: e.target.value === '' ? null : Number(e.target.value) } : x)))} className="input !py-0.5 text-[12px]" /></label>
                <label className="block"><span className="text-danger">Max</span><input type="number" min={0} disabled={readOnly} value={c.max ?? ''} onChange={(e) => setCols((cs) => cs.map((x, j) => (j === i ? { ...x, max: e.target.value === '' ? null : Number(e.target.value) } : x)))} className="input !py-0.5 text-[12px]" /></label>
              </div>)}
            <div className="min-h-[60px] space-y-1.5">{c.statuses.map((s) => box(s))}</div>
          </div>))}
        {!readOnly && <button type="button" onClick={() => setCols((cs) => [...cs.slice(0, -1), { name: tx('New column'), statuses: [], min: null, max: null }, ...cs.slice(-1)])} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border text-muted hover:text-ink" title={tx('Add column (before the last one)')}><Plus size={16} /></button>}
      </div>
    </div>
  );
}

/** Name + TQL rows (swimlane queries, quick filters, card colour queries). */
export function RowsEditor({ name, initial, cols, readOnly }: { name: string; initial: Record<string, string>[]; cols: [string, string, string][]; readOnly: boolean }) {
  const [rows, setRows] = useState(initial.length ? initial : []);
  return (
    <div>
      <input type="hidden" name={name} value={JSON.stringify(rows)} />
      <div className="card overflow-x-auto"><table className="tbl"><thead><tr>{cols.map(([k, l]) => <th key={k}>{l}</th>)}<th /></tr></thead>
        <tbody>{rows.map((r, i) => (
          <tr key={i}>{cols.map(([k, , ph]) => (
            <td key={k}>{k === 'color' ? <input type="color" value={r[k] || '#7aa2f7'} disabled={readOnly} onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))} />
              : <input value={r[k] ?? ''} placeholder={ph} disabled={readOnly} onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))} className={`input !py-1 text-[13px] ${k === 'tql' ? 'font-mono' : ''}`} />}</td>))}
            <td className="w-8">{!readOnly && <button type="button" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} className="text-muted hover:text-danger"><Trash2 size={14} /></button>}</td>
          </tr>))}</tbody></table></div>
      {!readOnly && <button type="button" onClick={() => setRows((rs) => [...rs, Object.fromEntries(cols.map(([k]) => [k, k === 'color' ? '#7aa2f7' : '']))])} className="btn-ghost mt-2 flex items-center gap-1 !py-1 text-[13px]"><Plus size={13} />{tx('Add row')}</button>}
    </div>
  );
}
