import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Field, Section } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { accPerms, todayIso } from '@/lib/accounting';
import { AccNav, NoAccess } from '../../nav';
import { createJournal } from '../../actions';

/** Yeni elle fiş: önce başlık (tarih, açıklama), sonra satırlar fiş ekranında girilir. */
export default async function NewJournal() {
  const { supabase } = await requireActive();
  const P = await accPerms(supabase);
  if (!P.post) return <div><PageHead title="Yeni fiş" /><NoAccess what="yevmiye fişi yazma" /></div>;
  return (
    <div>
      <PageHead title="Yeni yevmiye fişi" back={{ href: '/app/accounting/entries', label: 'Fişler' }}
        sub="Fiş taslak açılır; satırları girip borç = alacak olunca kesinleştirirsiniz. Kesin fiş değişmez, ters kayıtla düzeltilir." />
      <AccNav at="/app/accounting/entries" />
      <div className="max-w-2xl p-4 sm:p-6">
        <Section title="Fiş başlığı">
          <form action={createJournal} className="grid gap-3 sm:grid-cols-2">
            <Field label="Tarih" required><DateField name="entry_date" defaultValue={todayIso()} required /></Field>
            <Field label="Tür"><select name="kind" className="input"><option value="manual">Elle (mahsup)</option><option value="opening">Açılış fişi</option></select></Field>
            <Field label="Açıklama" required wide><input name="description" required className="input" placeholder="ör. Kasa farkı düzeltmesi" /></Field>
            <div className="sm:col-span-2"><button className="btn-gold">Fişi aç</button></div>
          </form>
        </Section>
      </div>
    </div>
  );
}
