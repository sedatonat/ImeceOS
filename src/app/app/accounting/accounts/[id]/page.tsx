import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Section, MoreFields, Select } from '@/components/ui';
import { fetchAll } from '@/lib/fetch-all';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { accPerms, balanceText, BUCKETS, money, PARTY_KIND_TR, range } from '@/lib/accounting';
import { NoAccess, RangeBar } from '../../nav';
import { saveParty } from '../../actions';
import { tx } from '@/lib/tx';
import { numberInput } from '@/lib/number';

/** Account card and statement: opening, movements, running balance; open items with their ages. */
export default async function Cari(props: { params: Promise<{ id: string }>; searchParams: Promise<{ bas?: string; bit?: string; duzenle?: string }> }) {
  const sp = await props.searchParams;
  const params = await props.params;
  const { supabase } = await requireActive();
  const P = await accPerms(supabase);
  if (!P.view && !P.party) return <div><PageHead title={tx('Account')} /><NoAccess /></div>;
  const { data: p } = await supabase.from('acc_parties').select('*').eq('id', params.id).maybeSingle();
  if (!p) notFound();
  const { from, to } = range(sp);
  const [{ data: st }, { data: open }, { data: vendor }] = await Promise.all([
    P.view ? fetchAll(() => supabase.rpc('acc_ledger', { p_account: null, p_party: p.id, p_from: from, p_to: to }), null) : Promise.resolve({ data: [] as any[] }),
    supabase.from('v_acc_aging').select('*').eq('party_id', p.id).order('due_date'),
    p.vendor_id ? supabase.from('vendors').select('id, name').eq('id', p.vendor_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const list = (st ?? []) as any[];
  const edit = sp.duzenle === '1' && P.party;
  return (
    <div>
      <PageHead title={p.name} back={{ href: '/app/accounting/accounts', label: tx('Accounts') }}
        meta={<><span className="code">{p.code}</span><span>{PARTY_KIND_TR[p.kind]}</span>{p.tax_no && <span>VKN {p.tax_no}</span>}{vendor && <Link href={`/app/vendors/${vendor.id}`} className="text-gold">{tx('Vendor record →')}</Link>}{!p.is_active && <span className="text-danger">{tx('Inactive')}</span>}</>}>
        {P.party && !edit && <Link href={`/app/accounting/accounts/${p.id}?duzenle=1`} className="btn-ghost">{tx('Edit card')}</Link>}
        {P.receipt && <Link href={`/app/accounting/collections?cari=${p.id}`} className="btn-ghost">{tx('Enter collection')}</Link>}
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        {edit && (
          <Section title={tx('Account card')}>
            <form action={saveParty} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <input type="hidden" name="id" value={p.id} />
              {p.vendor_id && <input type="hidden" name="vendor_id" value={p.vendor_id} />}
              <Field label={tx('Name / title')} required><input name="name" required defaultValue={p.name} className="input" /></Field>
              <Field label={tx('Type')}><Select name="kind" defaultValue={p.kind} className="input">{Object.entries(PARTY_KIND_TR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
              <Field label={tx('Tax no. / national ID')}><input name="tax_no" defaultValue={p.tax_no ?? ''} className="input" /></Field>
              <Field label={tx('Payment term (days)')}><input inputMode="numeric" name="payment_days" defaultValue={numberInput(p.payment_days)} className="input" /></Field>
              <Field label="IBAN"><input name="iban" defaultValue={p.iban ?? ''} className="input" /></Field>
              <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="is_active" defaultChecked={p.is_active} /> {tx('Active')}</label>
              <MoreFields what={[tx('Tax office'), tx('Email'), tx('Phone'), tx('Address'), tx('Note')].join(', ')}>
                <Field label={tx('Tax office')}><input name="tax_office" defaultValue={p.tax_office ?? ''} className="input" /></Field>
                <Field label={tx('Email')}><input name="email" defaultValue={p.email ?? ''} className="input" /></Field>
                <Field label={tx('Phone')}><input name="phone" defaultValue={p.phone ?? ''} className="input" /></Field>
                <Field label={tx('Address')} wide><input name="address" defaultValue={p.address ?? ''} className="input" /></Field>
                <Field label={tx('Note')} wide><input name="note" defaultValue={p.note ?? ''} className="input" /></Field>
              </MoreFields>
              <div className="flex gap-2 sm:col-span-2 lg:col-span-4"><button className="btn-gold">{tx('Save')}</button><Link href={`/app/accounting/accounts/${p.id}`} className="btn-ghost">{tx('Cancel')}</Link></div>
            </form>
          </Section>)}

        <Section title={tx('Open items')} sub={tx('Ageing by due date')} pad={false}>
          {(open ?? []).length ? (
            <div className="overflow-x-auto"><table className="tbl min-w-full"><thead><tr><th>{tx('Document')}</th><th>{tx('Date')}</th><th>{tx('Due date')}</th><th>{tx('Age')}</th><th className="text-end">{tx('Open amount')}</th></tr></thead>
              <tbody>{(open ?? []).map((o: any) => <tr key={o.doc_id}>
                <td>{o.doc_type === 'sales_invoice' ? <Link href={`/app/accounting/sales/${o.doc_id}`} className="text-gold">{o.ref}</Link> : <Link href={`/app/cost/${o.doc_type === 'invoice' ? 'invoices' : 'progress-payments'}/${o.doc_id}`} className="text-gold">{o.ref}</Link>} <span className="text-muted">{o.side === 'receivable' ? tx('credit') : tx('debit')}</span></td>
                <td>{fmtDate(o.doc_date)}</td><td>{fmtDate(o.due_date)}</td>
                <td className={o.bucket === '90+' ? 'text-danger' : o.bucket === 'not_due' ? 'text-muted' : ''}>{BUCKETS.find(([k]) => k === o.bucket)?.[1]}</td>
                <td className="text-end tabular-nums">{money(o.open_amount)} {o.currency}</td></tr>)}</tbody></table></div>
          ) : <Empty compact title={tx('No open items')} />}
        </Section>

        {P.view && <Section title={tx('Account statement')} action={<RangeBar from={from} to={to} />} pad={false}>
          <div className="overflow-x-auto"><table className="tbl min-w-full">
            <thead><tr><th>{tx('Date')}</th><th>{tx('Entry')}</th><th>{tx('GL account')}</th><th>{tx('Description')}</th><th className="text-end">{tx('Debit')}</th><th className="text-end">{tx('Credit')}</th><th className="text-end">{tx('Balance')}</th></tr></thead>
            <tbody>{list.map((r, i) => <tr key={i} className={i === 0 ? 'bg-surface-2/40 font-medium' : ''}>
              <td className="whitespace-nowrap">{fmtDate(r.entry_date)}</td>
              <td>{r.journal_id ? <Link href={`/app/accounting/entries/${r.journal_id}`} className="code text-gold">{r.number}</Link> : ''}</td>
              <td className="code">{r.account_code ?? ''}</td><td className="max-w-[360px] truncate">{r.description}</td>
              <td className="text-end tabular-nums">{money(r.debit, true)}</td><td className="text-end tabular-nums">{money(r.credit, true)}</td>
              <td className="text-end tabular-nums">{balanceText(Number(r.balance))}</td></tr>)}</tbody>
          </table></div>
        </Section>}
      </div>
    </div>
  );
}
