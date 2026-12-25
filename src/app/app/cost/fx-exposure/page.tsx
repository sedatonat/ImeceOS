import { PageHead } from '@/components/Shell';
import { Empty, Pill, Section } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtNum, fmtMoney, fmtDay } from '@/lib/format';
import { fxExposure, type Commit } from '@/lib/fx-exposure';
import { tx } from '@/lib/tx';
import { fetchAll } from '@/lib/fetch-all';

/** FX exposure (read-only): open PO commitments (approved, not yet invoiced) by currency against the project currency, latest rates, ±10 % sensitivity. */
export default async function FxExposure() {
  const { supabase } = await requireActive();
  const [{ data: pos }, { data: inv }, { data: projects }, { data: fs }, { data: rates }] = await Promise.all([
    supabase.from('v_po').select('id, job_no, currency, net_total, status').eq('status', 'approved').limit(5000),
    fetchAll(() => supabase.from('invoices').select('po_id, net_amount, status')),
    supabase.from('projects').select('id, job_no, name'),
    supabase.from('fin_settings').select('project_id, currency'),
    supabase.from('exchange_rates').select('currency, rate_try, rate_date').order('rate_date', { ascending: false }).limit(500),
  ]);
  const last = new Map<string, { rate: number; date: string }>();
  for (const r of rates ?? []) if (!last.has(r.currency)) last.set(r.currency, { rate: Number(r.rate_try), date: r.rate_date });
  const rateMap = new Map(Array.from(last.entries()).map(([k, v]) => [k, v.rate]));
  const invoiced = new Map<string, number>();
  for (const i of inv ?? []) if (i.po_id && i.status !== 'rejected') invoiced.set(i.po_id, (invoiced.get(i.po_id) ?? 0) + Number(i.net_amount ?? 0));
  const prj = new Map((projects ?? []).map((p) => [p.job_no, p]));
  const pcur = new Map((fs ?? []).map((x) => [x.project_id, x.currency]));
  const commits: Commit[] = (pos ?? []).map((p: any) => { const pr = prj.get(p.job_no); return { project: pr ? `${pr.job_no} · ${pr.name}` : (p.job_no ?? '—'), projectCur: (pr && pcur.get(pr.id)) || 'TRY', currency: p.currency ?? 'TRY', open: Math.max(Number(p.net_total ?? 0) - (invoiced.get(p.id) ?? 0), 0) }; });
  const rows = fxExposure(commits, rateMap, 10);
  const priceHidden = (pos ?? []).length > 0 && (pos ?? []).every((p: any) => p.net_total === null);
  return (
    <div>
      <PageHead title={tx('FX exposure')} kicker={tx('Open PO commitments (approved, not yet invoiced) by currency vs project currency · latest rates · ±10 % sensitivity')} />
      <div className="space-y-4 p-4 sm:p-6">
        <Section title={tx('Rates used')} sub={tx('Latest entered rate per currency (TRY per unit) · Definitions → Exchange rates')}>
          <div className="flex flex-wrap gap-2 text-[12px]">{Array.from(last.entries()).map(([c, v]) => <Pill key={c} tone="info" dot={false}>{c} {fmtNum(v.rate, 4)} · {fmtDay(v.date)}</Pill>)}{!last.size && <span className="text-muted">{tx('No rate entered.')}</span>}</div>
        </Section>
        <div className="card overflow-x-auto">
          <table className="tbl min-w-full">
            <thead><tr><th>{tx('Project')}</th><th>{tx('Commitment currency')}</th><th className="num">{tx('Open commitment')}</th><th>{tx('Project currency')}</th><th className="num">{tx('In project currency')}</th><th className="num">{tx('+10 % move')}</th><th className="num">{tx('−10 % move')}</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={`${r.project}|${r.currency}`}>
                <td>{r.project}</td><td className="code">{r.currency}</td><td className="num">{fmtMoney(r.open)}</td><td className="code">{r.projectCur}</td>
                <td className="num">{r.missingRate ? <Pill tone="warn" dot={false}>{tx('No rate')}</Pill> : fmtMoney(r.inProject!)}</td>
                <td className={`num ${r.up ? 'text-danger' : 'text-muted'}`}>{r.up === null ? '—' : fmtMoney(r.up)}</td>
                <td className={`num ${r.down ? 'text-ok' : 'text-muted'}`}>{r.down === null ? '—' : fmtMoney(r.down)}</td>
              </tr>))}</tbody>
          </table>
          {!rows.length && <Empty title={priceHidden ? tx('Prices are hidden for your profile') : tx('No open foreign-currency commitments')} />}
        </div>
        <p className="text-[11px] text-muted">{tx('+10 % = the commitment currency strengthens 10 % against the project currency (extra cost); same-currency commitments carry no FX risk.')}</p>
      </div>
    </div>
  );
}
