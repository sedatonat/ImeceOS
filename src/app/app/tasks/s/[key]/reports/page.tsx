import Link from 'next/link';
import { addDays, todayTR } from '@/lib/tasks';
import { NotInstalled } from '../../../ui';
import { spaceData } from '../data';
import { tx } from '@/lib/tx';
import { istDay } from '@/lib/day';

export const dynamic = 'force-dynamic';

/** Reports (Jira): distribution by status, work type and assignee; creation trend; resolution time. */
export default async function SpaceReports(props: { params: Promise<{ key: string }> }) {
  const params = await props.params;
  const { cat, sp, items, P } = await spaceData(params.key);
  if (!cat.ok) return <NotInstalled />;
  const t = todayTR();
  const bar = (rows: [string, number][], tone = 'bg-accent/70') => { const mx = Math.max(1, ...rows.map((r) => r[1])); return (
    <ul className="mt-3 space-y-1.5 text-[13px]">{rows.map(([l, n]) => <li key={l} className="grid grid-cols-[150px_1fr_44px] items-center gap-2"><span className="truncate">{l}</span><span className="h-2.5 rounded bg-surface-2"><span className={`block h-2.5 rounded ${tone}`} style={{ width: `${(n / mx) * 100}%` }} /></span><span className="text-right text-muted">{n}</span></li>)}</ul>); };
  const byStatus = cat.statuses.map((s) => [s.name, items.filter((i) => i.status === s.code).length] as [string, number]).filter((x) => x[1]);
  const byType = cat.types.map((ty) => [ty.name, items.filter((i) => i.type_code === ty.code).length] as [string, number]).filter((x) => x[1]);
  const who = Array.from(new Set(items.filter((i) => !i.resolved_at).map((i) => i.assignee_id ?? '')));
  const byWho = who.map((w) => [P[w] ?? tx('Unassigned'), items.filter((i) => !i.resolved_at && (i.assignee_id ?? '') === w).length] as [string, number]).sort((a, b) => b[1] - a[1]).slice(0, 12);
  const days = Array.from({ length: 14 }, (_, n) => addDays(t, n - 13));
  const created = days.map((d) => items.filter((i) => istDay(i.created_at) === d).length);
  const resolved = days.map((d) => items.filter((i) => istDay(i.resolved_at) === d).length);
  const mx = Math.max(1, ...created, ...resolved);
  const cyc = items.filter((i) => i.resolved_at).map((i) => (Date.parse(i.resolved_at!) - Date.parse(i.created_at)) / 864e5);
  const avg = cyc.length ? Math.round((cyc.reduce((a, b) => a + b, 0) / cyc.length) * 10) / 10 : null;
  return (
    <div className="mx-auto grid max-w-6xl gap-4 px-4 py-5 sm:px-6 lg:grid-cols-3">
      <section className="card p-4"><p className="font-semibold">{tx('By status')}</p>{bar(byStatus)}</section>
      <section className="card p-4"><p className="font-semibold">{tx('By work type')}</p>{bar(byType, 'bg-gold/70')}</section>
      <section className="card p-4"><p className="font-semibold">{tx('By assignee (open)')}</p>{bar(byWho, 'bg-ok/70')}</section>
      <section className="card p-4 lg:col-span-2">
        <p className="font-semibold">{tx('Created vs resolved · last 14 days')}</p>
        <div className="mt-4 flex h-40 items-end gap-1.5">{days.map((d, n) => (
          <div key={d} className="flex flex-1 flex-col items-center gap-1" title={tx('{d}: {c} created, {r} resolved', { d, c: created[n], r: resolved[n] })}>
            <div className="flex h-32 w-full items-end gap-0.5"><span className="flex-1 rounded-t bg-accent/70" style={{ height: `${(created[n] / mx) * 100}%` }} /><span className="flex-1 rounded-t bg-ok/70" style={{ height: `${(resolved[n] / mx) * 100}%` }} /></div>
            <span className="text-[10px] text-muted">{d.slice(8)}</span></div>))}</div>
        <p className="mt-2 flex gap-4 text-[12px] text-muted"><span><span className="mr-1 inline-block h-2 w-2 bg-accent/70" />{tx('Created (series)')}</span><span><span className="mr-1 inline-block h-2 w-2 bg-ok/70" />{tx('Solved')}</span></p>
      </section>
      <section className="card p-4"><p className="font-semibold">{tx('Average resolution time')}</p><p className="mt-3 text-3xl font-semibold">{avg ?? '—'} <span className="text-[14px] font-normal text-muted">{tx('days')}</span></p><p className="mt-1 text-[12px] text-muted">{tx('Based on {n} resolved items (created → resolved).', { n: cyc.length })}</p>
        <Link href={`/app/tasks/search?q=${encodeURIComponent(`space = ${sp.key} AND statusCategory != Done AND due < now() ORDER BY due`)}`} className="mt-4 block text-[13px] text-gold">{tx('Overdue items →')}</Link></section>
    </div>
  );
}
