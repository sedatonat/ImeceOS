import { canWrite } from '@/lib/rights';
import { May } from '@/components/ui';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Pill } from '@/components/ui';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { answerQuestion, issueAddendum, ackAddendum } from '../tender-actions';
import { tx } from '@/lib/tx';
import DateField from '@/components/DateField';

export const catLabel = (k?: string | null) => ({ technical: tx('Technical'), commercial: tx('Commercial'), schedule: tx('Schedule'), contract: tx('Contract'), other: tx('Other') } as Record<string, string>)[k ?? ''] ?? '';
export const CATS = ['technical', 'commercial', 'schedule', 'contract', 'other'];

/** M11: open questions with an answer form (answers go to all bidders without naming the asker), shared FAQ, addenda and acknowledgements. */
export default async function QaRoom({ supabase, rfqId, open, names }: { supabase: SupabaseClient; rfqId: string; open: boolean; names: Record<string, string> }) {
  const may = await canWrite(supabase, ['rfq_messages']);
  const { data: org } = await supabase.rpc('current_org');
  const [{ data: qs }, { data: faq }, { data: ads }, { data: pend }, { data: can }] = await Promise.all([
    supabase.from('rfq_messages').select('id, vendor_id, body, category, created_at, status').eq('rfq_id', rfqId).eq('kind', 'question').eq('status', 'open').order('created_at'),
    supabase.from('v_rfq_qa_public').select('*').eq('rfq_id', rfqId).order('answered_at'),
    supabase.from('rfq_addenda').select('*').eq('rfq_id', rfqId).order('no'),
    supabase.from('v_rfq_addendum_pending').select('addendum_id, vendor_id').eq('rfq_id', rfqId),
    supabase.rpc('has_perm', { p_org: org, p_key: 'procurement.rfq.qa_manage' }),
  ]);
  const canQa = !!can;
  const pendBy = (id: string) => (pend ?? []).filter((p: any) => p.addendum_id === id);
  return (
    <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-2">
      <section className="card space-y-2 p-4">
        <p className="kicker">{tx('Open questions ({a})', { a: (qs ?? []).length })}</p>
        {(qs ?? []).map((q: any) => (
          <May key={q.id} write={may('rfq_messages')}><form key={q.id} action={answerQuestion} className="space-y-1 rounded-lg border border-border/60 p-2">
            <input type="hidden" name="rfq_id" value={rfqId} /><input type="hidden" name="parent_id" value={q.id} />
            <p className="text-[11px] text-muted">{q.vendor_id ? names[q.vendor_id] ?? '—' : tx('All bidders')} · {catLabel(q.category) || tx('No category')} · {fmtDateTime(q.created_at)}</p>
            <p className="text-sm">{q.body}</p>
            {canQa && <><textarea name="body" required rows={2} placeholder={tx('Answer (sent to all bidders, the asker is not named)')} className="input" /><button className="btn-ghost !py-1">{tx('Answer')}</button></>}
          </form></May>))}
        {!(qs ?? []).length && <p className="text-[12px] text-muted">{tx('No open questions.')}</p>}
        <p className="kicker pt-2">{tx('Answers shared with all bidders')}</p>
        {(faq ?? []).map((f: any) => <div key={f.question_id} className="rounded-lg bg-surface-2/50 p-2 text-sm"><p className="text-[11px] text-muted">{catLabel(f.category) || tx('No category')}</p><p>{f.question}</p><p className="mt-1 border-s-2 border-gold ps-2">{f.answer}</p><p className="text-[11px] text-muted">{tx('Authority {a}', { a: f.alias_no ?? '—' })} · {fmtDateTime(f.answered_at)}</p></div>)}
        {!(faq ?? []).length && <p className="text-[12px] text-muted">{tx('No shared answers yet.')}</p>}
      </section>
      <section className="card space-y-2 p-4">
        <p className="kicker">{tx('Addenda ({a})', { a: (ads ?? []).length })}</p>
        {(ads ?? []).map((a: any) => { const p = pendBy(a.id); return (
          <div key={a.id} className="space-y-1 rounded-lg border border-border/60 p-2">
            <div className="flex flex-wrap items-center gap-2"><p className="flex-1 text-sm font-medium">{tx('Addendum {a}', { a: a.no })} · {a.title}</p>{p.length ? <Pill tone="warn">{tx('{a} not acknowledged', { a: p.length })}</Pill> : <Pill tone="ok">{tx('All acknowledged')}</Pill>}</div>
            <p className="text-sm">{a.body}</p>
            <p className="text-[11px] text-muted">{fmtDateTime(a.issued_at)}{a.new_due_date ? ` · ${tx('New closing date {a}', { a: fmtDate(a.new_due_date) })}` : ''}</p>
            {canQa && p.map((x: any) => <form key={x.vendor_id} action={ackAddendum} className="flex items-center gap-2 text-[12px]"><input type="hidden" name="rfq_id" value={rfqId} /><input type="hidden" name="addendum_id" value={a.id} /><input type="hidden" name="vendor_id" value={x.vendor_id} /><span className="flex-1">{names[x.vendor_id] ?? '—'}</span><button className="btn-ghost !py-0.5 text-[12px]">{tx('Acknowledged')}</button></form>)}
            {canQa && p.length > 1 && <form action={ackAddendum}><input type="hidden" name="rfq_id" value={rfqId} /><input type="hidden" name="addendum_id" value={a.id} /><button className="text-[12px] text-gold hover:underline">{tx('Mark all as acknowledged')}</button></form>}
          </div>); })}
        {!(ads ?? []).length && <p className="text-[12px] text-muted">{tx('No addenda.')}</p>}
        {open && canQa && (
          <form action={issueAddendum} className="space-y-2 border-t border-border pt-3">
            <input type="hidden" name="rfq_id" value={rfqId} />
            <p className="kicker">{tx('Issue an addendum')}</p>
            <input name="title" required minLength={3} placeholder={tx('Title')} className="input" />
            <textarea name="body" required rows={3} placeholder={tx('What changes (items added or removed, quantities, criteria, dates)')} className="input" />
            <label className="block text-[11px] text-muted">{tx('New closing date (optional)')}<DateField name="new_due" className="input !py-1" /></label>
            <button className="btn-ghost">{tx('Issue to all invited vendors')}</button>
            <p className="text-[11px] text-muted">{tx('Every invited vendor (inactive ones excepted) must acknowledge it. When the company rule is on, the award waits for all acknowledgements.')}</p>
          </form>
        )}
      </section>
    </div>
  );
}
