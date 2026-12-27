import { canWrite } from '@/lib/rights';
import { tx } from '@/lib/tx';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { Pill, May } from '@/components/ui';
import { DISC, ITP_STATUS, POINT, QC, discLabel, pct } from '@/lib/qaqc';
import { Chips, Empty, F, Head, NotInstalled, VendorSelect, lookups } from '../ui';
import { createItp } from '../actions';

export const dynamic = 'force-dynamic';

/** ITP register and template library (Aconex Test Plans: template → project plan → activity × location). */
export default async function Itps(props: { searchParams: Promise<{ tab?: string; ok?: string; err?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['qc_itps:create']);
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const tab = sp.tab === 'tpl' ? 'tpl' : 'project';
  const [it, ac, st, dept] = await Promise.all([
    supabase.from('qc_itps').select('*').order('number'),
    supabase.from('qc_itp_activities').select('id, itp_id, p_qc, p_consultant, p_client, p_third'),
    supabase.from('qc_activity_status').select('activity_id, result'),
    supabase.rpc('qc_is_dept'),
  ]);
  const itps = (it.data ?? []).filter((x: any) => (tab === 'tpl' ? x.is_template : !x.is_template));
  const tpls = (it.data ?? []).filter((x: any) => x.is_template);
  const acts = ac.data ?? [], stat = st.data ?? [];
  const holds = (id: string) => acts.filter((a: any) => a.itp_id === id && ['p_qc', 'p_consultant', 'p_client', 'p_third'].some((k) => a[k] === 'H')).length;
  return (
    <div className="min-w-0">
      <Head kicker={tx('inspection and test plans')} title={tx('ITP')}
        sub={tx('An ITP (Inspection & Test Plan) defines at which stage, against which criteria and by whom a work type is checked. Intervention code per party in each activity: H hold (no progress without approval), W witness, R record review, S surveillance, P performs. The project ITP is copied from a template and sent to the consultant in DCC; inspection requests cannot be opened before approval.')}>
        <Link href={`${QC}/checklists`} className="btn-ghost">{tx('Checklists')}</Link>
      </Head>
      <div className="space-y-4 p-4 sm:p-6">
        <Chips items={[['project', tx('Project ITPs'), (it.data ?? []).filter((x: any) => !x.is_template).length], ['tpl', tx('Template library'), tpls.length]]} cur={tab} href={(k) => `${QC}/itp${k === 'tpl' ? '?tab=tpl' : ''}`} />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-2">
            {itps.length ? itps.map((x: any) => {
              const a = acts.filter((y: any) => y.itp_id === x.id), done = stat.filter((s: any) => a.some((y: any) => y.id === s.activity_id) && ['A', 'B'].includes(s.result)).length;
              return (
                <Link key={x.id} href={`${QC}/itp/${x.id}`} className="card flex flex-wrap items-center gap-3 p-4 transition hover:border-layer/60">
                  <div className="min-w-0 flex-1 basis-60">
                    <p className="flex flex-wrap items-center gap-2"><span className="code">{x.number}</span><span className="text-muted text-[12px]">{tx('rev')}{' '}{x.rev}</span><Pill tone={ITP_STATUS[x.status]?.tone}>{ITP_STATUS[x.status]?.l}</Pill></p>
                    <p className="mt-1 truncate text-[15px] font-medium">{x.title}</p>
                    <p className="text-[12px] text-muted">{discLabel(x.discipline)}{x.work_type ? ` · ${x.work_type}` : ''}{x.project_id ? ` · ${L.pj[x.project_id]?.job_no}` : ''}{x.vendor_id ? ` · ${L.vn[x.vendor_id]}` : ''}{x.wps_code ? ` · WPS ${x.wps_code}` : ''}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted">
                    <span><b className="text-ink">{a.length}</b>{' '}{tx('activities')}</span>
                    <span className="flex items-center gap-1"><span className={`inline-flex h-5 w-5 items-center justify-center rounded border text-[10px] font-bold ${POINT.H.c}`}>H</span>{holds(x.id)}</span>
                    {!x.is_template && <span><b className="text-ink">{done}</b>{' '}{tx('activity×location passed')}</span>}
                  </div>
                </Link>);
            }) : <Empty t={tab === 'tpl' ? tx('No templates') : tx('No project ITP')} text={tx('Create an ITP from a template or blank with the form on the right.')} />}
          </div>
          <aside className="space-y-4">
            <May write={may('qc_itps:create')} hide><form action={createItp} className="card space-y-3 p-4">
              <p className="font-semibold">{tab === 'tpl' ? tx('New template') : tx('New project ITP')}</p>
              {tab === 'tpl' && <input type="hidden" name="is_template" value="1" />}
              <F l={tx('Copy from template')}><select name="template_id" className="input"><option value="">{tx('— start blank —')}</option>{tpls.map((t: any) => <option key={t.id} value={t.id}>{t.number} · {t.title}</option>)}</select></F>
              <F l={tx('Title')}><input name="title" className="input" placeholder={tx('Template name if empty')} /></F>
              {tab !== 'tpl' && <>
                <F l={tx('Project')}><select name="project_id" className="input">{L.projects.map((p: any) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></F>
                <F l={tx('Subcontractor')}><VendorSelect vendors={L.vendors} types={['subcontractor', 'supplier']} /></F>
                <F l={tx('WPS (work package)')}><input name="wps_code" className="input" placeholder="03.01" /></F>
              </>}
              <div className="grid grid-cols-2 gap-2">
                <F l={tx('Discipline')}><select name="discipline" className="input"><option value="">—</option>{DISC.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></F>
                <F l={tx('Type of work')}><input name="work_type" className="input" /></F>
              </div>
              <button className="btn-gold w-full">{tx('Create')}</button>
              {tab === 'tpl' && !dept.data && <p className="text-[11px] text-muted">{tx('Only the Quality team adds templates.')}</p>}
            </form></May>
            <div className="card p-4 text-[12px]">
              <p className="mb-2 font-semibold">{tx('Intervention codes')}</p>
              <ul className="space-y-1.5">{Object.entries(POINT).filter(([k]) => k !== '-').map(([k, p]) => <li key={k} className="flex items-center gap-2"><span className={`inline-flex h-6 w-6 items-center justify-center rounded-md border text-[11px] font-bold ${p.c}`}>{p.l}</span><span className="text-muted">{p.desc}</span></li>)}</ul>
              <p className="mt-3 text-muted">{tx('Approved ITP rate: %')}{pct((it.data ?? []).filter((x: any) => !x.is_template && x.status.startsWith('APPROVED')).length, (it.data ?? []).filter((x: any) => !x.is_template).length) ?? '—'}</p>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
