import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Field, Section } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { accPerms, todayIso } from '@/lib/accounting';
import { AccNav, NoAccess } from '../../nav';
import { createJournal } from '../../actions';
import { tx } from '@/lib/tx';

/** New manual entry: header first (date, description), then lines are entered on the entry screen. */
export default async function NewJournal() {
  const { supabase } = await requireActive();
  const P = await accPerms(supabase);
  if (!P.post) return <div><PageHead title={tx('New entry')} /><NoAccess what={tx('write journal entries')} /></div>;
  return (
    <div>
      <PageHead title={tx('New journal entry')} back={{ href: '/app/accounting/entries', label: tx('Journal vouchers') }}
        sub={tx('The entry opens as a draft; enter the lines and post once debit = credit. A posted entry cannot be changed, only corrected by reversal.')} />
      <AccNav at="/app/accounting/entries" />
      <div className="max-w-2xl p-4 sm:p-6">
        <Section title={tx('Entry title')}>
          <form action={createJournal} className="grid gap-3 sm:grid-cols-2">
            <Field label={tx('Date')} required><DateField name="entry_date" defaultValue={todayIso()} required /></Field>
            <Field label={tx('Type')}><select name="kind" className="input"><option value="manual">{tx('Manual (adjustment)')}</option><option value="opening">{tx('Opening entry')}</option></select></Field>
            <Field label={tx('Description')} required wide><input name="description" required className="input" placeholder={tx('e.g. Cash difference adjustment')} /></Field>
            <div className="sm:col-span-2"><button className="btn-gold">{tx('Open entry')}</button></div>
          </form>
        </Section>
      </div>
    </div>
  );
}
