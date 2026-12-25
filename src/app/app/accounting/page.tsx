import Link from 'next/link';
import { Banknote, HandCoins, Landmark, TrendingDown, TrendingUp } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Empty, More, Section, Stat, StatGrid, StatusPill } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { accPerms, BUCKETS, JOURNAL_KIND_TR, JOURNAL_STATUS_TR, money, monthStart, todayIso } from '@/lib/accounting';
import { AccNav, NoAccess } from './nav';
import { tx } from '@/lib/tx';

/** Accounting summary: bank / cash balances, receivables, payables, this month's income and expense. */
export default async function Muhasebe() {
  const { supabase } = await requireActive();
  const P = await accPerms(supabase);
  if (!P.view) return <div><PageHead title={tx('Accounting')} /><NoAccess /></div>;
  const today = todayIso(), m0 = monthStart();
  const [{ data: cash }, { data: tb }, { data: month }, { data: aging }, { data: last }] = await Promise.all([
    supabase.from('v_acc_cash_balances').select('*').eq('is_active', true).order('account_code'),
    supabase.rpc('acc_trial_balance', { p_from: '1990-01-01', p_to: today, p_level: 1 }),
    supabase.rpc('acc_income_statement', { p_from: m0, p_to: today }),
    supabase.from('v_acc_aging').select('side, bucket, open_amount, currency'),
    supabase.from('acc_journals').select('id, number, entry_date, description, kind, status').order('created_at', { ascending: false }).limit(8),
  ]);
  const bal = (codes: string[]) => ((tb ?? []) as any[]).filter((r) => codes.includes(r.code)).reduce((a, r) => a + Number(r.close_debit) - Number(r.close_credit), 0);
  const cashTotal = (cash ?? []).reduce((a, c: any) => a + Number(c.balance), 0);
  const recv = bal(['120', '121']), pay = -bal(['320', '321']);
  const inc = ((month ?? []) as any[]).filter((r) => Number(r.amount) > 0).reduce((a, r) => a + Number(r.amount), 0);
  const exp = -((month ?? []) as any[]).filter((r) => Number(r.amount) < 0).reduce((a, r) => a + Number(r.amount), 0);
  const age = (side: string, b: string) => ((aging ?? []) as any[]).filter((x) => x.side === side && x.bucket === b && x.currency === 'TRY').reduce((a, x) => a + Number(x.open_amount), 0);
  const fx = ((aging ?? []) as any[]).some((x) => x.currency !== 'TRY');

  return (
    <div>
      <PageHead title={tx('Accounting')} kicker={tx('Uniform chart of accounts · journal · accounts · bank')} sub={tx('The entry is written automatically when an invoice, progress payment, payment, sales invoice or collection is approved. Manual entries are only for corrections and opening.')}>
        <Link href="/app/accounting/trial-balance" className="btn-ghost">{tx('Trial balance')}</Link>
        <a href={`/app/accounting/entries/csv?bas=${m0}&bit=${today}`} className="btn-ghost">{tx('Journal CSV')}</a>
        {P.post && <Link href="/app/accounting/entries/new" className="btn-gold">{tx('New entry')}</Link>}
      </PageHead>
      <AccNav at="/app/accounting" />
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid cols={5}>
          <Stat label={tx('Bank and cash')} value={money(cashTotal)} icon={Landmark} href="/app/accounting/bank" sub={tx('{length} accounts · TRY', { length: (cash ?? []).length })} />
          <Stat label={tx('Receivables (120–121)')} value={money(recv)} icon={HandCoins} href="/app/accounting/accounts?tur=customer" tone="info" />
          <Stat label={tx('Payables (320–321)')} value={money(pay)} icon={Banknote} href="/app/accounting/accounts?tur=supplier" tone="warn" />
          <Stat label={tx('Income this month')} value={money(inc)} icon={TrendingUp} tone="ok" sub={tx('Class 6 credit balances')} href="/app/accounting/reports" />
          <Stat label={tx('Expense and cost this month')} value={money(exp)} icon={TrendingDown} tone="danger" sub={tx('Class 6 and 7 debit balances')} href="/app/accounting/reports" />
        </StatGrid>

        <div className="grid gap-4 xl:grid-cols-2">
          <Section title={tx('Bank and cash balances')} action={<More href="/app/accounting/bank" />} pad={false}>
            {(cash ?? []).length ? (
              <div className="overflow-x-auto"><table className="tbl min-w-full"><thead><tr><th>{tx('GL account')}</th><th>{tx('Name')}</th><th className="text-end">{tx('Balance (TRY)')}</th><th className="text-end">{tx('FX')}</th></tr></thead>
                <tbody>{(cash ?? []).map((c: any) => <tr key={c.id}><td className="code">{c.account_code}</td><td>{c.name}{c.is_default && <span className="ms-1.5 chip">{tx('default')}</span>}</td><td className="text-end tabular-nums">{money(c.balance)}</td><td className="text-end tabular-nums text-muted">{c.currency !== 'TRY' ? `${money(c.balance_fc)} ${c.currency}` : ''}</td></tr>)}</tbody></table></div>
            ) : <Empty compact title={tx('No bank / cash account')} text={tx('Open at least one account for payments and collections.')} action={<Link href="/app/accounting/bank" className="btn-ghost">{tx('Open account')}</Link>} />}
          </Section>
          <Section title={tx('Ageing')} sub={tx('Open items · TRY{a}', { a: fx ? tx(' (FX items are on the Accounts screen)') : '' })} action={<More href="/app/accounting/accounts" />} pad={false}>
            <div className="overflow-x-auto"><table className="tbl min-w-full"><thead><tr><th /> {BUCKETS.map(([k, l]) => <th key={k} className="text-end">{l}</th>)}</tr></thead>
              <tbody>{[['receivable', tx('Credit')], ['payable', tx('Debit')]].map(([s, l]) => <tr key={s}><td className="font-medium">{l}</td>{BUCKETS.map(([k]) => <td key={k} className={`text-end tabular-nums ${k === '90+' && age(s, k) > 0 ? 'text-danger' : ''}`}>{money(age(s, k), true)}</td>)}</tr>)}</tbody></table></div>
          </Section>
        </div>

        <Section title={tx('Latest entries')} action={<More href="/app/accounting/entries" />} pad={false}>
          {(last ?? []).length ? (
            <div className="overflow-x-auto"><table className="tbl min-w-full"><thead><tr><th>{tx('No.')}</th><th>{tx('Date')}</th><th>{tx('Description')}</th><th>{tx('Type')}</th><th>{tx('Status')}</th></tr></thead>
              <tbody>{(last ?? []).map((j: any) => <tr key={j.id}><td><Link href={`/app/accounting/entries/${j.id}`} className="code text-gold">{j.number}</Link></td><td>{fmtDate(j.entry_date)}</td><td className="max-w-[420px] truncate">{j.description}</td><td>{JOURNAL_KIND_TR[j.kind]}</td><td><StatusPill s={j.status === 'posted' ? 'approved' : 'draft'} label={JOURNAL_STATUS_TR[j.status]} /></td></tr>)}</tbody></table></div>
          ) : <Empty compact title={tx('No entries yet')} text={tx('Entries start with the first approved invoice or progress payment.')} />}
        </Section>
      </div>
    </div>
  );
}
