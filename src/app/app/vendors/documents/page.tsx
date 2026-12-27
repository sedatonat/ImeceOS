import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { Empty, Pill, Section, Stat, StatGrid, type Tone } from '@/components/ui';
import { APPLIES, docLine, docName, gaps, RULE_KINDS, worst, type DocState, type PayDoc } from '@/lib/payment-docs';
import { fmtDay, fmtNum } from '@/lib/format';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx, L } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { saveRules } from './actions';
import { dayIst } from '@/lib/day';

const TONE: Record<DocState, Tone> = { ok: 'ok', soon: 'warn', expired: 'danger', missing: 'danger' };
const STATE: Record<DocState, string> = L<Record<DocState, string>>({ ok: 'On file', soon: 'Ending soon', expired: 'Expired', missing: 'Not on file' });
const ORDER: DocState[] = ['missing', 'expired', 'soon', 'ok'];

/** Which vendor lacks which document before payment, what is waiting to be paid to them, and which documents are asked for. */
export default async function Page(props: { searchParams: Promise<{ all?: string; f?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const since = dayIst(-90);
  const [checks, open, rules, paid, { data: canRule }] = await Promise.all([
    supabase.rpc('payment_doc_checks'),
    supabase.from('v_payables').select('vendor_id, currency, open_amount').gt('open_amount', 0).limit(1000), supabase.from('payment_doc_rules').select('kind, applies_to'),
    supabase.from('v_paid_with_gaps').select('*').gte('paid_on', since).order('paid_on', { ascending: false }).limit(100),
    supabase.rpc('has_perm', { p_org: org, p_key: 'maliyet.payment_doc_rules.manage' }),
  ]);
  // Only the vendors on this page: one read returns at most 1000 records and the company can have more.
  const ids = Array.from(new Set([...((checks.data ?? []) as any[]), ...(paid.data ?? [])].map((r: any) => r.vendor_id).filter(Boolean))) as string[];
  const vendors = { data: [] as any[], error: null as { message: string } | null };
  for (const r of await Promise.all(Array.from({ length: Math.ceil(ids.length / 150) }, (_, i) => supabase.from('vendors').select('id, name').in('id', ids.slice(i * 150, (i + 1) * 150))))) { vendors.data.push(...(r.data ?? [])); vendors.error ??= r.error; }
  for (const r of [checks, vendors, open, rules, paid]) if (r.error) throw new Error(r.error.message);
  const name = new Map((vendors.data ?? []).map((v: any) => [v.id, v.name as string]));
  const due = new Map<string, Map<string, number>>();   // vendor → currency → open amount
  for (const r of (open.data ?? []) as any[]) { const m = due.get(r.vendor_id) ?? new Map(); m.set(r.currency, (m.get(r.currency) ?? 0) + Number(r.open_amount)); due.set(r.vendor_id, m); }
  const all = ((checks.data ?? []) as { vendor_id: string; docs: PayDoc[] }[]).map((r) => ({ id: r.vendor_id, name: name.get(r.vendor_id) ?? '—', docs: r.docs, state: worst(r.docs), due: due.get(r.vendor_id) }))
    .sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || Number(!!b.due) - Number(!!a.due) || a.name.localeCompare(b.name));
  const only = sp.f === 'all' ? all : all.filter((r) => r.state !== 'ok');
  const on = new Map((rules.data ?? []).map((r: any) => [r.kind as string, r.applies_to as string]));
  const kinds = RULE_KINDS.filter((k) => on.has(k)), bad = all.filter((r) => gaps(r.docs).length);
  const chip = (k: string, label: string) => { const cur = (sp.f === 'all') === (k === 'all'); return <Link href={k === 'all' ? '?f=all' : '?'} aria-current={cur ? 'page' : undefined} className={cur ? 'btn-gold' : 'btn-ghost'}>{label}</Link>; };

  return (
    <div>
      <PageTitle title={tx('Documents before payment')} sub={tx('Who lacks a document you want to see before paying. A gap warns, it does not stop the payment.')}>
        <div className="flex gap-1.5">{chip('', tx('Needs attention'))}{chip('all', tx('All vendors'))}</div>
      </PageTitle>
      <div className="space-y-5 p-4 sm:p-6">
        <StatGrid cols={3}>
          <Stat label={tx('Vendors with a gap')} value={`${bad.length} / ${all.length}`} tone={bad.length ? 'danger' : 'ok'} />
          <Stat label={tx('Of these, waiting to be paid')} value={bad.filter((r) => r.due).length} />
          <Stat label={tx('Ending within 30 days')} value={all.filter((r) => r.docs.some((d) => d.state === 'soon')).length} tone={all.some((r) => r.docs.some((d) => d.state === 'soon')) ? 'warn' : undefined} />
        </StatGrid>

        <section className="card overflow-hidden">
          {only.length ? (
            <div className="overflow-x-auto">
              <table className="tbl min-w-full">
                <thead><tr><th>{tx('Vendor')}</th>{kinds.map((k) => <th key={k}>{docName(k)}</th>)}<th className="num text-end">{tx('Waiting to be paid')}</th></tr></thead>
                <tbody>{firstRows(only, sp).map((r) => (
                  <tr key={r.id}>
                    <td className="min-w-[180px]"><Link href={`/app/vendors/${r.id}`} className="text-gold hover:underline">{r.name}</Link></td>
                    {kinds.map((k) => { const d = r.docs.find((x) => x.kind === k); return <td key={k} className="whitespace-nowrap">{d ? <span title={docLine(d)}><Pill tone={TONE[d.state]}>{STATE[d.state]}</Pill>{d.until && <span className="mt-0.5 block text-[11px] text-muted">{fmtDay(d.until)}</span>}</span> : <span className="text-[12px] text-muted">{tx('not required')}</span>}</td>; })}
                    <td className="num whitespace-nowrap">{r.due ? Array.from(r.due, ([c, v]) => <span key={c} className="block">{fmtNum(v, 0)} {c}</span>) : '—'}</td>
                  </tr>))}</tbody>
              </table><MoreRows of={only.length} />
            </div>
          ) : <Empty title={kinds.length ? tx('Every required document is on file') : tx('No document is required yet')} text={kinds.length ? undefined : tx('Choose below which documents you want to see before paying.')} />}
        </section>

        <div className="grid items-start gap-5 xl:grid-cols-2">
          <Section title={tx('Required documents')} sub={tx('Asked for before every payment')}>
            <form action={saveRules} className="space-y-2">
              {RULE_KINDS.map((k) => (
                <div key={k} className="flex flex-wrap items-center gap-3 text-[13px]">
                  <label className="flex min-w-[220px] flex-1 items-center gap-2"><input type="checkbox" name="kind" value={k} defaultChecked={on.has(k)} disabled={!canRule} />{docName(k)}</label>
                  <select name={`a_${k}`} defaultValue={on.get(k) ?? 'subcontract'} disabled={!canRule} aria-label={tx('{d}: asked from', { d: docName(k) })} className="input !w-auto">{APPLIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                </div>))}
              {canRule ? <button className="btn-gold mt-2">{tx('Save')}</button> : <p className="text-[12px] text-muted">{tx('Finance approvers and administrators can change this list.')}</p>}
            </form>
          </Section>
          <Section title={tx('Paid with a gap')} sub={tx('Last 90 days')}>
            {paid.data?.length ? (
              <ul className="divide-y divide-border text-[13px]">{(paid.data as any[]).map((p) => (
                <li key={p.id} className="py-2"><p className="flex justify-between gap-3"><span className="min-w-0 truncate">{name.get(p.vendor_id) ?? '—'} · {p.ref}</span><span className="num whitespace-nowrap">{fmtNum(p.amount, 0)} {p.currency}</span></p>
                  <p className="text-[12px] text-muted">{fmtDay(p.paid_on)} · {(p.doc_gaps as PayDoc[]).map(docLine).join(' · ')}</p></li>))}</ul>
            ) : <p className="text-[13px] text-muted">{tx('No payment was made with a missing document.')}</p>}
          </Section>
        </div>
      </div>
    </div>
  );
}
