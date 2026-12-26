import { canWrite } from '@/lib/rights';
import { May } from '@/components/ui';
import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import Refresh from '@/components/grid/Refresh';
import { requireActive, displayName } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';
import { saveRate } from '../actions';
import { tx } from '@/lib/tx';
import { todayIst } from '@/lib/day';

export default async function Kurlar() {
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['exchange_rates']);
  const { data } = await supabase.from('exchange_rates').select('*').order('rate_date', { ascending: false }).order('currency').limit(400);
  const { data: people } = await supabase.from('profiles').select('id, first_name, last_name, email');
  const who = (id?: string | null) => { const p = (people ?? []).find((x) => x.id === id); return p ? displayName(p) : '—'; };
  const latest = new Map<string, any>();
  (data ?? []).forEach((r) => !latest.has(r.currency) && latest.set(r.currency, r));
  return (
    <div>
      <PageHead title={tx('Exchange rates')} kicker={tx('TRY equivalent · reports and cost conversion use the latest rate')}><Refresh /></PageHead>
      <div className="grid gap-3 p-4 sm:p-6 sm:grid-cols-4">{Array.from(latest.values()).map((r) => <div key={r.currency} className="card p-4"><p className="kicker">{r.currency}</p><p className="mt-1 text-2xl">{fmtNum(r.rate_try, 4)}</p><p className="text-[11px] text-muted">{fmtDate(r.rate_date)}</p></div>)}</div>
      <div className="grid gap-4 px-4 pb-6 sm:px-6 lg:grid-cols-3">
        <section className="card p-2 lg:col-span-2"><div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Date')}</th><th>{tx('Cur.')}</th><th className="text-end">TRY</th><th>{tx('Updated by')}</th><th>{tx('Update date')}</th></tr></thead>
          <tbody>{(data ?? []).map((r) => <tr key={r.id}><td>{fmtDate(r.rate_date)}</td><td>{r.currency}</td><td className="text-end">{fmtNum(r.rate_try, 6)}</td><td>{who(r.updated_by)}</td><td>{r.updated_at ? fmtDate(r.updated_at) : '—'}</td></tr>)}</tbody></table></div></section>
        <section className="card h-fit p-4"><p className="kicker">{tx('Enter rate')}</p>
          <May write={may('exchange_rates')}><form action={saveRate} className="mt-3 grid gap-2"><DateField name="rate_date" defaultValue={todayIst()} className="input" /><input name="currency" required placeholder="USD" className="input" /><input name="rate_try" required placeholder={tx('TRY equivalent')} className="input" /><button className="btn-gold">{tx('Save')}</button></form></May></section>
      </div>
    </div>
  );
}
