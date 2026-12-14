import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Section, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { accPerms, money } from '@/lib/accounting';
import { AccNav, NoAccess } from '../nav';
import { saveCashAccount } from '../actions';
import { tx } from '@/lib/tx';

/** Bank and cash accounts: each is a sub-account under 100 / 102. Payments and collections choose from here. */
export default async function Banka({ searchParams: sp }: { searchParams: { duzenle?: string } }) {
  const { supabase } = await requireActive();
  const P = await accPerms(supabase);
  if (!P.view && !P.setup) return <div><PageHead title={tx('Bank and cash')} /><NoAccess /></div>;
  const { data: rows, error } = await supabase.from('v_acc_cash_balances').select('*').order('account_code');
  const all = (rows ?? []) as any[];
  const ed = all.find((r) => r.id === sp.duzenle);
  const total = (k: string) => all.filter((r) => r.kind === k && r.is_active).reduce((a, r) => a + Number(r.balance), 0);
  return (
    <div>
      <PageHead title={tx('Bank and cash')} kicker={tx('Accounting · 100 Cash, 102 Banks')}
        sub={tx('Opening a new account creates its sub-account in the chart of accounts (102.01, 102.02 …). The default account is used for payments entered without choosing a bank.')} />
      <AccNav at="/app/accounting/bank" />
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid cols={3}>
          <Stat label={tx('Banks (102)')} value={money(total('bank'))} sub={tx('TRY equivalent')} />
          <Stat label={tx('Cash (100)')} value={money(total('cash'))} sub={tx('TRY equivalent')} />
          <Stat label={tx('Number of accounts')} value={all.filter((r) => r.is_active).length} />
        </StatGrid>
        {error && <p className="text-sm text-danger">{tx('Could not read the list: {message}', { message: error.message })}</p>}
        <div className="card overflow-x-auto">
          <table className="tbl min-w-full">
            <thead><tr><th>{tx('GL account')}</th><th>{tx('Name')}</th><th>{tx('Bank · branch')}</th><th>IBAN</th><th>{tx('Cur.')}</th><th className="text-end">{tx('Balance (TRY)')}</th><th className="text-end">{tx('FX balance')}</th><th /></tr></thead>
            <tbody>{all.map((r) => (
              <tr key={r.id} className={r.is_active ? '' : 'text-muted'}>
                <td><Link href={`/app/accounting/ledger?hesap=${encodeURIComponent(r.account_code)}`} className="code text-gold">{r.account_code}</Link></td>
                <td>{r.name}{r.is_default && <span className="ms-1.5 chip">{tx('default')}</span>}{!r.is_active && <span className="ms-1.5 chip">{tx('inactive')}</span>}</td>
                <td>{[r.bank_name, r.branch].filter(Boolean).join(' · ') || '—'}</td><td className="code">{r.iban ?? '—'}</td><td>{r.currency}</td>
                <td className="text-end tabular-nums">{money(r.balance)}</td>
                <td className="text-end tabular-nums text-muted">{r.currency !== 'TRY' ? money(r.balance_fc) : ''}</td>
                <td>{P.setup && <Link href={`/app/accounting/bank?duzenle=${r.id}`} className="text-[12px] text-muted hover:text-ink">{tx('Edit')}</Link>}</td>
              </tr>))}</tbody>
          </table>
          {!all.length && <Empty compact title={tx('No bank / cash account')} text={tx('Open the first account below.')} />}
        </div>
        {P.setup && (
          <Section title={ed ? tx('Edit · {name}', { name: ed.name }) : tx('New bank / cash account')}>
            <form action={saveCashAccount} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
              {ed && <input type="hidden" name="id" value={ed.id} />}
              {!ed && <Field label={tx('Type')}><select name="kind" className="input"><option value="bank">{tx('Bank (102)')}</option><option value="cash">{tx('Cash (100)')}</option></select></Field>}
              <Field label={tx('Name')} required><input name="name" required defaultValue={ed?.name ?? ''} className="input" placeholder={tx('e.g. Main bank TL')} /></Field>
              <Field label={tx('Bank')}><input name="bank_name" defaultValue={ed?.bank_name ?? ''} className="input" /></Field>
              <Field label={tx('Branch')}><input name="branch" defaultValue={ed?.branch ?? ''} className="input" /></Field>
              <Field label="IBAN"><input name="iban" defaultValue={ed?.iban ?? ''} className="input" /></Field>
              {!ed && <Field label={tx('Currency')}><select name="currency" className="input"><option>TRY</option><option>EUR</option><option>USD</option><option>GBP</option></select></Field>}
              <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="is_default" defaultChecked={!!ed?.is_default} /> {tx('Default')}</label>
              {ed && <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="is_active" defaultChecked={ed.is_active} /> {tx('Active')}</label>}
              <div className="flex gap-2"><button className="btn-gold">{tx('Save')}</button>{ed && <Link href="/app/accounting/bank" className="btn-ghost">{tx('Cancel')}</Link>}</div>
            </form>
          </Section>)}
      </div>
    </div>
  );
}
