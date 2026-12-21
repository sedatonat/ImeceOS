import { tx } from '@/lib/tx';

/** The project a report is limited to; other choices of the address are kept. */
export default async function ProjectFilter({ supabase, sp }: { supabase: any; sp: Record<string, string | undefined> }) {
  const { data } = await supabase.from('projects').select('id, job_no, name').order('job_no');
  return (
    <form method="get" className="flex flex-wrap items-center gap-2 print:hidden">
      {Object.entries(sp).filter(([k, v]) => v && k !== 'prj' && k !== 'p').map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <span className="label !mb-0">{tx('Project')}</span>
      <select name="prj" defaultValue={sp.prj ?? ''} className="input !w-auto !py-1">
        <option value="">{tx('All projects')}</option>
        {(data ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}
      </select>
      <button className="btn-ghost !py-1">{tx('Apply')}</button>
    </form>
  );
}
