import { Select } from '@/components/ui';
import { tx, L as labels } from '@/lib/tx';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { PRIORITY, WO_KIND, WO_STATUS, failedPoints, money, num, pill } from '@/lib/equipment';
import { Field, Pill, lookups, pjName } from '../../ui';
import { updateWorkOrder } from '../../actions';
import { fmtDay, fmtDateTimeS, amountInput } from '@/lib/format';

export const dynamic = 'force-dynamic';

const NEXT = labels<Record<string, [string, string][]>>({
  REQUESTED: [['OPEN', 'Approve · make work order'], ['CANCELLED', 'Reject']], OPEN: [['IN_PROGRESS', 'Begin work'], ['WAIT_PARTS', 'Waiting for parts'], ['DONE', 'Complete']],
  IN_PROGRESS: [['WAIT_PARTS', 'Waiting for parts'], ['DONE', 'Complete']], WAIT_PARTS: [['IN_PROGRESS', 'Parts arrived · resume'], ['DONE', 'Complete']],
});

export default async function WorkOrder(props: { params: Promise<{ number: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const params = await props.params;
  const { supabase } = await requireActive();
  const L = await lookups(supabase);
  const { data: w } = await supabase.from('eq_work_orders').select('*, eq_assets(code, name, class_code, hour_meter), eq_pm_plans(name, tasks), eq_inspections!eq_work_orders_inspection_id_fkey(number, items)').eq('number', params.number).maybeSingle();
  if (!w) notFound();
  const { data: issued } = await supabase.from('v_stock_move_list').select('id, doc_id, number, doc_date, status, stock_code, description, qty, unit').eq('eq_wo_number', w.number).order('doc_date', { ascending: false });
  const a = (w as any).eq_assets, plan = (w as any).eq_pm_plans, ins = (w as any).eq_inspections;
  const total = Number(w.labor_cost) + Number(w.parts_cost) + Number(w.external_cost);
  const down = w.down_start ? Math.round(((w.down_end ? new Date(w.down_end).getTime() : Date.now()) - new Date(w.down_start).getTime()) / 3600000) : null;
  return (
    <div className="min-w-0">
      <div className="antet bg-canvas border-b border-border px-6 py-5">
        <p className="kicker">{tx('Equipment')} · <Link className="hover:text-gold" href="/app/equipment/maintenance">{tx('maintenance')}</Link> · {WO_KIND[w.kind]}</p>
        <h1 className="tracking-[-0.01em] mt-1 text-[22px] font-semibold"><span className="font-mono">{w.number}</span> · {w.title}</h1>
        <div className="mt-2 flex flex-wrap gap-1.5"><Pill p={pill(WO_STATUS, w.status)} /><Pill p={pill(PRIORITY, w.priority)} /><Link href={`/app/equipment/assets/${a?.code}?tab=maint`} className="pill border-gold/50 text-gold">{a?.code} · {a?.name}</Link>{w.project_id && <span className="pill border-border">{pjName(L.pj[w.project_id])}</span>}{w.warranty && <span className="pill border-ok/50 text-ok">{tx('Warranty')}</span>}</div>
      </div>
      <div className="grid grid-cols-1 gap-6 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          <section className="card space-y-2 p-4 text-[13px]">
            <p><b>{tx('Reported by:')}</b> {w.requested_by ?? '—'} · <b>{tx('Opened:')}</b> {fmtDateTimeS(w.opened_at)} {w.started_at && <>· <b>{tx('Started:')}</b> {fmtDateTimeS(w.started_at)}</>} {w.done_at && <>· <b>{tx('Finished:')}</b> {fmtDateTimeS(w.done_at)}</>}</p>
            <p><b>{tx('Meter:')}</b> {num(w.meter_at)} {tx('h')} {down !== null && <>· <b>{tx('Downtime:')}</b> {down} {tx('h')}</>}</p>
            {w.description && <p className="whitespace-pre-wrap">{w.description}</p>}
            {ins && <p className="text-danger">{tx('Source inspection')} {ins.number}: {failedPoints(ins.items)}</p>}
          </section>
          {plan && <section className="card p-4"><p className="font-semibold">{plan.name} · {tx('tasks')}</p><ul className="mt-2 list-inside list-disc text-[13px]">{(plan.tasks ?? []).map((t: string) => <li key={t}>{t}</li>)}</ul></section>}
          {!!issued?.length && <section className="card overflow-x-auto p-4"><p className="font-semibold">{tx('Issued materials')}</p>
            <table className="tbl mt-2"><thead><tr><th>{tx('Document')}</th><th>{tx('Date')}</th><th>{tx('Stock code')}</th><th>{tx('Item description')}</th><th className="text-end">{tx('Qty')}</th><th>{tx('Unit')}</th></tr></thead>
              <tbody>{issued.map((m: any) => <tr key={m.id}><td><Link className="text-gold" href={`/app/warehouse/${m.doc_id}`}>{m.number}</Link></td><td className="whitespace-nowrap">{fmtDay(m.doc_date)}</td><td>{m.stock_code}</td><td>{m.description}</td><td className="text-end">{num(m.qty, 3)}</td><td>{m.unit}</td></tr>)}</tbody></table></section>}
          <div className="flex flex-wrap gap-2">{(NEXT[w.status] ?? []).map(([s, l]) => <form key={s} action={updateWorkOrder.bind(null, w.number)}><input type="hidden" name="status" value={s} /><button className={s === 'DONE' ? 'btn-gold' : s === 'CANCELLED' ? 'btn-danger' : 'btn-ghost'}>{l}</button></form>)}</div>
        </div>
        <form action={updateWorkOrder.bind(null, w.number)} className="card h-fit space-y-2 p-4">
          <p className="font-semibold">{tx('Labour · parts · cost')}</p>
          <div className="grid grid-cols-2 gap-2">
            <Field l={tx('Mechanic')}><input name="mechanic" defaultValue={w.mechanic ?? ''} className="input" /></Field><Field l={tx('Priority')}><Select name="priority" defaultValue={w.priority} className="input">{['LOW', 'MED', 'HIGH', 'CRIT'].map((k) => <option key={k} value={k}>{PRIORITY[k].l}</option>)}</Select></Field>
            <Field l={tx('Labour h')}><input inputMode="decimal" name="labor_hours" defaultValue={amountInput(w.labor_hours, 6)} className="input" /></Field><Field l={tx('Labour amount')}><input inputMode="decimal" name="labor_cost" defaultValue={amountInput(w.labor_cost, 6)} className="input" /></Field>
            <Field l={tx('Parts (WMS issue)')}><input inputMode="decimal" name="parts_cost" defaultValue={amountInput(w.parts_cost, 6)} className="input" /></Field><Field l={tx('External service')}><input inputMode="decimal" name="external_cost" defaultValue={amountInput(w.external_cost, 6)} className="input" /></Field>
            <Field l={tx('Service PO')}><input name="po_code" defaultValue={w.po_code ?? ''} className="input" /></Field><Field l={tx('Meter')}><input inputMode="decimal" name="meter_at" defaultValue={amountInput(w.meter_at ?? a?.hour_meter, 6)} className="input" /></Field>
          </div>
          <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="warranty" defaultChecked={w.warranty} /> {tx('Under warranty')}</label>
          <Field l={tx('Note')}><textarea name="note" rows={3} defaultValue={w.note ?? ''} className="input" /></Field>
          <p className="text-[13px]">{tx('Total')}: <b>{money(total, w.currency)}</b></p>
          <button className="btn-gold w-full">{tx('Save')}</button>
        </form>
      </div>
    </div>
  );
}
