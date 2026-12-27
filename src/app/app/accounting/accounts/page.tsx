import Link from 'next/link';
import { Search } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Empty, Field, FilterChips, Section, StatusTabs, MoreFields } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { accPerms, balanceText, BUCKETS, money, PARTY_KIND_TR } from '@/lib/accounting';
import { NoAccess } from '../nav';
import { saveParty } from '../actions';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import { findWords } from '@/lib/find-words';

type SP = { all?: string; tur?: string; q?: string; bakiye?: string; yeni?: string };

/** Account cards: customer, vendor, subcontractor, staff. Balance and aging (0-30 / 31-60 / 61-90 / 90+). */
export default async function Cariler(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const P = await accPerms(supabase);
  if (!P.view && !P.party) return <div><PageHead title={tx('Accounts')} /><NoAccess /></div>;
  let q = supabase.from('v_acc_party_balances').select('*').order('name').limit(1000);
  if (sp.tur && PARTY_KIND_TR[sp.tur]) q = q.eq('kind', sp.tur);
  q = findWords(q, sp.q, ['name', 'code', 'tax_no']);
  const [{ data: rows, error }, { data: aging }, { data: vendors }] = await Promise.all([
    q, supabase.from('v_acc_aging').select('party_id, side, bucket, open_amount, currency'),
    sp.yeni ? supabase.from('vendors').select('id, name').neq('status', 'candidate').order('name') : Promise.resolve({ data: [] as any[] }),
  ]);
  const shown = ((rows ?? []) as any[]).filter((r) => sp.bakiye !== '1' || Math.abs(Number(r.balance)) > 0.005);
  const age = new Map<string, Record<string, number>>();
  for (const a of (aging ?? []) as any[]) {
    if (!a.party_id || a.currency !== 'TRY') continue;
    const m = age.get(a.party_id) ?? {}; m[a.bucket] = (m[a.bucket] ?? 0) + Number(a.open_amount) * (a.side === 'payable' ? -1 : 1); age.set(a.party_id, m);
  }
  const link = (patch: Partial<SP>) => { const u = new URLSearchParams(Object.entries({ ...sp, ...patch }).filter(([, v]) => v) as [string, string][]); return `/app/accounting/accounts?${u}`; };
  const cur = sp.tur && PARTY_KIND_TR[sp.tur] ? sp.tur : '';
  return (
    <div>
      <PageHead title={tx('Accounts')} kicker={tx('Accounting · account cards, balances, ageing')}
        sub={tx('Vendor and subcontractor accounts open automatically with their first invoice. A client account is linked to the contract, or opens under the client name with the first sales invoice.')}>
        {P.party && <Link href={link({ yeni: '1' })} className="btn-gold">{tx('New account')}</Link>}
      </PageHead>
      <div className="space-y-3 p-4 sm:p-6">
        {sp.yeni && P.party && (
          <Section title={tx('New account card')} action={<Link href={link({ yeni: undefined })} className="text-[12px] text-muted hover:text-ink">{tx('Close')}</Link>}>
            <form action={saveParty} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label={tx('Name / title')} required><input name="name" required className="input" /></Field>
              <Field label={tx('Type')}><select name="kind" className="input">{Object.entries(PARTY_KIND_TR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
              <Field label={tx('Code')} hint={tx('Left empty, one like CR-00001 is assigned')}><input name="code" className="input" /></Field>
              <Field label={tx('Tax no. / national ID')}><input name="tax_no" className="input" /></Field>
              <Field label={tx('Payment term (days)')}><input name="payment_days" inputMode="numeric" className="input" /></Field>
              <Field label="IBAN"><input name="iban" className="input" /></Field>
              <MoreFields what={[tx('Vendor record'), tx('Tax office'), tx('Email'), tx('Phone'), tx('Address')].join(', ')}>
                <Field label={tx('Vendor record')}><select name="vendor_id" className="input"><option value="">—</option>{(vendors ?? []).map((v: any) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
                <Field label={tx('Tax office')}><input name="tax_office" className="input" /></Field>
                <Field label={tx('Email')}><input name="email" type="email" className="input" /></Field>
                <Field label={tx('Phone')}><input name="phone" className="input" /></Field>
                <Field label={tx('Address')} wide><input name="address" className="input" /></Field>
              </MoreFields>
              <div className="sm:col-span-2 lg:col-span-4"><button className="btn-gold">{tx('Save')}</button></div>
            </form>
          </Section>)}
        <StatusTabs cur={cur} href={(k) => link({ tur: k || undefined })} tabs={[{ k: '', l: tx('All') }, ...Object.entries(PARTY_KIND_TR).map(([k, l]) => ({ k, l }))]} />
        <div className="flex flex-wrap items-center gap-2">
          <form className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-border bg-canvas px-2.5 sm:max-w-sm">
            {Object.entries(sp).filter(([k, v]) => v && k !== 'q').map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
            <Search size={15} className="text-muted" /><input name="q" defaultValue={sp.q ?? ''} placeholder={tx('Name, code or tax no.…')} className="w-full bg-transparent py-2 text-sm outline-none" />
          </form>
          <Link href={link({ bakiye: sp.bakiye === '1' ? undefined : '1' })} className={`btn-ghost !py-2 ${sp.bakiye === '1' ? 'border-gold/60 text-gold' : ''}`}>{tx('With balance only')}</Link>
        </div>
        <FilterChips chips={sp.q ? [{ label: <>{tx('Search:')} <b>{sp.q}</b></>, href: link({ q: undefined }) }] : []} clear="/app/accounting/accounts" />
        {error && <p className="text-sm text-danger">{tx('Could not read the list: {message}', { message: error.message })}</p>}
        <div className="card overflow-x-auto">
          <table className="tbl min-w-full">
            <thead><tr><th>{tx('Code')}</th><th>{tx('Name')}</th><th>{tx('Type')}</th><th className="text-end">{tx('Debit')}</th><th className="text-end">{tx('Credit')}</th><th className="text-end">{tx('Balance')}</th>{BUCKETS.map(([k, l]) => <th key={k} className="text-end whitespace-nowrap">{l}</th>)}</tr></thead>
            <tbody>{firstRows(shown, sp).map((r) => { const a = age.get(r.id) ?? {}; return (
              <tr key={r.id} className={r.is_active ? '' : 'text-muted'}>
                <td className="code">{r.code}</td>
                <td><Link href={`/app/accounting/accounts/${r.id}`} className="hover:text-gold">{r.name}</Link></td>
                <td>{PARTY_KIND_TR[r.kind]}</td>
                <td className="text-end tabular-nums">{money(r.debit, true)}</td><td className="text-end tabular-nums">{money(r.credit, true)}</td>
                <td className="text-end tabular-nums font-medium">{balanceText(Number(r.balance))}</td>
                {BUCKETS.map(([k]) => <td key={k} className={`text-end tabular-nums ${k === '90+' && a[k] ? 'text-danger' : ''}`}>{a[k] ? money(a[k]) : ''}</td>)}
              </tr>); })}</tbody>
          </table><MoreRows of={shown.length} />
          {!shown.length && <Empty compact title={tx('No accounts')} text={tx('The vendor account opens with the first approved invoice; add customer accounts here.')} />}
        </div>
        <p className="text-[12px] text-muted">{tx('Ageing by due date, TL open items only. Plus: our receivables (sales invoices) · minus: our payables (approved invoices and progress payments).')}</p>
      </div>
    </div>
  );
}
