import Link from 'next/link';
import { Clock, Repeat, Target, ShieldCheck } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Donut, Empty, FilterChips, Pill, Stat, StatGrid, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDay, fmtNum, pctText } from '@/lib/format';
import { BUCKETS, NCR_TARGET_DAYS, bucketOf, chronicMap, chronicRule, daysOpen, mean, median } from '@/lib/ncr-ageing';
import { NCR_BASE } from '@/lib/ncr';
import { tx } from '@/lib/tx';
import { istDay, todayIst } from '@/lib/day';

/** NCR ageing (M62): days open, target 15 days, 0-7 / 8-30 / 31+ buckets, chronic causes, corrective-action close time. */
export default async function NcrAgeing(props: { searchParams: Promise<{ durum?: string; q?: string; p?: string; c?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const today = todayIst();
  const [{ data: ncr }, { data: causes }, { data: projects }, { data: cars }] = await Promise.all([
    supabase.from('ncr').select('id, number, title, severity, status, created_at, closed_date, due_date, root_cause_code, vendor_id, project_id, projects(job_no), vendors:vendor_id(name)').order('created_at', { ascending: false }).limit(5000),
    supabase.from('qc_root_causes').select('code, name').order('code'),
    supabase.from('projects').select('id, job_no, name').order('job_no'),
    supabase.from('qc_findings').select('id, status, created_at, closed_at, due_date').limit(5000),
  ]);
  const rule = await chronicRule(supabase);
  const cname = (c?: string | null) => (c ? `${c} · ${(causes ?? []).find((x: any) => x.code === c)?.name ?? ''}` : '—');
  const all = ((ncr ?? []) as any[]).filter((n) => n.status !== 'draft' && n.status !== 'void').map((n) => {
    const closed = n.status === 'closed';
    return { ...n, closed, days: daysOpen(n.created_at, closed ? n.closed_date : null, today) ?? 0 };
  });
  const chronic = chronicMap(all.map((n) => ({ id: n.id, created_at: n.created_at, cause: n.root_cause_code, scope: n.vendor_id ?? n.project_id, vendor: n.vendor_id })), rule.window_days, rule.min_count, rule.same_by);
  const open = all.filter((n) => !n.closed);
  const year = new Date(Date.parse(today + 'T00:00:00Z') - 365 * 864e5).toISOString().slice(0, 10);
  const closedYear = all.filter((n) => n.closed && n.closed_date && n.closed_date >= year);
  const closeDays = closedYear.map((n) => n.days);
  const within = closedYear.filter((n) => n.days <= NCR_TARGET_DAYS).length;
  const over = open.filter((n) => n.days > NCR_TARGET_DAYS);
  const buckets = BUCKETS.map((b) => open.filter((n) => bucketOf(n.days) === b).length);
  const carClosed = ((cars ?? []) as any[]).filter((c) => c.closed_at && istDay(c.closed_at) >= year);
  const carDays = carClosed.map((c) => daysOpen(c.created_at, String(c.closed_at), today) ?? 0);
  const carLate = ((cars ?? []) as any[]).filter((c) => c.status !== 'CLOSED' && c.due_date && c.due_date < today).length;

  const cur = searchParams.durum ?? 'open';
  const q = (searchParams.q ?? '').trim().toLowerCase();
  const base = cur === 'open' ? open : cur === 'overdue' ? over : cur === 'chronic' ? all.filter((n) => chronic.has(n.id)) : cur === 'closed' ? all.filter((n) => n.closed) : all;
  const list = base.filter((n) => (!searchParams.p || n.project_id === searchParams.p) && (!searchParams.c || n.root_cause_code === searchParams.c)
    && (!q || `${n.number} ${n.title} ${n.vendors?.name ?? ''} ${n.root_cause_code ?? ''}`.toLowerCase().includes(q))).sort((a, b) => b.days - a.days).slice(0, 300);
  const keep = (o: Record<string, string | undefined>) => { const u = new URLSearchParams(); for (const [k, v] of Object.entries({ ...searchParams, ...o })) if (v) u.set(k, v as string); return `/app/qaqc/ncr-ageing?${u.toString()}`; };
  const chips = [q && { label: `“${q}”`, href: keep({ q: undefined }) }, searchParams.p && { label: `${tx('Project')}: ${(projects ?? []).find((p: any) => p.id === searchParams.p)?.job_no ?? ''}`, href: keep({ p: undefined }) }, searchParams.c && { label: `${tx('Cause')}: ${searchParams.c}`, href: keep({ c: undefined }) }].filter(Boolean) as { label: string; href: string }[];
  return (
    <div>
      <PageHead title={tx('NCR ageing')} kicker={tx('Quality · time to close, target {n} days, chronic causes', { n: NCR_TARGET_DAYS })}>
        <Link href={NCR_BASE} className="btn-ghost">{tx('NCR list')}</Link>
        <Link href="/app/qaqc/chronic-policy" className="btn-ghost">{tx('Chronic rule')}</Link>
        <Link href="/app/kpi/pareto?src=ncr" className="btn-ghost">{tx('Pareto of causes')}</Link>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid cols={5}>
          <Stat label={tx('Open NCRs')} value={open.length} icon={Clock} sub={tx('{n} past the {t}-day target', { n: over.length, t: NCR_TARGET_DAYS })} tone={over.length ? 'warn' : 'ok'} href={keep({ durum: 'overdue' })} />
          <Stat label={tx('Average days to close')} value={mean(closeDays) === null ? '—' : fmtNum(mean(closeDays), 1)} icon={Target} sub={tx('median {m} · last 12 months · n = {n}', { m: median(closeDays) === null ? '—' : fmtNum(median(closeDays), 1), n: closeDays.length })} />
          <Stat label={tx('Closed within target')} value={closedYear.length ? pctText(fmtNum((within / closedYear.length) * 100, 0)) : '—'} icon={ShieldCheck} sub={tx('{a} of {b} closed in 12 months', { a: within, b: closedYear.length })} tone={closedYear.length && within / closedYear.length < 0.7 ? 'warn' : undefined} />
          <Stat label={tx('Chronic NCRs')} value={all.filter((n) => chronic.has(n.id) && !n.closed).length} icon={Repeat} sub={tx('{m}+ of the same within {d} days', { m: rule.min_count, d: rule.window_days })} tone={all.some((n) => chronic.has(n.id) && !n.closed) ? 'danger' : 'ok'} href={keep({ durum: 'chronic' })} />
          <Stat label={tx('Corrective actions (CAR)')} value={carDays.length ? fmtNum(mean(carDays), 1) : '—'} icon={ShieldCheck} sub={tx('avg days to close · {n} overdue', { n: carLate })} tone={carLate ? 'warn' : undefined} />
        </StatGrid>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
          <div className="card p-4"><p className="kicker mb-2">{tx('Open NCRs by age')}</p>
            <Donut unit={tx('open')} parts={[{ label: tx('0-7 days'), v: buckets[0], tone: 'ok' }, { label: tx('8-30 days'), v: buckets[1], tone: 'warn' }, { label: tx('over 30 days'), v: buckets[2], tone: 'danger' }]} /></div>
          <div className="space-y-3">
            <StatusTabs cur={cur} href={(k) => keep({ durum: k })} tabs={[
              { k: 'open', l: tx('Open'), n: open.length, tone: 'gold' }, { k: 'overdue', l: tx('Past target'), n: over.length, tone: over.length ? 'warn' : undefined },
              { k: 'chronic', l: tx('Chronic'), n: all.filter((n) => chronic.has(n.id)).length, tone: 'danger' }, { k: 'closed', l: tx('Closed'), n: all.filter((n) => n.closed).length }, { k: 'all', l: tx('All'), n: all.length }]} />
            <form className="flex flex-wrap items-center gap-2"><input type="hidden" name="durum" value={cur} />
              <input name="q" defaultValue={searchParams.q ?? ''} placeholder={tx('Search NCR, vendor or cause')} className="input max-w-xs" />
              <select name="p" defaultValue={searchParams.p ?? ''} className="input !w-48"><option value="">{tx('All projects')}</option>{(projects ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.job_no}</option>)}</select>
              <select name="c" defaultValue={searchParams.c ?? ''} className="input !w-56"><option value="">{tx('All causes')}</option>{(causes ?? []).map((c: any) => <option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}</select>
              <button className="btn-ghost">{tx('Filter')}</button></form>
            <FilterChips chips={chips} clear={`/app/qaqc/ncr-ageing?durum=${cur}`} />
          </div>
        </div>
        {!list.length ? <Empty title={tx('No NCRs here')} /> : (
          <div className="card overflow-x-auto p-2">
            <table className="tbl min-w-full"><thead><tr><th>NCR</th><th>{tx('Title')}</th><th>{tx('Project')}</th><th>{tx('Vendor')}</th><th>{tx('Cause')}</th><th>{tx('Created')}</th><th className="text-end">{tx('Days')}</th><th>{tx('Flag')}</th></tr></thead>
              <tbody>{list.map((n) => (
                <tr key={n.id}>
                  <td><Link href={`${NCR_BASE}/${n.id}`} className="font-mono text-[12px] text-gold">{n.number}</Link></td>
                  <td className="max-w-[260px] truncate text-[12px]" title={n.title}>{n.title}</td>
                  <td className="text-[12px]">{n.projects?.job_no}</td><td className="text-[12px]">{n.vendors?.name ?? '—'}</td>
                  <td className="text-[12px]">{cname(n.root_cause_code)}</td>
                  <td className="whitespace-nowrap text-[12px]">{fmtDay(n.created_at)}</td>
                  <td className={`text-end font-mono text-[12px] ${!n.closed && n.days > NCR_TARGET_DAYS ? 'text-danger' : ''}`}>{n.days}</td>
                  <td className="space-x-1">{!n.closed && n.days > NCR_TARGET_DAYS && <Pill tone="warn" dot={false}>{tx('past target')}</Pill>}{chronic.has(n.id) && <Pill tone="danger" dot={false}>{tx('chronic · {n}×', { n: chronic.get(n.id)! })}</Pill>}</td>
                </tr>))}</tbody></table>
          </div>)}
      </div>
    </div>
  );
}
