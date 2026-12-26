'use client';
import { Building, Building2, House } from 'lucide-react';
import { useState } from 'react';
import { L, tx } from '@/lib/tx';

type Mod = { code: string; size: number; name: string; about: string; tone: string; on: boolean };
const SETS = L([
  { size: 1, name: 'Small company', about: 'Projects, requisitions and orders, warehouse, site, costs and tasks' },
  { size: 2, name: 'Growing company', about: 'Also people and payroll, accounting, machines, transport, documents, quality, safety, contracts and tenders' },
  { size: 3, name: 'Everything', about: 'Also design, fabrication, handover, camp, property, land, financing, joint ventures and IT' },
]);
const PARTS = L(['', 'From the first day', 'As the company grows', 'For large and special work']);
const ICON = [House, House, Building, Building2];

/** The ready sets tick the boxes below; nothing changes before "Save". */
export default function Sizes({ list, can }: { list: Mod[]; can: boolean }) {
  const [on, setOn] = useState(() => new Set(list.filter((m) => m.on).map((m) => m.code)));
  const want = (size: number) => list.filter((m) => m.size <= size), now = SETS.find((s) => want(s.size).length === on.size && want(s.size).every((m) => on.has(m.code)))?.size;
  const changed = list.some((m) => m.on !== on.has(m.code));
  const flip = (code: string) => setOn((o) => { const n = new Set(o); if (!n.delete(code)) n.add(code); return n; });
  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-3">
        {SETS.map((s) => { const I = ICON[s.size]; return (
          <button key={s.size} type="button" disabled={!can} aria-pressed={now === s.size} onClick={() => setOn(new Set(want(s.size).map((m) => m.code)))} className={`card relief-sm flex flex-col items-start gap-2 p-5 text-start transition enabled:hover:-translate-y-0.5 ${now === s.size ? 'outline outline-[3px] outline-gold' : ''}`}>
            <span className="flex w-full items-center gap-2"><I size={20} aria-hidden className="text-gold" /><b className="flex-1 text-[16px] font-semibold">{s.name}</b><span className="text-[12px] text-muted">{tx('{n} modules', { n: want(s.size).length })}</span></span>
            <span className="text-[13px] text-muted">{s.about}</span>
          </button>); })}
      </div>
      {[1, 2, 3].map((size) => (
        <section key={size}>
          <h2 className="mb-2 text-[14px] font-semibold">{PARTS[size]}</h2>
          <div className="card grid gap-x-6 p-3 sm:grid-cols-2 xl:grid-cols-3">
            {list.filter((m) => m.size === size).map((m) => (
              <label key={m.code} className="flex items-start gap-2.5 rounded-xl p-2 hover:bg-surface-2">
                <input type="checkbox" name="on" value={m.code} checked={on.has(m.code)} onChange={() => flip(m.code)} disabled={!can} className="mt-1.5 accent-gold" />
                <span className="min-w-0"><span className="flex items-center gap-2 font-medium"><span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: m.tone }} />{m.name}</span><span className="block text-[12px] text-muted">{m.about}</span></span>
              </label>))}
          </div>
        </section>))}
      {can && changed && <div className="card sticky bottom-3 z-10 flex w-fit items-center gap-3 p-2.5 pe-4"><button className="btn-gold">{tx('Save')}</button><span role="status" className="text-[13px] text-muted">{tx('{n} modules will be on', { n: on.size })}</span></div>}
    </div>
  );
}
