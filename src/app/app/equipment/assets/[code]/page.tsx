import { canWrite } from '@/lib/rights';
import { MoreFields, Select, May } from '@/components/ui';
import { tx, L as labels } from '@/lib/tx';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { requireActive } from '@/lib/session';
import {
  ASG_NEXT, ASG_STATUS, DOC_STATE, DOC_TYPE, INSP_KIND, INSP_RESULT, OWNERSHIP, PRIORITY, STATUS, WO_KIND, WO_OPEN, WO_STATUS, BASIS,
  addDays, failedPoints, money, num, pct, pill, pmDue, rateLabel, rates, today, utilization,
} from '@/lib/equipment';
import { Field, NotInstalled, Pill, lookups, pjName } from '../../ui';
import { addDocument, addUsage, createWorkOrder, moveAssignment, updateAsset } from '../../actions';
import { fmtDay, amountInput } from '@/lib/format';
import { numberInput } from '@/lib/number';

export const dynamic = 'force-dynamic';

const TABS = labels<[string, string][]>([['info', 'Summary'], ['field', 'Field (QR)'], ['assign', 'Assignments'], ['usage', 'Usage'], ['maint', 'Maintenance'], ['insp', 'Inspection'], ['docs', 'Supporting documents'], ['cost', 'Cost · revenue']]);

export default async function AssetCard(props: { params: Promise<{ code: string }>; searchParams: Promise<{ tab?: string; ok?: string; err?: string; warn?: string }> }) {
  const sp = await props.searchParams;
  const params = await props.params;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['eq_usage']);
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const code = decodeURIComponent(params.code);
  const { data: a } = await supabase.from('eq_assets').select('*').eq('code', code).maybeSingle();
  if (!a) notFound();
  const c = L.cls[a.class_code] ?? {};
  const tab = sp.tab ?? 'info';
  const [cp, ds, asg, us, wos, pms, ins, chg, rent, att, dcc, dept] = await Promise.all([
    supabase.from('eq_asset_compliance').select('*').eq('asset_id', a.id).maybeSingle(),
    supabase.from('eq_doc_status').select('*').eq('asset_id', a.id),
    supabase.from('eq_assignments').select('*').eq('asset_id', a.id).order('start_date', { ascending: false }),
    supabase.from('eq_usage').select('*').eq('asset_id', a.id).gte('work_date', addDays(today(), -120)).order('work_date', { ascending: false }),
    supabase.from('eq_work_orders').select('*').eq('asset_id', a.id).order('opened_at', { ascending: false }),
    supabase.from('eq_pm_plans').select('*').eq('is_active', true).or(`asset_id.eq.${a.id},class_code.eq.${a.class_code}`),
    supabase.from('eq_inspections').select('*').eq('asset_id', a.id).order('insp_date', { ascending: false }).limit(60),
    supabase.from('eq_charges').select('*').eq('asset_id', a.id).order('period', { ascending: false }),
    a.rental_id ? supabase.from('eq_rentals').select('*').eq('id', a.rental_id).maybeSingle() : Promise.resolve({ data: null as any }),
    supabase.from('eq_documents').select('id, doc_type, number, issuer, issued_on, expires_on, file_path, dcc_document_id, note, created_at').eq('asset_id', a.id).order('expires_on', { ascending: false }),
    supabase.from('dc_documents').select('id, number, title').limit(300),
    supabase.rpc('eq_is_dept'),
  ]);
  const comp: any = cp.data ?? {};
  const usage = us.data ?? [];
  const u30 = utilization(usage.filter((x: any) => x.work_date >= addDays(today(), -30)), c.shift_hours ?? 10);
  const r = rates(a, c);
  const dues = pmDue(a, pms.data ?? [], (wos.data ?? []).filter((w: any) => w.kind === 'PM' && w.status === 'DONE'));
  const active = (asg.data ?? []).find((x: any) => ['PLANNED', 'MOBILIZING', 'ON_SITE', 'DEMOBILIZING'].includes(x.status));
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
  const qr = await QRCode.toDataURL(`${site}/app/equipment/assets/${encodeURIComponent(a.code)}?tab=field`, { margin: 1, width: 220 });
  const isDept = !!dept.data;
  const maintCost = (wos.data ?? []).reduce((s: number, w: any) => s + Number(w.labor_cost ?? 0) + Number(w.parts_cost ?? 0) + Number(w.external_cost ?? 0), 0);
  const revenue = (chg.data ?? []).reduce((s: number, x: any) => s + Number(x.amount ?? 0) - Number(x.fuel_amount ?? 0), 0);
  const fuelLt = usage.reduce((s: number, x: any) => s + Number(x.fuel_lt ?? 0), 0);
  const workH = usage.reduce((s: number, x: any) => s + Number(x.work_hours ?? 0), 0);
  const backTo = `/app/equipment/assets/${encodeURIComponent(a.code)}`;

  return (
    <div className="min-w-0">
      <div className="antet bg-canvas flex flex-wrap items-end justify-between gap-3 border-b border-border px-6 py-5">
        <div className="min-w-0">
          <p className="kicker">{tx('Equipment')} · <Link href="/app/equipment/assets" className="hover:text-gold">{tx('fleet')}</Link> · {c.name}</p>
          <h1 className="tracking-[-0.01em] mt-1 text-[22px] font-semibold"><span className="font-mono">{a.code}</span> · {a.name}</h1>
          <div className="mt-2 flex flex-wrap gap-1.5 text-[12px]">
            <Pill p={pill(STATUS as any, a.status) as any} /><span className="pill border-border">{OWNERSHIP[a.ownership]}</span>
            {comp.locked ? <span className="pill border-danger/60 text-danger">{tx('Locked')} · {[comp.missing && tx('{n} documents missing', { n: comp.missing }), comp.expired && tx('{n} documents expired', { n: comp.expired }), comp.last_insp_fail && tx('last inspection failed')].filter(Boolean).join(' · ')}</span> : <span className="pill border-ok/50 text-ok">{tx('Documents OK')}</span>}
            {a.project_id && <span className="pill border-gold/50 text-gold">{pjName(L.pj[a.project_id])}</span>}
          </div>
        </div>
        <div className="flex gap-2"><Link href={`/app/equipment/usage?asset=${a.id}`} className="btn-ghost">{tx('Log usage')}</Link><Link href={`/app/equipment/inspections/new?asset=${a.id}`} className="btn-ghost">{tx('Daily check')}</Link></div>
      </div>
      <div className="tabrow gap-1 border-b border-border px-6 pt-3">
        {TABS.map(([k, l]) => <Link key={k} href={`?tab=${k}`} className={`whitespace-nowrap rounded-t-lg px-3 py-2 text-[13px] ${tab === k ? 'border border-b-0 border-border bg-surface font-semibold' : 'text-muted hover:text-ink'}`}>{l}</Link>)}
      </div>
      <div className="p-4 sm:p-6">
        {tab === 'info' && (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <div className="card p-4"><p className="kicker">{tx('Meter')}</p><p className="mt-1 text-xl font-semibold">{a.hour_meter !== null ? `${num(a.hour_meter)} ${tx('h')}` : '—'}</p><p className="text-[12px] text-muted">{a.odometer ? `${num(a.odometer)} km · ` : ''}{a.meter_at ? tx('updated {date}', { date: fmtDay(a.meter_at) }) : ''}</p></div>
                <div className="card p-4"><p className="kicker">{tx('Utilisation · 30 d')}</p><p className="mt-1 text-xl font-semibold">{pct(u30.util)}</p><p className="text-[12px] text-muted">{tx('{w} h work · {s} h standby', { w: Math.round(u30.work), s: Math.round(u30.standby) })}</p></div>
                <div className="card p-4"><p className="kicker">{tx('Availability')}</p><p className="mt-1 text-xl font-semibold">{pct(u30.avail)}</p><p className="text-[12px] text-muted">{tx('{n} h breakdown', { n: Math.round(u30.down) })}</p></div>
                <div className="card p-4"><p className="kicker">{tx('Internal rent')}</p><p className="mt-1 text-xl font-semibold">{rateLabel(r)}</p><p className="text-[12px] text-muted">{r.basis === 'HOUR' ? tx('standby {amount} / h', { amount: money(r.standby, r.currency) }) : tx('{basis} basis', { basis: BASIS[r.basis] })}{rent.data ? ` · ${tx('rent')} ${money(rent.data.rate, rent.data.currency)} / ${BASIS[rent.data.rate_basis]}` : ''}</p></div>
              </div>
              <section className="card p-4">
                <p className="font-semibold">{tx('Maintenance status')}</p>
                {dues.length ? <div className="mt-2 grid gap-2 md:grid-cols-2">{dues.map((d) => (
                  <div key={d.planId} className={`rounded-lg border px-3 py-2 text-[13px] ${d.state === 'over' ? 'border-danger/60' : d.state === 'due' ? 'border-warn/60' : 'border-border'}`}>
                    <b>{d.plan}</b> · {tx('next')} {d.unit === 'h' ? `${num(d.next)} ${tx('h')}` : d.next} · <span className={d.state === 'over' ? 'text-danger' : d.state === 'due' ? 'text-warn' : 'text-muted'}>{d.left < 0 ? tx('{n} {u} overdue', { n: -d.left, u: d.unit === 'h' ? tx('h') : tx('days') }) : tx('{n} {u} left', { n: d.left, u: d.unit === 'h' ? tx('h') : tx('days') })}</span></div>))}</div>
                  : <p className="mt-1 text-[13px] text-muted">{tx('No PM plan defined for this class.')}</p>}
              </section>
              {active && (
                <section className="card p-4">
                  <p className="font-semibold">{tx('Active assignment')} · {active.number}</p>
                  <p className="mt-1 text-[13px]">{pjName(L.pj[active.project_id])} · WPS {active.wps_code ?? '—'} · {tx('cost code')} {active.cost_code ?? '—'} · {fmtDay(active.start_date)} → {active.end_date ? fmtDay(active.end_date) : tx('open-ended')} · <Pill p={pill(ASG_STATUS, active.status)} /></p>
                </section>
              )}
            </div>
            <form action={updateAsset.bind(null, a.code)} className="card space-y-3 p-4">
              <input type="hidden" name="tab" value="info" />
              <p className="font-semibold">{tx('Card details')} {!isDept && <span className="text-[11px] font-normal text-muted">{tx('(only the department can change these)')}</span>}</p>
              <Field l={tx('Item name')}><input name="name" defaultValue={a.name} className="input" /></Field>
              <div className="grid grid-cols-2 gap-2">
                <Field l={tx('Licence plate')}><input name="plate" defaultValue={a.plate ?? ''} className="input" /></Field>
                <Field l={tx('Location (on project)')}><input name="location" defaultValue={a.location ?? ''} className="input" /></Field><Field l={tx('Yard')}><input name="yard" defaultValue={a.yard ?? ''} className="input" /></Field>
            <MoreFields what={[tx('Make'), 'Model', tx('Year'), tx('Capacity'), tx('Serial no.'), tx('Telematics no.'), tx('Tracker (TRK-…)')].join(', ')}>
              <Field l={tx('Make')}><input name="make" defaultValue={a.make ?? ''} className="input" /></Field>
              <Field l="Model"><input name="model" defaultValue={a.model ?? ''} className="input" /></Field>
              <Field l={tx('Year')}><input inputMode="numeric" name="year" defaultValue={numberInput(a.year)} className="input" /></Field>
              <Field l={tx('Capacity')}><input name="capacity" defaultValue={a.capacity ?? ''} className="input" /></Field>
              <Field l={tx('Serial no.')}><input name="serial_no" defaultValue={a.serial_no ?? ''} className="input" /></Field>
              <Field l={tx('Telematics no.')}><input name="telematics_id" defaultValue={a.telematics_id ?? ''} className="input" /></Field>
              <Field l={tx('Tracker (TRK-…)')}><input name="tracker_code" defaultValue={a.tracker_code ?? ''} className="input" /></Field>
            </MoreFields>
              </div>
              <p className="kicker pt-1">{tx('Custom internal rent (class rate if empty: {rate})', { rate: rateLabel(rates({}, c)) })}</p>
              <div className="grid grid-cols-2 gap-2">
                <Field l={tx('Hourly')}><input inputMode="decimal" name="rate_hour" defaultValue={amountInput(a.rate_hour, 6)} className="input" /></Field><Field l={tx('Standby / h')}><input inputMode="decimal" name="rate_standby_hour" defaultValue={amountInput(a.rate_standby_hour, 6)} className="input" /></Field>
                <Field l={tx('Daily')}><input inputMode="decimal" name="rate_day" defaultValue={amountInput(a.rate_day, 6)} className="input" /></Field><Field l={tx('Monthly')}><input inputMode="decimal" name="rate_month" defaultValue={amountInput(a.rate_month, 6)} className="input" /></Field>
              </div>
              <Field l={tx('Status')}><Select name="status" defaultValue={a.status} className="input">{Object.entries(STATUS).map(([k, s]) => <option key={k} value={k}>{s.l}</option>)}</Select></Field>
              <Field l={tx('Note')}><textarea name="note" defaultValue={a.note ?? ''} rows={2} className="input" /></Field>
              <button className="btn-gold w-full">{tx('Save')}</button>
            </form>
          </div>
        )}

        {tab === 'field' && (
          <div className="mx-auto max-w-md space-y-3">
            <div className="card flex items-center gap-4 p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qr} alt="QR" className="h-28 w-28 rounded bg-white p-1" />
              <div className="text-[13px]"><p className="font-semibold">{tx('Equipment QR label')}</p><p className="text-muted">{tx('Stick it in the cab. When the operator scans it with a phone this screen opens: check, usage and breakdown report in one tap.')}</p></div>
            </div>
            {comp.locked && <p className="rounded-lg border border-danger/60 bg-danger/10 p-3 text-[13px]"><b>{tx('DO NOT USE.')}</b> {tx('Equipment locked:')} {[comp.missing && tx('mandatory document missing'), comp.expired && tx('document expired'), comp.last_insp_fail && tx('last daily check failed')].filter(Boolean).join(', ')}. {tx('Report it to the Plant & Equipment department.')}</p>}
            <Link href={`/app/equipment/inspections/new?asset=${a.id}`} className="btn-gold w-full !py-4 text-base">{tx('Daily checklist')}</Link>
            <May write={may('eq_usage')} hide><form action={addUsage} className="card space-y-2 p-4">
              <input type="hidden" name="asset_id" value={a.id} /><input type="hidden" name="back" value={`${backTo}?tab=field`} /><input type="hidden" name="source" value="OPERATOR" />
              <p className="font-semibold">{tx("Today's usage")}</p>
              <div className="grid grid-cols-3 gap-2">
                <Field l={tx('Work h')}><input name="work_hours" inputMode="decimal" className="input !text-lg" required /></Field>
                <Field l={tx('Standby h')}><input name="standby_hours" inputMode="decimal" className="input !text-lg" /></Field>
                <Field l={tx('Fuel lt')}><input name="fuel_lt" inputMode="decimal" className="input !text-lg" /></Field>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Field l={tx('End-of-day meter')}><input name="meter_end" inputMode="decimal" className="input" placeholder={a.hour_meter ? String(a.hour_meter) : ''} /></Field>
                <Field l={tx('Operator')}><select name="operator_id" className="input"><option value="">—</option>{L.operators.filter((o: any) => (o.classes ?? []).includes(a.class_code)).map((o: any) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></Field>
              </div>
              <button className="btn-gold w-full">{tx('Save')}</button>
            </form></May>
            <form action={createWorkOrder} className="card space-y-2 p-4">
              <input type="hidden" name="asset_id" value={a.id} /><input type="hidden" name="field" value="1" /><input type="hidden" name="kind" value="BREAKDOWN" /><input type="hidden" name="back" value={`${backTo}?tab=field`} />
              <p className="font-semibold text-danger">{tx('Report breakdown')}</p>
              <input name="title" required className="input" placeholder={tx('What happened? (e.g. hydraulic leak)')} />
              <select name="priority" className="input" defaultValue="HIGH"><option value="CRIT">{tx('Cannot work · critical')}</option><option value="HIGH">{tx('Working but risky')}</option><option value="MED">{tx('Check at maintenance')}</option></select>
              <button className="btn-danger w-full">{tx('Send report')}</button>
            </form>
          </div>
        )}

        {tab === 'assign' && (
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[900px] text-[12px]"><thead className="bg-surface-2 text-start text-muted"><tr>{[tx('No.'), tx('Project'), tx('WPS · cost code'), 'Plan', tx('Actuals'), tx('Basis · rate'), tx('Trip'), tx('Status'), ''].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
              <tbody>{(asg.data ?? []).map((x: any) => (
                <tr key={x.id} className="border-t border-border/70"><td className="px-3 py-2 font-mono">{x.number}</td><td className="px-3 py-2">{pjName(L.pj[x.project_id])}</td><td className="px-3 py-2">{x.wps_code ?? '—'} · {x.cost_code ?? '—'}</td>
                  <td className="px-3 py-2">{fmtDay(x.start_date)} → {fmtDay(x.end_date)}</td><td className="px-3 py-2">{fmtDay(x.actual_start)} → {x.actual_end ? fmtDay(x.actual_end) : x.actual_start ? tx('ongoing') : '—'}</td>
                  <td className="px-3 py-2">{rateLabel({ basis: x.charge_basis, hour: x.rate_hour, day: x.rate_day, month: x.rate_month, currency: x.currency })}</td>
                  <td className="px-3 py-2">{x.trip_code ? <Link className="text-gold" href={`/app/tracking/history?t=${x.trip_code}`}>{x.trip_code}</Link> : '—'}</td>
                  <td className="px-3 py-2"><Pill p={pill(ASG_STATUS, x.status)} /></td>
                  <td className="px-3 py-2"><div className="flex flex-wrap gap-1">{(ASG_NEXT[x.status] ?? []).map(([s, l]) => <form key={s} action={moveAssignment.bind(null, x.id, s, `${backTo}?tab=assign`)}><button className="text-[12px] text-gold">{l}</button></form>)}</div></td></tr>))}</tbody></table>
            {!(asg.data ?? []).length && <p className="p-4 text-[13px] text-muted">{tx('No assignments. Project requisitions are fulfilled from:')} <Link href="/app/equipment/requests" className="text-gold">{tx('Requisitions')}</Link>.</p>}
          </div>
        )}

        {tab === 'usage' && (
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[900px] text-[12px]"><thead className="bg-surface-2 text-start text-muted"><tr>{[tx('Date'), tx('Project'), tx('Work'), tx('Standby'), tx('Breakdown'), tx('Meter'), tx('Fuel used'), tx('Operator'), tx('WPS · cost code'), tx('Source')].map((h, i) => <th key={h} className={`px-3 py-2 font-medium ${[2, 3, 4, 5, 6].includes(i) ? 'text-end' : ''}`}>{h}</th>)}</tr></thead>
              <tbody>{usage.slice(0, 120).map((x: any) => (
                <tr key={x.id} className="border-t border-border/70"><td className="whitespace-nowrap px-3 py-1.5">{fmtDay(x.work_date)}</td><td className="px-3 py-1.5">{L.pj[x.project_id]?.job_no ?? '—'}</td><td className="text-end px-3 py-1.5">{num(x.work_hours)}</td><td className="text-end px-3 py-1.5">{num(x.standby_hours)}</td>
                  <td className={`text-end px-3 py-1.5 ${Number(x.breakdown_hours) ? 'text-danger' : ''}`}>{num(x.breakdown_hours)}</td><td className="text-end px-3 py-1.5">{num(x.meter_end)}</td><td className="text-end px-3 py-1.5">{num(x.fuel_lt)}</td><td className="px-3 py-1.5">{x.operator_name ?? '—'}</td>
                  <td className="px-3 py-1.5">{x.wps_code ?? '—'} · {x.cost_code ?? '—'}</td><td className="px-3 py-1.5 text-muted">{x.source}</td></tr>))}</tbody></table>
          </div>
        )}

        {tab === 'maint' && (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
            <div className="card overflow-x-auto">
              <table className="w-full min-w-[800px] text-[12px]"><thead className="bg-surface-2 text-start text-muted"><tr>{[tx('No.'), tx('Type'), tx('Title'), tx('Priority'), tx('Status'), tx('Meter'), tx('Opened on'), tx('Cost')].map((h, i) => <th key={h} className={`px-3 py-2 font-medium ${[5, 7].includes(i) ? 'text-end' : ''}`}>{h}</th>)}</tr></thead>
                <tbody>{(wos.data ?? []).map((w: any) => (
                  <tr key={w.id} className="border-t border-border/70"><td className="px-3 py-2 font-mono"><Link className="text-gold" href={`/app/equipment/maintenance/${w.number}`}>{w.number}</Link></td><td className="px-3 py-2">{WO_KIND[w.kind]}</td><td className="px-3 py-2">{w.title}</td>
                    <td className="px-3 py-2"><Pill p={pill(PRIORITY, w.priority)} /></td><td className="px-3 py-2"><Pill p={pill(WO_STATUS, w.status)} /></td><td className="text-end px-3 py-2">{num(w.meter_at)}</td><td className="whitespace-nowrap px-3 py-2">{fmtDay(w.opened_at)}</td>
                    <td className="text-end px-3 py-2">{money(Number(w.labor_cost) + Number(w.parts_cost) + Number(w.external_cost), w.currency)}</td></tr>))}</tbody></table>
            </div>
            <form action={createWorkOrder} className="card space-y-2 p-4">
              <input type="hidden" name="asset_id" value={a.id} /><input type="hidden" name="back" value={`${backTo}?tab=maint`} />
              <p className="font-semibold">{tx('New work order')}</p>
              <Field l={tx('Type')}><select name="kind" className="input">{Object.entries(WO_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
              <Field l={tx('PM plan')}><select name="pm_plan_id" className="input"><option value="">—</option>{(pms.data ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
              <Field l={tx('Title')}><input name="title" required className="input" /></Field>
              <Field l={tx('Description')}><textarea name="description" rows={2} className="input" /></Field>
              <div className="grid grid-cols-2 gap-2"><Field l={tx('Priority')}><select name="priority" defaultValue="MED" className="input">{['LOW', 'MED', 'HIGH', 'CRIT'].map((k) => <option key={k} value={k}>{PRIORITY[k].l}</option>)}</select></Field><Field l={tx('Mechanic')}><input name="mechanic" className="input" /></Field></div>
              <button className="btn-gold w-full">{tx('Open work order')}</button>
            </form>
          </div>
        )}

        {tab === 'insp' && (
          <div className="space-y-3">
            <div className="flex gap-2"><Link href={`/app/equipment/inspections/new?asset=${a.id}`} className="btn-gold">{tx('Daily check')}</Link><Link href={`/app/equipment/inspections/new?asset=${a.id}&kind=PERIODIC`} className="btn-ghost">{tx('Enter periodic inspection report')}</Link></div>
            <div className="card overflow-x-auto">
              <table className="w-full min-w-[800px] text-[12px]"><thead className="bg-surface-2 text-start text-muted"><tr>{[tx('No.'), tx('Date'), tx('Type'), tx('Inspector'), tx('Result'), tx('Failed items'), tx('Report · next')].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
                <tbody>{(ins.data ?? []).map((i: any) => (
                  <tr key={i.id} className="border-t border-border/70"><td className="px-3 py-1.5 font-mono">{i.number}</td><td className="whitespace-nowrap px-3 py-1.5">{fmtDay(i.insp_date)}</td><td className="px-3 py-1.5">{INSP_KIND[i.kind]}</td><td className="px-3 py-1.5">{i.inspector}{i.company ? ` · ${i.company}` : ''}</td>
                    <td className="px-3 py-1.5"><Pill p={pill(INSP_RESULT, i.result)} /></td><td className="px-3 py-1.5">{failedPoints(i.items) || '—'}</td>
                    <td className="px-3 py-1.5">{i.report_no ?? '—'}{i.next_due ? ` · ${fmtDay(i.next_due)}` : ''}</td></tr>))}</tbody></table>
            </div>
          </div>
        )}

        {tab === 'docs' && (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
            <div className="space-y-3">
              <div className="grid gap-2 md:grid-cols-2">{(ds.data ?? []).filter((d: any) => d.mandatory).map((d: any) => (
                <div key={d.doc_type} className="card flex items-center justify-between p-3 text-[13px]"><span>{DOC_TYPE[d.doc_type] ?? d.doc_type} <span className="text-muted">· {tx('mandatory')}</span></span><span className="flex items-center gap-2">{d.expires_on && <span className="text-muted">{fmtDay(d.expires_on)}</span>}<Pill p={pill(DOC_STATE, d.state)} /></span></div>))}</div>
              <div className="card overflow-x-auto">
                <table className="w-full min-w-[760px] text-[12px]"><thead className="bg-surface-2 text-start text-muted"><tr>{[tx('Type'), tx('No.'), tx('Issuer'), tx('Date of issue'), tx('Expiry'), tx('File'), 'DCC'].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
                  <tbody>{(att.data ?? []).map((d: any) => (
                    <tr key={d.id} className="border-t border-border/70"><td className="px-3 py-1.5">{DOC_TYPE[d.doc_type]}</td><td className="px-3 py-1.5 font-mono">{d.number ?? '—'}</td><td className="px-3 py-1.5">{d.issuer ?? '—'}</td><td className="whitespace-nowrap px-3 py-1.5">{fmtDay(d.issued_on)}</td>
                      <td className={`px-3 py-1.5 ${d.expires_on && d.expires_on < today() ? 'text-danger' : ''}`}>{d.expires_on ? fmtDay(d.expires_on) : tx('no expiry')}</td>
                      <td className="px-3 py-1.5">{d.file_path ? <DocFile id={d.id} /> : '—'}</td>
                      <td className="px-3 py-1.5">{d.dcc_document_id ? <Link className="text-gold" href={`/app/dcc/documents/${d.dcc_document_id}`}>{tx('DCC record')}</Link> : '—'}</td></tr>))}</tbody></table>
              </div>
            </div>
            <form action={addDocument} className="card space-y-2 p-4">
              <input type="hidden" name="asset_id" value={a.id} /><input type="hidden" name="back" value={`${backTo}?tab=docs`} />
              <p className="font-semibold">{tx('Attach document')}</p>
              <Field l={tx('Type')}><select name="doc_type" className="input">{Object.entries(DOC_TYPE).filter(([k]) => k !== 'OPERATOR_CERT').map(([k, l]) => <option key={k} value={k}>{l}{(c.required_docs ?? []).includes(k) ? ` · ${tx('mandatory')}` : ''}</option>)}</select></Field>
              <div className="grid grid-cols-2 gap-2"><Field l={tx('Doc. no.')}><input name="number" className="input" /></Field><Field l={tx('Issuer')}><input name="issuer" className="input" /></Field>
                <Field l={tx('Date of issue')}><DateField name="issued_on" className="input" /></Field><Field l={tx('Expiry')}><DateField name="expires_on" className="input" /></Field></div>
              <Field l={tx('File (PDF / photo)')}><input type="file" name="file" accept=".pdf,image/*" className="input" /></Field>
              <Field l={tx('DCC document (if submitted to client)')}><select name="dcc_document_id" className="input"><option value="">—</option>{(dcc.data ?? []).map((d: any) => <option key={d.id} value={d.id}>{d.number} · {d.title}</option>)}</select></Field>
              <p className="text-[11px] text-muted">{tx('If the client / engineer wants certificates before mobilisation, upload the document to the DCC register, send it by transmittal and link it here. Expiry tracking and locking happen here; formal distribution happens in DCC.')}</p>
              <button className="btn-gold w-full">{tx('Save')}</button>
            </form>
          </div>
        )}

        {tab === 'cost' && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
              <div className="card p-4"><p className="kicker">{tx('Internal rent revenue (recorded periods)')}</p><p className="mt-1 text-xl font-semibold">{money(revenue)}</p></div>
              <div className="card p-4"><p className="kicker">{tx('Maintenance cost (all work orders)')}</p><p className="mt-1 text-xl font-semibold">{money(maintCost)}</p></div>
              <div className="card p-4"><p className="kicker">{tx('Fuel · 120 days')}</p><p className="mt-1 text-xl font-semibold">{num(fuelLt)} lt</p><p className="text-[12px] text-muted">{workH ? `${num(fuelLt / workH)} ${tx('lt / h')}` : ''}</p></div>
              <div className="card p-4"><p className="kicker">{tx('Purchase · book value')}</p><p className="mt-1 text-xl font-semibold">{money(a.purchase_cost)}</p><p className="text-[12px] text-muted">{tx('book')} {money(a.book_value)}</p></div>
              <div className="card p-4"><p className="kicker">{tx('Rent / own')}</p><p className="mt-1 text-[13px]">{rent.data ? tx('Monthly rent {amount}. Utilisation {util}: {verdict}', { amount: money(rent.data.rate_basis === 'MONTH' ? rent.data.rate : Number(rent.data.rate) * (rent.data.rate_basis === 'DAY' ? 26 : 1), rent.data.currency), util: pct(u30.util), verdict: (u30.util ?? 0) < 0.4 ? tx('low, consider returning it.') : tx('sufficient.') }) : a.purchase_cost ? tx('Purchase price equals {n} months of internal rent revenue.', { n: Math.round(Number(a.purchase_cost) / Math.max(1, revenue / Math.max(1, (chg.data ?? []).length))) }) : '—'}</p></div>
            </div>
            <div className="card overflow-x-auto">
              <table className="w-full min-w-[800px] text-[12px]"><thead className="bg-surface-2 text-start text-muted"><tr>{[tx('Period'), tx('Project'), tx('WPS · cost code'), tx('Charging basis'), tx('Qty.'), tx('Standby'), tx('Fuel used'), tx('Amount'), tx('Status')].map((h, i) => <th key={h} className={`px-3 py-2 font-medium ${[4, 5, 6, 7].includes(i) ? 'text-end' : ''}`}>{h}</th>)}</tr></thead>
                <tbody>{(chg.data ?? []).map((x: any) => (
                  <tr key={x.id} className="border-t border-border/70"><td className="px-3 py-1.5">{x.period}</td><td className="px-3 py-1.5">{L.pj[x.project_id]?.job_no}</td><td className="px-3 py-1.5">{x.wps_code ?? '—'} · {x.cost_code ?? '—'}</td><td className="px-3 py-1.5">{BASIS[x.basis]}</td>
                    <td className="text-end px-3 py-1.5">{num(x.qty_work)}</td><td className="text-end px-3 py-1.5">{num(x.qty_standby)}</td><td className="text-end px-3 py-1.5">{money(x.fuel_amount, x.currency)}</td><td className="text-end px-3 py-1.5 font-semibold">{money(x.amount, x.currency)}</td>
                    <td className="px-3 py-1.5">{x.status === 'POSTED' ? <span className="pill border-ok/50 text-ok">{tx('Final')}</span> : <span className="pill border-warn/60 text-warn">{tx('Draft')}</span>}</td></tr>))}</tbody></table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** Document file: signed link from the attachments record. */
async function DocFile({ id }: { id: string }) {
  const { supabase } = await requireActive();
  const { data } = await supabase.from('attachments').select('id, file_name').eq('doc_type', 'eq_document').eq('doc_id', id).limit(1).maybeSingle();
  return data ? <a href={`/api/file/${data.id}`} className="text-gold">{data.file_name}</a> : <span className="text-muted">—</span>;
}
