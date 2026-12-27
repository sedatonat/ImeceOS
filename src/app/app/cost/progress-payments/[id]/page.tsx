import Link from 'next/link';
import { hakedisStamp } from '@/lib/stale';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { Facts, Field, MoreFields, Section, StatusPill, Stepper, flowSteps, StatusMark } from '@/components/ui';
import DateField from '@/components/DateField';
import { requireActive } from '@/lib/session';
import { amountInput, fmtDate, fmtNum, fmtMoney, pctText } from '@/lib/format';
import { hakedisCalc } from '@/lib/cost';
import { saveHakedis, setHakedisStatus } from '../../actions';
import PayDocs from '@/components/PayDocs';
import PayForm from '@/components/PayForm';
import { needsOther } from '@/lib/approval';
import { loadTills } from '@/lib/cash-desk-server';
import { payDocs } from '@/lib/payment-docs';
import { tx, L } from '@/lib/tx';
import { numberInput } from '@/lib/number';

const ST: Record<string, string> = L({ draft: 'Draft', waiting: 'In approval', approved: 'Approved', paid: 'Paid' });

export default async function Hakedis(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const { supabase, user } = await requireActive();
  const { data: h } = await supabase.from('hakedis').select('*, po(id, number, title, currency, vendor_id, project_id, vendors(name))').eq('id', params.id).maybeSingle();
  if (!h) notFound();
  const [{ data: lines }, { data: all }] = await Promise.all([
    supabase.from('v_hakedis_lines').select('*').eq('hakedis_id', h.id).order('item_no'),
    supabase.from('hakedis').select('id, period_no, retention_pct, vat_pct, advance_deduction, price_escalation, other_deductions').eq('po_id', h.po_id).lte('period_no', h.period_no).order('period_no'),
  ]);
  // cumulative payable of the previous period
  const cumEx = (n: number) => (all ?? []).filter((x) => x.period_no <= n).reduce((a, x) => ({ esc: a.esc + Number(x.price_escalation), adv: a.adv + Number(x.advance_deduction), oth: a.oth + Number(x.other_deductions) }), { esc: 0, adv: 0, oth: 0 });
  let prevPayableCum = 0;
  const prevH = (all ?? []).find((x) => x.period_no === h.period_no - 1);
  if (prevH) {
    const { data: pl } = await supabase.from('v_hakedis_lines').select('cum_qty, prev_qty, unit_price').eq('hakedis_id', prevH.id);
    prevPayableCum = hakedisCalc((pl ?? []) as any, prevH as any, cumEx(prevH.period_no), 0).payableCum;
  }
  const c = hakedisCalc((lines ?? []) as any, h as any, cumEx(h.period_no), prevPayableCum);
  const draft = h.status === 'draft';
  const firm = (h as any).po as { vendor_id: string | null; project_id: string | null } | null;
  const [docs, own, { data: pay }, cash] = await Promise.all([
    h.status === 'paid' || !firm ? null : payDocs(supabase, [firm]),
    needsOther(supabase, user.id, [h.status === 'waiting' ? h.created_by : null], 'maliyet.hakedis.decide'),
    h.status === 'approved' ? supabase.from('v_payables').select('paid, open_amount').eq('id', h.id).maybeSingle() : { data: null },
    h.status === 'approved' ? loadTills(supabase) : [],
  ]);
  const cur = (h as any).po?.currency ?? '';
  const N = (v: number) => fmtMoney(v);
  return (
    <div>
      <PageHead title={tx('Progress payment {period_no} · {number}', { period_no: h.period_no, number: (h as any).po?.number })} back={{ href: '/app/cost/progress-payments', label: tx('Progress payments') }} status={<StatusMark s={h.status} label={ST[h.status]} />}
        meta={<><span className="font-medium text-ink">{(h as any).po?.vendors?.name ?? ''}</span><span>{(h as any).po?.title ?? ''}</span><span>{tx('Period end {period_end}', { period_end: fmtDate(h.period_end) })}</span></>}>
        {h.status === 'draft' && <form action={setHakedisStatus}><input type="hidden" name="id" value={h.id} /><input type="hidden" name="to" value="waiting" /><button className="btn-gold">{tx('Send for approval')}</button></form>}
        {h.status === 'waiting' && <>{own ? <span className="self-center text-[13px] text-muted">{tx('You prepared this progress payment, so somebody else approves it.')}</span> : <form action={setHakedisStatus}><input type="hidden" name="id" value={h.id} /><input type="hidden" name="to" value="approved" /><button className="btn-gold">{tx('Approve')}</button></form>}<form action={setHakedisStatus}><input type="hidden" name="id" value={h.id} /><input type="hidden" name="to" value="draft" /><button className="btn-ghost">{tx('Send back for correction')}</button></form></>}
      </PageHead>
      <div className="border-b border-border px-4 py-4 sm:px-6"><Stepper steps={flowSteps(Object.entries(ST) as [string, string][], h.status)} /></div>
      {docs && <div className="px-4 pt-4 sm:px-6"><PayDocs docs={docs.of(firm!.vendor_id, firm!.project_id)} vendorId={firm!.vendor_id} error={docs.error} /></div>}
      {h.status === 'approved' && pay && <div className="px-4 pt-4 sm:px-6"><Section title={tx('Payment')} sub={Number(pay.paid) ? tx('{a} already paid', { a: N(pay.paid) }) : undefined}><PayForm kind="hakedis" id={h.id} open={Number(pay.open_amount)} currency={cur} cash={cash} main /></Section></div>}
      <form action={saveHakedis} className="space-y-4 p-4 sm:p-6">
        <input type="hidden" name="id" value={h.id} />
        <input type="hidden" name="_stamp" value={await hakedisStamp(supabase, h.id)} />
        <div className="card overflow-x-auto p-2">
          <table className="tbl"><thead><tr><th>#</th><th>{tx('Work item')}</th><th>{tx('Unit')}</th><th className="text-end">{tx('Contract quantity')}</th><th className="text-end">{tx('Unit price')}</th><th className="text-end">{tx('Previous cumulative')}</th><th className="text-end">{tx('Cumulative (this progress payment)')}</th><th className="text-end">{tx('This period')}</th><th className="text-end">{tx('Progress %')}</th><th className="text-end">{tx('Cumulative amount')}</th></tr></thead>
            <tbody>{(lines ?? []).map((l) => <tr key={l.id}><td>{l.item_no}</td><td>{l.description}</td><td>{l.unit}</td><td className="text-end">{fmtNum(l.contract_qty, 2)}</td><td className="text-end">{N(l.unit_price)}</td><td className="text-end">{fmtNum(l.prev_qty, 2)}</td>
              <td className="text-end">{draft ? <input name={`q_${l.id}`} defaultValue={numberInput(l.cum_qty)} className="input !w-28 !py-1 text-end" /> : fmtNum(l.cum_qty, 2)}</td>
              <td className="text-end">{fmtNum(Number(l.cum_qty) - Number(l.prev_qty), 2)}</td><td className="text-end">{Number(l.contract_qty) ? pctText(fmtNum((Number(l.cum_qty) / Number(l.contract_qty)) * 100, 0)) : '—'}</td><td className="text-end">{N(Number(l.cum_qty) * Number(l.unit_price))}</td></tr>)}</tbody></table>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {draft ? <div className="card grid content-start gap-3 p-4 sm:grid-cols-2">
            <p className="font-semibold sm:col-span-2">{tx('Period and deductions (for this period)')}</p>
            <Field label={tx('Period start')}><DateField name="period_start" defaultValue={h.period_start ?? ''} className="input" /></Field>
            <Field label={tx('Period end')}><DateField name="period_end" defaultValue={h.period_end ?? ''} className="input" /></Field>
            <Field label={tx('Retention deduction %')}><input name="retention_pct" inputMode="decimal" defaultValue={numberInput(h.retention_pct)} className="input" /></Field>
            <Field label={tx('VAT %')}><input name="vat_pct" inputMode="decimal" defaultValue={numberInput(h.vat_pct)} className="input" /></Field>
            <MoreFields what={tx('advance recovery, price escalation, other deductions, notes')} open={!!(Number(h.advance_deduction) || Number(h.price_escalation) || Number(h.other_deductions))}>
              <Field label={tx('Advance recovery (this period)')}><input name="advance_deduction" inputMode="decimal" defaultValue={amountInput(h.advance_deduction)} className="input" /></Field>
              <Field label={tx('Price escalation (this period)')}><input name="price_escalation" inputMode="decimal" defaultValue={amountInput(h.price_escalation)} className="input" /></Field>
              <Field label={tx('Other deduction (penalty, materials, HSE…)')}><input name="other_deductions" inputMode="decimal" defaultValue={amountInput(h.other_deductions)} className="input" /></Field>
              <Field label={tx('Deduction description')}><input name="deduction_note" defaultValue={h.deduction_note ?? ''} className="input" /></Field>
              <Field label={tx('Notes')} wide><textarea name="notes" defaultValue={h.notes ?? ''} className="input" /></Field>
            </MoreFields>
            <button className="btn-gold sm:col-span-2">{tx('Save and calculate')}</button>
          </div> : <div className="card self-start p-4">
            <p className="mb-3 font-semibold">{tx('Period and deductions (for this period)')}</p>
            <Facts rows={[
              [tx('Period start'), h.period_start && fmtDate(h.period_start)], [tx('Period end'), h.period_end && fmtDate(h.period_end)],
              [tx('Retention deduction %'), pctText(fmtNum(h.retention_pct, 1))], [tx('VAT %'), pctText(fmtNum(h.vat_pct, 1))],
              [tx('Advance recovery (this period)'), Number(h.advance_deduction) ? N(h.advance_deduction) : null], [tx('Price escalation (this period)'), Number(h.price_escalation) ? N(h.price_escalation) : null],
              [tx('Other deduction (penalty, materials, HSE…)'), Number(h.other_deductions) ? N(h.other_deductions) : null], [tx('Deduction description'), h.deduction_note], [tx('Notes'), h.notes],
            ]} />
          </div>}
          <div className="card p-4">
            <p className="mb-2 font-semibold">{tx('Progress payment summary (')}{cur})</p>
            <div className="overflow-x-auto"><table className="tbl"><tbody>
              {[[tx('Cumulative work amount'), c.cumGross], [tx('Previous cumulative work'), c.prevGross], [tx('Work this period'), c.periodGross], [tx('+ Price escalation (cumulative)'), cumEx(h.period_no).esc], [tx('+ VAT (cumulative)'), c.vat], [tx('− Retention (cumulative)'), c.retention], [tx('− Advance recovery (cumulative)'), cumEx(h.period_no).adv], [tx('− Other deductions (cumulative)'), cumEx(h.period_no).oth], [tx('= Cumulative payable'), c.payableCum], [tx('− Payable in previous progress payments'), prevPayableCum]].map(([l, v]) => <tr key={l as string}><td>{l}</td><td className="text-end">{N(v as number)}</td></tr>)}
              <tr className="text-lg font-semibold"><td>{tx('Payable on this progress payment')}</td><td className="text-end text-gold">{N(c.payable)}</td></tr>
            </tbody></table></div>
            {draft && <p className="mt-2 text-[12px] text-muted">{tx('Cumulative quantity cannot go below the previous progress payment or exceed the contract quantity by more than 10%. The preparer cannot approve (segregation of duties).')}</p>}
          </div>
        </div>
      </form>
    </div>
  );
}
