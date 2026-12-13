import { PageHead } from '@/components/Shell';
import { Section, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { addMonths, billingCalc, billingOpts, fxTo, resolveCur, leafRows, loadCost, loadProjects, loadRevenue, monthLabel, monthRange, spread, thisMonth } from '@/lib/finance';
import { CostNav, Help, N0, ProjectBar } from '../nav';

/** Nakit akışı (C-13): çıkış (PO ödeme planı, fatura vadesi, taahhüt dışı tahmin) · giriş (işveren hakedişi vadesi, tahsilat, faturalanacak kalan) · net · kümülatif. */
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
  const b = (m: string | null | undefined) => (!m ? 'Tarihsiz' : m.slice(0, 7) < months[0] ? 'Önce' : m.slice(0, 7) > months[months.length - 1] ? 'Sonra' : m.slice(0, 7));
  const cols = ['Önce', ...months, 'Sonra'];
  const z = () => Object.fromEntries([...cols, 'Tarihsiz'].map((c) => [c, 0])) as Record<string, number>;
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
  const outT = (c: string) => P[c] + D[c] + F[c], inT = (c: string) => IN[c] + RF[c];
  let cum = 0, cumAct = 0;
  const N = (v: number) => (Math.abs(v) < 0.5 ? '—' : N0(v));
  const sumAll = (o: Record<string, number>) => Object.values(o).reduce((a, x) => a + x, 0);
  return (
    <div>
      <PageHead title="Nakit akışı" kicker="Çıkış: ödeme planı · fatura vadesi · taahhüt dışı tahmin  ·  Giriş: işveren hakedişi · faturalanacak kalan  ·  net · kümülatif" />
      <CostNav at="/app/cost/cash-flow" p={pid} pb={C.pb} kur={C.kur} />
      <div className="space-y-5 p-4 sm:p-6">
        <ProjectBar projects={projects} pid={pid} cur={C} />
        <StatGrid cols={4}>
          <Stat label="Planlanan çıkış (12 ay)" value={N0(months.filter((m) => m >= now).reduce((a, m) => a + outT(m), 0))} />
          <Stat label="Beklenen giriş (12 ay)" value={N0(months.filter((m) => m >= now).reduce((a, m) => a + inT(m), 0))} />
          <Stat label="Vadesi geçmiş alacak" value={N0(IN['Önce'] + months.filter((m) => m < now).reduce((a, m) => a + IN[m], 0))} tone="warn" />
          <Stat label="Vadesi geçmiş borç" value={N0(D['Önce'] + months.filter((m) => m < now).reduce((a, m) => a + D[m], 0))} tone="danger" />
        </StatGrid>
        <Section title="Aylık nakit tablosu" sub={`${d.cur} · bugün: ${monthLabel(now)} · gecikmiş vadeler "Önce" sütununda birikir`} pad={false}>
          <div className="overflow-x-auto"><table className="tbl min-w-full"><thead><tr><th className="sticky start-0 bg-surface">Kalem</th>{cols.map((c) => <th key={c} className={`text-end ${c === now ? 'text-gold' : ''}`}>{/^\d{4}-\d{2}$/.test(c) ? monthLabel(c) : c}</th>)}</tr></thead>
            <tbody>
              <tr className="bg-surface-2/40 font-semibold"><td className="sticky start-0 bg-surface" colSpan={cols.length + 1}>Giriş</td></tr>
              <tr><td className="sticky start-0 bg-surface">İşveren hakedişi (onaylı, vade)</td>{cols.map((c) => <td key={c} className="text-end tabular-nums text-ok">{N(IN[c])}</td>)}</tr>
              <tr><td className="sticky start-0 bg-surface">Faturalanacak kalan (tahmin)</td>{cols.map((c) => <td key={c} className="text-end tabular-nums text-muted">{N(RF[c])}</td>)}</tr>
              <tr><td className="sticky start-0 bg-surface">Tahsil edilen</td>{cols.map((c) => <td key={c} className="text-end tabular-nums">{N(RC[c])}</td>)}</tr>
              <tr className="bg-surface-2/40 font-semibold"><td className="sticky start-0 bg-surface" colSpan={cols.length + 1}>Çıkış</td></tr>
              <tr><td className="sticky start-0 bg-surface">Ödeme planı (onaylı PO)</td>{cols.map((c) => <td key={c} className="text-end tabular-nums">{N(P[c])}</td>)}</tr>
              <tr><td className="sticky start-0 bg-surface">Fatura vadesi (ödenmemiş)</td>{cols.map((c) => <td key={c} className="text-end tabular-nums text-warn">{N(D[c])}</td>)}</tr>
              <tr><td className="sticky start-0 bg-surface">Taahhüt dışı kalan (FTC dağılımı)</td>{cols.map((c) => <td key={c} className="text-end tabular-nums text-muted">{N(F[c])}</td>)}</tr>
              <tr><td className="sticky start-0 bg-surface">Ödenen</td>{cols.map((c) => <td key={c} className="text-end tabular-nums">{N(PD[c])}</td>)}</tr>
              <tr className="border-t-2 border-border font-semibold"><td className="sticky start-0 bg-surface">Net (plan)</td>{cols.map((c) => { const v = inT(c) - outT(c); return <td key={c} className={`text-end tabular-nums ${v < 0 ? 'text-danger' : 'text-ok'}`}>{N(v)}</td>; })}</tr>
              <tr className="font-semibold"><td className="sticky start-0 bg-surface">Kümülatif net (plan)</td>{cols.map((c) => { cum += inT(c) - outT(c); return <td key={c} className={`text-end tabular-nums ${cum < 0 ? 'text-danger' : ''}`}>{N(cum)}</td>; })}</tr>
              <tr className="text-muted"><td className="sticky start-0 bg-surface">Kümülatif gerçekleşen (tahsilat − ödeme)</td>{cols.map((c) => { cumAct += RC[c] - PD[c]; return <td key={c} className="text-end tabular-nums">{N(cumAct)}</td>; })}</tr>
            </tbody></table></div>
        </Section>
        <p className="text-[12px] text-muted">Tarihsiz: ödeme planı {N0(P['Tarihsiz'])} · fatura {N0(D['Tarihsiz'])}. Toplam plan çıkışı {N0(sumAll(P) + sumAll(D) + sumAll(F))}, plan girişi {N0(sumAll(IN) + sumAll(RF))}.</p>
        <Help>
          <p>Çıkış tarafı: siparişlerin ödeme planı (avans, ara ödeme, teslimde, teminat iadesi), vadesi gelmiş ödenmemiş faturalar ve henüz taahhüt edilmemiş kalan maliyetin (FTC) Tahmin sekmesindeki eğriyle aylara dağılımı.</p>
          <p>Giriş tarafı: işverenin onayladığı hakedişlerin vadesi (dönem sonu + ödeme günü) ve revize sözleşmeden henüz faturalanmamış kısmın sözleşme bitişine kadar çan eğrisiyle dağılımı. Negatif kümülatif net, projenin finansman ihtiyacıdır.</p>
        </Help>
      </div>
    </div>
  );
}
