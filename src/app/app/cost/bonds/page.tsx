import Link from 'next/link';
import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Empty, Field, FilterChips, Section, StatusPill, StatusTabs, MoreFields, Select } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtMoney } from '@/lib/format';
import { saveBond } from '../procure-fin-actions';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx, L } from '@/lib/tx';
import { dayIst, todayIst } from '@/lib/day';
import { numberInput } from '@/lib/number';
import { percent } from '@/lib/supply-chain';

const TYPES: Record<string, string> = L({ bid: 'Bid bond', advance: 'Advance payment guarantee', performance: 'Performance bond', warranty: 'Warranty bond', retention: 'Retention bond' });
const ST: Record<string, string> = L({ active: 'Active', released: 'Released', called: 'Called', expired: 'Expired' });

/** Bonds & guarantees register (0074): letters of guarantee received from vendors or given to clients; expiry within 30 days is an alert. */
export default async function Bonds(props: { searchParams: Promise<{ all?: string; durum?: string; tur?: string; q?: string; id?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const [{ data: rows }, { data: can }, { data: projects }, { data: vendors }, { data: pos }, { data: contracts }, { data: banks }] = await Promise.all([
    supabase.from('fin_bonds').select('*, projects(job_no), vendors(name), po(number)').order('expiry_date', { ascending: true, nullsFirst: false }).limit(1000),
    supabase.rpc('has_perm', { p_org: org, p_key: 'maliyet.bonds.manage' }),
    supabase.from('projects').select('id, job_no, name').order('job_no'),
    supabase.from('vendors').select('id, name').neq('status', 'candidate').order('name'),
    supabase.from('po').select('id, number').order('created_at', { ascending: false }).limit(500),
    supabase.from('fin_prime_contracts').select('id, number, title').limit(300),
    supabase.from('fn_banks').select('name').eq('is_active', true).eq('kind', 'bank').order('name'),
  ]);
  const today = todayIst(), in30 = dayIst(30);
  const all = (rows ?? []) as any[];
  const soon = (b: any) => b.status === 'active' && b.expiry_date && b.expiry_date <= in30;
  const durum = searchParams.durum ?? 'active';
  const q = (searchParams.q ?? '').toLowerCase();
  const shown = all.filter((b) => (durum === 'all' || (durum === 'soon' ? soon(b) : b.status === durum)) && (!searchParams.tur || b.bond_type === searchParams.tur)
    && (!q || [b.bond_no, b.issuer_bank, b.vendors?.name, b.projects?.job_no, b.po?.number, b.notes].some((x) => String(x ?? '').toLowerCase().includes(q))));
  const sel = all.find((b) => b.id === searchParams.id);
  const n = (s: string) => all.filter((b) => b.status === s).length;
  const qs = (o: Record<string, string | undefined>) => { const u = new URLSearchParams(); const m = { durum: searchParams.durum, tur: searchParams.tur, q: searchParams.q, ...o }; Object.entries(m).forEach(([k, v]) => v && u.set(k, v)); return `?${u}`; };
  const sum = Object.entries(all.filter((b) => b.status === 'active').reduce((a, b) => { a[b.currency] = (a[b.currency] ?? 0) + Number(b.amount); return a; }, {} as Record<string, number>)).map(([c, v]) => `${fmtMoney(v as number)} ${c}`).join(' · ');
  const f = sel ?? {}, issuers = [...new Set([...(banks ?? []).map((b) => b.name as string), ...all.map((b) => b.issuer_bank as string | null).filter((b): b is string => !!b)])];
  return (
    <div>
      <PageHead title={tx('Bonds & guarantees')} kicker={sum ? tx('Active: {sum}', { sum }) : tx('Cost & Finance · letters of guarantee')} />
      <div className="space-y-4 p-4 sm:p-6">
        <StatusTabs cur={durum} href={(k) => qs({ durum: k })} tabs={[{ k: 'active', l: ST.active, n: n('active'), tone: 'ok' }, { k: 'soon', l: tx('Expiring ≤ 30 days'), n: all.filter(soon).length, tone: 'danger' }, { k: 'released', l: ST.released, n: n('released') }, { k: 'called', l: ST.called, n: n('called'), tone: 'warn' }, { k: 'expired', l: ST.expired, n: n('expired') }, { k: 'all', l: tx('Everything'), n: all.length }]} />
        <form className="flex flex-wrap items-center gap-2">
          {searchParams.durum && <input type="hidden" name="durum" value={searchParams.durum} />}
          <input name="q" defaultValue={searchParams.q ?? ''} placeholder={tx('Search: number, bank, vendor, project, PO')} className="input !w-72" />
          <select name="tur" defaultValue={searchParams.tur ?? ''} className="input !w-56"><option value="">{tx('All types')}</option>{Object.entries(TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <button className="btn-ghost">{tx('Show')}</button>
        </form>
        <FilterChips chips={[...(searchParams.tur ? [{ label: TYPES[searchParams.tur], href: qs({ tur: undefined }) }] : []), ...(searchParams.q ? [{ label: `“${searchParams.q}”`, href: qs({ q: undefined }) }] : [])]} clear={qs({ tur: undefined, q: undefined })} />
        <div className="card overflow-x-auto">
          <table className="tbl min-w-full">
            <thead><tr><th>{tx('Type')}</th><th>{tx('Number · bank')}</th><th>{tx('Vendor')}</th><th>{tx('Project · PO')}</th><th className="num">{tx('Amount')}</th><th>{tx('Issued')}</th><th>{tx('Expiry')}</th><th>{tx('Status')}</th></tr></thead>
            <tbody>{firstRows(shown, searchParams).map((b) => (
              <tr key={b.id}>
                <td><Link href={qs({ id: b.id })} className="text-gold hover:underline">{TYPES[b.bond_type]}</Link><span className="block text-[11px] text-muted">{b.direction === 'given' ? tx('Given by us') : tx('Received')}</span></td>
                <td className="code">{b.bond_no ?? '—'}<span className="block text-[11px] text-muted">{b.issuer_bank}</span></td>
                <td>{b.vendors?.name ?? '—'}</td>
                <td className="text-[12px]">{b.projects?.job_no ?? '—'}{b.po_id && <Link href={`/app/orders/${b.po_id}`} className="block code text-gold">{b.po?.number}</Link>}</td>
                <td className="num">{fmtMoney(Number(b.amount))} {b.currency}{b.direction === 'given' && b.commission_pct > 0 && <span className="block text-[11px] text-muted">{tx('commission {p} a year', { p: percent(Number(b.commission_pct), 2) })}</span>}</td>
                <td>{fmtDate(b.issue_date)}</td>
                <td className={soon(b) ? 'font-semibold text-danger' : ''}>{fmtDate(b.expiry_date)}{b.status === 'active' && b.expiry_date && b.expiry_date < today && <span className="block text-[11px]">{tx('past expiry')}</span>}</td>
                <td><StatusPill s={b.status === 'active' ? 'approved' : b.status === 'called' ? 'declined' : 'closed'} label={ST[b.status]} />{b.released_at && <span className="block text-[11px] text-muted">{fmtDate(b.released_at)}</span>}</td>
              </tr>))}</tbody>
          </table><MoreRows of={shown.length} />
          {!shown.length && <Empty title={tx('No bonds or guarantees')} />}
        </div>
        {can && (
          <Section title={sel ? tx('Edit bond') : tx('New bond or guarantee')}>
            <form action={saveBond} key={sel?.id ?? 'new'} className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:items-end">
              {sel && <input type="hidden" name="id" value={sel.id} />}
              <Field label={tx('Type')} required><select name="bond_type" defaultValue={f.bond_type ?? 'performance'} className="input">{Object.entries(TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
              <Field label={tx('Direction')}><select name="direction" defaultValue={f.direction ?? 'received'} className="input"><option value="received">{tx('Received')}</option><option value="given">{tx('Given by us')}</option></select></Field>
              <Field label={tx('Bond number')}><input name="bond_no" defaultValue={f.bond_no ?? ''} className="input" /></Field>
              <Field label={tx('Issuer bank')}><input name="issuer_bank" list="dl-issuer" defaultValue={f.issuer_bank ?? ''} className="input" /><datalist id="dl-issuer">{issuers.map((b) => <option key={b} value={b} />)}</datalist></Field>
              <Field label={tx('Amount')} required><input name="amount" inputMode="decimal" required defaultValue={numberInput(f.amount)} className="input" /></Field>
              <Field label={tx('Currency')}><Select name="currency" defaultValue={f.currency ?? 'TRY'} className="input">{['TRY', 'EUR', 'USD', 'GBP'].map((c) => <option key={c}>{c}</option>)}</Select></Field>
              <Field label={tx('Issue date')}><DateField name="issue_date" defaultValue={f.issue_date ?? ''} /></Field>
              <Field label={tx('Expiry date')}><DateField name="expiry_date" defaultValue={f.expiry_date ?? ''} /></Field>
              <Field label={tx('Project')}><Select name="project_id" defaultValue={f.project_id ?? ''} className="input"><option value="">—</option>{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</Select></Field>
              <Field label={tx('Vendor')}><Select name="vendor_id" defaultValue={f.vendor_id ?? ''} className="input"><option value="">—</option>{(vendors ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select></Field>
              <Field label={tx('Status')}><Select name="status" defaultValue={f.status ?? 'active'} className="input">{Object.entries(ST).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
              <MoreFields what={[tx('Order (PO)'), tx('Client contract'), tx('Released on'), tx('Commission a year, %'), tx('The bank takes it'), tx('Notes')].join(', ')}>
                <Field label={tx('Order (PO)')}><Select name="po_id" defaultValue={f.po_id ?? ''} className="input"><option value="">—</option>{(pos ?? []).map((p) => <option key={p.id} value={p.id}>{p.number}</option>)}</Select></Field>
                <Field label={tx('Client contract')}><Select name="contract_id" defaultValue={f.contract_id ?? ''} className="input"><option value="">—</option>{(contracts ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.number ?? c.title}</option>)}</Select></Field>
                <Field label={tx('Released on')}><DateField name="released_at" defaultValue={f.released_at ?? ''} /></Field>
                <Field label={tx('Commission a year, %')} hint={tx('What the bank takes for a letter given by us; it stands in the weekly cash.')}><input name="commission_pct" inputMode="decimal" defaultValue={numberInput(f.commission_pct)} className="input" /></Field>
                <Field label={tx('The bank takes it')}><select name="commission_every" defaultValue={f.commission_every ?? 3} className="input">{[1, 3, 6, 12].map((m) => <option key={m} value={m}>{m === 1 ? tx('Every month') : m === 12 ? tx('Once a year') : tx('Every {n} months', { n: m })}</option>)}</select></Field>
                <Field label={tx('Notes')} wide><input name="notes" defaultValue={f.notes ?? ''} className="input" /></Field>
              </MoreFields>
              <button className="btn-gold">{tx('Save')}</button>
            </form>
          </Section>
        )}
      </div>
    </div>
  );
}
