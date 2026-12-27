import Link from 'next/link';
import { Search } from 'lucide-react';
import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Empty, Field, FilterChips, Section, StatusPill, StatusTabs, MoreFields, Select } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { amountInput, fmtDate } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { accPerms, money, SALES_STATUS_TR, todayIso } from '@/lib/accounting';
import { NoAccess } from '../nav';
import { saveSalesInvoice } from '../actions';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import { findWords } from '@/lib/find-words';

type SP = { all?: string; durum?: string; q?: string; yeni?: string; kopya?: string };

/** Sales invoices: from a client progress payment or manual. An issued invoice writes the 120 / 600 / 391 entry automatically. */
export default async function Satis(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const P = await accPerms(supabase);
  if (!P.view && !P.sales) return <div><PageHead title={tx('Sales invoices')} /><NoAccess /></div>;
  const durum = sp.durum && SALES_STATUS_TR[sp.durum] ? sp.durum : '';
  let q = supabase.from('acc_sales_invoices').select('*, acc_parties(name), projects(job_no)').order('invoice_date', { ascending: false }).order('number', { ascending: false }).limit(500);
  if (durum) q = q.eq('status', durum);
  q = findWords(q, sp.q, ['number', 'description']);
  const [{ data: rows, error }, { data: counts }, { data: parties }, { data: projects }] = await Promise.all([
    q, supabase.from('acc_sales_invoices').select('status'),
    sp.yeni ? supabase.from('acc_parties').select('id, code, name').eq('is_active', true).order('name') : Promise.resolve({ data: [] as any[] }),
    sp.yeni ? supabase.from('projects').select('id, job_no, name').eq('is_active', true).order('job_no') : Promise.resolve({ data: [] as any[] }),
  ]);
  // "Copy as new" on an invoice: the same client, text and price; dates and deductions belong to the new one.
  const { data: old } = sp.yeni && /^[0-9a-f-]{36}$/.test(sp.kopya ?? '') ? await supabase.from('acc_sales_invoices').select('id, party_id, project_id, description, net_amount, vat_pct, vat_amount, vat_withheld, currency').eq('id', sp.kopya!).maybeSingle() : { data: null };
  const share = old && Number(old.vat_amount) > 0 ? String(Math.round((Number(old.vat_withheld) / Number(old.vat_amount)) * 10) / 10) : '0';
  const n = (s: string) => (counts ?? []).filter((c: any) => c.status === s).length;
  const link = (patch: Partial<SP>) => { const u = new URLSearchParams(Object.entries({ ...sp, ...patch }).filter(([, v]) => v) as [string, string][]); return `/app/accounting/sales?${u}`; };
  return (
    <div>
      <PageHead title={tx('Sales invoices')} kicker={tx('Accounting · 120 / 600 / 391')}
        sub={tx('To issue from a client progress payment, use the \'Issue sales invoice\' button on the progress payment screen (after client approval); retention, withholding tax, VAT withholding and advance recovery come from there.')}>
        <Link href="/app/cost/client-payments" className="btn-ghost">{tx('Client progress payments')}</Link>
        {P.sales && <Link href={link({ yeni: '1' })} className="btn-gold">{tx('New sales invoice')}</Link>}
      </PageHead>
      <div className="space-y-3 p-4 sm:p-6">
        {sp.yeni && P.sales && (
          <Section title={tx('New sales invoice (manual)')} action={<Link href={link({ yeni: undefined, kopya: undefined })} className="text-[12px] text-muted hover:text-ink">{tx('Close')}</Link>}>
            <form key={old?.id ?? 'new'} action={saveSalesInvoice} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
              <Field label={tx('Account')} required><Select name="party_id" required defaultValue={old?.party_id ?? ''} className="input"><option value="">—</option>{(parties ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</Select></Field>
              <Field label={tx('Project')}><Select name="project_id" defaultValue={old?.project_id ?? ''} className="input"><option value="">—</option>{(projects ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</Select></Field>
              <Field label={tx('Invoice date')} required><DateField name="invoice_date" defaultValue={todayIso()} required /></Field>
              <Field label={tx('Due date')}><DateField name="due_date" /></Field>
              <Field label={tx('Description')} required wide><input name="description" required defaultValue={old?.description ?? ''} className="input" placeholder={tx('e.g. Extra work fee')} /></Field>
              <Field label={tx('Amount (excl. VAT)')} required><input name="net_amount" required defaultValue={amountInput(old?.net_amount)} inputMode="decimal" className="input text-end" /></Field>
              <Field label={tx('VAT %')}><input name="vat_pct" defaultValue={numberInput(old?.vat_pct ?? 20)} inputMode="decimal" className="input text-end" /></Field>
              <Field label={tx('Currency')}><Select name="currency" defaultValue={old?.currency ?? 'TRY'} className="input"><option>TRY</option><option>EUR</option><option>USD</option><option>GBP</option></Select></Field>
              <MoreFields open={share !== '0'} what={[tx('VAT withholding'), tx('Retention deduction'), tx('Withholding tax'), tx('Advance recovery'), tx('Other deduction')].join(', ')}>
                <Field label={tx('VAT withholding')}><select name="vat_wh_ratio" defaultValue={['0.4', '0.5', '0.7', '0.9'].includes(share) ? share : '0'} className="input"><option value="0">{tx('None')}</option><option value="0.4">{tx('4/10 (construction work)')}</option><option value="0.5">5/10</option><option value="0.7">7/10</option><option value="0.9">9/10</option></select></Field>
                <Field label={tx('Retention deduction')}><input name="retention" inputMode="decimal" className="input text-end" /></Field>
                <Field label={tx('Withholding tax')}><input name="withholding" inputMode="decimal" className="input text-end" /></Field>
                <Field label={tx('Advance recovery')}><input name="advance_recovery" inputMode="decimal" className="input text-end" /></Field>
                <Field label={tx('Other deduction')}><input name="other_deductions" inputMode="decimal" className="input text-end" /></Field>
              </MoreFields>
              <div className="flex gap-2 sm:col-span-2 lg:col-span-4"><button className="btn-ghost">{tx('Save draft')}</button><button name="issue" value="1" className="btn-gold">{tx('Issue and post')}</button></div>
            </form>
          </Section>)}
        <StatusTabs cur={durum} href={(k) => link({ durum: k || undefined })} tabs={[{ k: '', l: tx('All') }, ...Object.entries(SALES_STATUS_TR).map(([k, l]) => ({ k, l, n: n(k), tone: k === 'issued' ? 'warn' as const : k === 'paid' ? 'ok' as const : undefined }))]} />
        <form className="flex max-w-sm items-center gap-2 rounded-lg border border-border bg-canvas px-2.5">
          {durum && <input type="hidden" name="durum" value={durum} />}
          <Search size={15} className="text-muted" /><input name="q" defaultValue={sp.q ?? ''} placeholder={tx('Invoice no. or description…')} className="w-full bg-transparent py-2 text-sm outline-none" />
        </form>
        <FilterChips chips={sp.q ? [{ label: <>{tx('Search:')} <b>{sp.q}</b></>, href: link({ q: undefined }) }] : []} clear="/app/accounting/sales" />
        {error && <p className="text-sm text-danger">{tx('Could not read the list: {message}', { message: error.message })}</p>}
        <div className="card overflow-x-auto">
          <table className="tbl min-w-full">
            <thead><tr><th>{tx('No.')}</th><th>{tx('Date')}</th><th>{tx('Account')}</th><th>{tx('Description')}</th><th className="text-end">{tx('Excl. VAT')}</th><th className="text-end">{tx('To be collected')}</th><th>{tx('Status')}</th></tr></thead>
            <tbody>{firstRows(rows, sp).map((r: any) => (
              <tr key={r.id}>
                <td><Link href={`/app/accounting/sales/${r.id}`} className="code text-gold">{r.number}</Link></td>
                <td className="whitespace-nowrap">{fmtDate(r.invoice_date)}<span className="block text-[12px] text-muted">{tx('Due: {day}', { day: fmtDate(r.due_date) })}</span></td>
                <td>{r.acc_parties?.name}{r.projects?.job_no && <span className="block text-[12px] text-muted">{r.projects.job_no}</span>}</td>
                <td className="min-w-[160px]">{r.description}</td>
                <td className="text-end tabular-nums">{money(r.net_amount)} {r.currency}</td>
                <td className="text-end tabular-nums font-medium">{money(r.receivable)}</td>
                <td><StatusPill s={r.status === 'issued' ? 'pending' : r.status} label={SALES_STATUS_TR[r.status]} /></td>
              </tr>))}</tbody>
          </table><MoreRows of={rows?.length ?? 0} limit={500} />
          {!(rows ?? []).length && <Empty compact title={tx('No sales invoices')} />}
        </div>
      </div>
    </div>
  );
}
