import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { StatusPill, Stepper, flowSteps, StatusMark } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';
import { hakedisCalc } from '@/lib/cost';
import { CostNav } from '../../nav';
import { saveHakedis, setHakedisStatus } from '../../actions';

const ST: Record<string, string> = { draft: 'Taslak', waiting: 'Onayda', approved: 'Onaylı', paid: 'Ödendi' };

export default async function Hakedis({ params }: { params: { id: string } }) {
  const { supabase } = await requireActive();
  const { data: h } = await supabase.from('hakedis').select('*, po(id, number, title, currency, vendors(name))').eq('id', params.id).maybeSingle();
  if (!h) notFound();
  const [{ data: lines }, { data: all }] = await Promise.all([
    supabase.from('v_hakedis_lines').select('*').eq('hakedis_id', h.id).order('item_no'),
    supabase.from('hakedis').select('id, period_no, retention_pct, vat_pct, advance_deduction, price_escalation, other_deductions').eq('po_id', h.po_id).lte('period_no', h.period_no).order('period_no'),
  ]);
  // önceki dönemin ödenecek kümülatifi
  const cumEx = (n: number) => (all ?? []).filter((x) => x.period_no <= n).reduce((a, x) => ({ esc: a.esc + Number(x.price_escalation), adv: a.adv + Number(x.advance_deduction), oth: a.oth + Number(x.other_deductions) }), { esc: 0, adv: 0, oth: 0 });
  let prevPayableCum = 0;
  const prevH = (all ?? []).find((x) => x.period_no === h.period_no - 1);
  if (prevH) {
    const { data: pl } = await supabase.from('v_hakedis_lines').select('cum_qty, prev_qty, unit_price').eq('hakedis_id', prevH.id);
    prevPayableCum = hakedisCalc((pl ?? []) as any, prevH as any, cumEx(prevH.period_no), 0).payableCum;
  }
  const c = hakedisCalc((lines ?? []) as any, h as any, cumEx(h.period_no), prevPayableCum);
  const draft = h.status === 'draft';
  const cur = (h as any).po?.currency ?? '';
  const N = (v: number) => fmtNum(v, 2);
  return (
    <div>
      <PageHead title={`Hakediş ${h.period_no} · ${(h as any).po?.number}`} back={{ href: '/app/cost/progress-payments', label: 'Hakedişler' }} status={<StatusMark s={h.status} label={ST[h.status]} />}
        meta={<><span className="font-medium text-ink">{(h as any).po?.vendors?.name ?? ''}</span><span>{(h as any).po?.title ?? ''}</span><span>Dönem sonu {fmtDate(h.period_end)}</span></>}>
        {h.status === 'draft' && <form action={setHakedisStatus}><input type="hidden" name="id" value={h.id} /><input type="hidden" name="to" value="waiting" /><button className="btn-gold">Onaya gönder</button></form>}
        {h.status === 'waiting' && <><form action={setHakedisStatus}><input type="hidden" name="id" value={h.id} /><input type="hidden" name="to" value="approved" /><button className="btn-gold">Onayla</button></form><form action={setHakedisStatus}><input type="hidden" name="id" value={h.id} /><input type="hidden" name="to" value="draft" /><button className="btn-ghost">Düzeltmeye geri gönder</button></form></>}
        {h.status === 'approved' && <form action={setHakedisStatus}><input type="hidden" name="id" value={h.id} /><input type="hidden" name="to" value="paid" /><button className="btn-gold">Ödendi</button></form>}
      </PageHead>
      <div className="border-b border-border px-4 py-4 sm:px-6"><Stepper steps={flowSteps(Object.entries(ST) as [string, string][], h.status)} /></div>
      <CostNav at="/app/cost/progress-payments" />
      <form action={saveHakedis} className="space-y-4 p-4 sm:p-6">
        <input type="hidden" name="id" value={h.id} />
        <div className="card overflow-x-auto p-2">
          <table className="tbl"><thead><tr><th>#</th><th>İş kalemi</th><th>Birim</th><th className="text-end">Sözleşme miktarı</th><th className="text-end">Birim fiyat</th><th className="text-end">Önceki kümülatif</th><th className="text-end">Kümülatif (bu hakediş)</th><th className="text-end">Bu dönem</th><th className="text-end">İlerleme %</th><th className="text-end">Kümülatif tutar</th></tr></thead>
            <tbody>{(lines ?? []).map((l) => <tr key={l.id}><td>{l.item_no}</td><td>{l.description}</td><td>{l.unit}</td><td className="text-end">{fmtNum(l.contract_qty, 2)}</td><td className="text-end">{N(l.unit_price)}</td><td className="text-end">{fmtNum(l.prev_qty, 2)}</td>
              <td className="text-end">{draft ? <input name={`q_${l.id}`} defaultValue={l.cum_qty} className="input !w-28 !py-1 text-end" /> : fmtNum(l.cum_qty, 2)}</td>
              <td className="text-end">{fmtNum(Number(l.cum_qty) - Number(l.prev_qty), 2)}</td><td className="text-end">{Number(l.contract_qty) ? fmtNum((Number(l.cum_qty) / Number(l.contract_qty)) * 100, 0) : '—'}%</td><td className="text-end">{N(Number(l.cum_qty) * Number(l.unit_price))}</td></tr>)}</tbody></table>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="card grid gap-2 p-4 sm:grid-cols-2">
            <p className="font-semibold sm:col-span-2">Dönem ve kesintiler (bu döneme ait)</p>
            {[['period_start', 'Dönem başı', 'date'], ['period_end', 'Dönem sonu', 'date'], ['retention_pct', 'Teminat kesintisi %'], ['vat_pct', 'KDV %'], ['advance_deduction', 'Avans mahsubu (bu dönem)'], ['price_escalation', 'Fiyat farkı (bu dönem)'], ['other_deductions', 'Diğer kesinti (ceza, malzeme, İSG…)'], ['deduction_note', 'Kesinti açıklaması']].map(([k, l, t]) => (
              <label key={k} className="text-[12px] text-muted">{l}<input name={k} type={t === 'date' ? 'date' : 'text'} defaultValue={(h as any)[k] ?? ''} disabled={!draft} className="input mt-1" /></label>))}
            <label className="text-[12px] text-muted sm:col-span-2">Notlar<textarea name="notes" defaultValue={h.notes ?? ''} disabled={!draft} className="input mt-1" /></label>
            {draft && <button className="btn-gold sm:col-span-2">Kaydet ve hesapla</button>}
          </div>
          <div className="card p-4">
            <p className="mb-2 font-semibold">Hakediş özeti ({cur})</p>
            <table className="tbl"><tbody>
              {[['Kümülatif imalat tutarı', c.cumGross], ['Önceki kümülatif imalat', c.prevGross], ['Bu dönem imalat', c.periodGross], ['+ Fiyat farkı (kümülatif)', cumEx(h.period_no).esc], ['+ KDV (kümülatif)', c.vat], ['− Teminat kesintisi (kümülatif)', c.retention], ['− Avans mahsubu (kümülatif)', cumEx(h.period_no).adv], ['− Diğer kesintiler (kümülatif)', cumEx(h.period_no).oth], ['= Kümülatif ödenecek', c.payableCum], ['− Önceki hakedişlerde ödenecek', prevPayableCum]].map(([l, v]) => <tr key={l as string}><td>{l}</td><td className="text-end">{N(v as number)}</td></tr>)}
              <tr className="text-lg font-semibold"><td>Bu hakediş ödenecek</td><td className="text-end text-gold">{N(c.payable)}</td></tr>
            </tbody></table>
            <p className="mt-2 text-[12px] text-muted">Kümülatif miktar önceki hakedişin altına inemez ve sözleşme miktarını %10’dan fazla aşamaz. Hazırlayan kişi onaylayamaz (görevler ayrılığı).</p>
          </div>
        </div>
      </form>
    </div>
  );
}
