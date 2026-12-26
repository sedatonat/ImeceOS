import { AlertTriangle } from 'lucide-react';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { decisionsOf, kindName, mineRole, mineTitle, whole } from '@/lib/decisions';
import { expiringCertificates, myLateTasks, myReminders } from '@/lib/today';
import { finishReminder } from '@/lib/reminder-actions';
import { fmtDate } from '@/lib/format';
import { Pill } from '@/components/ui';
import { tx } from '@/lib/tx';

/** Rows of decisions on the start page; the rest is one press away. */
const FEW = 5;

/** On sign-in: what waits for this person's decision, their reminders and their own late tasks. Deciding itself is done on the approvals page, where the facts stand. */
export default async function Today() {
  const { supabase, user } = await requireActive();
  const [decisions, tasks, reminders, certificates] = await Promise.all([decisionsOf(supabase), myLateTasks(supabase, user.id), myReminders(supabase, user.id), expiringCertificates(supabase)]);
  if (!decisions.length && !tasks.length && !reminders.length && !certificates) return <p className="mt-6 rounded-2xl border border-ok/40 bg-ok/10 px-5 py-3 text-[13px] text-ok">{tx('You have no pending approval or late task today.')}</p>;
  return (
    <div className="mt-6 grid gap-4">
      {decisions.length > 0 && (
        <section className="rounded-2xl border border-gold/50 bg-surface">
          <p className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 text-[14px] font-semibold"><span>{tx('Waiting for your approval')} <span className="num text-muted">{decisions.length}</span></span><Link href="/app/approvals?v=sent" className="text-[12px] font-normal text-gold hover:underline">{tx('What you sent')} →</Link></p>
          <ul className="divide-y divide-border">
            {decisions.slice(0, FEW).map((m) => (
              <li key={m.kind + m.id}>
                <Link href={`/app/approvals?v=mine&id=${m.kind}-${m.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-surface-2/60">
                  <Pill tone="warn" dot={false}>{kindName(m.kind)}</Pill>
                  <span className="min-w-0 flex-1 basis-52"><span className="block truncate text-[14px]"><span className="text-gold">{m.kind === 'expense' ? m.sender : m.number}</span> · {mineTitle(m)}</span><span className="block text-[12px] text-muted">{[m.role && tx('{role} step', { role: mineRole(m) }), fmtDate(m.since)].filter(Boolean).join(' · ')}</span></span>
                  {m.amount !== null && <span className="num text-[13px]">{whole(m.amount, m.currency ?? '')}</span>}
                </Link>
              </li>))}
          </ul>
          <p className="border-t border-border p-3"><Link href="/app/approvals?v=mine" className="btn-gold">{decisions.length > FEW ? tx('Decide on all {n}', { n: decisions.length }) : tx('Decide')}</Link></p>
        </section>)}
      {certificates > 0 && (
        <Link href="/app/hr/centre" className="rounded-2xl border border-border bg-surface px-4 py-3 text-[14px] hover:border-gold"><b className="num">{certificates}</b> {tx('personnel documents are expiring')} →</Link>)}
      {reminders.length > 0 && (
        <section className="rounded-2xl border border-border bg-surface">
          <p className="border-b border-border px-4 py-3 text-[14px] font-semibold">{tx('Your reminders')} <span className="num text-muted">{reminders.length}</span></p>
          <ul className="max-h-[260px] divide-y divide-border overflow-y-auto">
            {reminders.map((r) => (
              <li key={r.id} className="flex items-center gap-3 px-4 py-2.5 text-[13px]">
                <Link href={r.href} className="min-w-0 flex-1 truncate hover:text-gold">{r.title}</Link><span className="num text-muted">{fmtDate(r.due_date)}</span>
                <form action={finishReminder}><input type="hidden" name="id" value={r.id} /><button className="btn-ghost !px-2 !py-1 text-[12px]">{tx('Done it')}</button></form>
              </li>))}
          </ul>
        </section>)}
      {tasks.length > 0 && (
        <section className="rounded-2xl border border-border bg-surface">
          <p className="border-b border-border px-4 py-3 text-[14px] font-semibold">{tx('Your late tasks')} <span className="num text-muted">{tasks.length}</span></p>
          <ul className="max-h-[260px] divide-y divide-border overflow-y-auto">
            {tasks.map((t) => (
              <li key={t.key}><Link href={`/app/tasks/i/${t.key}`} className="flex gap-3 px-4 py-2.5 text-[13px] hover:bg-surface-2/60">
                <span className="num font-medium text-muted">{t.key}</span><span className="min-w-0 flex-1 truncate">{t.title}</span><span className="num flex shrink-0 items-center gap-1.5 text-danger"><AlertTriangle size={13} aria-label={tx('Task overdue')} />{fmtDate(t.due_date)}</span>
              </Link></li>))}
          </ul>
        </section>)}
    </div>
  );
}
