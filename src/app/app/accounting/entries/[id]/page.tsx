import Link from 'next/link';
import { notFound } from 'next/navigation';
import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Empty, Props, Section, StatusMark } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { accPerms, JOURNAL_KIND_TR, JOURNAL_STATUS_TR, money, SOURCE, todayIso } from '@/lib/accounting';
import { AccNav, NoAccess } from '../../nav';
import { addJournalLine, deleteJournal, deleteJournalLine, postJournal, reverseJournal } from '../../actions';
import { tx, uiLocale } from '@/lib/tx';
import DeleteButton from '@/components/DeleteButton';

/** Entry detail: lines, debit/credit totals; add lines and post a draft, reverse a posted entry. */
export default async function Journal({ params }: { params: { id: string } }) {
  const { supabase } = await requireActive();
  const P = await accPerms(supabase);
  if (!P.view) return <div><PageHead title={tx('Entry')} /><NoAccess /></div>;
  const { data: j } = await supabase.from('acc_journals').select('*').eq('id', params.id).maybeSingle();
  if (!j) notFound();
  const draft = j.status === 'draft';
  const [{ data: lines }, { data: accounts }, { data: parties }, { data: projects }, { data: rev }] = await Promise.all([
    supabase.from('acc_journal_lines').select('*, acc_accounts(code, name), acc_parties(code, name), projects(job_no)').eq('journal_id', j.id).order('line_no'),
    draft ? supabase.from('acc_accounts').select('code, name, party_mode').eq('is_active', true).eq('is_postable', true).order('code') : Promise.resolve({ data: [] as any[] }),
    draft ? supabase.from('acc_parties').select('id, code, name').eq('is_active', true).order('name') : Promise.resolve({ data: [] as any[] }),
    draft ? supabase.from('projects').select('id, job_no, name').order('job_no') : Promise.resolve({ data: [] as any[] }),
    supabase.from('acc_journals').select('id, number').in('id', [j.reversal_of, j.reversed_by].filter(Boolean) as string[]),
  ]);
  const d = (lines ?? []).reduce((a: number, l: any) => a + Number(l.debit), 0);
  const c = (lines ?? []).reduce((a: number, l: any) => a + Number(l.credit), 0);
  const diff = Math.round((d - c) * 100) / 100;
  const num = (id?: string | null) => (rev ?? []).find((r: any) => r.id === id)?.number;
  const src = j.source_table ? SOURCE[j.source_table] : null;
  const editable = draft && P.post && ['manual', 'opening'].includes(j.kind);
  return (
    <div>
      <PageHead title={`${j.number} · ${j.description}`} back={{ href: '/app/accounting/entries', label: tx('Journal vouchers') }}
        status={<StatusMark s={draft ? 'draft' : 'approved'} label={JOURNAL_STATUS_TR[j.status]} />}
        meta={<><span>{fmtDate(j.entry_date)}</span><span>{JOURNAL_KIND_TR[j.kind]}</span>{src && <Link href={src[1](j.source_id)} className="text-gold hover:underline">{src[0]} →</Link>}</>}>
        {editable && <form action={deleteJournal}><input type="hidden" name="id" value={j.id} /><DeleteButton what={`${j.number} · ${j.description}`} className="btn-ghost" whole>{tx('Delete draft')}</DeleteButton></form>}
        {editable && <form action={postJournal}><input type="hidden" name="id" value={j.id} /><button className="btn-gold" disabled={diff !== 0 || (lines ?? []).length < 2}>{tx('Post')}</button></form>}
      </PageHead>
      <AccNav at="/app/accounting/entries" />
      <div className="grid gap-5 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <Section title={tx('Lines')} sub={draft ? (diff === 0 ? tx('Debit = credit: ready to post') : tx('Difference {a} {b}', { a: money(Math.abs(diff)), b: diff > 0 ? tx('excess debit') : tx('excess credit') })) : tx('A posted entry cannot be changed')} pad={false}>
            <div className="overflow-x-auto"><table className="tbl min-w-full">
              <thead><tr><th>#</th><th>{tx('GL account')}</th><th>{tx('Account')}</th><th>{tx('Project · WPS')}</th><th>{tx('Description')}</th><th className="text-end">{tx('Debit')}</th><th className="text-end">{tx('Credit')}</th><th>{tx('FX')}</th>{editable && <th />}</tr></thead>
              <tbody>{(lines ?? []).map((l: any) => (
                <tr key={l.id}>
                  <td className="text-muted">{l.line_no}</td>
                  <td className="whitespace-nowrap"><Link href={`/app/accounting/ledger?hesap=${encodeURIComponent(l.acc_accounts?.code)}`} className="code text-gold">{l.acc_accounts?.code}</Link> {l.acc_accounts?.name}</td>
                  <td>{l.acc_parties ? <Link href={`/app/accounting/accounts/${l.party_id}`} className="hover:text-gold">{l.acc_parties.name}</Link> : '—'}</td>
                  <td className="text-muted">{[l.projects?.job_no, l.wps_code].filter(Boolean).join(' · ') || '—'}</td>
                  <td className="max-w-[280px] truncate">{l.description}</td>
                  <td className="text-end tabular-nums">{money(l.debit, true)}</td>
                  <td className="text-end tabular-nums">{money(l.credit, true)}</td>
                  <td className="text-muted">{l.currency !== 'TRY' ? `${money(l.amount_fc)} ${l.currency} @ ${Number(l.fx_rate).toLocaleString(uiLocale(), { maximumFractionDigits: 4 })}` : ''}</td>
                  {editable && <td><form action={deleteJournalLine}><input type="hidden" name="id" value={l.id} /><input type="hidden" name="journal_id" value={j.id} /><DeleteButton what={`${l.acc_accounts?.code ?? ''} ${l.acc_accounts?.name ?? ''}`} className="text-[12px] text-muted hover:text-danger">{tx('Delete')}</DeleteButton></form></td>}
                </tr>))}</tbody>
              <tfoot><tr className="font-semibold"><td colSpan={5}>{tx('Total')}</td><td className="text-end tabular-nums">{money(d)}</td><td className="text-end tabular-nums">{money(c)}</td><td colSpan={editable ? 2 : 1} className={diff ? 'text-danger' : 'text-ok'}>{diff ? tx('Difference {diff}', { diff: money(diff) }) : tx('Balanced')}</td></tr></tfoot>
            </table></div>
            {!(lines ?? []).length && <Empty compact title={tx('No lines')} text={tx('Enter at least two lines below.')} />}
          </Section>

          {editable && (
            <Section title={tx('Add line')} sub={tx('Enter either a debit or a credit. Select an account card for accounts that require one (120, 320, 159, 340 …).')}>
              <form action={addJournalLine} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
                <input type="hidden" name="journal_id" value={j.id} />
                <label className="text-[11px] text-muted lg:col-span-2">{tx('GL account')}
                  <input name="account_code" list="acc-codes" required className="input" placeholder={tx('e.g. 102.01')} />
                  <datalist id="acc-codes">{(accounts ?? []).map((a: any) => <option key={a.code} value={a.code}>{a.name}{a.party_mode === 'required' ? tx(' · account card required') : ''}</option>)}</datalist>
                </label>
                <label className="text-[11px] text-muted">{tx('Debit')}<input name="debit" inputMode="decimal" className="input text-end" /></label>
                <label className="text-[11px] text-muted">{tx('Credit')}<input name="credit" inputMode="decimal" className="input text-end" /></label>
                <label className="text-[11px] text-muted">{tx('Account')}<select name="party_id" className="input"><option value="">—</option>{(parties ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></label>
                <label className="text-[11px] text-muted">{tx('Project')}<select name="project_id" className="input"><option value="">—</option>{(projects ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></label>
                <label className="text-[11px] text-muted">{tx('Cost centre (WPS)')}<input name="wps_code" className="input" /></label>
                <label className="text-[11px] text-muted">{tx('Description')}<input name="description" className="input" /></label>
                <details className="text-[11px] text-muted lg:col-span-4"><summary className="cursor-pointer">{tx('Foreign currency line')}</summary>
                  <div className="mt-2 grid gap-2 sm:grid-cols-3">
                    <label>{tx('FX')}<select name="currency" className="input"><option>TRY</option><option>EUR</option><option>USD</option><option>GBP</option></select></label>
                    <label>{tx('Rate')}<input name="fx_rate" inputMode="decimal" className="input" /></label>
                    <label>{tx('FX amount')}<input name="amount_fc" inputMode="decimal" className="input" /></label>
                  </div>
                  <p className="mt-1">{tx('Debit / credit is always entered in TL; FX data is for statements and export.')}</p>
                </details>
                <div className="lg:col-span-4"><button className="btn-ghost">{tx('Add the line')}</button></div>
              </form>
            </Section>
          )}
        </div>
        <aside className="space-y-4 xl:sticky xl:top-4 xl:self-start">
          <Props title={tx('Entry')} rows={[
            [tx('Number'), j.number], [tx('Date'), fmtDate(j.entry_date)], [tx('Type'), JOURNAL_KIND_TR[j.kind]], [tx('Status'), JOURNAL_STATUS_TR[j.status]],
            [tx('Posted at'), j.posted_at ? fmtDateTime(j.posted_at) : '—'],
            [tx('Corrects entry'), j.reversal_of ? <Link key="o" href={`/app/accounting/entries/${j.reversal_of}`} className="text-gold">{num(j.reversal_of)}</Link> : '—'],
            [tx('Reversed by'), j.reversed_by ? <Link key="r" href={`/app/accounting/entries/${j.reversed_by}`} className="text-gold">{num(j.reversed_by)}</Link> : '—'],
          ]} />
          {!draft && !j.reversed_by && j.kind !== 'reversal' && P.post && (
            <form action={reverseJournal} className="card grid gap-2 p-4">
              <p className="text-[13px] font-semibold">{tx('Reversal entry')}</p>
              <p className="text-[12px] text-muted">{tx('The same lines are written to a new entry with debit and credit swapped. The date must be in an open period.')}</p>
              <input type="hidden" name="id" value={j.id} />
              <label className="text-[11px] text-muted">{tx('Date')}<DateField name="date" defaultValue={todayIso()} /></label>
              <input name="note" className="input" placeholder={tx('Reason')} />
              <button className="btn-danger">{tx('Create reversal entry')}</button>
            </form>
          )}
          {j.kind === 'auto' && <p className="text-[12px] text-muted">{tx('Comes from an automatic entry source. If a correction is needed, cancel the source (invoice, progress payment, payment) or close this entry with a reversal and enter one manually.')}</p>}
        </aside>
      </div>
    </div>
  );
}
