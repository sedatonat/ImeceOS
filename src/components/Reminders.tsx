import DateField from '@/components/DateField';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { addReminder, finishReminder } from '@/lib/reminder-actions';

/** Bir kayda kendine not: "şu tarihte şunu yap". Günü gelince Bugün ekranında çıkar. Yalnız sahibi görür. */
export default async function Reminders({ type, id }: { type: 'po' | 'mr' | 'vendor' | 'tender'; id: string }) {
  const { supabase, user } = await requireActive();
  const { data } = await supabase.from('core_reminders').select('id, title, due_date').eq('record_type', type).eq('record_id', id).eq('assignee', user.id).is('done_at', null).order('due_date');
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  return (
    <section className="card p-4">
      <p className="text-[14px] font-semibold">Hatırlatmalarım</p>
      <ul className="mt-1 divide-y divide-border/60 text-sm">
        {(data ?? []).map((r) => (
          <li key={r.id} className="flex items-center gap-2 py-1.5">
            <span className="flex-1">{r.title}<span className={`block text-[11px] ${r.due_date < today ? 'text-danger' : 'text-muted'}`}>{fmtDate(r.due_date)}</span></span>
            <form action={finishReminder}><input type="hidden" name="id" value={r.id} /><button className="btn-ghost !px-2 !py-1 text-[12px]">Yaptım</button></form>
          </li>))}
      </ul>
      <form action={addReminder} className="mt-2 grid gap-2">
        <input type="hidden" name="record_type" value={type} /><input type="hidden" name="record_id" value={id} />
        <input name="title" required placeholder="ör. Teslim tarihini teyit et" className="input" />
        <DateField name="due_date" required className="input" />
        <button className="btn-ghost">+ Hatırlat</button>
      </form>
    </section>
  );
}
