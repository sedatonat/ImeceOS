import { figureInput, figureMode } from '@/lib/format';
import { Select } from './ui';
import DateField from '@/components/DateField';
import type { Field } from '@/lib/modules';
import { REC_STATUS } from '@/lib/modules';
import { displayName } from '@/lib/session';
import { tx } from '@/lib/tx';

export default function RecordFields({ fields, rec, projects, people }: { fields: Field[]; rec?: any; projects: any[]; people: any[] }) {
  const d = rec?.data ?? {};
  return (
    <>
      <div className="sm:col-span-2"><label className="label">{tx('Title')}</label><input name="title" required defaultValue={rec?.title} className="input" /></div>
      <div><label className="label">{tx('Status')}</label><Select name="status" defaultValue={rec?.status ?? 'open'} className="input">{Object.entries(REC_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></div>
      <div><label className="label">{tx('Project')}</label><Select name="project_id" defaultValue={rec?.project_id ?? ''} className="input"><option value="">—</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</Select></div>
      <div><label className="label">WPS</label><input name="wps_code" defaultValue={rec?.wps_code ?? ''} className="input font-mono" /></div>
      <div><label className="label">{tx('Responsible')}</label><Select name="owner" defaultValue={rec?.owner ?? ''} className="input"><option value="">—</option>{people.map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}</Select></div>
      <div><label className="label">{tx('Target date')}</label><DateField name="due_date" defaultValue={rec?.due_date ?? ''} className="input" /></div>
      {fields.map((f) => (
        <div key={f.key}><label className="label">{f.label}</label>
          {f.kind === 'select'
            ? <Select name={`f_${f.key}`} defaultValue={d[f.key] ?? ''} className="input"><option value="">—</option>{f.options!.map((o, i) => <option key={o} value={o}>{f.optionLabels?.[i] ?? o}</option>)}</Select>
            : <input name={`f_${f.key}`} type={f.kind === 'date' ? 'date' : 'text'} inputMode={f.kind === 'number' ? figureMode(f.key) : undefined} defaultValue={f.kind === 'number' ? figureInput(f.key, d[f.key]) : d[f.key] ?? ''} className="input" />}
        </div>
      ))}
      <div className="sm:col-span-3"><label className="label">{tx('Description')}</label><textarea name="description" rows={3} defaultValue={d._desc ?? ''} className="input" /></div>
    </>
  );
}
