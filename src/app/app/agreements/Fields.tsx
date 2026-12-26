import { Select } from '@/components/ui';
import DateField from '@/components/DateField';
import CodePicker from '@/components/CodePicker';
import { displayName } from '@/lib/session';
import { INCOTERM_CODES } from '@/lib/incoterms';
import type { ProcLookups } from '@/lib/lookups';
import { tx, sys } from '@/lib/tx';
import { only } from '@/lib/only';

export default function BaFields({ lk, projects, vendors, commodities, a, registered }: { lk: ProcLookups; projects: any[]; vendors: any[]; commodities: any[]; a: any; registered: string[] }) {
  const L = ({ t, children, wide }: { t: string; children: React.ReactNode; wide?: boolean }) => <label className={`text-[11px] text-muted ${wide ? 'sm:col-span-full' : ''}`}>{t}{children}</label>;
  return (
    <>
      {L({ t: tx('Project'), children: <Select name="project_id" required defaultValue={a?.project_id ?? only(projects)} className="input"><option value="" disabled>{tx('Select project')}</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</Select> })}
      {L({ t: tx('Vendor'), children: <Select name="vendor_id" required defaultValue={a?.vendor_id ?? ''} className="input"><option value="" disabled>{tx('Please select')}</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select> })}
      {L({ t: tx('Originator'), children: <Select name="originator" defaultValue={a?.originator ?? ''} className="input">{lk.people.map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}</Select> })}
      {L({ t: tx('Registered projects'), wide: true, children: <select name="registered" multiple size={4} defaultValue={registered} className="input">{projects.map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select> })}
      {L({ t: tx('Title'), wide: true, children: <input name="title" required defaultValue={a?.title ?? ''} className="input" /> })}
      {L({ t: tx('Description'), wide: true, children: <textarea name="description" rows={2} defaultValue={a?.description ?? ''} className="input" /> })}
      {L({ t: tx('Commodity'), children: <CodePicker name="commodity" defaultValue={a?.commodity} codes={commodities.map((c) => ({ code: c.code, name: sys(c.name) }))} /> })}
      {L({ t: tx('Incoterms'), children: <select name="incoterm_code" defaultValue={a?.incoterm_code ?? ''} className="input"><option value="">—</option>{INCOTERM_CODES.map((c) => <option key={c}>{c}</option>)}</select> })}
      {L({ t: tx('Country'), children: <><input name="country" list="ba-country" defaultValue={a?.country ?? ''} autoComplete="off" className="input" /><datalist id="ba-country">{lk.countries.map((c) => <option key={c} value={c} />)}</datalist></> })}
      {L({ t: tx('City'), children: <><input name="city" list="ba-city" defaultValue={a?.city ?? ''} autoComplete="off" className="input" /><datalist id="ba-city">{lk.cities.map((c) => <option key={c} value={c} />)}</datalist></> })}
      {L({ t: tx('Delivery location'), children: <input name="delivery_location" defaultValue={a?.delivery_location ?? ''} className="input" /> })}
      {L({ t: tx('Delivery address'), wide: true, children: <textarea name="delivery_address" rows={2} defaultValue={a?.delivery_address ?? ''} className="input" /> })}
      {L({ t: tx('BA start date'), children: <DateField name="start_date" defaultValue={a?.start_date ?? ''} className="input" /> })}
      {L({ t: tx('BA end date'), children: <DateField name="end_date" defaultValue={a?.end_date ?? ''} className="input" /> })}
      {L({ t: tx('Currency'), children: <Select name="currency" defaultValue={a?.currency ?? 'TRY'} className="input">{lk.currencies.map((c) => <option key={c}>{c}</option>)}</Select> })}
      {L({ t: tx('Payment terms'), wide: true, children: <input name="payment_terms" defaultValue={a?.payment_terms ?? ''} className="input" /> })}
      {L({ t: tx('Notes'), wide: true, children: <textarea name="remarks" rows={2} defaultValue={a?.remarks ?? ''} className="input" /> })}
      <label className="flex items-center gap-2 text-[13px] sm:col-span-full"><input type="checkbox" name="is_confidential" defaultChecked={!!a?.is_confidential} />{tx('Is confidential (only the originator, the creator and people with the right can see it)')}</label>
    </>
  );
}
