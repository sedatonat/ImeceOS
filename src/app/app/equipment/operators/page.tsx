import { May } from '@/components/ui';
import { canWrite } from '@/lib/rights';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import DateField from '@/components/DateField';
import { requireActive } from '@/lib/session';
import { CERT, addDays, today } from '@/lib/equipment';
import { fmtDay } from '@/lib/format';
import { Field, Head, NotInstalled, lookups } from '../ui';
import { addOperator, toggleOperator } from '../actions';

export const dynamic = 'force-dynamic';

/** Operators: certificate type, number, expiry, classes allowed. Certificate / class fit is checked at usage entry (ToolWatch certification management). */
export default async function Operators(props: { searchParams: Promise<{ all?: string; ok?: string; err?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['@equipment']);
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const { data } = await supabase.from('eq_operators').select('*').order('name');
  const t = today(), soon = addDays(t, 60);
  return (
    <div className="min-w-0">
      <Head kicker={tx('operators')} title={tx('Operators and drivers')} sub={tx('A warning is shown if usage is logged with an operator whose certificate expired or who is not authorised for the class. Operators of wet-hired equipment are kept here too.')} />
      <div className="grid grid-cols-1 gap-6 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[860px] text-[12px]"><thead className="bg-surface-2 text-start text-muted"><tr>{[tx('Name'), tx('Employer'), tx('Staff no.'), tx('Licence / certificate'), tx('No.'), tx('Expiry'), tx('Classes'), ''].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
            <tbody>{firstRows(data, sp).map((o: any) => (
              <tr key={o.id} className={`border-t border-border/70 ${o.is_active ? '' : 'opacity-50'}`}><td className="px-3 py-2">{o.name}</td><td className="px-3 py-2">{o.employer_vendor_id ? L.vn[o.employer_vendor_id] : tx('Our own staff')}</td><td className="px-3 py-2">{o.employee_no ?? '—'}</td>
                <td className="px-3 py-2">{CERT[o.cert_type] ?? o.cert_type ?? '—'}</td><td className="px-3 py-2 font-mono">{o.cert_no ?? '—'}</td>
                <td className={`px-3 py-2 ${o.cert_expires && o.cert_expires < t ? 'text-danger' : o.cert_expires && o.cert_expires < soon ? 'text-warn' : ''}`}>{fmtDay(o.cert_expires)}</td>
                <td className="px-3 py-2">{(o.classes ?? []).map((c: string) => L.cls[c]?.name ?? c).join(', ')}</td>
                <td className="px-3 py-2"><May write={may('@equipment')}><form action={toggleOperator.bind(null, o.id, !o.is_active)}><button className="text-[12px] text-gold">{o.is_active ? tx('Set inactive') : tx('Set active')}</button></form></May></td></tr>))}</tbody></table><MoreRows of={data?.length ?? 0} />
        </div>
        <May write={may('@equipment')} hide><form action={addOperator} className="card h-fit space-y-2 p-4">
          <p className="font-semibold">{tx('New operator')}</p>
          <Field l={tx('Full name')}><input name="name" required className="input" /></Field>
          <Field l={tx('Employer')}><select name="employer_vendor_id" className="input"><option value="">{tx('Our own staff')}</option>{L.vendors.map((v: any) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
          <div className="grid grid-cols-2 gap-2"><Field l={tx('Staff no.')}><input name="employee_no" className="input" /></Field><Field l={tx('Phone')}><input name="phone" className="input" /></Field></div>
          <Field l={tx('Certificate type')}><select name="cert_type" className="input">{Object.entries(CERT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <div className="grid grid-cols-2 gap-2"><Field l={tx('Doc. no.')}><input name="cert_no" className="input" /></Field><Field l={tx('Certificate expiry')}><DateField name="cert_expires" className="input" /></Field></div>
          <Field l={tx('Classes allowed')}><select name="classes" multiple size={7} className="input">{L.classes.filter((c: any) => c.grp !== 'TOOL').map((c: any) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></Field>
          <button className="btn-gold w-full">{tx('Add')}</button>
        </form></May>
      </div>
    </div>
  );
}
