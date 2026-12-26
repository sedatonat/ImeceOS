import { May } from '@/components/ui';
import { canWrite } from '@/lib/rights';
import { tx } from '@/lib/tx';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtDateS } from '@/lib/format';
import { addProject, setProjectGroup } from '../masterdata-actions';
import { fetchAll } from '@/lib/fetch-all';

export default async function Projects() {
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['projects:create', 'projects']);
  const [{ data }, { data: mrs }, { data: shs }] = await Promise.all([
    supabase.from('projects').select('*').order('job_no'),
    fetchAll(() => supabase.from('mr').select('project_id, status')),
    fetchAll(() => supabase.from('shipments').select('project_id, status')),
  ]);
  // Procurement progress per project (project boards commonly show a progress bar next to each project).
  const openMr = (id: string) => (mrs ?? []).filter((m: any) => m.project_id === id && (m.status === 'draft' || m.status === 'waiting')).length;
  const ship = (id: string) => { const l = (shs ?? []).filter((x: any) => x.project_id === id); return { n: l.length, at: l.filter((x: any) => x.status === 'at_site').length }; };
  return (
    <div>
      <PageHead title={tx('Projects')} kicker={tx('Master data')}><Link href="/app/projects/closing" className="btn-ghost">{tx('Closing a project')}</Link></PageHead>
      <May write={may('projects:create')} hide><form action={addProject} className="flex flex-wrap items-end gap-3 px-6 pt-4">
        <div><label className="label">{tx('Job no.')}</label><input name="job_no" required className="input w-32" /></div>
        <div><label className="label">{tx('Project name')}</label><input name="name" required className="input w-72" /></div>
        <div><label className="label">{tx('Country')}</label><input name="country" className="input w-24" placeholder="TR" /></div>
        <div><label className="label">{tx('Group')}</label><input name="group_name" className="input w-40" list="proje-gruplari" /></div>
        <datalist id="proje-gruplari">{[...new Set((data ?? []).map((p) => p.group_name).filter(Boolean))].map((g) => <option key={g} value={g} />)}</datalist>
        <button className="btn-ghost">{tx('+ Add project')}</button>
      </form></May>
      <div className="p-4 sm:p-6"><div className="card overflow-x-auto"><table className="tbl">
        <thead><tr><th>{tx('Job no.')}</th><th>{tx('Name')}</th><th className="hidden sm:table-cell">{tx('Country')}</th><th className="hidden lg:table-cell">{tx('Group')}</th><th>{tx('Status')}</th><th className="hidden text-end sm:table-cell">{tx('Open requisitions')}</th><th className="hidden min-w-[180px] md:table-cell">{tx('Shipments at site')}</th><th className="hidden lg:table-cell">{tx('Opened')}</th><th /></tr></thead>
        <tbody>{(data ?? []).map((p) => (
          <tr key={p.id}><td className="font-mono"><Link href={`/app/projects/${p.id}`} className="hover:text-gold">{p.job_no}</Link></td><td><Link href={`/app/projects/${p.id}`} className="hover:text-gold">{p.name}</Link></td><td className="hidden sm:table-cell">{p.country ?? '—'}</td><td className="hidden lg:table-cell"><May write={may('projects')}><form action={setProjectGroup} className="flex gap-1"><input type="hidden" name="id" value={p.id} /><input name="group_name" aria-label={tx('Group of {name}', { name: p.name })} defaultValue={p.group_name ?? ''} list="proje-gruplari" className="input w-36 !py-1 text-[12px]" /><button className="btn-ghost !py-1 text-[12px]">{tx('Save')}</button></form></May></td><td>{p.closed_on ? tx('Closed') : p.closing_since ? tx('Being closed') : p.is_active ? tx('Active') : tx('Passive')}</td><td className="num hidden sm:table-cell">{openMr(p.id) ? <span className="font-semibold">{openMr(p.id)}</span> : <span className="text-muted">0</span>}</td><td className="hidden md:table-cell">{(() => { const s = ship(p.id); if (!s.n) return <span className="text-[12px] text-muted">{tx('no shipments')}</span>; const pc = Math.round((s.at / s.n) * 100); return <span className="flex items-center gap-2"><span className="h-1.5 w-24 overflow-hidden rounded-full bg-surface-2"><span className="block h-full rounded-full bg-gold" style={{ width: `${pc}%` }} /></span><span className="num text-[12px]">{s.at}/{s.n}</span></span>; })()}</td><td className="hidden text-muted lg:table-cell">{fmtDateS(p.created_at)}</td><td><Link href={`/app/projects/closing?p=${p.id}`} className="btn-ghost !py-1 text-[12px]">{p.is_active && !p.closing_since ? tx('Close') : tx('See')}</Link></td></tr>
        ))}</tbody>
      </table></div></div>
    </div>
  );
}
