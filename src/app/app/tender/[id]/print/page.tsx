import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { fmtDay, fmtNum, fmtMoney } from '@/lib/format';
import { isPriced, NOTE_KIND, offerLine, offerTotal } from '@/lib/tender';
import { loadItems, loadTender } from '@/lib/tender-server';
import { tx } from '@/lib/tx';
import PrintButton from '../../../reports/vendor-suggest/PrintButton';

/** The offer as the client sees it: unit prices and amounts, what is not included. Our costs are not on it. */
export default async function OfferPrint(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const { supabase } = await requireActive();
  const t = await loadTender(supabase, params.id);
  if (!t) notFound();
  const [items, { data: notes }, { data: org }] = await Promise.all([loadItems(supabase, t.id), supabase.from('td_notes').select('id, kind, body').eq('tender_id', t.id).in('kind', ['assumption', 'exclusion', 'promise']).order('kind').order('created_at'), supabase.from('organizations').select('name').limit(1).maybeSingle()]);
  const empty = items.filter((i) => !isPriced(i)).length; let section: string | null = null;
  return (
    <div className="mx-auto max-w-[960px] p-4 sm:p-8 print:max-w-none print:p-0">
      <div className="mb-6 flex flex-wrap gap-2 print:hidden"><Link href={`/app/tender/${t.id}/price`} className="btn-ghost">← {tx('Back to the bill')}</Link><PrintButton label={tx('Print or save as PDF')} /><a href={`/app/tender/${t.id}/bill`} className="btn-ghost">{tx('Download as Excel')}</a>{!!empty && <p className="self-center text-[13px] text-warn">{tx('{n} lines have no price yet', { n: empty })}</p>}</div>
      <p className="text-[12px] text-muted">{org?.name}</p>
      <h1 className="mt-1 text-[24px] font-semibold leading-tight">{tx('Offer')}: {t.title}</h1>
      <p className="mt-1 text-[13px]">{t.client}{t.due_date ? ` · ${fmtDay(t.due_date)}` : ''}{t.valid_until ? ` · ${tx('valid until {d}', { d: fmtDay(t.valid_until) })}` : ''}</p>
      <div className="overflow-x-auto print:overflow-visible"><table className="tbl mt-5 w-full"><thead><tr><th>{tx('No.')}</th><th>{tx('Description')}</th><th>{tx('Unit')}</th><th className="num">{tx('Quantity')}</th><th className="num">{tx('Unit price')}</th><th className="num">{tx('Amount')} ({t.currency})</th></tr></thead>
        <tbody>{items.map((i) => { const o = offerLine(i, t), head = i.section !== section && i.section; section = i.section; return [head ? <tr key={`${i.id}s`}><td colSpan={6} className="font-semibold">{i.section}</td></tr> : null,
          <tr key={i.id}><td className="whitespace-nowrap">{i.code}</td><td>{i.description}</td><td>{i.unit}</td><td className="num">{fmtNum(i.qty, 2)}</td><td className="num">{isPriced(i) ? fmtMoney(o.price) : ''}</td><td className="num">{isPriced(i) ? fmtMoney(o.amount) : ''}</td></tr>]; })}</tbody>
        <tfoot><tr><td colSpan={5} className="text-end font-semibold">{tx('Total, without VAT')}</td><td className="num font-semibold">{fmtMoney(offerTotal(items, t))}</td></tr></tfoot></table></div>
      {!!notes?.length && <><h2 className="mb-2 mt-6 border-b border-border pb-1 text-[15px] font-semibold">{tx('Our offer rests on these')}</h2><ul className="list-disc space-y-1 ps-5 text-[13px]">{notes.map((x) => <li key={x.id}>{x.kind === 'exclusion' ? `${NOTE_KIND.exclusion}: ` : ''}{x.body}</li>)}</ul></>}
    </div>
  );
}
