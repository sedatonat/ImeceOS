'use client';
import { useMemo, useState } from 'react';
import { Pill, type Tone } from '@/components/ui';
import { tx } from '@/lib/tx';
import { saveNeeds } from '../actions';

type D = { id: string; number: string; title: string; disc: string; drawing: boolean; wps: string; place: string; tone: Tone; on: string };
const MAX = 60;

/** Tick the drawings a work cannot start without: what is ticked stays on top, drawings of the same work item come next. */
export default function Needs({ activity, back, can, had, docs, first }: { activity: string; back: string; can: boolean; had: string[]; docs: D[]; first: string }) {
  const [on, setOn] = useState(() => new Set(had)), [q, setQ] = useState(''), [top] = useState(() => new Set(had));
  const list = useMemo(() => {
    const t = q.trim().toLocaleLowerCase('tr'), near = (d: D) => (top.has(d.id) ? 0 : first && d.wps === first ? 1 : first && d.wps.slice(0, 2) === first.slice(0, 2) ? 2 : 3) + (d.drawing ? 0 : 0.5);
    return docs.filter((d) => on.has(d.id) || !t || `${d.number} ${d.title} ${d.disc}`.toLocaleLowerCase('tr').includes(t)).sort((a, b) => near(a) - near(b) || a.number.localeCompare(b.number));
  }, [docs, q, top, first, on]);
  const shown = list.filter((d, i) => i < MAX || on.has(d.id));
  return (
    <form action={saveNeeds} className="space-y-3" data-nodraft>
      <input type="hidden" name="activity_id" value={activity} /><input type="hidden" name="back" value={back} />
      {had.map((x) => <input key={x} type="hidden" name="had" value={x} />)}
      {[...on].filter((x) => !shown.some((d) => d.id === x)).map((x) => <input key={x} type="hidden" name="doc" value={x} />)}
      <div className="sticky -top-4 z-10 !-mt-4 flex flex-wrap items-center gap-2 bg-surface pb-2 pt-4">
        <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} placeholder={tx('Search number, name or discipline')} aria-label={tx('Search number, name or discipline')} className="input min-w-0 flex-1" />
        {can && <button className="btn-gold">{tx('Save ({n})', { n: on.size })}</button>}
      </div>
      <ul className="divide-y divide-border/60">{shown.map((d) => (
        <li key={d.id}><label className="flex min-h-[44px] cursor-pointer items-center gap-3 py-2 text-[13px]">
          <input type="checkbox" name="doc" value={d.id} disabled={!can} checked={on.has(d.id)} onChange={(e) => setOn((s) => { const n = new Set(s); if (e.target.checked) n.add(d.id); else n.delete(d.id); return n; })} />
          <span className="min-w-0 flex-1"><span className="block">{d.title}</span><span className="block text-[12px] text-muted"><span className="code">{d.number}</span> · {d.disc}{d.on && <> · {d.on}</>}</span></span>
          <Pill tone={d.tone}>{d.place}</Pill>
        </label></li>))}</ul>
      {list.length > shown.length && <p className="text-center text-[12px] text-muted">{tx('{n} more. Type a few letters to find them.', { n: list.length - shown.length })}</p>}
      {!docs.length && <p className="py-6 text-center text-[13px] text-muted">{tx('This project has no document yet.')}</p>}
    </form>
  );
}
