import { tx } from '@/lib/tx';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';

export default async function Faturalar({ searchParams }: { searchParams: { q?: string; bas?: string; bit?: string; tc?: string } }) {
  const { supabase } = await requireActive();
  let q = supabase.from('logistics_costs').select('*, voyages(id, name), shipments(id, scn)').order('invoice_date', { ascending: false }).limit(500);
  if (searchParams.q) q = q.or(`invoice_no.ilike.%${searchParams.q}%,company.ilike.%${searchParams.q}%,issued_to.ilike.%${searchParams.q}%,description.ilike.%${searchParams.q}%,cost_code.ilike.%${searchParams.q}%`);
  if (searchParams.bas) q = q.gte('invoice_date', searchParams.bas);
  if (searchParams.bit) q = q.lte('invoice_date', searchParams.bit);
  if (searchParams.tc === '1') q = q.eq('is_backcharge', true);
  const { data } = await q;
  const sums = new Map<string, number>();
  (data ?? []).forEach((c) => sums.set(c.currency, (sums.get(c.currency) ?? 0) + Number(c.amount)));
  return (
    <div>
      <PageHead title={tx('Invoice search')} kicker={Array.from(sums).map(([c, v]) => `${fmtNum(v)} ${c}`).join(' · ') || tx('logistics invoices')} />
      <div className="p-4 sm:p-6">
        <form className="flex flex-wrap gap-2"><input name="q" defaultValue={searchParams.q} placeholder={tx('Invoice no., company, description, cost code')} className="input max-w-sm" /><DateField name="bas" defaultValue={searchParams.bas} className="input !w-40" /><DateField name="bit" defaultValue={searchParams.bit} className="input !w-40" /><label className="flex items-center gap-1.5 text-sm"><input type="checkbox" name="tc" value="1" defaultChecked={searchParams.tc === '1'} /> {tx('Backcharges only')}</label><button className="btn-ghost">{tx('Search')}</button></form>
        <div className="card mt-3 overflow-x-auto p-2">
          <table className="tbl"><thead><tr><th>{tx('Invoice')}</th><th>{tx('Date')}</th><th>{tx('Issued by (company)')}</th><th>{tx('Billed to')}</th><th>{tx('Description')}</th><th>{tx('Linked to')}</th><th>{tx('Cost code')}</th><th className="text-end">{tx('Amount')}</th></tr></thead>
            <tbody>{(data ?? []).map((c: any) => <tr key={c.id}><td>{c.invoice_no}{c.is_backcharge && <span className="pill ms-1 border-warn/50 text-warn">{tx('backcharge')}</span>}</td><td>{fmtDate(c.invoice_date)}</td><td>{c.company}</td><td>{c.issued_to}</td><td className="text-[12px]">{c.description}</td>
              <td>{c.voyages ? <Link href={`/app/shipments/voyages/${c.voyages.id}?sekme=maliyet`} className="font-mono text-[12px] text-gold">{c.voyages.name}</Link> : c.shipments ? <Link href={`/app/shipments/${c.shipments.id}?sekme=maliyet`} className="font-mono text-[12px] text-gold">{c.shipments.scn}</Link> : '—'}</td>
              <td className="font-mono text-[12px]">{c.cost_code ?? '—'}</td><td className="text-end">{fmtNum(c.amount)} {c.currency}</td></tr>)}</tbody></table>
          {!data?.length && <p className="p-3 text-sm text-muted">{tx('No invoices.')}</p>}
        </div>
      </div>
    </div>
  );
}
