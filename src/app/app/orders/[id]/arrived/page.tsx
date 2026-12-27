import Link from 'next/link';
import { notFound } from 'next/navigation';
import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Empty, Field, MoreFields } from '@/components/ui';
import { todayIst } from '@/lib/day';
import { fmtNum } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { only } from '@/lib/only';
import { displayName, requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';
import { receiveOrder } from '../../../warehouse/actions';

/** The goods of an order are here: how much of each line came, into which warehouse. Everything that is still open stands filled in. */
export default async function Arrived(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const { supabase, profile } = await requireActive();
  const { data: po } = await supabase.from('po').select('id, number, title, status, project_id, vendors(name)').eq('id', params.id).maybeSingle();
  if (!po) notFound();
  const [{ data: items }, { data: moved }, { data: whs }] = await Promise.all([
    supabase.from('inventory_summary').select('id, inv_no, description, qty, received, unit').eq('po_id', po.id).order('inv_no'),
    supabase.from('inventory_items_r').select('id').eq('po_id', po.id).not('from_transfer_id', 'is', null), // came in from another project already (0110)
    supabase.from('warehouses').select('id, code, name, project_id').eq('is_active', true).order('code'),
  ]);
  const open = (items ?? []).filter((i) => Number(i.qty) > Number(i.received) && !(moved ?? []).some((m) => m.id === i.id));
  const near = (whs ?? []).filter((w) => w.project_id === po.project_id);
  return (
    <div>
      <PageHead title={tx('Goods arrived')} kicker={`${po.number} · ${(po as any).vendors?.name ?? ''} · ${po.title}`} back={{ href: `/app/orders/${po.id}`, label: tx('Order') }} />
      {po.status !== 'approved' || !open.length ? (
        <div className="p-4 sm:p-6"><Empty title={po.status !== 'approved' ? tx('This order is not approved yet') : tx('Everything on this order has arrived')} action={<Link href={`/app/orders/${po.id}`} className="btn-ghost">{tx('Back to the order')}</Link>} /></div>
      ) : !whs?.length ? (
        <div className="p-4 sm:p-6"><Empty title={tx('There is no warehouse yet')} text={tx('A code and a name are enough, for example the store on site.')} action={<Link href="/app/warehouse/depolar" className="btn-gold">{tx('Open a warehouse')}</Link>} /></div>
      ) : (
        <form action={receiveOrder} className="grid items-start gap-5 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <input type="hidden" name="po_id" value={po.id} />
          <section className="card overflow-hidden">
            <p className="border-b border-border/70 px-4 py-3 text-[13px] text-muted">{tx('What is still open stands filled in. Correct a line that came short, and empty a line that did not come.')}</p>
            <ul className="divide-y divide-border/70">
              {open.map((i) => (
                <li key={i.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3">
                  <span className="min-w-0"><b className="block font-medium">{i.description}</b>
                    <span className="text-[12px] tabular-nums text-muted">{Number(i.received) > 0 ? tx('ordered {a}, here already {b} {unit}', { a: fmtNum(i.qty, 3), b: fmtNum(i.received, 3), unit: tx(i.unit) }) : tx('ordered {a} {unit}', { a: fmtNum(i.qty, 3), unit: tx(i.unit) })}</span></span>
                  <span className="flex items-center gap-2"><input name={`q_${i.id}`} inputMode="decimal" defaultValue={numberInput(Math.round((Number(i.qty) - Number(i.received)) * 1000) / 1000)} aria-label={tx('Arrived now: {item}', { item: i.description })} className="input w-28 text-end tabular-nums" /><span className="w-10 text-[12px] text-muted">{tx(i.unit)}</span></span>
                </li>))}
            </ul>
          </section>
          <section className="card grid gap-3 p-4">
            <Field label={tx('Warehouse')} required><select name="warehouse_id" required defaultValue={only(whs) || only(near)} className="input"><option value="">{tx('Please select')}</option>{[...near, ...(whs ?? []).filter((w) => !near.includes(w))].map((w) => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</select></Field>
            <Field label={tx('Delivery note no.')}><input name="delivery_note_no" className="input" /></Field>
            <Field label={tx('Received by')} required><input name="received_by" required defaultValue={displayName(profile)} className="input" /></Field>
            <Field label={tx('Photo of the delivery')}><input type="file" name="photo" accept="image/*" className="input" /></Field>
            <MoreFields what={tx('Date, truck plate, invoice no., note')} cols={1}>
              <Field label={tx('Document date')}><DateField name="doc_date" defaultValue={todayIst()} className="input" /></Field>
              <Field label={tx('Back-dating reason')}><input name="date_reason" placeholder={tx('only for past dates')} className="input" /></Field>
              <Field label={tx('Truck plate')}><input name="truck_no" className="input" /></Field>
              <Field label={tx('Invoice no.')}><input name="invoice_no" className="input" /></Field>
              <Field label={tx('Note')}><textarea name="notes" rows={2} className="input" /></Field>
            </MoreFields>
            <button className="btn-gold justify-center">{tx('Save the receipt')}</button>
          </section>
        </form>
      )}
    </div>
  );
}
