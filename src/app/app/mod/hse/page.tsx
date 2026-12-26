import { canWrite } from '@/lib/rights';
import Link from 'next/link';
import { Activity, AlertTriangle, Footprints, KeyRound, ShieldCheck, Timer } from 'lucide-react';
import { Empty, Section, Stat, StatGrid, May } from '@/components/ui';
import { fetchAll } from '@/lib/fetch-all';
import { fmtDay, fmtNum } from '@/lib/format';
import { byMonth, daysSinceLti, expiredPermits, riskLevel, riskMap, rootCauses, type HseEvent, type Permit } from '@/lib/hse-centre';
import { loadEff } from '@/lib/perms';
import { regByKey } from '@/lib/registers';
import { requireActive } from '@/lib/session';
import { todayIst } from '@/lib/day';
import { tx, uiLocale } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { ExpiredPermits } from './ExpiredPermits';

const CELL = { danger: 'bg-danger/30', warn: 'bg-warn/30', gold: 'bg-warn/15', ok: 'bg-ok/20' };

/**
  * HSE centre: expired permits to close first, then what the incident register teaches, then accident frequency rates.
  * LTIFR = lost-time accidents × 1,000,000 / man-hours · TRIR = (lost-time + medical treatment) × 200,000 / man-hours.
  * Man-hours come from timesheets (crew count × (normal + overtime hours)); events from the HSE incident register.
 */
export default async function HseHome() {
  const { supabase, user, profile } = await requireActive();
  const may = await canWrite(supabase, ['work_permits:create', 'hse_events:create']);
  const today = todayIst(), now = new Date().toISOString(), y = Number(today.slice(0, 4));
  const [eff, { data: ytd }, { data: all }, projects, events, lti, permits, walks, risks] = await Promise.all([
    loadEff(supabase, user.id, profile.role),
    supabase.rpc('hse_rates', { p_from: `${y}-01-01` }),
    supabase.rpc('hse_rates', {}),
    supabase.from('projects').select('id, job_no, name').eq('is_active', true).order('job_no').limit(30),
    fetchAll<HseEvent & { lost_days: number | null }>(() => supabase.from('hse_events').select('id, project_id, event_type, event_date, root_cause, lost_days').gte('event_date', `${y}-01-01`).lte('event_date', today)),
    supabase.from('hse_events').select('project_id, event_date').eq('event_type', 'lti').lte('event_date', today).order('event_date', { ascending: false }).limit(1000),
    supabase.from('work_permits').select('id, number, permit_type, location, project_id, valid_to').eq('status', 'open').limit(1000),
    supabase.from('walkdowns').select('due_date').not('status', 'in', '(closed,void)').limit(1000),
    fetchAll<{ likelihood: number | null; severity: number | null }>(() => supabase.from('hse_risk_items').select('id, likelihood, severity, hse_risk_assessments!inner(status)').eq('hse_risk_assessments.status', 'approved')),
  ]);
  for (const r of [projects, events, lti, permits, walks, risks]) if (r.error) throw new Error(r.error.message);
  const per = await Promise.all((projects.data ?? []).map(async (p) => ({ p, r: ((await supabase.rpc('hse_rates', { p_project: p.id, p_from: `${y}-01-01` })).data ?? [])[0] })));
  const Y = (ytd ?? [])[0] ?? {}, A = (all ?? [])[0] ?? {};
  const f = (v: any) => (v === null || v === undefined ? '—' : fmtNum(v, 2));

  const nameOf = new Map((projects.data ?? []).map((p) => [p.id, p.name])), type = new Map(regByKey('izin')?.fields.find((x) => x.key === 'permit_type')?.options ?? []);
  const open = (permits.data ?? []) as Permit[], expired = expiredPermits(open, now);
  const since = daysSinceLti(projects.data ?? [], lti.data ?? [], today), lastLti = lti.data?.[0], longest = Math.max(1, ...since.map((s) => s.days ?? 0));
  const safe = lastLti ? Math.round((Date.parse(today) - Date.parse(lastLti.event_date)) / 864e5) : null;
  const months = byMonth(events.data, today), peak = Math.max(1, ...months.flatMap((m) => [m.near, m.injury]));
  const causes = rootCauses(events.data), map = riskMap(risks.data), near = months.reduce((a, m) => a + m.near, 0), ltiYear = events.data.filter((e) => e.event_type === 'lti').length;
  const late = (walks.data ?? []).filter((w) => w.due_date && w.due_date < today).length, month = (m: number) => new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(uiLocale(), { month: 'short', timeZone: 'UTC' });
  return (
    <div>
      <PageTitle title={tx('HSE centre')} sub={tx('All sites, {y}', { y })}>
        <May write={may('work_permits:create')} hide><Link href="/app/site/permits?yeni=1" className="btn-ghost">{tx('Open work permit')}</Link></May>
        <May write={may('hse_events:create')} hide><Link href="/app/site/isg?yeni=1" className="btn-gold">{tx('Report incident')}</Link></May>
      </PageTitle>
      <div className="space-y-5 p-4 sm:p-6">
        <StatGrid cols={4}>
          <Stat label={tx('Accident-free days')} value={safe ?? '—'} icon={ShieldCheck} tone={safe !== null && safe < 60 ? 'warn' : 'ok'} sub={lastLti ? [tx('last lost time incident {d}', { d: fmtDay(lastLti.event_date) }), nameOf.get(lastLti.project_id ?? '')].filter(Boolean).join(', ') : tx('no lost time incident on record')} href="/app/site/isg?t=lti" />
          <Stat label={tx('Expired permits still open')} value={expired.length} icon={KeyRound} tone={expired.length ? 'danger' : 'ok'} sub={tx('of {n} open permits', { n: open.length })} href="/app/site/permits?s=open" />
          <Stat label={tx('Open walkdown findings')} value={(walks.data ?? []).length} icon={Footprints} tone={late ? 'warn' : undefined} sub={tx('{n} past due', { n: late })} href="/app/site/yuruyus" />
          <Stat label={tx('Near misses reported')} value={near} icon={AlertTriangle} sub={tx('this year, against {n} lost time incidents', { n: ltiYear })} href="/app/site/isg?t=near_miss" />
        </StatGrid>
        <div className="grid items-start gap-5 xl:grid-cols-2">
          <div className="min-w-0 space-y-5">
            <Section title={tx('Permits to close now')} sub={tx('The time is over but the permit is still open.')} pad={false}>
              {expired.length ? <ExpiredPermits canClose={eff.mod('saha/izin').edit} rows={expired.map((p) => ({ id: p.id, number: p.number, title: [type.get(p.permit_type) ?? p.permit_type, p.location].filter(Boolean).join(', '), site: nameOf.get(p.project_id ?? '') ?? '', ended: fmtDay(p.valid_to) }))} /> : <Empty compact title={tx('No expired permit is open')} />}
            </Section>
            <Section title={tx('Near misses and injuries by month')} sub={tx('Injury: first aid, medical treatment or lost time.')}>
              <ul className="flex h-44 items-end gap-1 sm:gap-2">{months.map((m) => (
                <li key={m.month} className="flex h-full min-w-0 flex-1 flex-col justify-end text-center" title={tx('{m}: {a} near misses, {b} injuries', { m: month(m.month), a: m.near, b: m.injury })}>
                  <span className="flex min-h-0 flex-1 items-end justify-center gap-0.5" aria-hidden><i className="w-[42%] rounded-t-sm bg-muted" style={{ height: `${(m.near / peak) * 100}%` }} /><i className="w-[42%] rounded-t-sm bg-gold" style={{ height: `${(m.injury / peak) * 100}%` }} /></span>
                  <span className="mt-1 text-[11px] text-muted">{month(m.month)}</span><span className="sr-only">{tx('{m}: {a} near misses, {b} injuries', { m: month(m.month), a: m.near, b: m.injury })}</span>
                </li>))}</ul>
              <p className="mt-3 flex gap-5 text-[12px] text-muted"><span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-muted" />{tx('Near misses')}</span><span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-gold" />{tx('Injuries')}</span></p>
            </Section>
            <Section title={tx('Root causes')} sub={causes.missing ? tx('records of this year, {n} without a cause', { n: causes.missing }) : tx('records of this year')}>
              {causes.rows.length ? <Bars rows={causes.rows.map((c) => ({ key: c.cause, label: c.cause, n: c.n, of: causes.rows[0].n }))} /> : <Empty compact title={tx('No records yet')} />}
            </Section>
          </div>
          <div className="min-w-0 space-y-5">
            <Section title={tx('Days since the last lost time incident')} sub={tx('Shortest first.')}>
              <Bars rows={since.map((s) => ({ key: s.id, label: s.name, n: s.days, of: longest, tone: s.days === null ? undefined : s.days < 60 ? 'bg-danger' : s.days < 120 ? 'bg-warn' : 'bg-ok', title: s.last ? fmtDay(s.last) : undefined, href: `/app/projects/${s.id}` }))} />
            </Section>
            <Section title={tx('Risk map')} sub={tx('{n} risks in approved assessments', { n: risks.data.length })} action={<Link href="/app/site/permits/risk" className="text-[12px] text-gold">{tx('Risk assessments (JSA)')}</Link>}>
              <table className="w-full table-fixed border-separate border-spacing-1 text-center text-[13px]">
                <tbody>{[5, 4, 3, 2, 1].map((l) => (
                  <tr key={l}><th scope="row" className="w-[76px] text-start text-[12px] font-normal text-muted">{l === 5 ? `${tx('Likelihood')} 5` : l}</th>
                    {[1, 2, 3, 4, 5].map((v) => { const n = map.get(`${l},${v}`); return <td key={v} className={`h-10 rounded-md font-semibold tabular-nums ${CELL[riskLevel(l * v)]} ${n ? 'outline outline-1 outline-ink/60' : ''}`}>{n ?? ''}</td>; })}</tr>))}
                  <tr><td />{[1, 2, 3, 4, 5].map((v) => <th key={v} scope="col" className="text-[12px] font-normal text-muted">{v === 5 ? `${tx('Severity of harm')} 5` : v}</th>)}</tr></tbody>
              </table>
            </Section>
          </div>
        </div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{tx('Accident frequency rates')} · {y}</p>
        <StatGrid cols={4}>
          <Stat label={tx('LTIFR (year)')} value={f(Y.ltifr)} icon={ShieldCheck} tone={Number(Y.lti) ? 'danger' : 'ok'} sub={tx('{n} lost-time accidents · per million man-hours', { n: Y.lti ?? 0 })} href="/app/site/isg?t=lti" />
          <Stat label={tx('TRIR (year)')} value={f(Y.trir)} icon={Activity} tone={Number(Y.recordable) ? 'warn' : 'ok'} sub={tx('{n} recordable incidents · per 200,000 man-hours', { n: Y.recordable ?? 0 })} href="/app/site/isg" />
          <Stat label={tx('Man-hours (year)')} value={fmtNum(Y.man_hours ?? 0, 0)} icon={Timer} sub={tx('from timesheets · lost days {n}', { n: Y.lost_days ?? 0 })} href="/app/site/puantaj" />
          <Stat label={tx('LTIFR (all time)')} value={f(A.ltifr)} icon={ShieldCheck} sub={tx('TRIR {r} · {h} man-hours', { r: f(A.trir), h: fmtNum(A.man_hours ?? 0, 0) })} />
        </StatGrid>
        {per.some((x) => Number(x.r?.man_hours) > 0 || Number(x.r?.recordable) > 0) && (
          <Section title={tx('By project (year)')} pad={false}>
            <div className="overflow-x-auto"><table className="tbl min-w-full">
              <thead><tr><th>{tx('Project')}</th><th className="!text-end">{tx('Man-hours')}</th><th className="!text-end">LTI</th><th className="!text-end">{tx('Recordable')}</th><th className="!text-end">LTIFR</th><th className="!text-end">TRIR</th></tr></thead>
              <tbody>{per.filter((x) => Number(x.r?.man_hours) > 0 || Number(x.r?.recordable) > 0).map(({ p, r }) => (
                <tr key={p.id}><td><Link href={`/app/projects/${p.id}`} className="hover:text-gold">{p.job_no} · {p.name}</Link></td><td className="num">{fmtNum(r?.man_hours ?? 0, 0)}</td><td className="num">{r?.lti ?? 0}</td><td className="num">{r?.recordable ?? 0}</td>
                  <td className={`num ${Number(r?.lti) ? 'text-danger' : ''}`}>{f(r?.ltifr)}</td><td className="num">{f(r?.trir)}</td></tr>))}</tbody>
            </table></div>
          </Section>)}
        <p className="text-[12px] text-muted">{tx('Projects with missing timesheets show inflated rates. Recordable incident: lost-time accident and medical treatment (first aid and near misses do not count).')}</p>
      </div>
    </div>
  );
}

function Bars({ rows }: { rows: { key: string; label: string; n: number | null; of: number; tone?: string; title?: string; href?: string }[] }) {
  return (
    <ul className="space-y-2.5 text-[13px]">{rows.map((r) => (
      <li key={r.key} title={r.title} className="grid grid-cols-[minmax(0,150px)_minmax(0,1fr)_44px] items-center gap-3 sm:grid-cols-[minmax(0,200px)_minmax(0,1fr)_52px]">
        {r.href ? <Link href={r.href} className="truncate hover:text-gold">{r.label}</Link> : <span className="truncate">{r.label}</span>}
        <span className="track h-2.5 overflow-hidden rounded-full">{r.n !== null && <span className={`block h-full ${r.tone ?? 'bg-gold'}`} style={{ width: `${(r.n / r.of) * 100}%` }} />}</span>
        <b className="text-end font-semibold tabular-nums">{r.n === null ? <span className="font-normal text-muted">{tx('None')}</span> : fmtNum(r.n, 0)}</b>
      </li>))}</ul>
  );
}
