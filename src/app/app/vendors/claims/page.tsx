import Link from 'next/link';
import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Empty, FilterChips, Pill, Section, StatusTabs } from '@/components/ui';
import { requireActive, displayName } from '@/lib/session';
import { fmtDate, fmtMoney } from '@/lib/format';
import { CLAIM_KINDS, CLAIM_CLOSED, claimKindLabel, claimStatusLabel, isClaimOpen } from '@/lib/contract';
import { addVendorClaim, setClaimStatus, addReconciliation } from '../claims-actions';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import { todayIst } from '@/lib/day';

/** Vendor claims and offset register (M122, 0097): what vendors owe us, with ageing and a balance per vendor. */
export default async function VendorClaims(props: { searchParams: Promise<{ all?: string; durum?: string; q?: string; tur?: string; vendor?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const cur = searchParams.durum ?? 'open';
  const q = (searchParams.q ?? '').trim().toLowerCase();
  const { data: org } = await supabase.rpc('current_org');
  const today = todayIst();
  const [{ data: rows }, { data: bal }, { data: vendors }, { data: canChange }, { data: canSettle }, { data: people }, { data: recs }] = await Promise.all([
    supabase.from('vendor_claims').select('*, vendors(name), po(number)').order('created_at', { ascending: false }).limit(1000),
    supabase.from('v_vendor_claim_balance').select('*').order('open_amount', { ascending: false }),
    supabase.from('vendors').select('id, name').neq('status', 'candidate').order('name'),
    supabase.rpc('has_perm', { p_org: org, p_key: 'procurement.vendor_claims.change' }),
    supabase.rpc('has_perm', { p_org: org, p_key: 'procurement.vendor_claims.settle' }),
    supabase.from('profiles').select('id, first_name, last_name, email'),
    supabase.from('vendor_reconciliations').select('*, vendors(name)').order('as_of', { ascending: false }).limit(20),
  ]);
  const vName = (id: string) => (vendors ?? []).find((v: any) => v.id === id)?.name ?? '—';
  const who = (id?: string | null) => { const p = (people ?? []).find((x: any) => x.id === id); return p ? displayName(p) : '—'; };
  const all = (rows ?? []).filter((r: any) => (!q || `${r.vendors?.name} ${r.po?.number} ${r.notes}`.toLowerCase().includes(q)) && (!searchParams.tur || r.kind === searchParams.tur) && (!searchParams.vendor || r.vendor_id === searchParams.vendor));
  const openRows = all.filter((r: any) => isClaimOpen(r.status));
  const closedRows = all.filter((r: any) => !isClaimOpen(r.status));
  const list = cur === 'closed' ? closedRows : cur === 'all' ? all : openRows;
  const overdue = openRows.filter((r: any) => r.due_date && r.due_date < today).length;
  const href = (k: string) => `/app/vendors/claims?durum=${k}${q ? `&q=${encodeURIComponent(q)}` : ''}${searchParams.tur ? `&tur=${searchParams.tur}` : ''}${searchParams.vendor ? `&vendor=${searchParams.vendor}` : ''}`;
  const chips = [
    ...(q ? [{ label: `“${q}”`, href: `/app/vendors/claims?durum=${cur}` }] : []),
    ...(searchParams.tur ? [{ label: claimKindLabel(searchParams.tur), href: `/app/vendors/claims?durum=${cur}` }] : []),
    ...(searchParams.vendor ? [{ label: (vendors ?? []).find((v: any) => v.id === searchParams.vendor)?.name ?? '…', href: `/app/vendors/claims?durum=${cur}` }] : []),
  ];
  return (
    <div>
      <PageHead title={tx('Vendor claims')} kicker={tx('Vendors')} />
      <div className="space-y-4 p-4 sm:p-6">
        <StatusTabs cur={cur} href={href} tabs={[{ k: 'open', l: tx('Open'), n: openRows.length, tone: overdue ? 'warn' : undefined }, { k: 'closed', l: tx('Closed'), n: closedRows.length }, { k: 'all', l: tx('All'), n: all.length }]} />
        <form className="flex flex-wrap gap-2"><input type="hidden" name="durum" value={cur} />
          <input name="q" defaultValue={q} placeholder={tx('Search vendor, order or note')} className="input max-w-sm" />
          <select name="tur" defaultValue={searchParams.tur ?? ''} className="input !w-44" aria-label={tx('Claim type')}><option value="">{tx('All types')}</option>{CLAIM_KINDS.map((k) => <option key={k} value={k}>{claimKindLabel(k)}</option>)}</select>
          <button className="btn-ghost">{tx('Search')}</button></form>
        <FilterChips chips={chips} clear={`/app/vendors/claims?durum=${cur}`} />

        {(bal ?? []).length > 0 && (
          <Section title={tx('Open balance by vendor')} sub={overdue ? tx('{n} claims are past their due date', { n: overdue }) : undefined}>
            <div className="-mx-4 overflow-x-auto"><table className="tbl min-w-full"><thead><tr><th>{tx('Vendor')}</th><th>{tx('Ccy')}</th><th className="text-end">{tx('Open')}</th><th className="text-end">{tx('Overdue')}</th><th className="text-end">0–30</th><th className="text-end">31–60</th><th className="text-end">61–90</th><th className="text-end">90+</th></tr></thead>
              <tbody>{(bal ?? []).map((b: any) => (
                <tr key={`${b.vendor_id}${b.currency}`}>
                  <td><Link href={`/app/vendors/claims?durum=open&vendor=${b.vendor_id}`} className="text-gold hover:underline">{vName(b.vendor_id)}</Link><span className="ms-2 text-[11px] text-muted">{b.open_count}</span></td><td className="text-[12px]">{b.currency}</td>
                  <td className="num font-medium">{fmtMoney(b.open_amount)}</td><td className={`num ${Number(b.overdue_amount) > 0 ? 'text-danger' : 'text-muted'}`}>{fmtMoney(b.overdue_amount)}</td>
                  <td className="num">{fmtMoney(b.age_0_30)}</td><td className="num">{fmtMoney(b.age_31_60)}</td><td className="num">{fmtMoney(b.age_61_90)}</td><td className="num">{fmtMoney(b.age_90_plus)}</td>
                </tr>))}</tbody></table></div>
            <p className="mt-2 text-[11px] text-muted">{tx('These amounts are money owed to us. They do not enter the vendor scorecard.')}</p>
          </Section>)}

        {!list.length ? <Empty title={tx('No claims')} /> : (
          <div className="card overflow-x-auto p-3">
            <table className="tbl"><thead><tr><th>{tx('Vendor')}</th><th>{tx('Type')}</th><th>{tx('Order')}</th><th className="text-end">{tx('Amount')}</th><th>{tx('Due')}</th><th>{tx('Status')}</th><th /></tr></thead>
              <tbody>{firstRows(list, searchParams).map((r: any) => (
                <tr key={r.id}>
                  <td>{r.vendors?.name}<span className="block text-[11px] text-muted">{who(r.created_by)} · {fmtDate(r.created_at)}</span></td>
                  <td className="text-[12px]">{claimKindLabel(r.kind)}{r.notes && <span className="block text-muted">{r.notes}</span>}</td>
                  <td className="text-[12px]">{r.po_id ? <Link href={`/app/orders/${r.po_id}`} className="font-mono text-gold">{r.po?.number}</Link> : '—'}</td>
                  <td className="num">{fmtMoney(r.amount)} {r.currency}</td>
                  <td className={`text-[12px] ${isClaimOpen(r.status) && r.due_date && r.due_date < today ? 'text-danger' : ''}`}>{fmtDate(r.due_date)}</td>
                  <td><Pill tone={isClaimOpen(r.status) ? (r.status === 'agreed' ? 'info' : 'warn') : r.status === 'written_off' ? 'danger' : 'ok'}>{claimStatusLabel(r.status)}</Pill>{r.closed_at && <span className="block text-[11px] text-muted">{fmtDate(r.closed_at)}</span>}</td>
                  <td>{isClaimOpen(r.status) && (
                    <form action={setClaimStatus} className="flex flex-wrap gap-1"><input type="hidden" name="id" value={r.id} />
                      {canChange && r.status === 'open' && <button name="status" value="agreed" className="btn-ghost !px-2 !py-1 text-[12px]">{tx('Vendor agreed')}</button>}
                      {canSettle && <><input name="notes" placeholder={tx('Note (required to write off)')} aria-label={tx('Note')} className="input !w-44 !py-1 text-[12px]" />
                        {CLAIM_CLOSED.map((s) => <button key={s} name="status" value={s} className="btn-ghost !px-2 !py-1 text-[12px]">{claimStatusLabel(s)}</button>)}</>}
                    </form>)}</td>
                </tr>))}</tbody></table><MoreRows of={list.length} />
          </div>)}

        {canChange && (
          <form action={addVendorClaim} className="card grid gap-2 p-4 sm:grid-cols-6">
            <p className="kicker sm:col-span-6">{tx('Record a claim')}</p>
            <label className="text-[11px] text-muted sm:col-span-2">{tx('Vendor')}<select name="vendor_id" required className="input mt-1"><option value="">—</option>{(vendors ?? []).map((v: any) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
            <label className="text-[11px] text-muted">{tx('Claim type')}<select name="kind" required className="input mt-1">{CLAIM_KINDS.map((k) => <option key={k} value={k}>{claimKindLabel(k)}</option>)}</select></label>
            <label className="text-[11px] text-muted">{tx('Amount')}<input name="amount" required inputMode="decimal" className="input mt-1" /></label>
            <label className="text-[11px] text-muted">{tx('Ccy')}<select name="currency" className="input mt-1"><option>TRY</option><option>USD</option><option>EUR</option></select></label>
            <label className="text-[11px] text-muted">{tx('Due')}<DateField name="due_date" className="input mt-1" /></label>
            <label className="text-[11px] text-muted sm:col-span-5">{tx('Note')}<input name="notes" className="input mt-1" /></label>
            <button className="btn-gold self-end">{tx('Record claim')}</button>
          </form>)}

        <Section title={tx('Reconciliations')} sub={tx('Our balance against the vendor\'s statement')}>
          {(recs ?? []).length > 0 && <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Vendor')}</th><th>{tx('As of')}</th><th className="text-end">{tx('Our balance')}</th><th className="text-end">{tx('Vendor balance')}</th><th className="text-end">{tx('Difference')}</th></tr></thead>
            <tbody>{(recs ?? []).map((r: any) => <tr key={r.id}><td>{r.vendors?.name}{r.notes && <span className="block text-[11px] text-muted">{r.notes}</span>}</td><td className="text-[12px]">{fmtDate(r.as_of)}</td><td className="num">{fmtMoney(r.our_balance)} {r.currency}</td><td className="num">{fmtMoney(r.vendor_balance)}</td><td className={`num ${Number(r.diff) !== 0 ? 'text-warn' : 'text-ok'}`}>{fmtMoney(r.diff)}</td></tr>)}</tbody></table></div>}
          {canChange && (
            <form action={addReconciliation} className="mt-3 grid gap-2 border-t border-border pt-3 sm:grid-cols-6">
              <label className="text-[11px] text-muted sm:col-span-2">{tx('Vendor')}<select name="vendor_id" required className="input mt-1"><option value="">—</option>{(vendors ?? []).map((v: any) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
              <label className="text-[11px] text-muted">{tx('As of')}<DateField name="as_of" className="input mt-1" /></label>
              <label className="text-[11px] text-muted">{tx('Our balance')}<input name="our_balance" required inputMode="decimal" className="input mt-1" /></label>
              <label className="text-[11px] text-muted">{tx('Vendor balance')}<input name="vendor_balance" required inputMode="decimal" className="input mt-1" /></label>
              <label className="text-[11px] text-muted">{tx('Ccy')}<select name="currency" className="input mt-1"><option>TRY</option><option>USD</option><option>EUR</option></select></label>
              <label className="text-[11px] text-muted sm:col-span-5">{tx('Note')}<input name="notes" className="input mt-1" /></label>
              <button className="btn-ghost self-end">{tx('Save reconciliation')}</button>
            </form>)}
        </Section>
      </div>
    </div>
  );
}
