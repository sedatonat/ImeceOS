import DateField from '@/components/DateField';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { CostNav } from '../nav';
import { createHakedis } from '../actions';
import { tx, L } from '@/lib/tx';
import { todayIst } from '@/lib/day';

const HK_ST: Record<string, string> = L({ draft: 'Draft', waiting: 'In approval', approved: 'Approved', paid: 'Paid' });

export default async function Hakedisler() {
  const { supabase } = await requireActive();
  const [{ data: rows }, { data: pos }] = await Promise.all([
    supabase.from('hakedis').select('id, period_no, period_end, status, po(id, number, title, vendors(name))').order('created_at', { ascending: false }).limit(300),
    supabase.from('v_po').select('id, number, vendor_name, po_type, title').eq('status', 'approved').order('number'),
  ]);
  return (
    <div>
      <PageHead title={tx('Progress payments')} kicker={tx('Subcontract and service contracts · cumulative work · retention · advance recovery · price escalation · VAT')} />
      <CostNav at="/app/cost/progress-payments" />
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
        <form action={createHakedis} className="card space-y-2 p-4">
          <p className="font-semibold">{tx('New progress payment period')}</p>
          <select name="po_id" required className="input"><option value="">{tx('Approved contract / order…')}</option>{(pos ?? []).map((p) => <option key={p.id} value={p.id}>{p.number} · {p.vendor_name} · {p.title}</option>)}</select>
          <label className="block text-[12px] text-muted">{tx('Period start')}<DateField name="period_start" className="input mt-1" /></label>
          <label className="block text-[12px] text-muted">{tx('Period end *')}<DateField name="period_end" required defaultValue={todayIst()} className="input mt-1" /></label>
          <button className="btn-gold w-full">{tx('Create')}</button>
          <p className="text-[12px] text-muted">{tx('Lines come from the contract lines (SOV); cumulative quantities of the previous progress payment are carried over. The retention rate is taken from the “retention %” field on the order.')}</p>
        </form>
        <section className="card overflow-x-auto p-3 lg:col-span-2">
          <table className="tbl"><thead><tr><th>{tx('Contract')}</th><th>{tx('Company')}</th><th>{tx('Title')}</th><th className="text-end">{tx('No.')}</th><th>{tx('Period end')}</th><th>{tx('Status')}</th></tr></thead>
            <tbody>{(rows ?? []).map((r: any) => <tr key={r.id}><td className="font-mono text-[12px]">{r.po?.number}</td><td>{r.po?.vendors?.name}</td><td>{r.po?.title}</td><td className="text-end"><Link href={`/app/cost/progress-payments/${r.id}`} className="text-gold">{r.period_no}</Link></td><td>{fmtDate(r.period_end)}</td><td>{HK_ST[r.status]}</td></tr>)}</tbody></table>
          {!rows?.length && <p className="p-3 text-sm text-muted">{tx('No progress payments.')}</p>}
        </section>
      </div>
    </div>
  );
}
