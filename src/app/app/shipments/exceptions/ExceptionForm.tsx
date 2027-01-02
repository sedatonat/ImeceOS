import { amountInput } from '@/lib/format';
import DateField from '@/components/DateField';
import { Field, MoreFields, Select } from '@/components/ui';
import { EXC_TYPES } from '@/lib/lg-exceptions';
import { saveException } from './actions';
import { tx } from '@/lib/tx';

type Opt = { id: string; label: string };

/** Exception form, used on the exception list and on the shipment page (shipment fixed there). */
export default function ExceptionForm({ f, shipments, pos, people, fixedShipment, back }: { f: any; shipments?: Opt[]; pos?: Opt[]; people: Opt[]; fixedShipment?: { id: string; po_id: string | null }; back?: string }) {
  return (
    <form action={saveException} key={f.id ?? 'new'} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
      {f.id && <input type="hidden" name="id" value={f.id} />}
      {back && <input type="hidden" name="back" value={back} />}
      {fixedShipment ? <><input type="hidden" name="shipment_id" value={fixedShipment.id} /><input type="hidden" name="po_id" value={fixedShipment.po_id ?? ''} /></> : <>
        <Field label={tx('Shipment')}><Select name="shipment_id" defaultValue={f.shipment_id ?? ''} className="input"><option value="">—</option>{(shipments ?? []).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</Select></Field>
        <Field label={tx('Order (PO)')} hint={tx('shipment or order is required')}><Select name="po_id" defaultValue={f.po_id ?? ''} className="input"><option value="">—</option>{(pos ?? []).map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</Select></Field>
      </>}
      <Field label={tx('Type')} required><select name="exc_type" defaultValue={f.exc_type ?? 'delay'} className="input">{EXC_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Field label={tx('Title')} required wide><input name="title" required defaultValue={f.title ?? ''} className="input" /></Field>
      <Field label={tx('Owner')}><Select name="owner" defaultValue={f.owner ?? ''} className="input"><option value="">—</option>{people.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</Select></Field>
      <Field label={tx('Due date')}><DateField name="due_date" defaultValue={f.due_date ?? ''} /></Field>
      <Field label={tx('Action')} wide><input name="action" defaultValue={f.action ?? ''} className="input" /></Field>
      <Field label={tx('Status')}><Select name="status" defaultValue={f.status ?? 'open'} className="input"><option value="open">{tx('Open')}</option><option value="closed">{tx('Closed')}</option></Select></Field>
      <MoreFields what={[tx('Cause'), tx('Cost impact'), tx('Currency')].join(', ')}>
        <Field label={tx('Cause')} wide><input name="cause" defaultValue={f.cause ?? ''} className="input" /></Field>
        <Field label={tx('Cost impact')} hint={tx('optional')}><input inputMode="decimal" name="cost_impact" defaultValue={amountInput(f.cost_impact, 6)} className="input" /></Field>
        <Field label={tx('Currency')}><input name="currency" defaultValue={f.currency ?? ''} placeholder="EUR" className="input" /></Field>
      </MoreFields>
      <button className="btn-gold">{tx('Save')}</button>
    </form>
  );
}
