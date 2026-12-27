import Link from 'next/link';
import { addDays, todayTR } from '@/lib/tasks';
import { NotInstalled } from '../../../ui';
import { spaceData } from '../data';
import { tx, uiLocale } from '@/lib/tx';

export const dynamic = 'force-dynamic';

/** Calendar (Jira): month view by due date; undated items on the right. */
export default async function SpaceCalendar(props: { params: Promise<{ key: string }>; searchParams: Promise<{ m?: string }> }) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { cat, sp, items } = await spaceData(params.key);
  if (!cat.ok) return <NotInstalled />;
  const t = todayTR();
  const m = /^\d{4}-\d{2}$/.test(searchParams.m ?? '') ? searchParams.m! : t.slice(0, 7);
  const first = `${m}-01`;
  const dow = (new Date(first + 'T00:00:00Z').getUTCDay() + 6) % 7;
  const start = addDays(first, -dow);
  const days = Array.from({ length: 42 }, (_, n) => addDays(start, n));
  const prev = addDays(first, -1).slice(0, 7), next = addDays(addDays(first, 32).slice(0, 8) + '01', 0).slice(0, 7);
  const label = new Date(first + 'T00:00:00').toLocaleDateString(uiLocale(),  { month: 'long', year: 'numeric' });
  const undated = items.filter((i) => !i.due_date && !i.resolved_at);
  const base = `/app/tasks/s/${sp.key}/calendar`;
  return (
    <div className="flex min-w-0 gap-4 px-4 py-4 sm:px-6">
      <div className="min-w-0 flex-1">
        <div className="mb-3 flex items-center gap-2 text-[13px]">
          <Link href={base} className="btn-ghost !py-1">{tx('Today')}</Link>
          <Link href={`${base}?m=${prev}`} className="btn-ghost !px-2 !py-1">‹</Link><span className="w-32 text-center font-semibold capitalize">{label}</span><Link href={`${base}?m=${next}`} className="btn-ghost !px-2 !py-1">›</Link>
        </div>
        <div className="grid grid-cols-7 overflow-hidden rounded-lg border border-border text-[12px]">
          {[tx('Mon'), tx('Tue'), tx('Wed'), tx('Thu'), tx('Fri'), tx('Sat'), tx('Sun')].map((d) => <div key={d} className="border-b border-border bg-surface px-2 py-1.5 text-center font-semibold text-muted">{d}</div>)}
          {days.map((d) => { const list = items.filter((i) => i.due_date === d); const out = d.slice(0, 7) !== m; return (
            <div key={d} className={`min-h-[108px] border-b border-r border-border p-1 ${out ? 'bg-canvas/60 text-muted' : ''}`}>
              <p className={`mb-1 text-right text-[11px] ${d === t ? 'font-bold text-gold' : ''}`}>{Number(d.slice(8))}</p>
              {list.slice(0, 4).map((i) => <Link key={i.id} href={`/app/tasks/i/${i.key}`} className={`mb-0.5 block truncate rounded border px-1 py-0.5 ${i.resolved_at ? 'border-ok/50 text-muted line-through' : d < t ? 'border-danger/60 text-danger' : 'border-border bg-surface-2'}`} title={`${i.key} ${i.title}`}><span className="font-mono text-[10px]">{i.key}</span> {i.title}</Link>)}
              {list.length > 4 && <p className="px-1 text-[11px] text-muted">{tx('+{n} more', { n: list.length - 4 })}</p>}
            </div>); })}
        </div>
      </div>
      <aside className="hidden w-72 shrink-0 lg:block">
        <p className="font-semibold">{tx('Undated items')} <span className="text-muted">{undated.length}</span></p>
        <p className="text-[12px] text-muted">{tx('Open the item to set a due date.')}</p>
        <ul className="mt-2 space-y-1.5">{undated.slice(0, 60).map((i) => <li key={i.id}><Link href={`/app/tasks/i/${i.key}`} className="block rounded-md border border-border bg-surface p-2 text-[13px] hover:border-gold/60">{i.title}<span className="mt-0.5 flex justify-between text-[11px] text-muted"><span className="font-mono">{i.key}</span><span>{cat.S[i.status]?.name}</span></span></Link></li>)}</ul>
      </aside>
    </div>
  );
}
