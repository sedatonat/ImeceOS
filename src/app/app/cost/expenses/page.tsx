import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Section, Stat, StatGrid, StatusPill, StatusTabs } from '@/components/ui';
import { requireActive, displayName } from '@/lib/session';
import { CATEGORY } from '@/lib/expense';
import { fmtDate, fmtMoney } from '@/lib/format';
import ConfirmButton from '@/components/ConfirmButton';
import { addExpense, addReceipt, decideExpense, withdrawExpense } from './actions';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx, L } from '@/lib/tx';

const ST: Record<string, string> = L({ pending: 'Pending approval', approved: 'Payable', paid: 'Paid', rejected: 'Rejected' });

/** Expense claim: the person records what they paid out of pocket, an authorised user approves and marks it paid. */
export default async function Expenses(props: { searchParams: Promise<{ all?: string; durum?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase, user } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const [{ data: rows }, { data: decides }, { data: projects }, { data: people }, { data: files }] = await Promise.all([
    supabase.from('exp_claims').select('*').order('created_at', { ascending: false }).limit(500),
    supabase.rpc('has_perm', { p_org: org, p_key: 'maliyet.expenses.decide' }),
    supabase.from('projects').select('id, job_no, name').order('job_no'),
    supabase.from('profiles').select('id, first_name, last_name, email'),
    supabase.from('attachments').select('id, doc_id, file_name').eq('doc_type', 'exp_claim').order('created_at'),
  ]);
  const receipts = (id: string) => (files ?? []).filter((a) => a.doc_id === id);
  const all = rows ?? [];
  const durum = searchParams.durum ?? 'pending';
  const shown = all.filter((x) => durum === 'hepsi' || x.status === durum);
  const who = (id: string) => { const p = (people ?? []).find((x) => x.id === id); return p ? displayName(p) : '—'; };
  const total = (s: string) => Object.entries(all.filter((x) => x.status === s).reduce((a, x) => { a[x.currency] = (a[x.currency] ?? 0) + Number(x.amount); return a; }, {} as Record<string, number>)).map(([c, v]) => `${fmtMoney(v as number)} ${c}`).join(' · ') || '0';
  const n = (s: string) => all.filter((x) => x.status === s).length;

  return (
    <div>
      <PageHead title={tx('Expenses')} kicker={decides ? tx('Cost & Finance · all requests') : tx('Cost & Finance · your own requests')} />
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid cols={3}>
          <Stat label={tx('Awaiting approval')} value={total('pending')} href="/app/cost/expenses?durum=pending" />
          <Stat label={tx('Payable')} value={total('approved')} href="/app/cost/expenses?durum=approved" />
          <Stat label={tx('Amount paid')} value={total('paid')} href="/app/cost/expenses?durum=paid" />
        </StatGrid>
        <Section title={tx('New expense')}>
          {/* The form clears after saving (data-reset); on error the input is restored (FormKeeper). */}
          <form action={addExpense} data-reset className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:items-end">
            <Field label={tx('Expense date')} required><DateField name="spent_on" required /></Field>
            <Field label={tx('Type')}><select name="category" className="input">{Object.entries(CATEGORY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label={tx('Amount')} required><input name="amount" inputMode="decimal" required className="input" /></Field>
            <Field label={tx('Currency')}><select name="currency" className="input"><option>TRY</option><option>EUR</option><option>USD</option><option>GBP</option></select></Field>
            <Field label={tx('Description')} required><input name="description" required className="input" placeholder={tx('e.g. Taxi to site')} /></Field>
            <Field label={tx('Project')}><select name="project_id" className="input"><option value="">{tx('— No project —')}</option>{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></Field>
            <Field label={tx('Receipt photo or PDF')} hint={tx('Opens the camera on phones; 10 MB max.')}><input type="file" name="receipt" accept="image/*,application/pdf" className="input file:me-3 file:rounded-full file:border-0 file:bg-surface-2 file:px-3 file:py-1 file:text-[12px] file:text-ink" /></Field>
            <button className="btn-gold">{tx('Send for approval')}</button>
          </form>
        </Section>
        <StatusTabs cur={durum} href={(k) => `/app/cost/expenses?durum=${k}`} tabs={[{ k: 'pending', l: tx('Waiting'), n: n('pending'), tone: 'warn' }, { k: 'approved', l: tx('Payable'), n: n('approved'), tone: 'ok' }, { k: 'paid', l: tx('Amount paid') }, { k: 'rejected', l: tx('Declined'), tone: 'danger' }, { k: 'hepsi', l: tx('Everything') }]} />
        <div className="card overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>{tx('Who')}</th><th>{tx('Date')}</th><th>{tx('Type')}</th><th>{tx('Description')}</th><th>{tx('Project')}</th><th className="num">{tx('Amount')}</th><th>{tx('Entry')}</th><th>{tx('Status')}</th><th /></tr></thead>
            <tbody>{firstRows(shown, searchParams).map((x) => { const mine = x.requested_by === user.id; return (
              <tr key={x.id}>
                <td>{who(x.requested_by)}</td><td>{fmtDate(x.spent_on)}</td><td>{CATEGORY[x.category]}</td><td>{x.description}</td>
                <td>{(projects ?? []).find((p) => p.id === x.project_id)?.job_no ?? '—'}</td>
                <td className="num">{fmtMoney(x.amount)} {x.currency}</td>
                <td className="text-[12px]">
                  {receipts(x.id).map((a, i) => <a key={a.id} href={`/api/file/${a.id}`} target="_blank" rel="noreferrer" className="me-2 text-gold hover:underline" title={a.file_name}>{tx('Receipt{a}', { a: receipts(x.id).length > 1 ? ` ${i + 1}` : '' })}</a>)}
                  {mine && x.status === 'pending' && (
                    <form action={addReceipt} className="inline">
                      <input type="hidden" name="id" value={x.id} />
                      <label className="cursor-pointer text-muted underline-offset-2 hover:text-ink hover:underline focus-within:text-ink focus-within:underline">{receipts(x.id).length ? tx('+ receipt') : tx('Attach receipt')}<input type="file" name="receipt" accept="image/*,application/pdf" className="sr-only" aria-label={tx('Attach receipt')} data-autosubmit /></label>
                    </form>)}
                  {!receipts(x.id).length && !(mine && x.status === 'pending') && <span className="text-muted">—</span>}
                </td>
                <td><StatusPill s={x.status} label={ST[x.status]} />{x.decision_note && <p className="mt-1 max-w-[220px] text-[12px] text-muted">{x.decision_note}</p>}</td>
                <td>
                  <div className="flex justify-end gap-2">
                    {decides && !mine && x.status === 'pending' && <form action={decideExpense} className="flex gap-2"><input type="hidden" name="id" value={x.id} /><button name="status" value="approved" className="btn-ghost !py-1 text-[12px]">{tx('Approve')}</button><ConfirmButton name="status" value="rejected" className="btn-danger !py-1 text-[12px]" title={tx('Reject the expense?')} message={<>{who(x.requested_by)} · {fmtMoney(x.amount)} {x.currency} · “{x.description}{tx('”. Rejection cannot be undone; the person must create a new request.')}</>} confirmLabel={tx('Reject')}>{tx('Reject')}</ConfirmButton></form>}
                    {decides && !mine && x.status === 'approved' && <form action={decideExpense}><input type="hidden" name="id" value={x.id} /><button name="status" value="paid" className="btn-ghost !py-1 text-[12px]">{tx('Paid')}</button></form>}
                    {mine && x.status === 'pending' && <form action={withdrawExpense}><input type="hidden" name="id" value={x.id} /><ConfirmButton className="text-[12px] text-muted hover:text-danger" title={tx('Withdraw the expense request?')} message={tx('The request and attached receipt are deleted; this cannot be undone.')} confirmLabel={tx('Withdraw')}>{tx('Withdraw')}</ConfirmButton></form>}
                  </div>
                </td>
              </tr>); })}</tbody>
          </table><MoreRows of={shown.length} />
          {!shown.length && <Empty compact title={tx('No expenses in this list')} />}
        </div>
      </div>
    </div>
  );
}
