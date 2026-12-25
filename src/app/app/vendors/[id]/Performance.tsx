import { createClient } from '@/lib/supabase/server';
import { Pill } from '@/components/ui';
import { fmtDate, fmtNum } from '@/lib/format';
import { scorecard, pickWeights, quarterOf, CRITERIA } from '@/lib/vendorscore';
import { rateVendorPeriod, saveScoreWeights } from '../score-actions';
import { tx } from '@/lib/tx';
import { DELAY_CAUSES } from '@/lib/lg-exceptions';
import { setDelayCause } from '../delay-actions';

export const BAND_TONE = { preferred: 'ok', approved: 'gold', watch: 'danger' } as const;
export const bandLabel = (b: string) => (b === 'preferred' ? tx('Preferred') : b === 'approved' ? tx('Approved') : tx('Watch list'));
const CL: Record<string, string> = { get quality() { return tx('Quality'); }, get delivery() { return tx('Delivery'); }, get hse() { return tx('HSE'); }, get documents() { return tx('Documents'); }, get service() { return tx('Service'); } } as any;

/** Vendor performance panel: facts from v_vendor_perf (auto), weighted scorecard without price, periodic 1–5 rating, weights. */
export default async function Performance({ id, cats }: { id: string; cats: string[] }) {
  const supabase = createClient();
  const period = quarterOf();
  const [{ data: perf }, { data: byPrj }, { data: rt }, { data: ws }] = await Promise.all([
    supabase.from('v_vendor_perf').select('*').eq('vendor_id', id).maybeSingle(),
    supabase.from('v_vendor_project_perf').select('*, projects(job_no, name)').eq('vendor_id', id),
    supabase.from('vendor_period_ratings').select('criterion, score, period, rated_by').eq('vendor_id', id),
    supabase.from('vendor_score_weights').select('*'),
  ]);
  const [{ data: adj }, { data: late }] = await Promise.all([
    supabase.from('v_vendor_otd_adj').select('*').eq('vendor_id', id).maybeSingle(),
    supabase.from('v_vendor_perf_lines').select('po_line_id, po_id, po_number, description, committed_date, last_receipt').eq('vendor_id', id).eq('delivered', true).eq('on_time', false).not('committed_date', 'is', null).order('last_receipt', { ascending: false }).limit(200),
  ]);
  const lateIds = (late ?? []).map((l: any) => l.po_line_id);
  const { data: causes } = lateIds.length ? await supabase.from('po_delay_causes').select('po_line_id, cause, note').in('po_line_id', lateIds) : { data: [] as any[] };
  const causeOf = (lid: string) => (causes ?? []).find((c: any) => c.po_line_id === lid);
  const w = pickWeights(ws, cats);
  const sc = scorecard(perf, (rt ?? []) as any[], w);
  const d = (x: any, n = 1, suf = '') => (x === null || x === undefined ? '—' : `${fmtNum(Number(x), n)}${suf}`);
  const facts: [string, string][] = [
    [tx('Deliveries'), d(perf?.deliveries, 0)], [tx('On time (original date)'), d(perf?.on_time_pct, 1, '%')], [tx('On time excl. non-vendor causes'), d(adj?.otd_ex_pct, 1, '%')], ['OTIF', d(perf?.otif_pct, 1, '%')],
    [tx('Rejected · PPM'), `${d(perf?.rejected_qty, 0)} · ${d(perf?.ppm, 0)}`], ['NCR', d(perf?.ncr_count, 0)], [tx('Lead time (days) · σ'), `${d(perf?.lead_mean)} · ${d(perf?.lead_sd)}`],
  ];
  return (
    <section className="card space-y-3 p-4">
      <div className="flex items-center justify-between"><p className="font-semibold">{tx('Performance and scorecard')}</p>
        {sc.band ? <Pill tone={BAND_TONE[sc.band]}>{bandLabel(sc.band)} · {fmtNum(sc.score!, 0)}</Pill> : <span className="text-[11px] text-muted">{tx('not enough data')}</span>}</div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[12px]">{facts.map(([l, x]) => <div key={l}><dt className="text-[11px] text-muted">{l}</dt><dd className="font-mono">{x}</dd></div>)}</dl>
      <div className="overflow-x-auto"><table className="tbl text-[12px]"><thead><tr><th>{tx('Criterion')}</th><th className="text-end">{tx('Weight')}</th><th className="text-end">{tx('Score')}</th></tr></thead>
        <tbody>{CRITERIA.map((c) => <tr key={c}><td>{CL[c]}{['quality', 'delivery'].includes(c) && <span className="ms-1 text-[10px] text-muted">{tx('auto')}</span>}</td><td className="text-end font-mono">{fmtNum(w[c], 0)}</td><td className="text-end font-mono">{sc.parts[c] === null ? '—' : fmtNum(sc.parts[c]!, 0)}</td></tr>)}</tbody></table></div>
      <p className="text-[11px] text-muted">{tx('Price is not part of the score. Bands: ≥{p} preferred, ≥{a} approved, below that watch.', { p: fmtNum(w.preferred, 0), a: fmtNum(w.approved, 0) })}</p>
      {(byPrj ?? []).length > 0 && <details><summary className="cursor-pointer text-[12px] text-gold">{tx('By project')}</summary>
        <div className="overflow-x-auto"><table className="tbl mt-1 text-[12px]"><thead><tr><th>{tx('Project')}</th><th className="text-end">{tx('Deliveries')}</th><th className="text-end">OTIF</th><th className="text-end">PPM</th></tr></thead>
          <tbody>{(byPrj ?? []).map((p: any) => <tr key={p.project_id}><td>{p.projects?.job_no}</td><td className="text-end font-mono">{p.deliveries}</td><td className="text-end font-mono">{d(p.otif_pct, 0, '%')}</td><td className="text-end font-mono">{d(p.ppm, 0)}</td></tr>)}</tbody></table></div></details>}
      {(late ?? []).length > 0 && <details><summary className="cursor-pointer text-[12px] text-gold">{tx('Late deliveries · cause ({n}, {m} without cause)', { n: (late ?? []).length, m: Number(adj?.late_no_cause ?? 0) })}</summary>
        <p className="mt-1 text-[11px] text-muted">{tx('Causes other than the vendor are left out of the adjusted on-time figure; the original figure does not change.')}</p>
        <ul className="mt-1 space-y-1 text-[12px]">{(late ?? []).map((l: any) => { const c = causeOf(l.po_line_id); return (
          <li key={l.po_line_id} className="rounded border border-border p-2">
            <p><span className="code">{l.po_number}</span> · {l.description}</p>
            <p className="text-[11px] text-muted">{tx('Committed')} {fmtDate(l.committed_date)} · {tx('received')} {fmtDate(l.last_receipt)}</p>
            <form action={setDelayCause} className="mt-1 flex gap-1"><input type="hidden" name="po_line_id" value={l.po_line_id} /><input type="hidden" name="po_id" value={l.po_id} /><input type="hidden" name="vendor_id" value={id} />
              <select name="cause" defaultValue={c?.cause ?? ''} className="input !py-1 text-[12px]"><option value="">{tx('No cause')}</option>{DELAY_CAUSES.map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}</select>
              <input name="note" defaultValue={c?.note ?? ''} placeholder={tx('Note')} className="input !py-1 text-[12px]" /><button className="btn-ghost !py-1 text-[12px]">{tx('Save')}</button></form>
          </li>); })}</ul></details>}
      <details><summary className="cursor-pointer text-[12px] text-gold">{tx('Rate this period ({period})', { period })}</summary>
        <form action={rateVendorPeriod} className="mt-2 space-y-2"><input type="hidden" name="vendor_id" value={id} /><input type="hidden" name="period" value={period} />
          {(['hse', 'documents', 'service'] as const).map((c) => <label key={c} className="flex items-center justify-between gap-2 text-[12px]">{CL[c]}<select name={c} defaultValue="" className="input !w-24 !py-1"><option value="">—</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>)}
          <input name="comment" placeholder={tx('Comment')} className="input !py-1 text-[12px]" /><button className="btn-gold w-full !py-1 text-[12px]">{tx('Save rating')}</button></form></details>
      <details><summary className="cursor-pointer text-[12px] text-gold">{tx('Weights and bands')}</summary>
        <form action={saveScoreWeights} className="mt-2 grid grid-cols-2 gap-2 text-[11px]"><input type="hidden" name="back" value={`/app/vendors/${id}`} />
          <label className="col-span-2 text-muted">{tx('Category code (empty = company default)')}<input name="category_code" className="input mt-1" /></label>
          {CRITERIA.map((c) => <label key={c} className="text-muted">{CL[c]}<input name={`w_${c}`} type="number" min="0" step="1" defaultValue={w[c]} className="input mt-1" /></label>)}
          <label className="text-muted">{tx('Preferred from')}<input name="band_preferred" type="number" min="0" max="100" defaultValue={w.preferred} className="input mt-1" /></label>
          <label className="text-muted">{tx('Approved from')}<input name="band_approved" type="number" min="0" max="100" defaultValue={w.approved} className="input mt-1" /></label>
          <button className="btn-ghost col-span-2 !py-1">{tx('Save weights')}</button></form></details>
    </section>
  );
}
