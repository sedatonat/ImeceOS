import { canWrite } from '@/lib/rights';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, Section, Stat, StatGrid, StatusPill, May } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { billingCalc, billingOpts, loadCost, loadProjects, resolveCur, loadRevenue, rollup, STATUS_TR, totals, wip } from '@/lib/finance';
import { Help, N0, P0, ProjectBar } from '../nav';
import { createClientBilling } from '../fin-actions';
import { tx } from '@/lib/tx';
import { todayIst } from '@/lib/day';

/** Client progress payment (payment application): cumulative % on SOV lines, deductions, client approval, collection. */
export default async function IsverenHakedis(props: { searchParams: Promise<{ p?: string; pb?: string; kur?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['fin_client_billings']);
  const { projects, pid } = await loadProjects(supabase, searchParams.p);
  const C = await resolveCur(supabase, pid, searchParams.pb, searchParams.kur);
  const [rev, d] = await Promise.all([loadRevenue(supabase, pid, C.cur), loadCost(supabase, pid, null, C.cur)]);
  const T = totals(rollup(d)); const w = wip(T, rev);
  const sovAmt = new Map(rev.sov.map((s: any) => [s.id, Number(s.amount)]));
  const rows = [...rev.bills].sort((a: any, b: any) => b.period_no - a.period_no).map((b: any) => {
    const prev = rev.bills.find((x: any) => x.contract_id === b.contract_id && x.period_no === b.period_no - 1);
    const pp = new Map(((prev?.fin_client_billing_lines ?? []) as any[]).map((l) => [l.sov_id, Number(l.cum_pct)]));
    const kk = rev.contracts.find((k: any) => k.id === b.contract_id);
    const c = billingCalc(((b.fin_client_billing_lines ?? []) as any[]).map((l) => ({ amount: sovAmt.get(l.sov_id) ?? 0, cum_pct: Number(l.cum_pct), prev_pct: pp.get(l.sov_id) ?? 0 })), b, billingOpts(kk));
    return { ...b, ...c, k: kk };
  });
  const k = rev.contracts[0];
  const overdue = rows.filter((r) => r.status === 'certified' && r.due_date && r.due_date < todayIst());
  return (
    <div>
      <PageHead title={tx('Client progress payment')} kicker={tx('Progress payment schedule (SOV) · cumulative % · retention, advance recovery, VAT · client approval · collection · WIP')} />
      <div className="space-y-5 p-4 sm:p-6">
        <ProjectBar projects={projects} pid={pid} cur={C} />
        <StatGrid cols={4}>
          <Stat label={tx('Revised contract')} value={N0(rev.revised)} sub={rev.escalation ? tx('incl. {n} price escalation', { n: N0(rev.escalation) }) : undefined} />
          <Stat label={tx('Certified progress payments (cumulative gross)')} value={N0(rev.billed)} sub={rev.revised ? tx('{a} of contract', { a: P0(rev.billed / rev.revised) }) : undefined} bar={rev.revised ? { v: rev.billed, max: rev.revised } : undefined} />
          <Stat label={tx('Earned revenue (cost %)')} value={N0(w.earned)} sub={tx('Completion {pct} · actual ÷ EAC', { pct: P0(w.pct) })} />
          <Stat label={w.overUnder >= 0 ? tx('Overbilling') : tx('Underbilling')} value={N0(Math.abs(w.overUnder))} tone={w.overUnder < 0 ? 'warn' : 'info'} sub={w.overUnder < 0 ? tx('Work done exceeds billing: prepare a progress payment') : tx('Billed more than work done')} />
        </StatGrid>
        {k ? (
          <Section title={tx('New progress payment')} sub={tx('{number} · {title} · retention {retention_pct}% · VAT {vat_pct}%', { number: k.number, title: k.title, retention_pct: k.retention_pct, vat_pct: k.vat_pct })}>
            <May write={may('fin_client_billings')} hide><form action={createClientBilling} className="flex flex-wrap items-end gap-2"><input type="hidden" name="contract_id" value={k.id} /><label className="text-[11px] text-muted">{tx('Period end')}<DateField name="period_end" defaultValue={todayIst()} className="input" /></label><button className="btn-gold">{tx('Prepare progress payment')}</button><span className="text-[12px] text-muted">{tx('The previous progress payment\'s cumulative % values are copied; you only enter the increase.')}</span></form></May>
          </Section>) : <div className="card"><Empty title={tx('No client contract')} text={tx('First enter the client contract and progress payment schedule (SOV) on the Contracts tab.')} action={<a href={`/app/cost/contracts?p=${pid}`} className="btn-gold">{tx('Define contract')}</a>} /></div>}
        <div className="card overflow-x-auto">
          <table className="tbl min-w-full"><thead><tr><th>{tx('No.')}</th><th>{tx('Period end')}</th><th className="text-end">{tx('Gross this period')}</th><th className="text-end">{tx('Cumulative gross')}</th><th className="text-end">{tx('Retention')}</th><th className="text-end">{tx('Price escalation')}</th><th className="text-end">{tx('Withholding tax')}</th><th className="text-end">{tx('Advance recovery')}</th><th className="text-end">{tx('VAT')}</th><th className="text-end">{tx('VAT withholding')}</th><th className="text-end">{tx('Payable')}</th><th className="text-end">{tx('Certified amount')}</th><th>{tx('Due date')}</th><th>{tx('Status')}</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.id}>
              <td><Link href={`/app/cost/client-payments/${r.id}`} className="code text-gold">IPA-{String(r.period_no).padStart(2, '0')}</Link></td><td>{fmtDate(r.period_end)}</td>
              <td className="text-end tabular-nums">{N0(r.periodGross)}</td><td className="text-end tabular-nums">{N0(r.cumGross)}</td><td className="text-end tabular-nums">{N0(r.retention)}</td><td className="text-end tabular-nums">{r.escalation ? N0(r.escalation) : '—'}</td><td className="text-end tabular-nums">{r.withholding ? N0(r.withholding) : '—'}</td><td className="text-end tabular-nums">{N0(Number(r.advance_recovery))}</td><td className="text-end tabular-nums">{N0(r.vat)}</td><td className="text-end tabular-nums">{r.vatWithheld ? N0(r.vatWithheld) : '—'}</td>
              <td className="text-end tabular-nums font-semibold">{N0(r.payable)}</td><td className="text-end tabular-nums">{r.certified_amount ? N0(Number(r.certified_amount)) : '—'}</td>
              <td className={overdue.includes(r) ? 'text-danger' : ''}>{fmtDate(r.due_date)}</td><td><StatusPill s={r.status} label={STATUS_TR[r.status]} /></td></tr>)}</tbody></table>
          {!rows.length && <Empty title={tx('No progress payments')} text={tx('Prepare the first progress payment above.')} />}
        </div>
        <Help>
          <p>{tx('A progress payment is prepared with each schedule (SOV) line\'s')} <b>{tx('cumulative completion %')}</b>{tx('; this period = cumulative − previous. If enabled on the contract,')} <b>{tx('price escalation')}</b> {tx('is calculated from the indices and added to the tax base (F = this period\'s work × B × (Pn − 1));')} <b>{tx('withholding tax')}</b> {tx('is deducted as a % of the tax base;')} <b>{tx('VAT withholding')}</b> {tx('if enabled, the withheld share of VAT (4/10 in construction) is deducted by the client and paid to the tax office (C-19). Deductions: retention (% of tax base), advance recovery, other; VAT is on (tax base − advance recovery) (C-16).')}</p>
          <p>{tx('Flow: draft → submitted to client → client approved (certified amount and due date entered) → collected. An approved progress payment counts as "billed" in WIP and its due date as "expected collection" in cash flow. An overdue approved progress payment is shown in red.')}</p>
          <p><b>WIP</b> {tx('(Vista/Sage): completion % = actual ÷ EAC; earned revenue = revised contract × %; the difference is under (−) or over (+) billing.')}</p>
        </Help>
      </div>
    </div>
  );
}
