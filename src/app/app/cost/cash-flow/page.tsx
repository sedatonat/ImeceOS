import { PageHead } from '@/components/Shell';
import { Section, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { addMonths, billingCalc, billingOpts, fxTo, resolveCur, leafRows, loadCost, loadProjects, loadRevenue, monthLabel, monthRange, spread, thisMonth } from '@/lib/finance';
import { CostNav, Help, N0, ProjectBar } from '../nav';
import { tx } from '@/lib/tx';
import { forecastPoOutflow, UNDATED } from '@/lib/po-cash-forecast';

/** Cash flow (C-13): outflow (PO payment plan, invoice due dates, uncommitted forecast) · inflow (client progress payment due dates, collections, remaining to invoice) · net · cumulative. */
export default async function Nakit({ searchParams }: { searchParams: { p?: string; pb?: string; kur?: string } }) {
  const { supabase } = await requireActive();
  const { projects, pid } = await loadProjects(supabase, searchParams.p);
  const C = await resolveCur(supabase, pid, searchParams.pb, searchParams.kur);
  const rate = (await fxTo(supabase, C.cur)).rate;
  const [{ data: plan }, { data: inv }, d, rev] = await Promise.all([
    supabase.from('po_payment_plan').select('amount, due_date, pay_type, po!inner(status, currency, number, project_id)').eq('po.status', 'approved').eq('po.project_id', pid),
    supabase.from('invoices').select('net_amount, vat_amount, due_date, paid_date, status, currency').eq('project_id', pid),
    loadCost(supabase, pid, null, C.cur), loadRevenue(supabase, pid, C.cur),
  ]);
  const now = thisMonth();
  const months = monthRange(addMonths(now, -3), addMonths(now, 12));
  const b = (m: string | null | undefined) => (!m ? 'Undated' : m.slice(0, 7) < months[0] ? 'Earlier' : m.slice(0, 7) > months[months.length - 1] ? 'Later' : m.slice(0, 7));
  const cols = ['Earlier', ...months, 'Later'];
  const z = () => Object.fromEntries([...cols, 'Undated'].map((c) => [c, 0])) as Record<string, number>;
  const P = z(), D = z(), PD = z(), F = z(), IN = z(), RC = z(), RF = z();
  for (const p of plan ?? []) P[b(p.due_date)] += Number(p.amount) * rate((p as any).po.currency);
  for (const i of inv ?? []) { const v = (Number(i.net_amount) + Number(i.vat_amount)) * rate(i.currency); if (i.status === 'paid') PD[b(i.paid_date)] += v; else D[b(i.due_date)] += v; }
  for (const r of leafRows(d)) { const s = r.fc?.start_month && r.fc.start_month > now ? r.fc.start_month : now; const e = r.fc?.end_month && r.fc.end_month >= s ? r.fc.end_month : addMonths(now, 11); for (const [m, v] of Object.entries(spread(r.ftc, monthRange(s, e), r.fc?.curve ?? 'linear', r.fc?.spread))) F[b(m)] += v; }
  const sovAmt = new Map(rev.sov.map((s: any) => [s.id, Number(s.amount)]));
  for (const bl of rev.bills as any[]) {
    const R = rate(rev.contracts.find((k: any) => k.id === bl.contract_id)?.currency);
    if (bl.status === 'paid') RC[b(bl.paid_date)] += Number(bl.paid_amount ?? bl.certified_amount ?? 0) * R;
    else if (bl.status === 'certified') { const prev = rev.bills.find((x: any) => x.contract_id === bl.contract_id && x.period_no === bl.period_no - 1); const pp = new Map(((prev?.fin_client_billing_lines ?? []) as any[]).map((l) => [l.sov_id, Number(l.cum_pct)])); const kk = rev.contracts.find((k: any) => k.id === bl.contract_id); const c = billingCalc(((bl.fin_client_billing_lines ?? []) as any[]).map((l) => ({ amount: sovAmt.get(l.sov_id) ?? 0, cum_pct: Number(l.cum_pct), prev_pct: pp.get(l.sov_id) ?? 0 })), bl, billingOpts(kk)); IN[b(bl.due_date)] += Number(bl.certified_amount ?? c.payable) * R; }
  }
  const k = rev.contracts[0];
  const remain = Math.max(rev.revised - rev.billed, 0);
  if (remain > 0) { const end = k?.end_date ? String(k.end_date).slice(0, 7) : addMonths(now, 12); const from = addMonths(now, 2); for (const [m, v] of Object.entries(spread(remain, monthRange(from, end < from ? from : end), 'bell'))) RF[b(m)] += v; }
  // Committed outflow from approved open POs (0082 track A): payment plan, else advance % / delivery / retention; shown separately, not in the net.
  const { data: openPo } = await supabase.from('po').select('id, project_id, currency, advance_pct, retention_pct, delivery_date, is_blanket').eq('status', 'approved').eq('project_id', pid).eq('is_blanket', false);
  const poIds = (openPo ?? []).map((o) => o.id);
  const [{ data: pl }, { data: pp }, { data: pa }, { data: pi }] = poIds.length ? await Promise.all([
    supabase.from('po_lines_r').select('po_id, qty, unit_price, vat_pct, ros_date, deleted').in('po_id', poIds),
    supabase.from('po_payment_plan').select('po_id, amount, due_date').in('po_id', poIds),
    supabase.from('po_approvals').select('po_id, decided_at').eq('decision', 'approved').in('po_id', poIds),
    supabase.from('invoices').select('po_id, net_amount, vat_amount, currency, status').eq('status', 'paid').in('po_id', poIds),
  ]) : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }] as any[];
  const committed = forecastPoOutflow((openPo ?? []).map((o) => {
    const ls = ((pl ?? []) as any[]).filter((l) => l.po_id === o.id && !l.deleted);
    const ros = ls.map((l) => l.ros_date).filter(Boolean).sort().pop() ?? null;
    const iss = ((pa ?? []) as any[]).filter((a) => a.po_id === o.id && a.decided_at).map((a) => String(a.decided_at)).sort()[0] ?? null;
    return {
      id: o.id, project_id: o.project_id, currency: o.currency ?? 'TRY', advance_pct: o.advance_pct, retention_pct: o.retention_pct, issued: iss, delivery: o.delivery_date ?? ros,
      total: ls.reduce((a, l) => a + Number(l.qty) * Number(l.unit_price) * (1 + Number(l.vat_pct ?? 0) / 100), 0),
      plan: ((pp ?? []) as any[]).filter((x) => x.po_id === o.id).map((x) => ({ amount: Number(x.amount), due_date: x.due_date })),
      paid: ((pi ?? []) as any[]).filter((x) => x.po_id === o.id && (x.currency ?? o.currency) === o.currency).reduce((a, x) => a + Number(x.net_amount) + Number(x.vat_amount ?? 0), 0),
    };
  }), { today: now });
  const cb = (m: string) => (m === UNDATED ? 'Undated' : b(m));
  const ccys = Array.from(new Set(committed.map((r) => r.currency))).sort();
  const CO: Record<string, Record<string, number>> = Object.fromEntries(ccys.map((c) => [c, z()]));
  const COT = z();
  for (const r of committed) { CO[r.currency][cb(r.month)] += r.amount; COT[cb(r.month)] += r.amount * rate(r.currency); }
  const outT = (c: string) => P[c] + D[c] + F[c], inT = (c: string) => IN[c] + RF[c];
  let cum = 0, cumAct = 0;
  const N = (v: number) => (Math.abs(v) < 0.5 ? '—' : N0(v));
  const sumAll = (o: Record<string, number>) => Object.values(o).reduce((a, x) => a + x, 0);
  return (
    <div>
      <PageHead title={tx('Cash flow')} kicker={tx('Outflow: payment plan · invoice due dates · uncommitted forecast  ·  Inflow: client progress payments · remaining to invoice  ·  net · cumulative')} />
      <CostNav at="/app/cost/cash-flow" p={pid} pb={C.pb} kur={C.kur} />
      <div className="space-y-5 p-4 sm:p-6">
        <ProjectBar projects={projects} pid={pid} cur={C} />
        <StatGrid cols={4}>
          <Stat label={tx('Planned outflow (12 months)')} value={N0(months.filter((m) => m >= now).reduce((a, m) => a + outT(m), 0))} />
          <Stat label={tx('Expected inflow (12 months)')} value={N0(months.filter((m) => m >= now).reduce((a, m) => a + inT(m), 0))} />
          <Stat label={tx('Overdue receivables')} value={N0(IN['Earlier'] + months.filter((m) => m < now).reduce((a, m) => a + IN[m], 0))} tone="warn" />
          <Stat label={tx('Overdue payables')} value={N0(D['Earlier'] + months.filter((m) => m < now).reduce((a, m) => a + D[m], 0))} tone="danger" />
        </StatGrid>
        <Section title={tx('Monthly cash table')} sub={tx('{cur} · today: {now} · overdue items accumulate in the "Earlier" column', { cur: d.cur, now: monthLabel(now) })} pad={false}>
          <div className="overflow-x-auto"><table className="tbl min-w-full"><thead><tr><th className="sticky start-0 bg-surface">{tx('Item')}</th>{cols.map((c) => <th key={c} className={`text-end ${c === now ? 'text-gold' : ''}`}>{/^\d{4}-\d{2}$/.test(c) ? monthLabel(c) : tx(c)}</th>)}</tr></thead>
            <tbody>
              <tr className="bg-surface-2/40 font-semibold"><td className="sticky start-0 bg-surface" colSpan={cols.length + 1}>{tx('Inflow')}</td></tr>
              <tr><td className="sticky start-0 bg-surface">{tx('Client progress payments (approved, due)')}</td>{cols.map((c) => <td key={c} className="text-end tabular-nums text-ok">{N(IN[c])}</td>)}</tr>
              <tr><td className="sticky start-0 bg-surface">{tx('Remaining to invoice (forecast)')}</td>{cols.map((c) => <td key={c} className="text-end tabular-nums text-muted">{N(RF[c])}</td>)}</tr>
              <tr><td className="sticky start-0 bg-surface">{tx('Collected amount')}</td>{cols.map((c) => <td key={c} className="text-end tabular-nums">{N(RC[c])}</td>)}</tr>
              <tr className="bg-surface-2/40 font-semibold"><td className="sticky start-0 bg-surface" colSpan={cols.length + 1}>{tx('Outflow')}</td></tr>
              <tr><td className="sticky start-0 bg-surface">{tx('Payment plan (approved POs)')}</td>{cols.map((c) => <td key={c} className="text-end tabular-nums">{N(P[c])}</td>)}</tr>
              <tr><td className="sticky start-0 bg-surface">{tx('Invoice due dates (unpaid)')}</td>{cols.map((c) => <td key={c} className="text-end tabular-nums text-warn">{N(D[c])}</td>)}</tr>
              <tr><td className="sticky start-0 bg-surface">{tx('Uncommitted remainder (FTC spread)')}</td>{cols.map((c) => <td key={c} className="text-end tabular-nums text-muted">{N(F[c])}</td>)}</tr>
              <tr><td className="sticky start-0 bg-surface">{tx('Amount paid')}</td>{cols.map((c) => <td key={c} className="text-end tabular-nums">{N(PD[c])}</td>)}</tr>
              <tr className="border-t-2 border-border font-semibold"><td className="sticky start-0 bg-surface">{tx('Net (plan)')}</td>{cols.map((c) => { const v = inT(c) - outT(c); return <td key={c} className={`text-end tabular-nums ${v < 0 ? 'text-danger' : 'text-ok'}`}>{N(v)}</td>; })}</tr>
              <tr className="font-semibold"><td className="sticky start-0 bg-surface">{tx('Cumulative net (plan)')}</td>{cols.map((c) => { cum += inT(c) - outT(c); return <td key={c} className={`text-end tabular-nums ${cum < 0 ? 'text-danger' : ''}`}>{N(cum)}</td>; })}</tr>
              <tr className="text-muted"><td className="sticky start-0 bg-surface">{tx('Cumulative actual (collections − payments)')}</td>{cols.map((c) => { cumAct += RC[c] - PD[c]; return <td key={c} className="text-end tabular-nums">{N(cumAct)}</td>; })}</tr>
            </tbody></table></div>
        </Section>
        <Section title={tx('Committed outflow (from POs)')} sub={tx('Approved open orders: payment plan dates, otherwise advance at approval, balance at delivery, retention 12 months later; paid invoices deducted, overdue shown in the current month. Not added to the net above.')} pad={false}>
          {committed.length ? <div className="overflow-x-auto"><table className="tbl min-w-full"><thead><tr><th className="sticky start-0 bg-surface">{tx('Currency')}</th>{[...cols, 'Undated'].map((c) => <th key={c} className={`text-end ${c === now ? 'text-gold' : ''}`}>{/^\d{4}-\d{2}$/.test(c) ? monthLabel(c) : tx(c)}</th>)}</tr></thead>
            <tbody>
              {ccys.map((c) => <tr key={c}><td className="sticky start-0 bg-surface">{c}</td>{[...cols, 'Undated'].map((k) => <td key={k} className="text-end tabular-nums">{N(CO[c][k])}</td>)}</tr>)}
              <tr className="border-t-2 border-border font-semibold"><td className="sticky start-0 bg-surface">{tx('Total ({cur})', { cur: d.cur })}</td>{[...cols, 'Undated'].map((k) => <td key={k} className="text-end tabular-nums">{N(COT[k])}</td>)}</tr>
            </tbody></table></div> : <p className="p-4 text-sm text-muted">{tx('No approved open order.')}</p>}
        </Section>
        <p className="text-[12px] text-muted">{tx('Undated: payment plan {a} · invoices {b}. Total planned outflow {c}, planned inflow {d}.', { a: N0(P['Undated']), b: N0(D['Undated']), c: N0(sumAll(P) + sumAll(D) + sumAll(F)), d: N0(sumAll(IN) + sumAll(RF)) })}</p>
        <Help>
          <p>{tx('Outflow side: the orders\' payment plan (advance, interim, on delivery, retention release), due unpaid invoices, and the not yet committed remaining cost (FTC) spread over months with the curve on the Forecast tab.')}</p>
          <p>{tx('Inflow side: due dates of client-approved progress payments (period end + payment days) and the not yet invoiced part of the revised contract spread with a bell curve until contract end. A negative cumulative net is the project\'s financing need.')}</p>
        </Help>
      </div>
    </div>
  );
}
