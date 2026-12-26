import { Select } from '@/components/ui';
import { tx } from '@/lib/tx';

/** Fields of a voyage (new and edit). */
export default function VoyageFields({ projects, v }: { projects: { id: string; job_no: string; name: string }[]; v?: any }) {
  const opts = projects.map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>);
  const text = (k: string, label: string) => <div><label className="label">{label}</label><input name={k} defaultValue={v?.[k] ?? ''} className="input" /></div>;
  return (
    <>
      <div><label className="label">{tx('Project')}</label><Select name="project_id" defaultValue={v?.project_id ?? ''} className="input"><option value="">—</option>{opts}</Select></div>
      <div><label className="label">{tx('Common projects')}</label><select name="common_project_ids" multiple size={3} defaultValue={v?.common_project_ids ?? []} className="input">{opts}</select></div>
      <div><label className="label">{tx('Description')}</label><input name="description" required defaultValue={v?.description ?? ''} className="input" /></div>
      <div className="grid grid-cols-2 gap-2">{text('origin_country', tx('Origin country'))}{text('origin_city', tx('Origin city'))}</div>
      <div className="grid grid-cols-2 gap-2">{text('dest_country', tx('Destination country'))}{text('dest_city', tx('Destination city'))}</div>
      <div><label className="label">{tx('Note')}</label><textarea name="remarks" rows={2} defaultValue={v?.remarks ?? ''} className="input" /></div>
    </>
  );
}
