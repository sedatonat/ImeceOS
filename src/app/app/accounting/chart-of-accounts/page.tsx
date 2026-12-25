import Link from 'next/link';
import { Search } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Section } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { accPerms, KIND_TR, PARTY_MODE_TR } from '@/lib/accounting';
import { AccNav, NoAccess } from '../nav';
import { installChart, postMissing, saveAccount, saveRule } from '../actions';
import { tx } from '@/lib/tx';

/** Uniform chart of accounts, opening sub-accounts and automatic entry rules (which transaction posts to which account). */
export default async function HesapPlani({ searchParams: sp }: { searchParams: { q?: string; sinif?: string; duzenle?: string; ok?: string } }) {
  const { supabase } = await requireActive();
  const P = await accPerms(supabase);
  if (!P.view && !P.setup) return <div><PageHead title={tx('Chart of accounts')} /><NoAccess /></div>;
  const [{ data: accounts }, { data: rules }] = await Promise.all([
    supabase.from('acc_accounts').select('id, code, name, kind, is_postable, party_mode, allow_sub, is_active, is_system, parent_id').order('code'),
    supabase.from('acc_posting_rules').select('rule_key, name_tr, acc_accounts(code, name)').order('rule_key'),
  ]);
  const all = (accounts ?? []) as any[];
  const q = (sp.q ?? '').toLocaleLowerCase('tr');
  const shown = all.filter((a) => (!sp.sinif || a.code.startsWith(sp.sinif)) && (!q || a.code.startsWith(q) || a.name.toLocaleLowerCase('tr').includes(q)));
  const ed = all.find((a) => a.id === sp.duzenle);
  const parentOf = (code: string) => all.find((a) => a.id === all.find((x) => x.code === code)?.parent_id);
  return (
    <div>
      <PageHead title={tx('Chart of accounts')} kicker={tx('Accounting · Uniform Chart')}
        sub={tx('Main accounts (3 digits) come from the Turkish Uniform Chart; their codes do not change. For a sub-account type \'main.code\' (e.g. 320.01, 770.01). A main account with sub-accounts cannot be posted to directly.')}>
        {P.setup && <form action={postMissing}><button className="btn-ghost" title={tx('Writes the entries for invoices, progress payments and payments approved before this setup')}>{tx('Write missing entries')}</button></form>}
        {P.setup && !all.length && <form action={installChart}><button className="btn-gold">{tx('Set up standard chart of accounts')}</button></form>}
      </PageHead>
      <AccNav at="/app/accounting/chart-of-accounts" />
      <div className="space-y-4 p-4 sm:p-6">
        {sp.ok && <p className="rounded-lg border border-ok/40 bg-ok/10 px-3 py-2 text-[13px]">{sp.ok}</p>}
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <form className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-border bg-canvas px-2.5 sm:max-w-sm">
                {sp.sinif && <input type="hidden" name="sinif" value={sp.sinif} />}
                <Search size={15} className="text-muted" /><input name="q" defaultValue={sp.q ?? ''} placeholder={tx('Code or name…')} className="w-full bg-transparent py-2 text-sm outline-none" />
              </form>
              {['1', '2', '3', '4', '5', '6', '7'].map((c) => <Link key={c} href={sp.sinif === c ? '/app/accounting/chart-of-accounts' : `/app/accounting/chart-of-accounts?sinif=${c}`} className={`chip ${sp.sinif === c ? 'border-gold/60 text-gold' : ''}`}>{c}</Link>)}
            </div>
            <div className="card overflow-x-auto">
              <table className="tbl min-w-full">
                <thead><tr><th>{tx('Code')}</th><th>{tx('Name')}</th><th>{tx('Type')}</th><th>{tx('Account')}</th><th>{tx('Records')}</th><th /></tr></thead>
                <tbody>{shown.map((a) => (
                  <tr key={a.id} className={a.is_active ? '' : 'text-muted line-through'}>
                    <td><Link href={`/app/accounting/ledger?hesap=${encodeURIComponent(a.code)}`} className={`code text-gold ${a.code.includes('.') ? 'ps-4' : 'font-semibold'}`}>{a.code}</Link></td>
                    <td className={a.code.includes('.') ? 'ps-4' : 'font-medium'}>{a.name}</td>
                    <td className="text-muted">{KIND_TR[a.kind]}</td>
                    <td className="text-muted">{a.party_mode === 'none' ? '' : PARTY_MODE_TR[a.party_mode]}</td>
                    <td className="text-muted">{a.is_postable ? tx('posted to') : tx('to sub-accounts')}</td>
                    <td>{P.setup && <Link href={`/app/accounting/chart-of-accounts?duzenle=${a.id}${sp.sinif ? `&sinif=${sp.sinif}` : ''}`} className="text-[12px] text-muted hover:text-ink">{tx('Edit')}</Link>}</td>
                  </tr>))}</tbody>
              </table>
              {!shown.length && <Empty compact title={all.length ? tx('No matching account') : tx('Chart of accounts is not set up')} />}
            </div>
          </div>

          <aside className="space-y-4">
            {P.setup && (
              <Section title={ed ? tx('Edit · {code}', { code: ed.code }) : tx('New sub-account')}>
                <form action={saveAccount} className="grid gap-3">
                  {ed ? <input type="hidden" name="id" value={ed.id} /> : <Field label={tx('Code')} required hint={tx('e.g. 102.03, 320.01, 740.01')}><input name="code" required className="input" pattern="[1-9][0-9]{2}(\.[0-9A-Za-z]{1,10}){0,3}" /></Field>}
                  <Field label={tx('Name')} required><input name="name" required defaultValue={ed?.name ?? ''} className="input" /></Field>
                  <Field label={tx('Account')}><select name="party_mode" defaultValue={ed?.party_mode ?? (parentOf(ed?.code ?? '')?.party_mode ?? 'none')} className="input">{Object.entries(PARTY_MODE_TR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
                  {ed && <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="is_active" defaultChecked={ed.is_active} /> {tx('Active')}</label>}
                  <div className="flex gap-2"><button className="btn-gold">{tx('Save')}</button>{ed && <Link href="/app/accounting/chart-of-accounts" className="btn-ghost">{tx('Cancel')}</Link>}</div>
                  {ed?.is_system && <p className="text-[12px] text-muted">{tx('Uniform Chart main account: code cannot change and it cannot be deleted.')}</p>}
                </form>
              </Section>)}

            <Section title={tx('Automatic entry rules')} sub={tx('Which account an approved record is posted to')} pad={false}>
              <div className="overflow-x-auto"><table className="tbl min-w-full"><tbody>{(rules ?? []).map((r: any) => (
                <tr key={r.rule_key}>
                  <td className="text-[12px]">{r.name_tr}</td>
                  <td>{P.setup ? (
                    <form action={saveRule} className="flex gap-1"><input type="hidden" name="rule_key" value={r.rule_key} />
                      <input name="account_code" defaultValue={r.acc_accounts?.code} list="rule-codes" className="input !w-24 !py-1 code" /><button className="text-[12px] text-muted hover:text-gold">{tx('Save')}</button></form>
                  ) : <span className="code">{r.acc_accounts?.code}</span>}</td>
                </tr>))}</tbody></table></div>
              <datalist id="rule-codes">{all.filter((a) => a.is_postable && a.is_active).map((a) => <option key={a.code} value={a.code}>{a.name}</option>)}</datalist>
              {!(rules ?? []).length && <Empty compact title={tx('No rules')} />}
            </Section>
          </aside>
        </div>
      </div>
    </div>
  );
}
