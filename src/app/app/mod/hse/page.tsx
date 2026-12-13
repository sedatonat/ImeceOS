import Link from 'next/link';
import { Activity, ShieldCheck, Timer } from 'lucide-react';
import { Section, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtNum } from '@/lib/format';
import ModHome from '../[app]/page';
import { tx } from '@/lib/tx';

/**
  * HSE summary: shared module home page + accident frequency rates.
  * LTIFR = lost-time accidents × 1,000,000 / man-hours · TRIR = (lost-time + medical treatment) × 200,000 / man-hours.
  * Man-hours come from timesheets (crew count × (normal + overtime hours)); events from the HSE incident register.
 */
export default async function HseHome() {
  const { supabase } = await requireActive();
  const y = new Date().getFullYear();
  const [{ data: ytd }, { data: all }, { data: projects }] = await Promise.all([
    supabase.rpc('hse_rates', { p_from: `${y}-01-01` }),
    supabase.rpc('hse_rates', {}),
    supabase.from('projects').select('id, job_no, name').eq('is_active', true).order('job_no').limit(30),
  ]);
  const per = await Promise.all((projects ?? []).map(async (p) => ({ p, r: ((await supabase.rpc('hse_rates', { p_project: p.id, p_from: `${y}-01-01` })).data ?? [])[0] })));
  const Y = (ytd ?? [])[0] ?? {}, A = (all ?? [])[0] ?? {};
  const f = (v: any) => (v === null || v === undefined ? '—' : fmtNum(v, 2));
  return (
    <>
      <ModHome params={{ app: 'hse' }} />
      <div className="space-y-4 px-4 pb-6 sm:px-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{tx('Accident frequency rates')} · {y}</p>
        <StatGrid cols={4}>
          <Stat label={tx('LTIFR (year)')} value={f(Y.ltifr)} icon={ShieldCheck} tone={Number(Y.lti) ? 'danger' : 'ok'} sub={tx('{n} lost-time accidents · per million man-hours', { n: Y.lti ?? 0 })} href="/app/site/isg?t=lti" />
          <Stat label={tx('TRIR (year)')} value={f(Y.trir)} icon={Activity} tone={Number(Y.recordable) ? 'warn' : 'ok'} sub={tx('{n} recordable incidents · per 200,000 man-hours', { n: Y.recordable ?? 0 })} href="/app/site/isg" />
          <Stat label={tx('Man-hours (year)')} value={fmtNum(Y.man_hours ?? 0, 0)} icon={Timer} sub={tx('from timesheets · lost days {n}', { n: Y.lost_days ?? 0 })} href="/app/site/puantaj" />
          <Stat label={tx('LTIFR (all time)')} value={f(A.ltifr)} icon={ShieldCheck} sub={tx('TRIR {r} · {h} man-hours', { r: f(A.trir), h: fmtNum(A.man_hours ?? 0, 0) })} />
        </StatGrid>
        {per.some((x) => Number(x.r?.man_hours) > 0 || Number(x.r?.recordable) > 0) && (
          <Section title={tx('By project (year)')} pad={false}>
            <table className="tbl min-w-full">
              <thead><tr><th>{tx('Project')}</th><th className="text-end">{tx('Man-hours')}</th><th className="text-end">LTI</th><th className="text-end">{tx('Recordable')}</th><th className="text-end">LTIFR</th><th className="text-end">TRIR</th></tr></thead>
              <tbody>{per.filter((x) => Number(x.r?.man_hours) > 0 || Number(x.r?.recordable) > 0).map(({ p, r }) => (
                <tr key={p.id}><td><Link href={`/app/projects/${p.id}`} className="hover:text-gold">{p.job_no} · {p.name}</Link></td><td className="num">{fmtNum(r?.man_hours ?? 0, 0)}</td><td className="num">{r?.lti ?? 0}</td><td className="num">{r?.recordable ?? 0}</td>
                  <td className={`num ${Number(r?.lti) ? 'text-danger' : ''}`}>{f(r?.ltifr)}</td><td className="num">{f(r?.trir)}</td></tr>))}</tbody>
            </table>
          </Section>)}
        <p className="text-[12px] text-muted">{tx('Projects with missing timesheets show inflated rates. Recordable incident: lost-time accident and medical treatment (first aid and near misses do not count).')}</p>
      </div>
    </>
  );
}
