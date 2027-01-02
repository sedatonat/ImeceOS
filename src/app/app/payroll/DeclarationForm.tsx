import { amountInput } from '@/lib/format';
import DateField from '@/components/DateField';
import { Field } from '@/components/ui';
import type { Declaration } from '@/lib/labour';
import { numberInput } from '@/lib/number';
import { tx } from '@/lib/tx';
import { saveDeclaration } from './declaration-actions';

/** The figures as they stand on the accepted declaration. */
export default function DeclarationForm({ project, vendor, period, d, back, today }: { project: string; vendor: string | null; period: string; d?: Declaration; back: string; today: string }) {
  return (
    <form action={saveDeclaration} className="grid grid-cols-2 gap-3">
      {d && <input type="hidden" name="id" value={d.id} />}<input type="hidden" name="project_id" value={project} />{vendor && <input type="hidden" name="vendor_id" value={vendor} />}<input type="hidden" name="period" value={period} /><input type="hidden" name="back" value={back} />
      <Field label={tx('People on the declaration')} required><input name="people" required inputMode="numeric" defaultValue={numberInput(d?.people)} className="input" /></Field>
      <Field label={tx('Premium days')} required><input name="days" required inputMode="numeric" defaultValue={numberInput(d?.days)} className="input" /></Field>
      <Field label={tx('Earnings subject to premium')} required hint="TRY"><input name="base" required inputMode="decimal" defaultValue={amountInput(d?.base, 6)} className="input" /></Field>
      <Field label={tx('Premium amount')} hint="TRY"><input name="premium" inputMode="decimal" defaultValue={amountInput(d?.premium, 6)} className="input" /></Field>
      <Field label={tx('Premium paid on')}><DateField name="paid_on" max={today} defaultValue={d?.paid_on ?? ''} /></Field>
      <Field label={tx('Note')}><input name="note" maxLength={500} defaultValue={d?.note ?? ''} className="input" /></Field>
      <button className="btn-gold col-span-2">{tx('Save')}</button>
    </form>
  );
}
