import DateField from '@/components/DateField';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, Section, Stat, StatGrid, StatusPill } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { billingCalc, billingOpts, loadCost, loadProjects, resolveCur, loadRevenue, rollup, STATUS_TR, totals, wip } from '@/lib/finance';
import { CostNav, Help, N0, P0, ProjectBar } from '../nav';
import { createClientBilling } from '../fin-actions';

/** İşveren hakedişi (giden hakediş / payment application): SOV satırlarında kümülatif %, kesintiler, işveren onayı, tahsilat. */
export default async function IsverenHakedis({ searchParams }: { searchParams: { p?: string; pb?: string; kur?: string } }) {
  const { supabase } = await requireActive();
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
  const overdue = rows.filter((r) => r.status === 'certified' && r.due_date && r.due_date < new Date().toISOString().slice(0, 10));
  return (
    <div>
      <PageHead title="İşveren hakedişi" kicker="Hakediş planı (SOV) · kümülatif % · teminat, avans mahsubu, KDV · işveren onayı · tahsilat · WIP" />
      <CostNav at="/app/maliyet/isveren-hakedis" p={pid} pb={C.pb} kur={C.kur} />
      <div className="space-y-5 p-4 sm:p-6">
        <ProjectBar projects={projects} pid={pid} cur={C} />
        <StatGrid cols={4}>
          <Stat label="Revize sözleşme" value={N0(rev.revised)} />
          <Stat label="Onaylı hakediş (kümülatif brüt)" value={N0(rev.billed)} sub={rev.revised ? `Sözleşmenin ${P0(rev.billed / rev.revised)}'i` : undefined} bar={rev.revised ? { v: rev.billed, max: rev.revised } : undefined} />
          <Stat label="Kazanılmış hasılat (maliyet %)" value={N0(w.earned)} sub={`Tamamlanma ${P0(w.pct)} · gerçekleşen ÷ EAC`} />
          <Stat label={w.overUnder >= 0 ? 'Fazla faturalama' : 'Eksik faturalama'} value={N0(Math.abs(w.overUnder))} tone={w.overUnder < 0 ? 'warn' : 'info'} sub={w.overUnder < 0 ? 'Yapılan iş faturalanandan fazla: hakediş hazırlayın' : 'Faturalanan yapılan işten fazla'} />
        </StatGrid>
        {k ? (
          <Section title="Yeni hakediş" sub={`${k.number} · ${k.title} · teminat %${k.retention_pct} · KDV %${k.vat_pct}`}>
            <form action={createClientBilling} className="flex flex-wrap items-end gap-2"><input type="hidden" name="contract_id" value={k.id} /><label className="text-[11px] text-muted">Dönem sonu<DateField name="period_end" defaultValue={new Date().toISOString().slice(0, 10)} className="input" /></label><button className="btn-gold">Hakediş hazırla</button><span className="text-[12px] text-muted">Önceki hakedişin kümülatif %'leri kopyalanır; yalnız artışı girersiniz.</span></form>
          </Section>) : <div className="card"><Empty title="İşveren sözleşmesi yok" text="Önce Sözleşmeler sekmesinden işveren sözleşmesini ve hakediş planını (SOV) girin." action={<a href={`/app/maliyet/sozlesmeler?p=${pid}`} className="btn-gold">Sözleşme tanımla</a>} /></div>}
        <div className="card overflow-x-auto">
          <table className="tbl min-w-full"><thead><tr><th>No</th><th>Dönem sonu</th><th className="text-end">Bu dönem brüt</th><th className="text-end">Kümülatif brüt</th><th className="text-end">Teminat</th><th className="text-end">Fiyat farkı</th><th className="text-end">Stopaj</th><th className="text-end">Avans mahsubu</th><th className="text-end">KDV</th><th className="text-end">KDV tevkifatı</th><th className="text-end">Ödenecek</th><th className="text-end">Onaylanan</th><th>Vade</th><th>Durum</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.id}>
              <td><Link href={`/app/maliyet/isveren-hakedis/${r.id}`} className="code text-gold">IPA-{String(r.period_no).padStart(2, '0')}</Link></td><td>{fmtDate(r.period_end)}</td>
              <td className="text-end tabular-nums">{N0(r.periodGross)}</td><td className="text-end tabular-nums">{N0(r.cumGross)}</td><td className="text-end tabular-nums">{N0(r.retention)}</td><td className="text-end tabular-nums">{r.escalation ? N0(r.escalation) : '—'}</td><td className="text-end tabular-nums">{r.withholding ? N0(r.withholding) : '—'}</td><td className="text-end tabular-nums">{N0(Number(r.advance_recovery))}</td><td className="text-end tabular-nums">{N0(r.vat)}</td><td className="text-end tabular-nums">{r.vatWithheld ? N0(r.vatWithheld) : '—'}</td>
              <td className="text-end tabular-nums font-semibold">{N0(r.payable)}</td><td className="text-end tabular-nums">{r.certified_amount ? N0(Number(r.certified_amount)) : '—'}</td>
              <td className={overdue.includes(r) ? 'text-danger' : ''}>{fmtDate(r.due_date)}</td><td><StatusPill s={r.status} label={STATUS_TR[r.status]} /></td></tr>)}</tbody></table>
          {!rows.length && <Empty title="Hakediş yok" text="İlk hakedişi yukarıdan hazırlayın." />}
        </div>
        <Help>
          <p>Hakediş, hakediş planındaki (SOV) her satırın <b>kümülatif tamamlanma %</b>'siyle hazırlanır; bu dönem = kümülatif − önceki. Sözleşmede açıksa <b>fiyat farkı</b> endekslerden hesaplanıp matraha eklenir (F = bu dönem iş × B × (Pn − 1)); <b>stopaj</b> matrahın %'si olarak kesilir; <b>KDV tevkifatı</b> açıksa KDV'nin tevkif oranı (inşaatta 4/10) işverence kesilir ve vergi dairesine ödenir (C-19). Kesintiler: teminat (matrahın %'si), avans mahsubu, diğer; KDV (matrah − avans mahsubu) üzerinden (C-16).</p>
          <p>Akış: taslak → işverene sunuldu → işveren onayladı (onaylanan tutar ve vade girilir) → tahsil edildi. Onaylanan hakediş WIP'te "faturalanan", vadesi nakit akışında "beklenen tahsilat" olur. Vadesi geçen onaylı hakediş kırmızıdır.</p>
          <p><b>WIP</b> (Vista/Sage): tamamlanma % = gerçekleşen ÷ EAC; kazanılmış hasılat = revize sözleşme × %; fark eksik (−) ya da fazla (+) faturalamadır.</p>
        </Help>
      </div>
    </div>
  );
}
