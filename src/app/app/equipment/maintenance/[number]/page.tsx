import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { PRIORITY, WO_KIND, WO_STATUS, money, num, pill } from '@/lib/equipment';
import { Field, Flash, Pill, lookups, pjName } from '../../ui';
import { updateWorkOrder } from '../../actions';

export const dynamic = 'force-dynamic';

const NEXT: Record<string, [string, string][]> = {
  REQUESTED: [['OPEN', 'Onayla · iş emri yap'], ['CANCELLED', 'Reddet']], OPEN: [['IN_PROGRESS', 'Başla'], ['WAIT_PARTS', 'Parça bekliyor'], ['DONE', 'Tamamla']],
  IN_PROGRESS: [['WAIT_PARTS', 'Parça bekliyor'], ['DONE', 'Tamamla']], WAIT_PARTS: [['IN_PROGRESS', 'Parça geldi · devam'], ['DONE', 'Tamamla']],
};

export default async function WorkOrder({ params, searchParams: sp }: { params: { number: string }; searchParams: { ok?: string; err?: string } }) {
  const { supabase } = await requireActive();
  const L = await lookups(supabase);
  const { data: w } = await supabase.from('eq_work_orders').select('*, eq_assets(code, name, class_code, hour_meter), eq_pm_plans(name, tasks), eq_inspections(number, items)').eq('number', params.number).maybeSingle();
  if (!w) notFound();
  const a = (w as any).eq_assets, plan = (w as any).eq_pm_plans, ins = (w as any).eq_inspections;
  const total = Number(w.labor_cost) + Number(w.parts_cost) + Number(w.external_cost);
  const down = w.down_start ? Math.round(((w.down_end ? new Date(w.down_end).getTime() : Date.now()) - new Date(w.down_start).getTime()) / 3600000) : null;
  return (
    <div className="min-w-0">
      <div className="antet bg-canvas border-b border-border px-6 py-5">
        <p className="kicker">Equipment · <Link className="hover:text-gold" href="/app/equipment/maintenance">bakım</Link> · {WO_KIND[w.kind]}</p>
        <h1 className="tracking-[-0.01em] mt-1 text-[22px] font-semibold"><span className="font-mono">{w.number}</span> · {w.title}</h1>
        <div className="mt-2 flex flex-wrap gap-1.5"><Pill p={pill(WO_STATUS, w.status)} /><Pill p={pill(PRIORITY, w.priority)} /><Link href={`/app/equipment/assets/${a?.code}?tab=maint`} className="pill border-gold/50 text-gold">{a?.code} · {a?.name}</Link>{w.project_id && <span className="pill border-border">{pjName(L.pj[w.project_id])}</span>}{w.warranty && <span className="pill border-ok/50 text-ok">Garanti</span>}</div>
      </div>
      <Flash sp={sp} />
      <div className="grid gap-6 p-4 sm:p-6 xl:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          <section className="card space-y-2 p-4 text-[13px]">
            <p><b>Bildiren:</b> {w.requested_by ?? '—'} · <b>Açıldı:</b> {String(w.opened_at).slice(0, 16).replace('T', ' ')} {w.started_at && <>· <b>Başladı:</b> {String(w.started_at).slice(0, 16).replace('T', ' ')}</>} {w.done_at && <>· <b>Bitti:</b> {String(w.done_at).slice(0, 16).replace('T', ' ')}</>}</p>
            <p><b>Sayaç:</b> {num(w.meter_at, 0)} sa {down !== null && <>· <b>Duruş:</b> {down} sa</>}</p>
            {w.description && <p className="whitespace-pre-wrap">{w.description}</p>}
            {ins && <p className="text-danger">Kaynak muayene {ins.number}: {(ins.items ?? []).filter((x: any) => !x.ok).map((x: any) => `${x.item}${x.note ? ' (' + x.note + ')' : ''}`).join(' · ')}</p>}
          </section>
          {plan && <section className="card p-4"><p className="font-semibold">{plan.name} · görevler</p><ul className="mt-2 list-inside list-disc text-[13px]">{(plan.tasks ?? []).map((t: string) => <li key={t}>{t}</li>)}</ul></section>}
          <div className="flex flex-wrap gap-2">{(NEXT[w.status] ?? []).map(([s, l]) => <form key={s} action={updateWorkOrder.bind(null, w.number)}><input type="hidden" name="status" value={s} /><button className={s === 'DONE' ? 'btn-gold' : s === 'CANCELLED' ? 'btn-danger' : 'btn-ghost'}>{l}</button></form>)}</div>
        </div>
        <form action={updateWorkOrder.bind(null, w.number)} className="card h-fit space-y-2 p-4">
          <p className="font-semibold">İşçilik · parça · maliyet</p>
          <div className="grid grid-cols-2 gap-2">
            <Field l="Mekanik"><input name="mechanic" defaultValue={w.mechanic ?? ''} className="input" /></Field><Field l="Öncelik"><select name="priority" defaultValue={w.priority} className="input">{['LOW', 'MED', 'HIGH', 'CRIT'].map((k) => <option key={k} value={k}>{PRIORITY[k].l}</option>)}</select></Field>
            <Field l="İşçilik sa"><input name="labor_hours" defaultValue={w.labor_hours} className="input" /></Field><Field l="İşçilik tutarı"><input name="labor_cost" defaultValue={w.labor_cost} className="input" /></Field>
            <Field l="Parça (WMS çıkışı)"><input name="parts_cost" defaultValue={w.parts_cost} className="input" /></Field><Field l="Dış servis"><input name="external_cost" defaultValue={w.external_cost} className="input" /></Field>
            <Field l="Servis PO"><input name="po_code" defaultValue={w.po_code ?? ''} className="input" /></Field><Field l="Sayaç"><input name="meter_at" defaultValue={w.meter_at ?? a?.hour_meter ?? ''} className="input" /></Field>
          </div>
          <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="warranty" defaultChecked={w.warranty} /> Garanti kapsamında</label>
          <Field l="Not"><textarea name="note" rows={3} defaultValue={w.note ?? ''} className="input" /></Field>
          <p className="text-[13px]">Toplam: <b>{money(total, w.currency)}</b></p>
          <button className="btn-gold w-full">Kaydet</button>
        </form>
      </div>
    </div>
  );
}
