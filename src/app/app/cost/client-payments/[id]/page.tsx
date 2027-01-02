import { canWrite } from '@/lib/rights';
import Link from 'next/link';
import DateField from '@/components/DateField';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { Props, Section, StatusPill, Stepper, flowSteps, StatusMark, May } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, pctText, amountInput } from '@/lib/format';
import { billingCalc, billingOpts, escalationCalc, escWeights, STATUS_TR } from '@/lib/finance';
import { N0 } from '../../nav';
import { saveClientBilling, setClientBillingStatus } from '../../fin-actions';
import BillingLink from '@/app/app/accounting/BillingLink';
import { tx, L } from '@/lib/tx';

const FLOW: [string, string][] = L([['draft', 'Draft'], ['submitted', 'Submitted to client'], ['certified', 'Client approved'], ['paid', 'Collected'], ['rejected', 'Rejected']]);

export default async function IPA(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['fin_client_billings']);
  const { data: b } = await supabase.from('fin_client_billings').select('*, fin_prime_contracts(*), fin_client_billing_lines(id, sov_id, cum_pct)').eq('id', params.id).maybeSingle();
  if (!b) notFound();
  const k = (b as any).fin_prime_contracts;
  const [{ data: sov }, { data: prevB }] = await Promise.all([
    supabase.from('fin_prime_sov').select('*').eq('contract_id', b.contract_id).order('sort').order('code'),
    supabase.from('fin_client_billings').select('id, fin_client_billing_lines(sov_id, cum_pct)').eq('contract_id', b.contract_id).eq('period_no', b.period_no - 1).maybeSingle(),
  ]);
  const prev = new Map(((prevB?.fin_client_billing_lines ?? []) as any[]).map((l) => [l.sov_id, Number(l.cum_pct)]));
  const lines = ((b.fin_client_billing_lines ?? []) as any[]).map((l) => { const s = (sov ?? []).find((x) => x.id === l.sov_id); return { ...l, s, amount: Number(s?.amount ?? 0), cum_pct: Number(l.cum_pct), prev_pct: prev.get(l.sov_id) ?? 0 }; }).sort((a, c) => (a.s?.sort ?? 0) - (c.s?.sort ?? 0) || String(a.s?.code).localeCompare(String(c.s?.code)));
  const opts = billingOpts(k); const wh = opts.withholdingPct;
  const c = billingCalc(lines, b, opts);
  const weights = escWeights(k);
  const idx = (b.escalation_indices ?? {}) as Record<string, number>;
  const esc = escalationCalc(c.periodGross, Number(k?.escalation_b ?? 0.9), weights, idx);
  const edit = b.status === 'draft';
  const no = `IPA-${String(b.period_no).padStart(2, '0')}`;
  return (
    <div>
      <PageHead title={`${no} · ${k?.title ?? tx('Client progress payment')}`} back={{ href: `/app/cost/client-payments?p=${k?.project_id}`, label: tx('Client progress payment') }} status={<StatusMark s={b.status} label={STATUS_TR[b.status]} />} meta={<><span>{tx('Period end {period_end}', { period_end: fmtDate(b.period_end) })}</span><span>{k?.client_name}</span><span>{k?.currency}</span></>}>
        {b.status === 'draft' && <May write={may('fin_client_billings')}><form action={setClientBillingStatus}><input type="hidden" name="id" value={b.id} /><input type="hidden" name="to" value="submitted" /><button className="btn-gold">{tx('Submit to client')}</button></form></May>}
        {['submitted', 'rejected'].includes(b.status) && <May write={may('fin_client_billings')}><form action={setClientBillingStatus}><input type="hidden" name="id" value={b.id} /><input type="hidden" name="to" value="draft" /><button className="btn-ghost">{tx('Return to draft')}</button></form></May>}
      </PageHead>
      <div className="border-b border-border px-4 py-4 sm:px-6"><Stepper steps={flowSteps(FLOW, b.status)} /></div>
      <May write={may('fin_client_billings')}><form action={saveClientBilling} className="grid gap-5 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <input type="hidden" name="id" value={b.id} />
        <Section title={tx('Progress payment schedule lines')} sub={edit ? tx('Enter cumulative completion % · cannot go below the previous progress payment') : tx('Locked (not a draft)')} pad={false}>
          <div className="overflow-x-auto"><table className="tbl min-w-full [&_td]:px-2 [&_th]:px-2"><thead><tr><th>{tx('Code')}</th><th>{tx('Description')}</th><th>WPS</th><th className="text-end">{tx('Contract')}</th><th className="text-end">{tx('Previous %')}</th><th className="text-end">{tx('Cumulative %')}</th><th className="text-end">{tx('Cumulative amount')}</th><th className="text-end">{tx('This period')}</th></tr></thead>
            <tbody>{lines.map((l) => <tr key={l.id}>
              <td className="code">{l.s?.code}{l.s?.co_id && <span className="ms-1 chip">PCO</span>}</td><td>{l.s?.description}</td><td className="code">{l.s?.wps_code ?? '—'}</td><td className="text-end tabular-nums">{N0(l.amount)}</td>
              <td className="text-end tabular-nums text-muted">{pctText(l.prev_pct)}</td>
              <td className="text-end">{edit ? <input inputMode="decimal" name={`p_${l.id}`} defaultValue={amountInput(l.cum_pct, 6)} className="input !w-24 !py-1 text-end" /> : <span className="tabular-nums">{pctText(l.cum_pct)}</span>}</td>
              <td className="text-end tabular-nums">{N0((l.amount * l.cum_pct) / 100)}</td><td className="text-end tabular-nums font-semibold">{N0((l.amount * (l.cum_pct - l.prev_pct)) / 100)}</td></tr>)}</tbody>
            <tfoot><tr className="font-semibold"><td colSpan={3}>{tx('Total')}</td><td className="text-end tabular-nums">{N0(lines.reduce((a, l) => a + l.amount, 0))}</td><td /><td /><td className="text-end tabular-nums">{N0(c.cumGross)}</td><td className="text-end tabular-nums">{N0(c.periodGross)}</td></tr></tfoot></table></div>
        </Section>
        <aside className="space-y-4 xl:sticky xl:top-4 xl:self-start">
          <div className="card p-4">
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{tx('GL account')}</p>
            <dl className="grid grid-cols-[1fr_auto] gap-y-1.5 text-[13px]">
              <dt>{tx('Cumulative gross')}</dt><dd className="text-end tabular-nums">{N0(c.cumGross)}</dd>
              <dt>{tx('Previous gross')}</dt><dd className="text-end tabular-nums">− {N0(c.prevGross)}</dd>
              <dt className="font-semibold">{tx('Gross this period')}</dt><dd className="text-end font-semibold tabular-nums">{N0(c.periodGross)}</dd>
              {k?.escalation_enabled && <><dt>{tx('Price escalation{a}{b}', { a: esc.pn ? tx(' (Pn {a})', { a: esc.pn.toFixed(4) }) : '', b: b.escalation_manual ? tx(' · manual') : '' })}</dt><dd className="text-end tabular-nums">+ {N0(c.escalation)}</dd><dt className="font-semibold">{tx('Tax base')}</dt><dd className="text-end font-semibold tabular-nums">{N0(c.base)}</dd></>}
              <dt>{tx('Retention %')}{b.retention_pct}</dt><dd className="text-end tabular-nums">− {N0(c.retention)}</dd>
              <dt>{tx('Advance recovery')}</dt><dd className="text-end tabular-nums">− {N0(Number(b.advance_recovery))}</dd>
              {wh > 0 && <><dt>{tx('Withholding tax {wh}%', { wh })}</dt><dd className="text-end tabular-nums">− {N0(c.withholding)}</dd></>}
              <dt>{tx('Other deduction')}</dt><dd className="text-end tabular-nums">− {N0(Number(b.other_deductions))}</dd>
              <dt>{tx('VAT %')}{b.vat_pct}</dt><dd className="text-end tabular-nums">+ {N0(c.vat)}</dd>
              {opts.vatWhRatio > 0 && <><dt>{tx('VAT withholding')} {k.vat_wh_num}/{k.vat_wh_den} {tx('(paid by client)')}</dt><dd className="text-end tabular-nums">− {N0(c.vatWithheld)}</dd></>}
              <dt className="border-t border-border pt-1.5 font-semibold">{tx('Payable')}</dt><dd className="border-t border-border pt-1.5 text-end text-[16px] font-semibold tabular-nums text-gold">{N0(c.payable)}</dd>
              <dt className="text-muted">{tx('Total retention held')}</dt><dd className="text-end tabular-nums text-muted">{N0(c.retentionCum)}</dd>
            </dl>
          </div>
          {edit ? (
            <div className="card grid gap-2 p-4">
              <label className="text-[11px] text-muted">{tx('Period end')}<DateField name="period_end" defaultValue={b.period_end} className="input" /></label>
              <div className="grid grid-cols-2 gap-2"><label className="text-[11px] text-muted">{tx('Retention %')}<input inputMode="decimal" name="retention_pct" defaultValue={amountInput(b.retention_pct, 6)} className="input" /></label><label className="text-[11px] text-muted">{tx('VAT %')}<input inputMode="decimal" name="vat_pct" defaultValue={amountInput(b.vat_pct, 6)} className="input" /></label></div>
              <label className="text-[11px] text-muted">{tx('Advance recovery (this period)')}<input inputMode="decimal" name="advance_recovery" defaultValue={amountInput(b.advance_recovery, 6)} className="input" /></label>
              <label className="text-[11px] text-muted">{tx('Other deduction (this period)')}<input inputMode="decimal" name="other_deductions" defaultValue={amountInput(b.other_deductions, 6)} className="input" /></label>
              {k?.escalation_enabled && <div className="grid gap-1.5 rounded-xl border border-border p-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">{tx('Price escalation · period indices')}</p>
                {weights.map((w) => <label key={w.code} className="grid grid-cols-[1fr_110px] items-center gap-2 text-[12px]"><span>{w.name} <span className="text-muted">{tx('({weight} · base {base})', { weight: w.weight, base: w.base })}</span></span><input inputMode="decimal" name={`idx_${w.code}`} defaultValue={amountInput(idx[w.code], 6)} placeholder={tx('index')} className="input !py-1 text-end" /></label>)}
                {!esc.ok && !b.escalation_manual && <p className="text-[11px] text-warn">{tx('Calculated once all indices are entered.')}</p>}
                <label className="flex items-center gap-2 text-[12px]"><input type="checkbox" name="escalation_manual" defaultChecked={!!b.escalation_manual} /> {tx('Enter amount manually')}</label>
                <input inputMode="decimal" name="escalation_amount" defaultValue={amountInput(b.escalation_manual ? b.escalation_amount : '', 6)} placeholder={tx('Manual price escalation')} className="input !py-1 text-end" />
              </div>}
              <textarea name="notes" defaultValue={b.notes ?? ''} placeholder={tx('Note')} rows={2} className="input" />
              <button className="btn-gold">{tx('Save')}</button>
            </div>
          ) : <Props title={tx('Records')} rows={[[tx('Certified amount'), b.certified_amount ? N0(Number(b.certified_amount)) : '—'], [tx('Approval date'), fmtDate(b.certified_at)], [tx('Due date'), fmtDate(b.due_date)], [tx('Collection'), b.paid_date ? `${fmtDate(b.paid_date)} · ${N0(Number(b.paid_amount))}` : '—'], [tx('Note'), b.notes ?? '—']]} />}
        </aside>
      </form></May>
      {b.status === 'submitted' && <May write={may('fin_client_billings')}><form action={setClientBillingStatus} className="card mx-4 mb-6 flex flex-wrap items-end gap-2 p-4 sm:mx-6"><input type="hidden" name="id" value={b.id} /><input type="hidden" name="to" value="certified" /><p className="w-full text-[13px] font-semibold">{tx('Client approval (certified)')}</p><label className="text-[11px] text-muted">{tx('Certified payable amount')}<input inputMode="decimal" name="certified_amount" defaultValue={amountInput(Math.round(c.payable), 6)} className="input" /></label><label className="text-[11px] text-muted">{tx('Due date (if empty, period end +')} {k?.payment_days ?? 30} {tx('days)')}<DateField name="due_date" className="input" /></label><button className="btn-gold">{tx('Mark as approved')}</button></form></May>}
      {b.status === 'submitted' && <May write={may('fin_client_billings')}><form action={setClientBillingStatus} className="mx-4 mb-6 sm:mx-6"><input type="hidden" name="id" value={b.id} /><input type="hidden" name="to" value="rejected" /><button className="btn-danger">{tx('Client rejected')}</button></form></May>}
      {b.status === 'certified' && <p className="card mx-4 mb-6 p-4 text-[13px] sm:mx-6"><b>{tx('Collection')}</b> {tx('· First issue the sales invoice from the Accounting box above, then enter the collection')} <Link href="/app/accounting/collections" className="text-gold">{tx('on the Accounting › Collections')}</Link> {tx('screen. When the invoice is fully collected, this progress payment becomes “Collected” automatically and the accounting entry is written.')}</p>}
      <BillingLink billing={b} contract={k} />
    </div>
  );
}
