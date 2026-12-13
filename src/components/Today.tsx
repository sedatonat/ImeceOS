import { AlertTriangle } from 'lucide-react';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { myApprovals, myLateTasks, myReminders, myLeavesToDecide, myExpensesToDecide, expiringCertificates, type Mine } from '@/lib/today';
import { finishReminder } from '@/lib/reminder-actions';
import { fmtDate, fmtNum } from '@/lib/format';
import { Pill } from '@/components/ui';
import { decide } from '@/app/app/requisitions/actions';
import { decidePo } from '@/app/app/orders/actions';
import { decideReceipt } from '@/app/app/warehouse/actions';
import { approveExpenseToday, approveLeaveToday } from '@/app/app/hr/today-actions';

const KIND: Record<Mine['kind'], { label: string; action: (f: FormData) => Promise<void>; field: string }> = {
  mr: { label: 'Talep', action: decide, field: 'mr_id' },
  po: { label: 'Sipariş', action: decidePo, field: 'po_id' },
  receipt: { label: 'Mal kabulü', action: decideReceipt, field: 'id' },
  leave: { label: 'İzin', action: approveLeaveToday, field: 'id' },
  expense: { label: 'Masraf', action: approveExpenseToday, field: 'id' },
};

/** Girişte: sırası bu kişide olan onaylar ve kendi geciken görevleri. Ret ve askı belge ekranından yapılır. */
export default async function Today() {
  const { supabase, user, profile } = await requireActive();
  const [docs, tasks, reminders, leaves, expenses, certificates] = await Promise.all([myApprovals(supabase, user.id, profile.role === 'admin'), myLateTasks(supabase, user.id), myReminders(supabase, user.id), myLeavesToDecide(supabase, user.id), myExpensesToDecide(supabase, user.id), expiringCertificates(supabase)]);
  const approvals = [...docs, ...leaves, ...expenses];
  if (!approvals.length && !tasks.length && !reminders.length && !certificates) return <p className="mt-6 rounded-2xl border border-ok/40 bg-ok/10 px-5 py-3 text-[13px] text-ok">Bugün sizden beklenen onay ya da gecikmiş göreviniz yok.</p>;
  return (
    <div className="mt-6 grid gap-4">
      {approvals.length > 0 && (
        <section className="rounded-2xl border border-gold/50 bg-surface">
          <p className="border-b border-border px-4 py-3 text-[14px] font-semibold">Onayınızı bekliyor <span className="num text-muted">{approvals.length}</span></p>
          <ul className="max-h-[420px] divide-y divide-border overflow-y-auto">
            {approvals.map((a) => { const k = KIND[a.kind]; return (
              <li key={a.kind + a.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                <Pill tone="warn" dot={false}>{k.label}</Pill>
                <Link href={a.href} className="min-w-0 flex-1 basis-52">
                  <span className="block truncate text-[14px]"><span className="text-gold">{a.number}</span> · {a.title}</span>
                  <span className="block text-[12px] text-muted">{a.role}{a.kind === 'leave' || a.kind === 'expense' ? '' : ' adımı'} · {fmtDate(a.since)}</span>
                </Link>
                {a.amount !== null && a.amount !== undefined && <span className="num text-[13px]">{fmtNum(a.amount)} {a.currency}</span>}
                <form action={k.action}>
                  <input type="hidden" name={k.field} value={a.id} />
                  <input type="hidden" name="decision" value="approved" />
                  <button className="btn-gold">Onayla</button>
                </form>
                <Link href={a.href} className="text-[12px] text-muted hover:text-gold">İncele →</Link>
              </li>); })}
          </ul>
        </section>)}
      {certificates > 0 && (
        <Link href="/app/hr" className="rounded-2xl border border-border bg-surface px-4 py-3 text-[14px] hover:border-gold"><b className="num">{certificates}</b> personel belgesinin süresi doluyor →</Link>)}
      {reminders.length > 0 && (
        <section className="rounded-2xl border border-border bg-surface">
          <p className="border-b border-border px-4 py-3 text-[14px] font-semibold">Hatırlatmalarınız <span className="num text-muted">{reminders.length}</span></p>
          <ul className="max-h-[260px] divide-y divide-border overflow-y-auto">
            {reminders.map((r) => (
              <li key={r.id} className="flex items-center gap-3 px-4 py-2.5 text-[13px]">
                <Link href={r.href} className="min-w-0 flex-1 truncate hover:text-gold">{r.title}</Link><span className="num text-muted">{fmtDate(r.due_date)}</span>
                <form action={finishReminder}><input type="hidden" name="id" value={r.id} /><button className="btn-ghost !px-2 !py-1 text-[12px]">Yaptım</button></form>
              </li>))}
          </ul>
        </section>)}
      {tasks.length > 0 && (
        <section className="rounded-2xl border border-border bg-surface">
          <p className="border-b border-border px-4 py-3 text-[14px] font-semibold">Geciken görevleriniz <span className="num text-muted">{tasks.length}</span></p>
          <ul className="max-h-[260px] divide-y divide-border overflow-y-auto">
            {tasks.map((t) => (
              <li key={t.key}><Link href={`/app/tasks/i/${t.key}`} className="flex gap-3 px-4 py-2.5 text-[13px] hover:bg-surface-2/60">
                <span className="num font-medium text-muted">{t.key}</span><span className="min-w-0 flex-1 truncate">{t.title}</span><span className="num flex shrink-0 items-center gap-1.5 text-danger"><AlertTriangle size={13} aria-label="Gecikmiş" />{fmtDate(t.due_date)}</span>
              </Link></li>))}
          </ul>
        </section>)}
    </div>
  );
}
