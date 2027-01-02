'use server';
import { tx } from '@/lib/tx';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { audit } from '@/lib/audit';
import { bool, moneyIn, num, str } from '@/lib/form';
import { fail, ok } from '@/lib/fail';
import { parseIncoterm } from '@/lib/incoterms';
import { isValid, normalizeContainerNo } from '@/lib/iso6346';

const flags = (f: FormData) => ({ special_packing: bool(f, 'special_packing'), vibration: bool(f, 'vibration'), temperature: bool(f, 'temperature'), humidity: bool(f, 'humidity'), stackable: bool(f, 'stackable') });

export async function createShipment(f: FormData) {
  const { supabase, user } = await requireActive();
  const po_id = str(f, 'po_id');
  let project_id = str(f, 'project_id'), vendor_id = str(f, 'vendor_id'), incoterms = str(f, 'incoterms');
  let incoterm_code: string | null = parseIncoterm(str(f, 'incoterm_code'));
  if (po_id) {
    const { data: po } = await supabase.from('po').select('project_id, vendor_id, incoterms').eq('id', po_id).single();
    project_id = po!.project_id; vendor_id = vendor_id ?? po!.vendor_id; incoterms = incoterms ?? po!.incoterms;
    // Coded term defaults from the PO (0095); read separately so shipment creation still works before the migration.
    const { data: pc } = await supabase.from('po').select('incoterm_code').eq('id', po_id).maybeSingle();
    incoterm_code = parseIncoterm(str(f, 'incoterm_code')) ?? (pc as any)?.incoterm_code ?? parseIncoterm(incoterms);
  }
  const { data, error } = await supabase.from('shipments').insert({ ...(str(f, 'creation_date') ? { creation_date: str(f, 'creation_date') } : {}), job_number_id: str(f, 'job_number_id'), project_id, po_id, vendor_id, incoterms, ...(incoterm_code ? { incoterm_code } : {}), description: str(f, 'description'), sub_supplier: str(f, 'sub_supplier'), remarks: str(f, 'remarks'), ...flags(f) }).select('id, scn').single();
  if (error) fail(error.message);
  await audit(supabase, user, 'create_shipment', data.scn);
  redirect(`/app/shipments/${data.id}`);
}
export async function updateShipment(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const { error } = await supabase.from('shipments').update({
    description: str(f, 'description'), remarks: str(f, 'remarks'), status: str(f, 'status'), incoterms: str(f, 'incoterms'), sub_supplier: str(f, 'sub_supplier'),
    net_weight: num(f, 'net_weight'), gross_weight: num(f, 'gross_weight'), shipper_info: str(f, 'shipper_info'), port_charge_payer: str(f, 'port_charge_payer'), inland_payer: str(f, 'inland_payer'),
    voyage_id: str(f, 'voyage_id'), consignment_id: str(f, 'consignment_id'), ...flags(f),
    ...(f.has('creation_date') ? { creation_date: str(f, 'creation_date') } : {}), ...(f.has('job_number_id') ? { job_number_id: str(f, 'job_number_id') } : {}),
    ...(f.has('incoterm_code') ? { incoterm_code: parseIncoterm(str(f, 'incoterm_code')) } : {}),
  }).eq('id', id);
  if (error) fail(error.message);
  revalidatePath(`/app/shipments/${id}`);
}

export async function addPack(f: FormData) {
  const { supabase } = await requireActive();
  const L = num(f, 'length_cm'), W = num(f, 'width_cm'), Hh = num(f, 'height_cm');
  const { error } = await supabase.from('packs').insert({ shipment_id: str(f, 'shipment_id'), pack_no: str(f, 'pack_no'), pack_type: str(f, 'pack_type') ?? 'package', size_info: str(f, 'size_info'), storage_cond: str(f, 'storage_cond'), gross_weight: num(f, 'gross_weight'), length_cm: L, width_cm: W, height_cm: Hh, volume_m3: L && W && Hh ? (L * W * Hh) / 1e6 : null, container_id: str(f, 'container_id') });
  if (error) fail(error.message);
  revalidatePath(`/app/shipments/${str(f, 'shipment_id')}`);
}
export async function removePack(f: FormData) {
  const { supabase } = await requireActive();
  { const { error: dbErr } = await supabase.from('packs').delete().eq('id', str(f, 'id')!); if (dbErr) fail(dbErr.message); }
  revalidatePath(`/app/shipments/${str(f, 'shipment_id')}`);
}
/** Pack item: chosen from PO pack items; the total of a PO pack item across all packs cannot exceed its quantity. */
export async function addPackItem(f: FormData) {
  const { supabase } = await requireActive();
  const pk = str(f, 'po_pack_item_id')!, qty = num(f, 'qty') ?? 0;
  const [{ data: pi }, { data: packed }] = await Promise.all([
    supabase.from('po_pack_items').select('qty, po_line_id').eq('id', pk).single(),
    supabase.from('pack_items').select('qty').eq('po_pack_item_id', pk),
  ]);
  const left = Number(pi?.qty ?? 0) - (packed ?? []).reduce((s2, r) => s2 + Number(r.qty), 0);
  if (qty <= 0 || qty > left + 1e-9) fail(tx('Remaining quantity that can be packed: {n}.', { n: left }));
  { const { error: dbErr } = await supabase.from('pack_items').insert({ pack_id: str(f, 'pack_id'), po_line_id: pi!.po_line_id, po_pack_item_id: pk, qty }); if (dbErr) fail(dbErr.message); }
  revalidatePath(`/app/shipments/${str(f, 'shipment_id')}`);
}
/** From the shipment tab: create a voyage and attach the shipment, or remove it from the voyage. */
export async function voyageFromShipment(f: FormData) {
  const { supabase } = await requireActive();
  const sid = str(f, 'shipment_id')!;
  if (str(f, 'detach') === '1') { await supabase.from('shipments').update({ voyage_id: null, consignment_id: null }).eq('id', sid); revalidatePath(`/app/shipments/${sid}`); return; }
  let vid = str(f, 'voyage_id');
  if (!vid) {
    const { data: own } = await supabase.from('shipments').select('project_id').eq('id', sid).maybeSingle();
    const { data, error } = await supabase.from('voyages').insert({ project_id: own?.project_id, description: str(f, 'description'), origin_country: str(f, 'origin_country'), origin_city: str(f, 'origin_city'), dest_country: str(f, 'dest_country'), dest_city: str(f, 'dest_city'), remarks: str(f, 'remarks') }).select('id').single();
    if (error) fail(error.message);
    vid = data.id;
  }
  await supabase.from('shipments').update({ voyage_id: vid, consignment_id: str(f, 'consignment_id'), status: 'on_way' }).eq('id', sid);
  revalidatePath(`/app/shipments/${sid}`);
}
export async function addInspection(f: FormData) {
  const { supabase } = await requireActive();
  { const { error: dbErr } = await supabase.from('inspections').insert({ result: str(f, 'result'), inspector: str(f, 'inspector'), location: str(f, 'location'), shipment_id: str(f, 'shipment_id'), inspection_type: str(f, 'inspection_type'), inspection_no: str(f, 'inspection_no'), forecast_date: str(f, 'forecast_date'), actual_date: str(f, 'actual_date'), report_date: str(f, 'report_date'), waiver_no: str(f, 'waiver_no'), waiver_date: str(f, 'waiver_date'), remarks: str(f, 'remarks') }); if (dbErr) fail(dbErr.message); }
  revalidatePath(`/app/shipments/${str(f, 'shipment_id')}`);
}

export async function addCost(f: FormData) {
  const { supabase, user } = await requireActive(), voyage = str(f, 'voyage_id'), shipment = str(f, 'shipment_id'), amount = moneyIn(f, 'amount');
  const p = { kind: str(f, 'kind'), company: str(f, 'company'), issued_to: str(f, 'issued_to'), number: str(f, 'invoice_no'), on: str(f, 'invoice_date'), amount, currency: str(f, 'currency'), note: str(f, 'description'), cost_code: str(f, 'cost_code'), charge_back: f.get('is_backcharge') === 'on', charge_on: str(f, 'backcharge_date'), voyage, shipments: shipment ? [shipment] : [] };
  const { error } = await supabase.rpc('lg_cost_save', { p });
  if (error) fail(error);
  await audit(supabase, user, 'logistics_cost', p.number!, { amount });
  revalidatePath(voyage ? `/app/shipments/voyages/${voyage}` : `/app/shipments/${shipment}`);
  ok(tx('Saved'));
}
/** One RFQ for the transport of a shipment, or of all shipments of a voyage. */
export async function askFreight(f: FormData) {
  const { supabase, user } = await requireActive();
  const { data, error } = await supabase.rpc('rfq_for_freight', { p_voyage: str(f, 'voyage_id') || null, p_shipment: str(f, 'shipment_id') || null, p_title: str(f, 'title') ?? '', p_due: str(f, 'due') || null });
  if (error) fail(error);
  await audit(supabase, user, 'create_rfq', str(f, 'title') ?? '');
  ok(tx('The price request is open. Invite the carriers now.'), `/app/rfq/${data}?sekme=teklifci`);
}
/** Distribute a voyage cost over its shipments: pro rata by gross weight (equally if none). */
export async function distributeVoyageCost(f: FormData) {
  const { supabase } = await requireActive();
  const cost_id = str(f, 'cost_id')!, voyage_id = str(f, 'voyage_id')!, basis = str(f, 'basis') ?? 'weight';
  const [{ data: c }, { data: sh }] = await Promise.all([
    supabase.from('logistics_costs').select('amount, consignment_id').eq('id', cost_id).single(),
    supabase.from('shipments').select('id, gross_weight, consignment_id').eq('voyage_id', voyage_id),
  ]);
  const pool = (sh ?? []).filter((s) => !c?.consignment_id || s.consignment_id === c.consignment_id);
  if (!pool.length) fail(tx('No shipments on this voyage.'));
  const tw = pool.reduce((s, x) => s + Number(x.gross_weight ?? 0), 0);
  const total = Number(c!.amount);
  let acc = 0;
  const rows = pool.map((s, i) => {
    const share = basis === 'weight' && tw > 0 ? Number(s.gross_weight ?? 0) / tw : 1 / pool.length;
    const amt = i === pool.length - 1 ? Math.round((total - acc) * 100) / 100 : Math.round(total * share * 100) / 100;
    acc += amt;
    return { cost_id, shipment_id: s.id, amount: amt };
  });
  { const { error: dbErr } = await supabase.from('cost_allocations').delete().eq('cost_id', cost_id); if (dbErr) fail(dbErr.message); }
  { const { error: dbErr } = await supabase.from('cost_allocations').insert(rows); if (dbErr) fail(dbErr.message); }
  revalidatePath(`/app/shipments/voyages/${voyage_id}`);
}

const voyageFields = (f: FormData) => {
  const common = f.getAll('common_project_ids').map(String).filter(Boolean);
  return { project_id: str(f, 'project_id'), common_project_ids: common.length ? common : null, description: str(f, 'description'), remarks: str(f, 'remarks'), origin_country: str(f, 'origin_country'), origin_city: str(f, 'origin_city'), dest_country: str(f, 'dest_country'), dest_city: str(f, 'dest_city') };
};
export async function updateVoyage(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const { data, error } = await supabase.from('voyages').update(voyageFields(f)).eq('id', id).select('id');
  if (error) fail(error.message);
  if (!data?.length) fail(tx('You do not have permission for this action.'));
  revalidatePath(`/app/shipments/voyages/${id}`);
}
export async function updateConsignment(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('consignments').update(Object.fromEntries(['waybill_no', 'transport_mode', 'vehicle_info', 'shipping_agent', 'shipment_type', 'notes'].map((k) => [k, str(f, k)]))).eq('id', str(f, 'id')!);
  if (error) fail(error.message);
  revalidatePath(`/app/shipments/voyages/${str(f, 'voyage_id')}`);
}

export async function createVoyage(f: FormData) {
  const { supabase } = await requireActive();
  const { data, error } = await supabase.from('voyages').insert(voyageFields(f)).select('id').single();
  if (error) fail(error.message);
  redirect(`/app/shipments/voyages/${data.id}`);
}
export async function addConsignment(f: FormData) {
  const { supabase } = await requireActive();
  const v = str(f, 'voyage_id')!;
  const { data: voy } = await supabase.from('voyages').select('name').eq('id', v).single();
  const { count } = await supabase.from('consignments').select('id', { count: 'exact', head: true }).eq('voyage_id', v);
  const { error } = await supabase.from('consignments').insert({ waybill_no: str(f, 'waybill_no'), voyage_id: v, number: `${voy!.name}-C${(count ?? 0) + 1}`, from_place: str(f, 'from_place'), to_place: str(f, 'to_place'), transport_mode: str(f, 'transport_mode'), vehicle_info: str(f, 'vehicle_info'), shipping_agent: str(f, 'shipping_agent'), shipment_type: str(f, 'shipment_type'), etd: str(f, 'etd'), eta_port: str(f, 'eta_port'), eta: str(f, 'eta'), has_customs: bool(f, 'has_customs'), is_local_content: bool(f, 'is_local_content'), notes: str(f, 'notes') });
  if (error) fail(error.message);
  revalidatePath(`/app/shipments/voyages/${v}`);
}
export async function updateConsignmentDates(f: FormData) {
  const { supabase } = await requireActive();
  { const { error: dbErr } = await supabase.from('consignments').update({ etd: str(f, 'etd'), atd: str(f, 'atd'), eta_port: str(f, 'eta_port'), ata_port: str(f, 'ata_port'), eta: str(f, 'eta'), ata: str(f, 'ata') }).eq('id', str(f, 'id')!); if (dbErr) fail(dbErr.message); }
  revalidatePath(`/app/shipments/voyages/${str(f, 'voyage_id')}`);
}
const IMP = ['submitted_to_site', 'granted_by_government', 'sds'];
const EXP = ['waybill', 'invoice', 'packing_list', 'atr', 'co', 'sds', 'exporter', 'bank'];
export async function saveCustoms(f: FormData) {
  const { supabase } = await requireActive();
  const imp: any = {}, exp: any = {};
  IMP.forEach((k) => (imp[k] = bool(f, 'imp_' + k)));
  EXP.forEach((k) => (exp[k] = bool(f, 'exp_' + k)));
  const { error } = await supabase.from('customs').upsert({ consignment_id: str(f, 'consignment_id'), customs_type: str(f, 'customs_type'), declaration_no: str(f, 'declaration_no'), declaration_date: str(f, 'declaration_date'), customs_point: str(f, 'customs_point'), final_destination: str(f, 'final_destination'), importer: str(f, 'importer'), expiration_date: str(f, 'expiration_date'), at_in: str(f, 'at_in'), at_out: str(f, 'at_out'), custom_duty: bool(f, 'custom_duty'), notes: str(f, 'notes'), import_docs: imp, export_docs: exp }, { onConflict: 'consignment_id' });
  if (error) fail(error.message);
  revalidatePath(`/app/shipments/voyages/${str(f, 'voyage_id')}`);
}
export async function addContainer(f: FormData) {
  const { supabase } = await requireActive();
  // ISO 6346 check digit (0095): an invalid number is saved only with a reason; the database checks the same rule.
  const no = normalizeContainerNo(str(f, 'container_no')), reason = str(f, 'no_override_reason');
  if (!isValid(no) && !reason) fail(tx('Container number check digit is wrong. To save it anyway, enter a reason.'));
  const iso = str(f, 'iso_type');
  const LEGACY: Record<string, string> = { '22G1': '20DC', '42G1': '40DC', '45G1': '40HC', '22U1': '20OT', '42U1': '40OT', '42P1': '40FR', '22R1': '20RF' };
  { const { error: dbErr } = await supabase.from('containers').insert({ voyage_id: str(f, 'voyage_id'), container_no: no, container_type: iso ? (LEGACY[iso] ?? iso) : str(f, 'container_type'), ...(iso ? { iso_type: iso } : {}), ...(reason && !isValid(no) ? { no_override_reason: reason } : {}), tare_weight: num(f, 'tare_weight'), ownership: str(f, 'ownership') ?? 'carrier', ata_port: str(f, 'ata_port'), allowance_days: num(f, 'allowance_days'), export_date: str(f, 'export_date') }); if (dbErr) fail(dbErr.message); }
  revalidatePath(`/app/shipments/voyages/${str(f, 'voyage_id')}`);
}
export async function attachShipment(f: FormData) {
  const { supabase } = await requireActive();
  { const { error: dbErr } = await supabase.from('shipments').update({ voyage_id: str(f, 'voyage_id'), consignment_id: str(f, 'consignment_id') }).eq('id', str(f, 'shipment_id')!); if (dbErr) fail(dbErr.message); }
  revalidatePath(`/app/shipments/voyages/${str(f, 'voyage_id')}`);
}
