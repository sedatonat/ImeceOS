import Link from 'next/link';
import { addDays, todayTR } from '@/lib/tasks';
import { NotInstalled, StatusPill } from '../../../ui';
import { spaceData } from '../data';
import { tx, uiLocale } from '@/lib/tx';

export const dynamic = 'force-dynamic';

/** Timeline (Jira): start → due date bars; items under an epic are indented. */
export default async function SpaceTimeline(props: { params: Promise<{ key: string }>; searchParams: Promise<{ z?: string }> }) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { cat, sp, items } = await spaceData(params.key);
  if (!cat.ok) return <NotInstalled />;
  const t = todayTR();
  const z = searchParams.z === 'w' ? 'w' : searchParams.z === 'q' ? 'q' : 'm';
  const span = z === 'w' ? 42 : z === 'q' ? 270 : 120;
  const from = addDays(t, -Math.round(span * 0.25)), to = addDays(from, span);
  const px = z === 'w' ? 26 : z === 'q' ? 3 : 8;
  const x = (d: string) => Math.round((Date.parse(d) - Date.parse(from)) / 864e5) * px;
  const width = span * px;
  const epics = items.filter((i) => (cat.T[i.type_code]?.level ?? 0) >= 1);
  const rows = [...epics.flatMap((e) => [e, ...items.filter((i) => i.parent_id === e.id)]), ...items.filter((i) => (cat.T[i.type_code]?.level ?? 0) === 0 && !epics.some((e) => e.id === i.parent_id))]
    .filter((i) => !i.resolved_at || (i.due_date ?? '') >= from).slice(0, 300);
  const months: string[] = [];
  for (let d = from.slice(0, 8) + '01'; d < to; d = addDays(d.slice(0, 8) + '01', 32).slice(0, 8) + '01') months.push(d);
  const base = `/app/tasks/s/${sp.key}/timeline`;
  return (
    <div className="min-w-0 px-4 py-4 sm:px-6">
      <div className="mb-3 flex gap-1 text-[13px]">{([['w', tx('Weeks')], ['m', tx('Months')], ['q', tx('Quarters')]] as const).map(([k, l]) => <Link key={k} href={`${base}?z=${k}`} className={z === k ? 'btn-gold !py-1' : 'btn-ghost !py-1'}>{l}</Link>)}</div>
      <div className="flex overflow-hidden rounded-lg border border-border">
        <div className="w-[420px] shrink-0 border-r border-border">
          <div className="flex h-9 items-center border-b border-border bg-surface px-3 text-[12px] font-semibold text-muted">{tx('Work entry')}</div>
          {rows.map((i) => <div key={i.id} className={`flex h-9 items-center gap-2 border-b border-border/60 px-3 text-[13px] ${cat.T[i.type_code]?.level === 0 && i.parent_id ? 'pl-7' : ''}`}><Link href={`/app/tasks/i/${i.key}`} className="font-mono text-[11px] text-muted hover:text-gold">{i.key}</Link><span className="min-w-0 flex-1 truncate">{i.title}</span><StatusPill s={cat.S[i.status]} /></div>)}
        </div>
        <div className="min-w-0 flex-1 overflow-x-auto">
          <div style={{ width }} className="relative">
            <div className="flex h-9 border-b border-border bg-surface">{months.map((mo) => <div key={mo} className="absolute top-0 h-9 border-l border-border px-2 py-2 text-[12px] font-semibold text-muted" style={{ left: Math.max(0, x(mo)) }}>{new Date(mo + 'T00:00:00').toLocaleDateString(uiLocale(),  { month: 'long' })}</div>)}</div>
            <div className="absolute bottom-0 top-9 w-px bg-gold" style={{ left: x(t) }} title={tx('Today')} />
            {rows.map((i) => { const s = i.start_date ?? (i.due_date ? addDays(i.due_date, -3) : null); const e = i.due_date ?? (i.start_date ? addDays(i.start_date, 3) : null); return (
              <div key={i.id} className="relative h-9 border-b border-border/60">
                {s && e && <Link href={`/app/tasks/i/${i.key}`} title={`${i.key} · ${s} → ${e}`} className={`absolute top-2 h-5 rounded ${(cat.T[i.type_code]?.level ?? 0) >= 1 ? 'bg-[#bb9af7]/70' : cat.S[i.status]?.category === 'DONE' ? 'bg-ok/60' : 'bg-accent/60'}`} style={{ left: x(s), width: Math.max(px, x(addDays(e, 1)) - x(s)) }} />}
              </div>); })}
          </div>
        </div>
      </div>
      <p className="mt-2 text-[12px] text-muted">{tx('Bar: start → due date. Undated items show without a bar; open the item and set a date.')}</p>
    </div>
  );
}
