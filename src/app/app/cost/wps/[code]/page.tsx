import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, Props, Section, StatusPill } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { under } from '@/lib/cost';
import { ctFromPo, ctName, loadCost, loadProjects, resolveCur, METHODS, rollup, STATUS_TR } from '@/lib/finance';
import { N0, Nz, P0 } from '../../nav';
import { tx, uiLocale } from '@/lib/tx';

/** WPS source breakdown: which records each column in the report comes from (Procore "budget detail" pattern). */
export default async function WpsDetail(props: { params: Promise<{ code: string }>; searchParams: Promise<{ p?: string; pb?: string; kur?: string }> }) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const code = decodeURIComponent(params.code);
  const { supabase } = await requireActive();
  const { pid, project } = await loadProjects(supabase, searchParams.p);
  const C = await resolveCur(supabase, pid, searchParams.pb, searchParams.kur);
  const d = await loadCost(supabase, pid, null, C.cur);
  const r = rollup(d).find((x) => x.code === code);
  const inNode = (w?: string | null) => !!w && (w === code || under(w, code));
  const [bl, bcl, pcol, ccol, dcs, inv, hk] = await Promise.all([
    supabase.from('budget_lines').select('id, wps_code, cost_code, cost_type, description, original_amount, approved_changes, currency').eq('project_id', pid).order('wps_code'),
    supabase.from('fin_budget_change_lines').select('wps_code, amount, note, fin_budget_changes!inner(number, title, status, project_id)').eq('fin_budget_changes.project_id', pid),
    supabase.from('fin_prime_co_lines').select('wps_code, description, revenue_amount, cost_amount, fin_prime_cos!inner(id, number, title, status, project_id)').eq('fin_prime_cos.project_id', pid),
    supabase.from('fin_commitment_co_lines').select('wps_code, description, amount, fin_commitment_cos!inner(id, number, title, status, project_id, po(number, title))').eq('fin_commitment_cos.project_id', pid),
    supabase.from('fin_direct_costs').select('id, number, cost_date, wps_code, dc_type, description, amount, currency, status').eq('project_id', pid).order('cost_date', { ascending: false }),
    supabase.from('invoice_lines').select('qty, unit_price, wps_code, po_line_id, invoices!inner(id, invoice_no, invoice_date, status, currency, project_id)').eq('invoices.project_id', pid),
    supabase.from('v_hakedis_lines').select('hakedis_id, po_id, period_no, cum_qty, unit_price, wps_code, description').in('po_id', Array.from(new Set(d.poLines.map((l: any) => l.po_id))).concat(['00000000-0000-0000-0000-000000000000'])),
  ]);
  const pol = d.poLines.filter((l: any) => inNode(l.wps_code));
  const lineWps = new Map(d.poLines.map((l: any) => [l.id, l.wps_code]));
  const fc = d.fc.get(code);
  const q = `?p=${pid}`;
  const T = ({ cols, rows, empty }: { cols: string[]; rows: React.ReactNode[][]; empty: string }) => rows.length
    ? <div className="overflow-x-auto"><table className="tbl min-w-full"><thead><tr>{cols.map((c, i) => <th key={i} className={[tx('Amount'), tx('Budget'), tx('Revenue'), tx('Cost'), tx('Change')].includes(c) ? 'text-end' : ''}>{c}</th>)}</tr></thead><tbody>{rows.map((rr, i) => <tr key={i}>{rr.map((c, j) => <td key={j} className={typeof c === 'number' ? 'text-end tabular-nums' : ''}>{typeof c === 'number' ? N0(c) : c}</td>)}</tr>)}</tbody></table></div>
    : <p className="p-4 text-[12px] text-muted">{empty}</p>;
  return (
    <div>
      <PageHead title={`${code} · ${d.name.get(code) ?? 'WPS'}`} back={{ href: `/app/cost${q}`, label: tx('Cost report') }} kicker={project ? `${project.job_no} · ${project.name}` : undefined}>
        <a href={`/app/cost/forecast${q}#w-${code}`} className="btn-ghost">{tx('Edit forecast')}</a>
      </PageHead>
      <div className="grid gap-5 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-5">
          <Section title={tx('Budget lines (A)')} pad={false}><T cols={['WPS', tx('Cost code'), tx('Type'), tx('Description'), tx('Budget'), tx('Curr.')]} empty={tx('No budget lines.')} rows={(bl.data ?? []).filter((b) => inNode(b.wps_code)).map((b) => [<span key="c" className="code">{b.wps_code}</span>, b.cost_code ?? '—', ctName(b.cost_type), b.description ?? '—', Number(b.original_amount) * d.rate(b.currency), d.cur])} /></Section>
          <Section title={tx('Budget changes (B, E)')} pad={false}><T cols={[tx('No.'), tx('Title'), 'WPS', tx('Status'), tx('Change')]} empty={tx('No budget changes.')} rows={((bcl.data ?? []) as any[]).filter((l) => inNode(l.wps_code)).map((l) => [<span key="n" className="code">{l.fin_budget_changes.number}</span>, l.fin_budget_changes.title, <span key="w" className="code">{l.wps_code}</span>, <StatusPill key="s" s={l.fin_budget_changes.status} label={STATUS_TR[l.fin_budget_changes.status]} />, Number(l.amount)])} /></Section>
          <Section title={tx('Client changes · PCO (C, E)')} pad={false}><T cols={[tx('No.'), tx('Title'), 'WPS', tx('Status'), tx('Revenue'), tx('Cost')]} empty={tx('No client changes.')} rows={((pcol.data ?? []) as any[]).filter((l) => inNode(l.wps_code)).map((l) => [<Link key="n" href={`/app/cost/contracts${q}&co=${l.fin_prime_cos.id}`} className="code text-gold">{l.fin_prime_cos.number}</Link>, l.description ?? l.fin_prime_cos.title, <span key="w" className="code">{l.wps_code}</span>, <StatusPill key="s" s={l.fin_prime_cos.status} label={STATUS_TR[l.fin_prime_cos.status]} />, Number(l.revenue_amount), Number(l.cost_amount)])} /></Section>
          <Section title={tx('Commitments: order and contract lines (G, I)')} pad={false}><T cols={[tx('Order'), tx('Title'), 'WPS', tx('Type'), tx('Status'), tx('Amount')]} empty={tx('No commitments.')} rows={pol.map((l: any) => [<Link key="n" href={`/app/orders/${l.po_id}`} className="code text-gold">{l.po?.number ?? 'PO'}</Link>, l.po?.title, <span key="w" className="code">{l.wps_code}</span>, ctName(ctFromPo(l.po?.po_type, l.cost_type)), <StatusPill key="s" s={l.po?.status} />, Number(l.qty) * Number(l.unit_price) * d.rate(l.po?.currency)])} /></Section>
          <Section title={tx('Commitment changes · CCO (G, I)')} pad={false}><T cols={[tx('No.'), tx('Contract'), 'WPS', tx('Status'), tx('Amount')]} empty={tx('No commitment changes.')} rows={((ccol.data ?? []) as any[]).filter((l) => inNode(l.wps_code)).map((l) => [<Link key="n" href={`/app/cost/contracts${q}&sekme=taahhut&cco=${l.fin_commitment_cos.id}`} className="code text-gold">{l.fin_commitment_cos.number}</Link>, `${l.fin_commitment_cos.po?.number ?? ''} · ${l.description ?? l.fin_commitment_cos.title}`, <span key="w" className="code">{l.wps_code}</span>, <StatusPill key="s" s={l.fin_commitment_cos.status} label={STATUS_TR[l.fin_commitment_cos.status]} />, Number(l.amount)])} /></Section>
          <Section title={tx('Actual: invoices and progress payments (K)')} pad={false}>
            <T cols={[tx('Document'), tx('Date'), 'WPS', tx('Status'), tx('Amount')]} empty={tx('No invoices.')} rows={((inv.data ?? []) as any[]).filter((l) => inNode(l.wps_code ?? lineWps.get(l.po_line_id))).map((l) => [<Link key="n" href={`/app/cost/invoices/${l.invoices.id}`} className="code text-gold">{l.invoices.invoice_no}</Link>, fmtDate(l.invoices.invoice_date), <span key="w" className="code">{l.wps_code ?? lineWps.get(l.po_line_id)}</span>, <StatusPill key="s" s={l.invoices.status} />, Number(l.qty) * Number(l.unit_price) * d.rate(l.invoices.currency)])} />
            <T cols={[tx('Progress payment'), tx('Item'), 'WPS', tx('Cumulative quantity'), tx('Amount')]} empty={tx('No progress payment lines.')} rows={((hk.data ?? []) as any[]).filter((l) => inNode(l.wps_code) && Number(l.cum_qty)).map((l) => [<Link key="n" href={`/app/cost/progress-payments/${l.hakedis_id}`} className="code text-gold">#{l.period_no}</Link>, l.description, <span key="w" className="code">{l.wps_code}</span>, Number(l.cum_qty).toLocaleString(uiLocale()), Number(l.cum_qty) * Number(l.unit_price)])} />
          </Section>
          <Section title={tx('Direct cost (H)')} pad={false}><T cols={[tx('No.'), tx('Date'), tx('Type'), tx('Description'), tx('Status'), tx('Amount')]} empty={tx('No direct costs.')} rows={(dcs.data ?? []).filter((x) => inNode(x.wps_code)).map((x) => [<span key="n" className="code">{x.number}</span>, fmtDate(x.cost_date), x.dc_type, x.description, <StatusPill key="s" s={x.status} label={STATUS_TR[x.status]} />, Number(x.amount) * d.rate(x.currency)])} /></Section>
        </div>
        <aside className="space-y-4 xl:sticky xl:top-4 xl:self-start">
          {r ? <Props title={tx('Summary ({cur})', { cur: d.cur })} rows={[
            [tx('Original'), N0(r.ob)], [tx('Change'), Nz(r.bc + r.aco)], [tx('Revised budget'), <b key="rb">{N0(r.rb)}</b>], [tx('Waiting'), Nz(r.pbc)], [tx('Projected budget'), <b key="pb">{N0(r.pb)}</b>],
            [tx('Commitment'), N0(r.com)], [tx('Direct'), Nz(r.dc)], [tx('Pending cost'), Nz(r.pcc)], [tx('Projected cost'), <b key="pc">{N0(r.pc)}</b>],
            [tx('Actual'), N0(r.act)], ['FTC', N0(r.ftc)], ['EAC', <b key="e">{N0(r.eac)}</b>], [tx('Over / under'), <b key="o" className={r.over < -0.5 ? 'text-danger' : 'text-ok'}>{N0(r.over)}</b>],
            [tx('Completion'), P0(r.eac ? r.act / r.eac : null)],
          ]} /> : <div className="card"><Empty compact title={tx('No amounts on this WPS')} /></div>}
          <Props title={tx('Forecast value')} rows={[[tx('Method'), METHODS.find((m) => m[0] === (fc?.method ?? 'auto'))?.[1] ?? tx('Automatic')], [tx('Physical %'), fc?.pct_complete ?? '—'], [tx('Manual amount'), fc?.manual_value ? N0(Number(fc.manual_value)) : '—'], [tx('Spread'), fc ? `${fc.start_month ?? '—'} → ${fc.end_month ?? '—'} · ${fc.curve}` : '—'], [tx('Reason'), fc?.note ?? '—']]} />
        </aside>
      </div>
    </div>
  );
}
