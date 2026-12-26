import { canWrite } from '@/lib/rights';
import { May } from '@/components/ui';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtNum } from '@/lib/format';
import { saveWpsNode } from '../misc/actions';
import { tx } from '@/lib/tx';

// WPS-centred view: requisitions, order commitment, logistics cost and module records are gathered on each node.
export default async function Wps() {
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['wps_nodes']);
  const [{ data: nodes }, { data: mr }, { data: pol }, { data: cc }, { data: lc }, { data: recs }, { data: rates }] = await Promise.all([
    supabase.from('wps_nodes').select('*').order('code'),
    supabase.from('mr').select('wps_code, status'),
    supabase.from('po_lines_r').select('wps_code, qty, unit_price, po(currency)').eq('deleted', false),
    supabase.from('cost_codes').select('code, wps_code'),
    supabase.from('logistics_costs').select('cost_code, amount, currency'),
    supabase.from('module_records').select('wps_code'),
    supabase.from('exchange_rates').select('currency, rate_try, rate_date').order('rate_date', { ascending: false }),
  ]);
  const rate = (c?: string) => (!c || c === 'TRY' ? 1 : Number((rates ?? []).find((r) => r.currency === c)?.rate_try ?? 0));
  const under = (w: string | null | undefined, node: string) => !!w && (w === node || w.startsWith(node + '.'));
  const ccW = new Map((cc ?? []).map((c) => [c.code, c.wps_code]));
  const rows = (nodes ?? []).map((n) => ({
    ...n,
    depth: n.code.split('.').length - 1,
    mr: (mr ?? []).filter((x) => under(x.wps_code, n.code)).length,
    po: (pol ?? []).filter((x: any) => under(x.wps_code, n.code)).reduce((a: number, x: any) => a + Number(x.qty) * Number(x.unit_price) * rate(x.po?.currency), 0),
    log: (lc ?? []).filter((x) => under(ccW.get(x.cost_code ?? ''), n.code)).reduce((a, x) => a + Number(x.amount) * rate(x.currency), 0),
    rec: (recs ?? []).filter((x) => under(x.wps_code, n.code)).length,
  }));
  return (
    <div>
      <PageHead title={tx('WPS and cost')} kicker={tx('Work package structure · child nodes roll up into parents · amounts in TRY at latest rate')} />
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-4">
        <section className="card overflow-x-auto p-2 lg:col-span-3">
          <table className="tbl"><thead><tr><th>WPS</th><th>{tx('Name')}</th><th className="text-end">{tx('Requisition')}</th><th className="text-end">{tx('Order commitment')}</th><th className="text-end">{tx('Logistics')}</th><th className="text-end">{tx('Module records')}</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.code}><td className="font-mono" style={{ paddingLeft: 12 + r.depth * 16 }}>{r.code}</td><td className={r.depth ? '' : 'font-medium'}>{r.name}</td><td className="text-end">{r.mr || '—'}</td><td className="text-end">{r.po ? fmtNum(r.po) : '—'}</td><td className="text-end">{r.log ? fmtNum(r.log) : '—'}</td><td className="text-end">{r.rec || '—'}</td></tr>)}</tbody></table>
        </section>
        <section className="card h-fit p-4"><p className="kicker">{tx('WPS node')}</p>
          <May write={may('wps_nodes')}><form action={saveWpsNode} className="mt-3 grid gap-2"><input name="code" required placeholder="05.02.01" className="input font-mono" /><input name="name" required placeholder={tx('Name')} className="input" /><input name="parent_code" placeholder={tx('Parent (from code if empty)')} className="input font-mono" /><button className="btn-gold">{tx('Save')}</button></form></May>
          <p className="mt-3 text-[11px] text-muted">{tx('The WPS code is a fixed standard number; requisitions, order lines, cost codes and module records link to this code.')}</p></section>
      </div>
    </div>
  );
}
