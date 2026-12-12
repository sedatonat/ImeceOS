import Link from 'next/link';
import { Activity, ShieldCheck, Timer } from 'lucide-react';
import { Section, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtNum } from '@/lib/format';
import ModHome from '../[app]/page';

/**
 * HSE özeti: ortak modül ana sayfası + kaza sıklık oranları.
 * LTIFR = kayıp günlü kaza × 1.000.000 / adam-saat · TRIR = (kayıp günlü + tıbbi müdahale) × 200.000 / adam-saat.
 * Adam-saat puantajdan (ekip sayısı × (normal + fazla mesai saati)); olaylar İSG olay defterinden.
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
        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Kaza sıklık oranları · {y}</p>
        <StatGrid cols={4}>
          <Stat label="LTIFR (yıl)" value={f(Y.ltifr)} icon={ShieldCheck} tone={Number(Y.lti) ? 'danger' : 'ok'} sub={`${Y.lti ?? 0} kayıp günlü kaza · milyon adam-saatte`} href="/app/saha/isg?t=lti" />
          <Stat label="TRIR (yıl)" value={f(Y.trir)} icon={Activity} tone={Number(Y.recordable) ? 'warn' : 'ok'} sub={`${Y.recordable ?? 0} kayda değer olay · 200.000 adam-saatte`} href="/app/saha/isg" />
          <Stat label="Adam-saat (yıl)" value={fmtNum(Y.man_hours ?? 0, 0)} icon={Timer} sub={`puantajdan · kayıp gün ${Y.lost_days ?? 0}`} href="/app/saha/puantaj" />
          <Stat label="LTIFR (tüm zamanlar)" value={f(A.ltifr)} icon={ShieldCheck} sub={`TRIR ${f(A.trir)} · ${fmtNum(A.man_hours ?? 0, 0)} adam-saat`} />
        </StatGrid>
        {per.some((x) => Number(x.r?.man_hours) > 0 || Number(x.r?.recordable) > 0) && (
          <Section title="Projelere göre (yıl)" pad={false}>
            <table className="tbl min-w-full">
              <thead><tr><th>Proje</th><th className="text-end">Adam-saat</th><th className="text-end">LTI</th><th className="text-end">Kayda değer</th><th className="text-end">LTIFR</th><th className="text-end">TRIR</th></tr></thead>
              <tbody>{per.filter((x) => Number(x.r?.man_hours) > 0 || Number(x.r?.recordable) > 0).map(({ p, r }) => (
                <tr key={p.id}><td><Link href={`/app/projeler/${p.id}`} className="hover:text-gold">{p.job_no} · {p.name}</Link></td><td className="num">{fmtNum(r?.man_hours ?? 0, 0)}</td><td className="num">{r?.lti ?? 0}</td><td className="num">{r?.recordable ?? 0}</td>
                  <td className={`num ${Number(r?.lti) ? 'text-danger' : ''}`}>{f(r?.ltifr)}</td><td className="num">{f(r?.trir)}</td></tr>))}</tbody>
            </table>
          </Section>)}
        <p className="text-[12px] text-muted">Puantajı eksik projede oran olduğundan yüksek çıkar. Kayda değer olay: kayıp günlü kaza ve tıbbi müdahale (ilk yardım ve ramak kala sayılmaz).</p>
      </div>
    </>
  );
}
