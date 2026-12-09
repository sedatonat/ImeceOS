import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtNum } from '@/lib/format';
import { saveWpsNode } from '../diger/actions';

// WPS merkezli görünüm: her düğümde talep, sipariş taahhüdü, lojistik maliyet ve modül kayıtları toplanır.
export default async function Wps() {
  const { supabase } = await requireActive();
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
      <PageHead title="WPS ve maliyet" kicker="İş paketi yapısı · alt düğümler üst düğümde toplanır · tutarlar son kurla TRY" />
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-4">
        <section className="card overflow-x-auto p-2 lg:col-span-3">
          <table className="tbl"><thead><tr><th>WPS</th><th>Ad</th><th className="text-end">Talep</th><th className="text-end">Sipariş taahhüdü</th><th className="text-end">Lojistik</th><th className="text-end">Modül kaydı</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.code}><td className="font-mono" style={{ paddingLeft: 12 + r.depth * 16 }}>{r.code}</td><td className={r.depth ? '' : 'font-medium'}>{r.name}</td><td className="text-end">{r.mr || '—'}</td><td className="text-end">{r.po ? fmtNum(r.po) : '—'}</td><td className="text-end">{r.log ? fmtNum(r.log) : '—'}</td><td className="text-end">{r.rec || '—'}</td></tr>)}</tbody></table>
        </section>
        <section className="card h-fit p-4"><p className="kicker">WPS düğümü</p>
          <form action={saveWpsNode} className="mt-3 grid gap-2"><input name="code" required placeholder="05.02.01" className="input font-mono" /><input name="name" required placeholder="Ad" className="input" /><input name="parent_code" placeholder="Üst (boşsa koddan)" className="input font-mono" /><button className="btn-gold">Kaydet</button></form>
          <p className="mt-3 text-[11px] text-muted">WPS kodu sabit standart numaradır; talep, sipariş satırı, maliyet kodu ve modül kayıtları bu koda bağlanır.</p></section>
      </div>
    </div>
  );
}
