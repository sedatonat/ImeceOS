import Link from 'next/link';
import { addDays, todayTR, PRIORITY, TYPE_COLOR } from '@/lib/tasks';
import { fmtDateTime, pctText } from '@/lib/format';
import { Avatar, NotInstalled } from '../../../ui';
import { spaceData } from '../data';
import { tx } from '@/lib/tx';
import { istDay } from '@/lib/day';

export const dynamic = 'force-dynamic';

/** Space summary (Jira): last 7 days, status distribution, priority, work types, recent activity. */
export default async function SpaceSummary(props: { params: Promise<{ key: string }> }) {
  const params = await props.params;
  const { supabase, cat, sp, items, P } = await spaceData(params.key);
  if (!cat.ok) return <NotInstalled />;
  const t = todayTR(), wk = addDays(t, -7);
  const ids = items.map((i) => i.id);
  const { data: hist } = ids.length ? await supabase.from('tm_history').select('item_id, actor_id, field, old_value, new_value, at').in('item_id', ids.slice(0, 1000)).order('at', { ascending: false }).limit(15) : { data: [] as any[] };
  const K = Object.fromEntries(items.map((i) => [i.id, i]));
  const done7 = items.filter((i) => i.resolved_at && istDay(i.resolved_at) >= wk).length;
  const upd7 = items.filter((i) => istDay(i.updated_at) >= wk).length;
  const new7 = items.filter((i) => istDay(i.created_at) >= wk).length;
  const soon = items.filter((i) => !i.resolved_at && i.due_date && i.due_date >= t && i.due_date <= addDays(t, 7)).length;
  const byStatus = cat.statuses.map((s) => ({ s, n: items.filter((i) => i.status === s.code).length })).filter((x) => x.n);
  const total = items.length || 1;
  const tone = (c: string) => (c === 'DONE' ? 'bg-ok' : c === 'IN_PROGRESS' ? 'bg-accent' : 'bg-muted');
  const q = (s: string) => `/app/tasks/search?q=${encodeURIComponent(`space = ${sp.key} AND ${s}`)}`;

  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 py-5 sm:px-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[[tx('{n} completed', { n: done7 }), tx('in the last 7 days'),  q('statusCategory = Done AND updated >= -7d')], [tx('{n} updated', { n: upd7 }), tx('in the last 7 days'),  q('updated >= -7d')], [tx('{n} created', { n: new7 }), tx('in the last 7 days'),  q('created >= -7d')], [tx('{n} due soon', { n: soon }), tx('in the next 7 days'),  q('statusCategory != Done AND due <= +7d AND due >= now()')]].map(([a, b, h]) => (
          <Link key={a} href={h} className="card block p-4 hover:border-gold/60"><p className="font-semibold">{a}</p><p className="text-[12px] text-muted">{b}</p></Link>))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-4">
          <p className="font-semibold">{tx('Status distribution')}</p><p className="text-[12px] text-muted">{tx('Current view of items by status.')} <Link href={`/app/tasks/s/${sp.key}/list`} className="text-gold">{tx('All items')}</Link></p>
          <div className="mt-3 flex h-3 overflow-hidden rounded">{byStatus.map((x) => <span key={x.s.code} className={tone(x.s.category)} style={{ width: `${(x.n / total) * 100}%`, opacity: 0.55 + 0.45 * (x.n / total) }} title={`${x.s.name}: ${x.n}`} />)}</div>
          <ul className="mt-3 space-y-1 text-[13px]">{byStatus.map((x) => <li key={x.s.code} className="flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-sm ${tone(x.s.category)}`} />{x.s.name}<span className="ml-auto text-muted">{x.n}</span></li>)}</ul>
          <p className="mt-2 text-[12px] text-muted">{tx('{n} items in total', { n: items.length })}</p>
        </section>
        <section className="card p-4">
          <p className="font-semibold">{tx('Recent activity')}</p><p className="text-[12px] text-muted">{tx('Who changed what on the items in this space.')}</p>
          <ul className="mt-3 space-y-2 text-[13px]">{(hist ?? []).map((h: any, n: number) => { const i = K[h.item_id]; return (
            <li key={n} className="flex items-start gap-2"><Avatar name={P[h.actor_id ?? ''] ?? null} size={20} />
              <span className="min-w-0 flex-1"><b className="font-medium">{P[h.actor_id ?? ''] ?? tx('System')}</b> {h.field === 'status' ? <>{tx('set the status to {s}').split('{s}')[0]}<b className="font-medium">{cat.S[h.new_value]?.name ?? h.new_value}</b>{tx('set the status to {s}').split('{s}')[1]}</> : h.field === 'created' ? tx('created it') : <>{tx('changed the {f} field', { f: h.field })}</>} · {i && <Link href={`/app/tasks/i/${i.key}`} className="text-gold">{i.key}</Link>} {i?.title}<span className="block text-[11px] text-muted">{fmtDateTime(h.at)}</span></span></li>); })}
            {!(hist ?? []).length && <li className="text-muted">{tx('No activity yet.')}</li>}</ul>
        </section>
        <section className="card p-4">
          <p className="font-semibold">{tx('Priority distribution')}</p>
          <div className="mt-3 flex h-36 items-end gap-4">{PRIORITY.map(([k, l]) => { const n = items.filter((i) => i.priority === k).length; const mx = Math.max(1, ...PRIORITY.map(([kk]) => items.filter((i) => i.priority === kk).length)); return (
            <div key={k} className="flex flex-1 flex-col items-center gap-1"><span className="text-[11px] text-muted">{n}</span><span className="w-full rounded-t bg-accent/70" style={{ height: `${(n / mx) * 100}px` }} /><span className="text-[12px]">{l}</span></div>); })}</div>
        </section>
        <section className="card p-4">
          <p className="font-semibold">{tx('Work types')}</p>
          <ul className="mt-3 space-y-2 text-[13px]">{cat.types.map((ty) => ({ ty, n: items.filter((i) => i.type_code === ty.code).length })).filter((x) => x.n).map((x) => (
            <li key={x.ty.code} className="grid grid-cols-[140px_1fr_40px] items-center gap-2"><span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm" style={{ background: TYPE_COLOR[x.ty.code] ?? '#888' }} />{x.ty.name}</span>
              <span className="h-2 rounded bg-surface-2"><span className="block h-2 rounded bg-gold/70" style={{ width: `${(x.n / total) * 100}%` }} /></span><span className="text-right text-muted">{pctText(Math.round((x.n / total) * 100))}</span></li>))}</ul>
        </section>
      </div>
    </div>
  );
}
