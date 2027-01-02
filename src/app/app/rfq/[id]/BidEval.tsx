import type { SupabaseClient } from '@supabase/supabase-js';
import { Pill, Section, Select } from '@/components/ui';
import { amountInput, fmtNum, fmtMoney, fmtRate } from '@/lib/format';
import { rateFn } from '@/lib/cost';
import { evaluateBids, pickSettings, type BidRow } from '@/lib/bid-eval';
import { saveBidEvalPolicy, saveBidEvalSettings, saveBidEvalVendor, saveQuotePolicy } from '../eval-actions';
import { addAdjustment, removeAdjustment } from '../tender-actions';
import { tx } from '@/lib/tx';
import { fmtDate } from '@/lib/format';
import { BIDDING } from '@/lib/grids';
import { numberInput } from '@/lib/number';
import DeleteButton from '@/components/DeleteButton';

type Bidder = { vendor_id: string; name: string; currency: string | null; lead_days: number | null; payment_terms: string | null; tech_result: string | null; total: number };

const ADJ_KINDS = ['incoterm_gap', 'packaging', 'scope_gap', 'quality', 'payment_term', 'other'];
const ADJ_KIND = (k: string) => ({ incoterm_gap: tx('Incoterm gap'), packaging: tx('Packaging'), scope_gap: tx('Scope gap (estimated price)'), quality: tx('Quality'), payment_term: tx('Payment term'), other: tx('Other') } as Record<string, string>)[k] ?? k;
const GATE = (g: BidRow['gate']) => ({
  ok: tx('Qualified'), rejected: tx('Technically not acceptable'), below_min: tx('Below minimum technical score'), no_score: tx('No technical score'), no_price: tx('No price'),
})[g];

/** Weighted bid evaluation + TCO (0081). Reads its own inputs; the existing bid tab stays as it is. */
export default async function BidEval({ supabase, rfqId, bidders }: { supabase: SupabaseClient; rfqId: string; bidders: Bidder[] }) {
  const { data: org } = await supabase.rpc('current_org');
  const [{ data: pol }, { data: ev }, { data: inp }, rate, { data: canEdit }, { data: canPolicy }, { data: adjs }] = await Promise.all([
    supabase.from('bid_eval_policy').select('*').maybeSingle(),
    supabase.from('rfq_bid_eval').select('*').eq('rfq_id', rfqId).maybeSingle(),
    supabase.from('rfq_bid_eval_vendors').select('*').eq('rfq_id', rfqId),
    rateFn(supabase),
    supabase.rpc('has_perm', { p_org: org, p_key: 'procurement.bid_eval.change' }),
    supabase.rpc('has_perm', { p_org: org, p_key: 'procurement.bid_eval.policy' }),
    supabase.from('rfq_bid_adjustments').select('*').eq('rfq_id', rfqId).order('created_at'),
  ]);
  // Criteria lock (0092) and quote rule (0093).
  const { data: rq } = await supabase.from('rfq_r').select('criteria_locked_at, project_id').eq('id', rfqId).maybeSingle();
  const [{ data: qps }, { data: canQuote }] = await Promise.all([
    supabase.from('proc_quote_policy').select('*'),
    supabase.rpc('has_perm', { p_org: org, p_key: 'procurement.quote_policy.change' }),
  ]);
  const qpCompany = (qps ?? []).find((x: any) => !x.project_id);
  const qpProject = rq?.project_id ? (qps ?? []).find((x: any) => x.project_id === rq.project_id) : null;
  const qp: any = qpProject ?? qpCompany ?? null;
  const locked = !!rq?.criteria_locked_at;
  const ro = !canEdit || locked;
  const S = pickSettings(ev, pol);
  const cur = ev?.currency ?? 'TRY';
  // Default conversion: latest rates via TRY; a rate entered on the bidder row wins.
  const autoFx = (c: string | null) => { const a = rate(c ?? 'TRY'), b = rate(cur); return a > 0 && b > 0 ? a / b : 0; };
  const I = new Map((inp ?? []).map((x: any) => [x.vendor_id, x]));
  const rows = evaluateBids(bidders.map((b) => {
    const x: any = I.get(b.vendor_id) ?? {};
    const fx = x.fx_rate ? Number(x.fx_rate) : (b.currency ?? 'TRY') === cur ? 1 : autoFx(b.currency);
    return {
      vendor_id: b.vendor_id, price: b.total, fx, freight: x.freight, duty: x.duty, installation: x.installation, warranty_credit: x.warranty_credit, other_adjust: x.other_adjust,
      advance_pct: x.advance_pct, advance_months: x.advance_months ?? (b.lead_days ? Math.round((b.lead_days / 30) * 10) / 10 : 0),
      tech_rejected: b.tech_result === 'rejected', tech_score: x.tech_score == null ? null : Number(x.tech_score),
    };
  }), S);
  const name = (id: string) => bidders.find((b) => b.vendor_id === id)?.name ?? '—';
  const byW = rows.filter((r) => r.rankWeighted).sort((a, b) => a.rankWeighted! - b.rankWeighted!);
  const byT = rows.filter((r) => r.rankTco).sort((a, b) => a.rankTco! - b.rankTco!);
  const out = rows.filter((r) => !r.qualified);
  const N = (v: number | null | undefined) => (v == null ? '—' : fmtNum(v)), A = (v: number | null | undefined) => (v == null ? '—' : fmtMoney(v));
  const missingFx = rows.some((r) => !(r.fx > 0));

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title={tx('Evaluation settings for this RFQ')} sub={<>{ev ? tx('Saved for this RFQ') : tx('Company default in use; saving keeps a copy for this RFQ')}{locked && <span className="ms-2"><Pill tone="warn">{tx('Criteria locked (first quote: {a})', { a: fmtDate(rq!.criteria_locked_at) })}</Pill></span>}</>}>
          <form action={saveBidEvalSettings} className="grid gap-2 sm:grid-cols-5">
            <input type="hidden" name="rfq_id" value={rfqId} />
            <label className="text-[11px] text-muted">{tx('Technical weight')}<input inputMode="decimal" name="technical_weight" defaultValue={amountInput(S.technical_weight, 6)} className="input !py-1" disabled={!canEdit} readOnly={locked} /></label>
            <label className="text-[11px] text-muted">{tx('Commercial weight')}<input inputMode="decimal" name="commercial_weight" defaultValue={amountInput(S.commercial_weight, 6)} className="input !py-1" disabled={!canEdit} readOnly={locked} /></label>
            <label className="text-[11px] text-muted">{tx('Min. technical score')}<input inputMode="decimal" name="min_tech_score" defaultValue={amountInput(S.min_tech_score, 6)} className="input !py-1" disabled={!canEdit} readOnly={locked} /></label>
            <label className="text-[11px] text-muted">{tx('Financing rate (annual %)')}<input inputMode="decimal" name="financing_rate_pct" defaultValue={amountInput(S.financing_rate_pct, 6)} className="input !py-1" disabled={!canEdit} /></label>
            <label className="text-[11px] text-muted">{tx('RFQ currency')}<select name={locked ? undefined : 'currency'} defaultValue={cur} className="input !py-1" disabled={ro}><option>TRY</option><option>USD</option><option>EUR</option></select>{locked && <input type="hidden" name="currency" value={cur} />}</label>
            <label className="flex items-center gap-2 text-[12px] sm:col-span-5"><input type="checkbox" name="coi_required" defaultChecked={!!ev?.coi_required} disabled={!canEdit} />{tx('Conflict-of-interest declaration required for this RFQ')}</label>
            {canEdit && <button className="btn-gold sm:col-span-5 sm:w-32">{tx('Save')}</button>}
            {locked && <p className="text-[11px] text-muted sm:col-span-5">{tx('Weights, minimum score and currency are locked since the first quote. Unlock on the Main tab with a reason.')}</p>}
          </form>
        </Section>
        <Section title={tx('Company default (policy)')} sub={tx('Used by new RFQs; an RFQ that was saved keeps its own values.')}>
          <form action={saveBidEvalPolicy} className="grid gap-2 sm:grid-cols-4">
            <input type="hidden" name="rfq_id" value={rfqId} />
            <label className="text-[11px] text-muted">{tx('Technical weight')}<input inputMode="decimal" name="technical_weight" defaultValue={amountInput(pol?.technical_weight ?? 40, 6)} className="input !py-1" disabled={!canPolicy} /></label>
            <label className="text-[11px] text-muted">{tx('Commercial weight')}<input inputMode="decimal" name="commercial_weight" defaultValue={amountInput(pol?.commercial_weight ?? 60, 6)} className="input !py-1" disabled={!canPolicy} /></label>
            <label className="text-[11px] text-muted">{tx('Min. technical score')}<input inputMode="decimal" name="min_tech_score" defaultValue={amountInput(pol?.min_tech_score ?? 60, 6)} className="input !py-1" disabled={!canPolicy} /></label>
            <label className="text-[11px] text-muted">{tx('Financing rate (annual %)')}<input inputMode="decimal" name="financing_rate_pct" defaultValue={amountInput(pol?.financing_rate_pct ?? 0, 6)} className="input !py-1" disabled={!canPolicy} /></label>
            <label className="flex items-center gap-2 text-[12px] sm:col-span-4"><input type="checkbox" name="coi_required" defaultChecked={!!pol?.coi_required} disabled={!canPolicy} />{tx('Declaration required (company policy)')}</label>
            {canPolicy && <button className="btn-ghost sm:col-span-4 sm:w-40">{tx('Save company default')}</button>}
          </form>
        </Section>
      </div>

      <Section title={tx('Quote rule (company policy)')} sub={qp ? (qp.project_id ? tx('Project rule in use (overrides the company rule).') : tx('Company rule in use.')) : tx('No rule: orders are not checked. Saving here creates the company rule.')}>
        <form action={saveQuotePolicy} className="grid gap-2 sm:grid-cols-6">
          <input type="hidden" name="rfq_id" value={rfqId} />
          <label className="text-[11px] text-muted sm:col-span-2">{tx('Applies to')}<Select name="project_id" defaultValue={qpProject ? rq?.project_id ?? '' : ''} className="input !py-1" disabled={!canQuote}><option value="">{tx('Company (all projects)')}</option>{rq?.project_id && <option value={rq.project_id}>{tx('This RFQ\'s project only')}</option>}</Select></label>
          <label className="text-[11px] text-muted">{tx('Threshold amount')}<input inputMode="decimal" name="threshold_amount" defaultValue={amountInput(qp?.threshold_amount)} className="input !py-1" disabled={!canQuote} /></label>
          <label className="text-[11px] text-muted">{tx('Currency')}<Select name="currency" defaultValue={qp?.currency ?? 'TRY'} className="input !py-1" disabled={!canQuote}><option>TRY</option><option>USD</option><option>EUR</option></Select></label>
          <label className="text-[11px] text-muted">{tx('Minimum number of quotes')}<input inputMode="numeric" name="min_quotes" defaultValue={numberInput(qp?.min_quotes ?? 3)} className="input !py-1" disabled={!canQuote} /></label>
          <label className="text-[11px] text-muted">{tx('Split check window (days)')}<input inputMode="numeric" name="split_window_days" defaultValue={numberInput(qp?.split_window_days ?? 30)} className="input !py-1" disabled={!canQuote} /></label>
          <fieldset className="text-[11px] text-muted sm:col-span-6"><legend>{tx('Exempt bidding types')}</legend><div className="mt-1 flex flex-wrap gap-3">{BIDDING.map(([k, l]) => <label key={k} className="flex items-center gap-1 text-[12px] text-ink"><input type="checkbox" name="exempt_bidding_types" value={k} defaultChecked={(qp?.exempt_bidding_types ?? ['framework', 'client_nominated']).includes(k)} disabled={!canQuote} />{l}</label>)}</div></fieldset>
          <label className="flex items-center gap-2 text-[12px] sm:col-span-3"><input type="checkbox" name="public_law" defaultChecked={!!qp?.public_law} disabled={!canQuote} />{tx('Public procurement law (4734) applies')}</label>
          <label className="flex items-center gap-2 text-[12px] sm:col-span-3"><input type="checkbox" name="active" defaultChecked={qp ? !!qp.active : true} disabled={!canQuote} />{tx('Rule active')}</label>
          {canQuote && <button className="btn-ghost sm:col-span-6 sm:w-40">{tx('Save quote rule')}</button>}
          <p className="text-[11px] text-muted sm:col-span-6">{tx('Above the threshold an order goes to approval only with an RFQ and enough quotes, or with an approved deviation. The public law switch is stored only; its rules are not applied yet.')}</p>
        </form>
      </Section>

      <Section title={tx('Bidder inputs')} sub={tx('Amounts in the bidder\'s quote currency. Empty rate = latest exchange rates. Advance months empty = delivery days / 30.')} pad={false}>
        <div className="space-y-2 p-3">{bidders.map((b) => { const x: any = I.get(b.vendor_id) ?? {}; const r = rows.find((y) => y.vendor_id === b.vendor_id)!; return (
          <form key={b.vendor_id} action={saveBidEvalVendor} className="grid items-end gap-2 rounded-lg border border-border/60 p-2 sm:grid-cols-6 lg:grid-cols-12">
            <input type="hidden" name="rfq_id" value={rfqId} /><input type="hidden" name="vendor_id" value={b.vendor_id} />
            <div className="sm:col-span-2"><p className="font-medium">{b.name}</p><p className="text-[11px] text-muted">{fmtMoney(b.total)} {b.currency ?? 'TRY'}{b.payment_terms ? ` · ${b.payment_terms}` : ''}</p></div>
            <label className="text-[11px] text-muted">{tx('Tech. score')}<input inputMode="decimal" name="tech_score" defaultValue={amountInput(x.tech_score, 6)} disabled={!canEdit} className="input !py-1" /></label>
            <label className="text-[11px] text-muted">{tx('Rate → {cur}', { cur })}<input inputMode="decimal" name="fx_rate" defaultValue={amountInput(x.fx_rate, 6)} placeholder={fmtRate(r.fx)} disabled={!canEdit} className="input !py-1" /></label>
            <label className="text-[11px] text-muted">{tx('Freight')}<input inputMode="decimal" name="freight" defaultValue={amountInput(x.freight, 6)} disabled={!canEdit} className="input !py-1" /></label>
            <label className="text-[11px] text-muted">{tx('Duty / customs')}<input inputMode="decimal" name="duty" defaultValue={amountInput(x.duty, 6)} disabled={!canEdit} className="input !py-1" /></label>
            <label className="text-[11px] text-muted">{tx('Installation')}<input inputMode="decimal" name="installation" defaultValue={amountInput(x.installation, 6)} disabled={!canEdit} className="input !py-1" /></label>
            <label className="text-[11px] text-muted">{tx('Warranty credit')}<input inputMode="decimal" name="warranty_credit" defaultValue={amountInput(x.warranty_credit, 6)} disabled={!canEdit} className="input !py-1" /></label>
            <div className="text-[11px] text-muted">{tx('Other (+/−)')}<p className="mt-1 py-1 text-sm tabular-nums text-ink" title={tx('Sum of the adjustment items below')}>{fmtMoney(Number(x.other_adjust ?? 0))}</p></div>
            <label className="text-[11px] text-muted">{tx('Advance %')}<input inputMode="decimal" name="advance_pct" defaultValue={amountInput(x.advance_pct, 6)} disabled={!canEdit} className="input !py-1" /></label>
            <label className="text-[11px] text-muted">{tx('Advance months')}<input inputMode="numeric" name="advance_months" defaultValue={numberInput(x.advance_months)} placeholder={b.lead_days ? fmtNum(b.lead_days / 30, 1) : ''} disabled={!canEdit} className="input !py-1" /></label>
            {canEdit && <button className="btn-ghost">{tx('Save')}</button>}
          </form>); })}
          {!bidders.length && <p className="text-sm text-muted">{tx('No one has quoted.')}</p>}
        </div>
      </Section>

      <Section title={tx('Bid adjustments (itemised)')} sub={tx('Each item needs its basis. The sum is the "Other" amount of the bidder. Amounts in the bidder\'s quote currency; + extra cost / − credit.')} pad={false}>
        <div className="space-y-2 p-3">{bidders.map((b) => { const mine = (adjs ?? []).filter((a: any) => a.vendor_id === b.vendor_id); return (
          <div key={b.vendor_id} className="rounded-lg border border-border/60 p-2">
            <p className="font-medium">{b.name} <span className="text-[11px] text-muted">{b.currency ?? 'TRY'}</span></p>
            {mine.length > 0 && <div className="overflow-x-auto"><table className="tbl mt-1"><tbody>{mine.map((a: any) => <tr key={a.id}><td>{ADJ_KIND(a.kind)}</td><td className="text-end tabular-nums">{fmtMoney(Number(a.amount))}</td><td className="text-[12px]">{a.basis_text}</td>{canEdit && <td className="text-end"><form action={removeAdjustment}><input type="hidden" name="rfq_id" value={rfqId} /><input type="hidden" name="id" value={a.id} /><DeleteButton what={ADJ_KIND(a.kind)} className="text-[12px] text-danger">{tx('Remove')}</DeleteButton></form></td>}</tr>)}</tbody></table></div>}
            {canEdit && <form action={addAdjustment} className="mt-1 grid gap-2 sm:grid-cols-6">
              <input type="hidden" name="rfq_id" value={rfqId} /><input type="hidden" name="vendor_id" value={b.vendor_id} />
              <select name="kind" className="input !py-1">{ADJ_KINDS.map((k) => <option key={k} value={k}>{ADJ_KIND(k)}</option>)}</select>
              <input name="amount" placeholder={tx('Amount (+/−)')} className="input !py-1" />
              <input name="basis_text" placeholder={tx('Basis (required)')} className="input !py-1 sm:col-span-3" />
              <button className="btn-ghost !py-1">{tx('+ Item')}</button>
            </form>}
          </div>); })}
          {!bidders.length && <p className="text-sm text-muted">{tx('No one has quoted.')}</p>}
        </div>
      </Section>

      {missingFx && <p className="text-[12px] text-warn">{tx('An exchange rate is missing for at least one bidder; enter the rate on its row.')}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title={tx('Ranking by weighted score')} sub={tx('Technical {a} · commercial {b} · commercial score = lowest TCO / TCO × 100', { a: fmtNum(S.technical_weight), b: fmtNum(S.commercial_weight) })} pad={false}>
          <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>#</th><th>{tx('Vendor')}</th><th className="text-end">{tx('Technical')}</th><th className="text-end">{tx('Commercial')}</th><th className="text-end">{tx('Weighted')}</th></tr></thead>
            <tbody>{byW.map((r) => <tr key={r.vendor_id} className={r.rankWeighted === 1 ? 'bg-ok/10' : ''}><td>{r.rankWeighted}</td><td>{name(r.vendor_id)} {r.lowestPrice && <Pill tone="gold">{tx('lowest price')}</Pill>}</td><td className="text-end tabular-nums">{N(r.tech_score)}</td><td className="text-end tabular-nums">{N(r.commercial)}</td><td className="text-end font-semibold tabular-nums">{N(r.weighted)}</td></tr>)}</tbody></table></div>
        </Section>
        <Section title={tx('Ranking by total cost of ownership')} sub={tx('{cur} · price + freight + duty + installation + financing − credits', { cur })} pad={false}>
          <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>#</th><th>{tx('Vendor')}</th><th className="text-end">{tx('Price')}</th><th className="text-end">{tx('Extras')}</th><th className="text-end">{tx('Financing')}</th><th className="text-end">TCO</th><th className="text-end">{tx('vs lowest price')}</th></tr></thead>
            <tbody>{byT.map((r) => <tr key={r.vendor_id} className={r.rankTco === 1 ? 'bg-ok/10' : ''}><td>{r.rankTco}</td><td>{name(r.vendor_id)} {r.lowestPrice && <Pill tone="gold">{tx('lowest price')}</Pill>}</td><td className="text-end tabular-nums">{A(r.tco.price)}</td><td className="text-end tabular-nums">{A(r.tco.freight + r.tco.duty + r.tco.installation - r.tco.credit)}</td><td className="text-end tabular-nums">{A(r.tco.financing)}</td><td className="text-end font-semibold tabular-nums">{A(r.tco.total)}</td>
              <td className={`text-end tabular-nums ${(r.vsLowestPrice ?? 0) < 0 ? 'text-ok' : (r.vsLowestPrice ?? 0) > 0 ? 'text-danger' : 'text-muted'}`}>{r.lowestPrice ? '—' : A(r.vsLowestPrice)}</td></tr>)}</tbody></table></div>
        </Section>
      </div>
      {out.length > 0 && <Section title={tx('Not ranked')}><ul className="space-y-1 text-sm">{out.map((r) => <li key={r.vendor_id}>{name(r.vendor_id)} · <span className="text-muted">{GATE(r.gate)}</span></li>)}</ul></Section>}
      <p className="text-[11px] text-muted">{tx('Price is part of the bid evaluation only; the vendor scorecard has no price. Nothing here changes the award: use the Award tab.')}</p>
    </div>
  );
}
