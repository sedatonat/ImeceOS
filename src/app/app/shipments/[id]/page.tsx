import { canWrite } from '@/lib/rights';
import { tx, L } from '@/lib/tx';
import IncotermStrip from '@/components/IncotermStrip';
import { INCOTERM_CODES, parseIncoterm } from '@/lib/incoterms';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { Pill, StatusPill, Stepper, MoreFields, Select, type Step, May } from '@/components/ui';
import Tabs from '@/components/Tabs';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum, fmtMoney, amountInput } from '@/lib/format';
import { updateShipment, addPack, removePack, addPackItem, addInspection, addCost, voyageFromShipment } from '../actions';
import DocExtras from '@/components/DocExtras';
import { SH_STATUS, FLAGS } from '../meta';
import CostForm from '../CostForm';
import FreightAsk from '../FreightAsk';
import ExceptionForm from '../exceptions/ExceptionForm';
import { EXC_TYPES, excOverdue } from '@/lib/lg-exceptions';
import { istDay, todayIst } from '@/lib/day';
import DeleteButton from '@/components/DeleteButton';

/** Keys are the values stored in the database. */
const INSPECTION_TYPE: Record<string, string> = L({ 'Sevk öncesi muayene': 'Pre-shipment inspection', 'Fabrika kabul testi (FAT)': 'Factory acceptance test (FAT)', 'Ara muayene': 'Interim inspection', 'Saha kabul (SAT)': 'Site acceptance (SAT)', 'Feragat': 'Waiver' });

export default async function ShipmentDetail(props: { params: Promise<{ id: string }>; searchParams: Promise<{ sekme?: string }> }) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['inspections']);
  const { data: s } = await supabase.from('shipments').select('*, po(id, number, cls_inspection, cls_sds, blanket_id), vendors(name), projects(job_no), voyages(id, name), consignments(number, shipment_type)').eq('id', params.id).maybeSingle();
  if (!s) notFound();
  const tab = searchParams.sekme ?? 'ana';
  const [{ data: packs }, { data: lines }, { data: insp }, { data: costs }, { data: voyages }, { data: cons }, { data: receipts }, { data: alloc }] = await Promise.all([
    supabase.from('packs').select('*, pack_items(id, qty, po_pack_items(item_no, description, unit)), containers(container_no)').eq('shipment_id', s.id).order('pack_no'),
    s.po_id ? supabase.from('po_pack_items').select('id, item_no, description, qty, unit, pack_items(qty)').eq('po_id', s.po_id).order('item_no') : Promise.resolve({ data: [] as any[] }),
    supabase.from('inspections').select('*').eq('shipment_id', s.id).order('forecast_date'),
    supabase.from('logistics_costs').select('*').eq('shipment_id', s.id).eq('level', 'shipment').order('invoice_date'),
    supabase.from('voyages').select('id, name, description').order('created_at', { ascending: false }).limit(100),
    supabase.from('consignments').select('id, number, voyage_id'),
    supabase.from('stock_docs').select('id, number, doc_date').eq('shipment_id', s.id),
    supabase.from('cost_allocations').select('amount, logistics_costs(invoice_no, company, currency, level)').eq('shipment_id', s.id),
  ]);
  const { data: org } = await supabase.rpc('current_org');
  const [{ data: jobs }, { data: cur }] = await Promise.all([supabase.from('job_numbers').select('id, job_no').eq('project_id', s.project_id).order('job_no'), supabase.from('currencies').select('code').order('code')]);
  const [{ data: excs }, { data: canExc }, { data: people }] = await Promise.all([
    supabase.from('lg_shipment_exceptions').select('*').eq('shipment_id', s.id).order('created_at', { ascending: false }),
    supabase.rpc('has_perm', { p_org: org, p_key: 'logistics.shipment_exceptions.change' }),
    tab === 'sapma' ? supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active').order('first_name') : Promise.resolve({ data: [] as any[] }),
  ]);
  const openExc = (excs ?? []).filter((e: any) => e.status === 'open').length;
  const totalWeight = (packs ?? []).reduce((a, p) => a + Number(p.gross_weight ?? 0), 0);
  const totalVol = (packs ?? []).reduce((a, p) => a + Number(p.volume_m3 ?? 0), 0);
  const needInsp = s.po?.cls_inspection && !(insp ?? []).some((i) => i.actual_date || i.waiver_no);
  return (
    <div>
      <PageHead title={s.description} back={{ href: '/app/shipments', label: tx('Shipments') }}
        status={<><Pill tone={s.status === 'at_site' ? 'ok' : s.status === 'ready' ? 'gold' : 'info'}>{SH_STATUS[s.status] ?? s.status}</Pill>{needInsp && <Pill tone="warn">{tx('Inspection pending')}</Pill>}</>}
        cells={[[tx('Shipment'), <span key="n" className="code">{s.scn}</span>], [tx('Project'), s.projects?.job_no ?? '—'], [tx('Vendor'), s.vendors?.name ?? '—'], [tx('Order'), s.po?.number ?? '—'], [tx('Status'), SH_STATUS[s.status] ?? s.status]]}
        meta={<><span className="code text-ink">{s.scn}</span><span>{s.projects?.job_no}</span><span>{s.vendors?.name ?? tx('No vendor')}</span>{s.po && <Link href={`/app/orders/${s.po.id}`} className="text-gold hover:underline">{s.po.number}</Link>}{s.voyages && <Link href={`/app/shipments/voyages/${s.voyages.id}`} className="text-gold hover:underline">{s.voyages.name}</Link>}<span className="tabular-nums">{tx('{n} packages', { n: (packs ?? []).length })} · {fmtNum(totalWeight)} kg · {fmtNum(totalVol, 1)} m³</span></>}>
        <Link href={`/app/warehouse/new?tur=receipt&sevkiyat=${s.id}`} className="btn-gold">{tx('Open warehouse receipt')}</Link>
      </PageHead>
      <div className="border-b border-border px-4 py-4 sm:px-6"><Stepper steps={[
        { label: tx('Packing'), sub: tx('{n} packages', { n: (packs ?? []).length }), state: (packs ?? []).length ? 'done' : 'current' },
        { label: tx('Inspection'), sub: s.po?.cls_inspection ? ((insp ?? []).some((i) => i.actual_date || i.waiver_no) ? tx('complete') : tx('pending')) : tx('not required'), state: !s.po?.cls_inspection ? 'skip' : needInsp ? 'current' : 'done' },
        ...(['ready', 'on_way', 'at_port', 'at_site'] as const).map((k, i, arr) => ({ label: SH_STATUS[k], state: (arr.indexOf(s.status) > i ? 'done' : arr.indexOf(s.status) === i ? (k === 'at_site' ? 'done' : 'current') : 'todo') as Step['state'] })),
        { label: tx('Goods receipt'), sub: (receipts ?? []).length ? (receipts ?? []).map((r) => r.number).join(', ') : undefined, state: (receipts ?? []).length ? 'done' : 'todo' },
      ]} /></div>
      <Tabs base={`/app/shipments/${s.id}`} cur={tab} tabs={[['ana', tx('Main')], ['sefer', tx('Voyage')], ['paket', `${tx('Packages and package items')} (${packs?.length ?? 0})`], ['muayene', tx('Inspection / waiver')], ['maliyet', tx('Costs')], ['sapma', `${tx('Exceptions')} (${openExc})`], ['ekler', tx('Attachments')]]} />
      {needInsp && <p className="mx-4 mt-4 sm:mx-6 rounded-lg border border-warn/50 bg-warn/10 px-3 py-2 text-sm text-warn">{tx('The order has an inspection classification: a pre-shipment inspection or waiver record must be entered.')}</p>}

      {tab === 'ana' && (
        <form action={updateShipment} className="card m-4 sm:m-6 grid gap-3 p-5 sm:grid-cols-3">
          <input type="hidden" name="id" value={s.id} />
          <div className="sm:col-span-2"><label className="label">{tx('Item name')}</label><input name="description" defaultValue={s.description} className="input" /></div>
          <div><label className="label">{tx('Status')}</label><Select name="status" defaultValue={s.status} className="input">{Object.entries(SH_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></div>
          <div><label className="label">{tx('Delivery terms (Incoterms)')}</label><Select name="incoterm_code" defaultValue={s.incoterm_code ?? parseIncoterm(s.incoterms) ?? ''} className="input"><option value="">—</option>{INCOTERM_CODES.map((c) => <option key={c} value={c}>{c}</option>)}</Select></div>
          <div><label className="label">{tx('Net kg')}</label><input inputMode="decimal" name="net_weight" defaultValue={amountInput(s.net_weight, 6)} className="input" /></div>
          <div><label className="label">{tx('Gross kg')} {totalWeight ? <span className="normal-case text-gold">({tx('packages total')} {fmtNum(totalWeight)})</span> : null}</label><input inputMode="decimal" name="gross_weight" defaultValue={amountInput(s.gross_weight ?? (totalWeight || ''), 6)} className="input" /></div>
          <div><label className="label">{tx('Volume')}</label><p className="py-2 text-sm">{fmtNum(totalVol, 3)} m³</p></div>
          <div><label className="label">{tx('Voyage')}</label><Select name="voyage_id" defaultValue={s.voyage_id ?? ''} className="input"><option value="">—</option>{(voyages ?? []).map((v) => <option key={v.id} value={v.id}>{v.name} · {v.description}</option>)}</Select></div>
          <div><label className="label">{tx('Bill of lading')}</label><Select name="consignment_id" defaultValue={s.consignment_id ?? ''} className="input"><option value="">—</option>{(cons ?? []).filter((c) => !s.voyage_id || c.voyage_id === s.voyage_id).map((c) => <option key={c.id} value={c.id}>{c.number}</option>)}</Select></div>
          <div className="sm:col-span-2"><label className="label">{tx('Note')}</label><input name="remarks" defaultValue={s.remarks ?? ''} className="input" /></div>
          {s.incoterm_code && <div className="sm:col-span-3"><IncotermStrip code={s.incoterm_code} place={s.incoterms?.replace(/^\s*[A-Za-z]{3}\s*/, '') || null} containerised={(packs ?? []).some((p: any) => p.container_id) || ['FCL', 'LCL'].includes((s as any).consignments?.shipment_type)} /></div>}
          <MoreFields what={[tx('Creation date'), tx('Job number'), tx('Delivery term in the words of the order'), tx('Sub-vendor'), tx('Shipper details'), tx('Port charges paid by'), tx('Inland haulage paid by')].join(', ')} cols={3}>
            <div><label className="label">{tx('Creation date')}</label><DateField name="creation_date" defaultValue={s.creation_date ?? istDay(s.created_at)} className="input" /></div>
            <div><label className="label">{tx('Job number')}</label><Select name="job_number_id" defaultValue={s.job_number_id ?? ''} className="input"><option value="">{s.projects?.job_no ?? '—'}</option>{(jobs ?? []).map((j) => <option key={j.id} value={j.id}>{j.job_no}</option>)}</Select></div>
            <div><label className="label">{tx('Delivery term in the words of the order')}</label><input name="incoterms" defaultValue={s.incoterms ?? ''} className="input" /></div>
            <div><label className="label">{tx('Sub-vendor')}</label><input name="sub_supplier" defaultValue={s.sub_supplier ?? ''} className="input" /></div>
            <div><label className="label">{tx('Shipper details')}</label><input name="shipper_info" defaultValue={s.shipper_info ?? ''} className="input" /></div>
            <div><label className="label">{tx('Port charges paid by')}</label><input name="port_charge_payer" defaultValue={s.port_charge_payer ?? ''} className="input" /></div>
            <div><label className="label">{tx('Inland haulage paid by')}</label><input name="inland_payer" defaultValue={s.inland_payer ?? ''} className="input" /></div>
          </MoreFields>
          <div className="flex flex-wrap gap-3 text-[13px] sm:col-span-3">{FLAGS.map(([k, l]) => <label key={k} className="flex items-center gap-1.5"><input type="checkbox" name={k} defaultChecked={!!(s as any)[k]} />{l}</label>)}</div>
          <div className="sm:col-span-3 flex items-center gap-3"><button className="btn-gold">{tx('Save')}</button>
            {receipts?.length ? <span className="text-[12px] text-muted">{tx('Warehouse receipts')}: {receipts.map((r) => <Link key={r.id} href={`/app/warehouse/${r.id}`} className="me-2 font-mono text-gold">{r.number}</Link>)}</span> : null}</div>
        </form>
      )}

      {tab === 'paket' && (
        <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            {(packs ?? []).map((p: any) => (
              <section key={p.id} className="card p-4">
                <div className="flex items-center gap-3"><p className="font-mono text-gold">{p.pack_no}</p><p className="text-[12px] text-muted">{({ package: tx('Box'), crate: tx('Crate'), pallet: tx('Pallet'), bundle: tx('Bundle'), loose: tx('Loose') } as Record<string, string>)[p.pack_type] ?? p.pack_type} · {fmtNum(p.gross_weight)} kg · {fmtNum(p.length_cm, 0)}×{fmtNum(p.width_cm, 0)}×{fmtNum(p.height_cm, 0)} cm · {fmtNum(p.volume_m3, 3)} m³{p.containers ? ` · ${p.containers.container_no}` : ''}</p>
                  <form action={removePack} className="ms-auto"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="shipment_id" value={s.id} /><DeleteButton what={p.pack_no} className="text-[12px] text-danger" whole>{tx('Delete')}</DeleteButton></form></div>
                <ul className="mt-2 text-sm">{p.pack_items.map((i: any) => <li key={i.id} className="flex gap-2"><span className="font-mono text-muted">{fmtNum(i.po_pack_items?.item_no, 0)}</span><span className="flex-1">{i.po_pack_items?.description}</span><span>{fmtNum(i.qty, 3)} {i.po_pack_items?.unit}</span></li>)}</ul>
                {s.po_id && <form action={addPackItem} className="mt-2 flex gap-2"><input type="hidden" name="pack_id" value={p.id} /><input type="hidden" name="shipment_id" value={s.id} />
                  <select name="po_pack_item_id" className="input">{(lines ?? []).map((l: any) => { const left = Number(l.qty) - (l.pack_items ?? []).reduce((a: number, x: any) => a + Number(x.qty), 0); return <option key={l.id} value={l.id} disabled={left <= 0}>{fmtNum(l.item_no, 0)} · {l.description} ({tx('remaining')} {fmtNum(left, 3)})</option>; })}</select>
                  <input name="qty" placeholder={tx('Qty.')} className="input !w-28" /><button className="btn-ghost">+</button></form>}
              </section>
            ))}
            {!packs?.length && <p className="text-sm text-muted">{tx('No packages.')}</p>}
          </div>
          <section className="card h-fit p-4">
            <p className="kicker">{tx('New package')}</p>
            <form action={addPack} className="mt-3 grid gap-2"><input type="hidden" name="shipment_id" value={s.id} />
              <input name="pack_no" required placeholder={tx('Package no.')} defaultValue={`P-${String((packs?.length ?? 0) + 1).padStart(3, '0')}`} className="input" />
              <select name="pack_type" className="input"><option value="package">{tx('Box')}</option><option value="crate">{tx('Crate')}</option><option value="pallet">{tx('Pallet')}</option><option value="bundle">{tx('Bundle')}</option><option value="loose">{tx('Loose')}</option></select>
              <input name="gross_weight" placeholder={tx('Gross kg')} className="input" />
              <div className="grid grid-cols-3 gap-1"><input name="length_cm" placeholder={tx('Length cm')} className="input" /><input name="width_cm" placeholder={tx('Width cm')} className="input" /><input name="height_cm" placeholder={tx('Height cm')} className="input" /></div>
              <input name="storage_cond" placeholder={tx('Storage condition')} className="input" />
              <button className="btn-gold">{tx('Add')}</button></form>
          </section>
        </div>
      )}

      {tab === 'sapma' && (() => {
        const today = todayIst();
        const TYPE = Object.fromEntries(EXC_TYPES);
        const ppl = (people ?? []).map((p: any) => ({ id: p.id, label: [p.first_name, p.last_name].filter(Boolean).join(' ') || p.email }));
        return (
          <div className="space-y-4 p-4 sm:p-6">
            <section className="card overflow-x-auto p-4">
              <div className="flex items-center justify-between"><p className="kicker">{tx('Shipment exceptions')}</p><Link href="/app/shipments/exceptions" className="text-[12px] text-gold">{tx('All exceptions')}</Link></div>
              <table className="tbl mt-2"><thead><tr><th>{tx('Exception')}</th><th>{tx('Cause')}</th><th>{tx('Action')}</th><th>{tx('Due date')}</th><th className="text-end">{tx('Cost impact')}</th><th>{tx('Status')}</th></tr></thead>
                <tbody>{(excs ?? []).map((e: any) => <tr key={e.id}><td><Link href={`/app/shipments/exceptions?id=${e.id}`} className="text-gold hover:underline">{e.title}</Link><span className="block text-[11px] text-muted">{TYPE[e.exc_type] ?? e.exc_type}</span></td><td className="text-[12px]">{e.cause ?? '—'}</td><td className="text-[12px]">{e.action ?? '—'}</td><td className={excOverdue(e, today) ? 'font-semibold text-danger' : ''}>{fmtDate(e.due_date)}</td><td className="text-end text-[12px]">{e.cost_impact ? `${fmtNum(e.cost_impact)} ${e.currency ?? ''}` : '—'}</td><td><StatusPill s={e.status === 'open' ? 'open' : 'closed'} label={e.status === 'open' ? tx('Open') : tx('Closed')} /></td></tr>)}</tbody></table>
              {!excs?.length && <p className="mt-3 text-sm text-muted">{tx('No records.')}</p>}
            </section>
            {canExc && <section className="card p-4"><p className="kicker mb-3">{tx('New exception')}</p>
              <ExceptionForm f={{}} people={ppl} fixedShipment={{ id: s.id, po_id: s.po_id }} back={`/app/shipments/${s.id}?sekme=sapma`} /></section>}
          </div>);
      })()}
      {tab === 'ekler' && <DocExtras supabase={supabase} t={'shp' as any} doc={s} tab="ekler" sp={{}} />}
      {tab === 'sefer' && (
        <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-2">
          <section className="card p-4 text-sm">
            <p className="kicker">{tx('Voyage')}</p>
            {s.voyages ? (<>
              <p className="mt-2"><Link href={`/app/shipments/voyages/${s.voyages.id}`} className="font-mono text-gold">{s.voyages.name}</Link> · {tx('bill of lading')} {s.consignments?.number ?? '—'}</p>
              <form action={voyageFromShipment} className="mt-2"><input type="hidden" name="shipment_id" value={s.id} /><input type="hidden" name="detach" value="1" /><button className="text-[12px] text-danger">{tx('Remove shipment from voyage')}</button></form>
            </>) : <p className="mt-2 text-muted">{tx('This shipment is not on a voyage.')}</p>}
            {!s.voyages && (
              <form action={voyageFromShipment} className="mt-3 space-y-2"><input type="hidden" name="shipment_id" value={s.id} />
                <p className="kicker">{tx('Attach to an existing voyage')}</p>
                <select name="voyage_id" className="input">{(voyages ?? []).map((v) => <option key={v.id} value={v.id}>{v.name} · {v.description}</option>)}</select>
                <button className="btn-ghost">{tx('Attach')}</button></form>
            )}
          </section>
          {!s.voyages && (
            <form action={voyageFromShipment} className="card space-y-2 p-4"><input type="hidden" name="shipment_id" value={s.id} />
              <p className="kicker">{tx('Create a new voyage and attach the shipment')}</p>
              <input name="description" required defaultValue={s.description} className="input" />
              <div className="grid grid-cols-2 gap-2"><input name="origin_country" placeholder={tx('Country of origin')} className="input" /><input name="origin_city" placeholder={tx('City of origin')} className="input" /><input name="dest_country" placeholder={tx('Country of destination')} className="input" /><input name="dest_city" placeholder={tx('City of destination')} className="input" /></div>
              <textarea name="remarks" placeholder={tx('Note')} className="input" />
              <button className="btn-gold">{tx('Create voyage and attach shipment')}</button></form>
          )}
        </div>
      )}
      {tab === 'muayene' && (
        <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
          <section className="card p-4 lg:col-span-2">
            <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Type')}</th><th>{tx('No.')}</th><th>{tx('Inspecting party')}</th><th>{tx('Estimated date')}</th><th>{tx('Actuals')}</th><th>{tx('Inspection report')}</th><th>{tx('Result')}</th><th>{tx('Waiver')}</th></tr></thead>
              <tbody>{(insp ?? []).map((i) => <tr key={i.id}><td>{INSPECTION_TYPE[i.inspection_type] ?? i.inspection_type}</td><td>{i.inspection_no ?? '—'}</td><td>{[i.inspector, i.location].filter(Boolean).join(' · ') || '—'}</td><td>{fmtDate(i.forecast_date)}</td><td>{fmtDate(i.actual_date)}</td><td>{fmtDate(i.report_date)}</td><td className={i.result === 'failed' ? 'text-danger' : i.result === 'passed' ? 'text-ok' : ''}>{({ pending: tx('Pending'), passed: tx('Passed'), failed: tx('Failed result'), waived: tx('Waiver') } as any)[i.result ?? 'pending']}</td><td>{i.waiver_no ? `${i.waiver_no} · ${fmtDate(i.waiver_date)}` : '—'}</td></tr>)}</tbody></table></div>
            {!insp?.length && <p className="mt-3 text-sm text-muted">{tx('No records.')}</p>}
          </section>
          <section className="card h-fit p-4"><p className="kicker">{tx('Add inspection / waiver')}</p>
            <May write={may('inspections')} hide><form action={addInspection} className="mt-3 grid gap-2"><input type="hidden" name="shipment_id" value={s.id} />
              <select name="inspection_type" className="input">{Object.entries(INSPECTION_TYPE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <input name="inspection_no" placeholder={tx('Inspection no.')} className="input" />
              <div className="grid grid-cols-2 gap-1"><input name="inspector" placeholder={tx('Inspector / body')} className="input" /><input name="location" placeholder={tx('Location (factory)')} className="input" /></div>
              <select name="result" className="input"><option value="pending">{tx('Result pending')}</option><option value="passed">{tx('Passed · fit to ship')}</option><option value="failed">{tx('Failed · correction needed')}</option><option value="waived">{tx('Waived')}</option></select>
              <label className="text-[11px] text-muted">{tx('Forecast / actual / report date')}</label>
              <div className="grid grid-cols-3 gap-1"><DateField name="forecast_date" className="input" /><DateField name="actual_date" className="input" /><DateField name="report_date" className="input" /></div>
              <div className="grid grid-cols-2 gap-1"><input name="waiver_no" placeholder={tx('Waiver no.')} className="input" /><DateField name="waiver_date" className="input" /></div>
              <textarea name="remarks" placeholder={tx('Note')} className="input" />
              <button className="btn-gold">{tx('Add')}</button></form></May>
          </section>
        </div>
      )}

      {tab === 'maliyet' && (
        <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
          {/* On a voyage the transport is asked for all of its shipments together. */}
          <FreightAsk supabase={supabase} shipment={s.id} n={s.voyages ? 0 : 1} title={tx('Transport {name}', { name: `${s.scn} · ${s.description}` }).slice(0, 200)} />
          <section className="card p-4">
            <p className="kicker">{tx('Logistics costs allocated to this shipment')}</p>
            <div className="overflow-x-auto"><table className="tbl mt-2"><thead><tr><th>{tx('Invoice')}</th><th>{tx('Invoicing company')}</th><th>{tx('Cost level')}</th><th className="text-end">{tx('Share')}</th></tr></thead>
              <tbody>{(alloc ?? []).map((a: any, i: number) => <tr key={i}><td>{a.logistics_costs?.invoice_no}</td><td>{a.logistics_costs?.company}</td><td>{a.logistics_costs?.level === 'voyage' ? tx('Voyage (distributed)') : tx('Shipment')}</td><td className="text-end">{fmtMoney(a.amount)} {a.logistics_costs?.currency}</td></tr>)}</tbody></table></div>
            {!alloc?.length && <p className="mt-3 text-sm text-muted">{tx('No costs.')}</p>}
            <p className="mt-3 text-[12px] text-muted">{tx('Shipment-level invoices')}: {(costs ?? []).length}</p>
          </section>
          </div>
          <section className="card h-fit p-4"><p className="kicker">{tx('Add shipment cost')}</p>
            <CostForm hidden={{ shipment_id: s.id }} action={addCost} currencies={(cur ?? []).map((c) => c.code)} /></section>
        </div>
      )}
    </div>
  );
}

