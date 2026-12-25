import { minStockPlan } from '@/lib/minstock';
import type { SupabaseClient } from '@supabase/supabase-js';
import { tx } from './tx';
import { loadPackageFloats } from './proc-float-load';
import { supplyRiskAlerts } from './supply-risk';
import { evmAlerts } from './evm-load';
import { controlAlerts } from './control-alerts';
import { vendorDocAlerts } from './vendor-doc-alerts';
import { ncrChronicAlerts } from './ncr-ageing';
import { fetchAll } from './fetch-all';
import { contractAlerts } from './contract-alerts';
import { tenderAlerts } from './tender-alerts';
import { completionAlerts } from './completion-alerts';
import { campAlerts, peopleAlerts } from './camp-alerts';
import { propertyAlerts } from './property-alerts';
import { siteDayAlerts } from './site-day-alerts';
import { rentLabourAlerts } from './rent-labour-alerts';
import { designAlerts } from './design-alerts';
import { cashDeskAlerts } from './cash-desk-alerts';
import { supplyGapAlerts, unownedAlert } from './supply-gap-alerts';
import { oversightAlerts } from './oversight-alerts';
import { fabricationAlerts } from './fabrication-alerts';
import { landAlerts } from './land-alerts';
import { crewAlerts } from './crew-alerts';
import { managementAlerts } from './management-alerts';
import { materialAlerts } from './material-alerts';
import { moneyAlerts } from './money-alerts';
import { ventureAlerts } from './ventures-alerts';
import { financingAlerts } from './financing-alerts';
import { istDay, dayIst, todayIst } from './day';
import { fmtDay } from './format';

/** Lightweight alert center: for each process only a count and a list that opens on click. Fetched once with plain queries so the home screen stays fast. */
export type ARow = { label: string; sub?: string; href: string; when?: string | null };
export type Alert = { key: string; group: string; title: string; owner: string; why: string; rows: ARow[]; level: 'r' | 'a' | 'b' };

/** `only`: the alert keys the caller shows; readings no other alert needs are then skipped and those alerts are left out or empty. */
export async function alertCenter(s: SupabaseClient, only?: string[]): Promise<Alert[]> {
  const want = (...keys: string[]) => !only || keys.some((k) => only.includes(k));
  const none = { data: [] as any[] };
  const today = todayIst();
  const in30 = dayIst(30);
  // Started together with the main readings below instead of one after the other.
  const tracking = Promise.all([
    want('koord-gecik', 'koord-durgun', 'rutin-dun', 'aksiyon', 'is-sahipsiz') ? fetchAll(() => s.from('tm_items').select('key, title, type_code, due_date, updated_at, source, assignee_id').is('resolved_at', null)) : none,
    want('talimat') ? s.from('authority_notices').select('id, number, title, due_date').not('status', 'in', '(closed,void)').lt('due_date', today) : none,
  ]);
  const gate = Promise.all([
    want('kira') ? s.from('rentals').select('id, number, item, planned_end').not('status', 'in', '(returned,cancelled)').lt('planned_end', today) : none,
    want('kapi-bekleme') ? s.from('truck_orders').select('id, number, plate, gate_arrived_at, free_minutes').not('gate_arrived_at', 'is', null).is('gate_entered_at', null) : none,
    want('kapi-bekleme') ? s.from('stock_docs').select('id, number, truck_no, gate_arrived_at, free_minutes').eq('doc_type', 'receipt').not('gate_arrived_at', 'is', null).is('gate_entered_at', null) : none,
    want('kira') ? s.from('eq_rentals').select('id, number, description, planned_off_hire').eq('status', 'ON_HIRE').lt('planned_off_hire', today) : none,
  ]);
  const logistics = Promise.all([
    want('takip-gunu') ? s.from('expediting_log').select('po_id, body, next_action_date, created_at, po(number)').order('created_at', { ascending: false }).limit(2000) : none,
    want('eta-ros') ? s.from('shipments').select('id, scn, status, po_id, consignments(eta)').neq('status', 'at_site').limit(2000) : none,
    want('gecici-ithalat') ? s.from('customs').select('id, declaration_no, expiration_date, consignments(number, voyage_id)').not('expiration_date', 'is', null).is('at_out', null).lte('expiration_date', in30) : none,
  ]);
  const packages = Promise.all([
    want('float-negatif', 'teslim-ros-sonra') ? loadPackageFloats(s, today) : [],
    want('teminat-bitis') ? s.from('fin_bonds').select('id, bond_type, bond_no, amount, currency, expiry_date, owner, vendors(name)').eq('status', 'active').not('expiry_date', 'is', null).lte('expiry_date', in30) : none,
  ]);
  const more = Promise.all([
    want('tek-kaynak', 'risk-gozden') ? supplyRiskAlerts(s, today) : [],
    want('evm-cpi') ? evmAlerts(s) : [],
    want('tedarikci-belge', 'nda-bitti') ? vendorDocAlerts(s, today) : [],
    want('ncr-kronik') ? ncrChronicAlerts(s, today) : [],
    want('hak-suresi', 'sozlu-talimat', 'sureli-belge') ? contractAlerts(s, today) : [],
    want('ihale-tarih', 'teklif-suresi', 'ihale-devir') ? tenderAlerts(s, today) : [],
    want('eski-baski', 'is-cizim', 'arayuz-gec') ? designAlerts(s, today) : [],
    want('sertifika-gec', 'adim-gec', 'garanti-kusur', 'garanti-biter', 'kaynak-test', 'kaynakci-belge') ? completionAlerts(s, today) : [],
    want('kamp-yatak', 'yemek-fatura', 'kamp-yansit') ? campAlerts(s, today) : [],
    want('kadro-acik', 'aday-bekler', 'giris-eksik', 'cikis-acik') ? peopleAlerts(s, today) : [],
    want('emlak-gec', 'emlak-kira', 'emlak-borc', 'emlak-ayir') ? propertyAlerts(s, today) : [],
    want('ekis-imza', 'ekis-fiyat', 'isg-konusma') ? siteDayAlerts(s, today) : [],
    want('kira-itiraz', 'asgari-iscilik', 'taseron-sgk') ? rentLabourAlerts(s, today, want) : [],
    want('nakit-acik', 'cek-gun', 'vergi-gun', 'fatura-itiraz', 'faturasiz-degisiklik') ? cashDeskAlerts(s, today, want) : [],
    want('demuraj', 'konteyner-gun', 'siparis-kapat', 'fazla-malzeme') ? supplyGapAlerts(s, today, want) : [],
    want('risk-bakis', 'risk-tedbir', 'kurul-konu', 'kurul-karar', 'kurul-toplanti', 'kurul-imza', 'veri-durdurur', 'kapanis-adim') ? oversightAlerts(s, today, want) : [],
    want('finans-taksit', 'finans-akreditif', 'finans-limit', 'finans-mektup') ? financingAlerts(s, today) : [],
    want('imalat-vinc', 'imalat-revizyon', 'imalat-duzeltme', 'revizyon-etki', 'iskele-kontrol') ? fabricationAlerts(s, today) : [],
    want('arazi-durur', 'arazi-soz', 'komsu-cevap', 'iskan-gec', 'gecici-izin') ? landAlerts(s, today) : [],
    want('ortak-odeme', 'ortak-karar', 'sigorta-haber', 'sigorta-para') ? ventureAlerts(s, today) : [],
    want('ekstre-acik', 'alacak-takip', 'kesin-hesap') ? moneyAlerts(s, today) : [],
    want('iade-bekler', 'ortak-alim', 'taseron-malzeme', 'beton-fark', 'yakit-fark') ? materialAlerts(s, today) : [],
    want('yarin-plan', 'evrak-bitti', 'egitim-sonuc', 'rotasyon', 'kidem', 'adam-gun', 'okundu') ? crewAlerts(s, today, (k) => want(k)) : [],
    want('degisti', 'sayac', 'abonelik', 'duzeltme', 'taban-fiyat') ? managementAlerts(s, today, (k) => want(k)) : [],
  ]);
  const [{ data: match }, { data: pol }, { data: transfers }, { data: mrr }, { data: exp }, { data: mins }, { data: mrl }, { data: mrW }, { data: poW }, { data: hkW }, { data: invE }, { data: uosd }, { data: rfqOld }, { data: vdr }, { data: ncr }, { data: counted }] = await Promise.all([
    want('odenen-gelmeyen') ? s.from('v_match').select('po_id, po_number, vendor_name, description, received_qty, invoiced_qty, material_type').gt('invoiced_ahead', 1e-6) : none,
    want('teslim-alinmamis', 'eta-ros', 'teyitsiz-siparis', 'kilometre-gecik', 'takip-gunu') ? s.from('v_po_lines').select('po_id, po_number, vendor_name, description, qty, received_qty, ros_date, po_status, deleted').eq('po_status', 'approved').eq('deleted', false) : none,
    want('transfer') ? s.from('stock_docs').select('id, number, doc_date, status').eq('doc_type', 'transfer').neq('status', 'approved') : none,
    want('mrr') ? s.from('stock_docs').select('id, number, doc_date').eq('doc_type', 'receipt').eq('status', 'waiting') : none,
    want('skt') ? s.from('stock_moves').select('expiry_date, qty, inventory_items(id, description, inv_no)').not('expiry_date', 'is', null).lte('expiry_date', in30) : none,
    want('minimum') ? s.from('min_stock').select('id, stock_code, description, min_qty, reorder_qty, lead_days, daily_usage, policy, cover_days') : none,
    want('alicisiz', 'rfqsuz') ? s.from('v_mr_lines').select('mr_id, mr_number, description, buyer_name, rfq_qty').eq('mr_status', 'approved').eq('deleted', false).gt('open_qty', 0) : none,
    want('onay-mr') ? s.from('mr').select('id, number, title, created_at').eq('status', 'waiting') : none,
    want('onay-po') ? s.from('po').select('id, number, title, created_at').eq('status', 'waiting') : none,
    want('onay-hakedis') ? s.from('hakedis').select('id, period_no, po(number)').eq('status', 'waiting') : none,
    want('fatura-istisna') ? s.from('invoices').select('id, invoice_no, invoice_date').eq('status', 'exception') : none,
    want('uosd') ? s.from('uosd').select('id, number, opening_date').eq('status', 'open') : none,
    want('rfq-suresi') ? s.from('rfq_r').select('id, number, title, due_date').eq('status', 'open').lt('due_date', today) : none,
    want('vdr') ? s.from('vdr_items').select('po_id, code, title, due_date, submitted_date').is('submitted_date', null).lt('due_date', today) : none,
    want('ncr') ? s.from('ncr').select('id, number, title, due_date, status').not('status', 'in', '(closed,void)').lt('due_date', today) : none,
    want('sayim-onay') ? s.from('cycle_counts').select('id, number, count_date, warehouses(name)').eq('status', 'counted') : none,
  ]);
  const paidNot = (match ?? []).filter((m: any) => m.material_type !== 'service');
  const notRec = new Map<string, ARow>();
  (pol ?? []).filter((l: any) => Number(l.received_qty) < Number(l.qty) && l.ros_date && l.ros_date < today).forEach((l: any) => notRec.set(l.po_id, { label: l.po_number, sub: `${l.vendor_name ?? ''} · ROS ${fmtDay(l.ros_date)}`, href: `/app/orders/${l.po_id}?sekme=takip`, when: l.ros_date }));
  // Same rule as the minimum stock screen (v_min_stock + minStockPlan): on hand + on the way + already requested.
  const { data: vmin } = (mins ?? []).length ? await s.from('v_min_stock').select('id, on_hand, on_order, open_req') : { data: [] as any[] };
  const vBy = new Map((vmin ?? []).map((v: any) => [v.id, v]));
  const below = (mins ?? []).map((m: any) => ({ m, p: minStockPlan(m, vBy.get(m.id) ?? {}) })).filter((x: any) => x.p.state !== 'ok');
  const open = mrl ?? [];
  const A: Alert[] = [
    { key: 'odenen-gelmeyen', group: tx('Warehouse'), level: 'r', title: tx('Paid / invoiced but not received'), owner: tx('Requester · warehouse chief'), why: tx('Invoiced quantity exceeds the warehouse receipt. Service acceptance or material receipt is missing.'), rows: paidNot.map((m: any) => ({ label: m.po_number, sub: `${m.vendor_name ?? ''} · ${m.description} · ${tx('invoiced {inv} / received {rec}', { inv: Number(m.invoiced_qty), rec: Number(m.received_qty) })}`, href: `/app/orders/${m.po_id}` })) },
    { key: 'teslim-alinmamis', group: tx('Warehouse'), level: 'r', title: tx('ROS passed, not received'), owner: tx('Expediting'), why: tx('Orders past the required date that have not entered the warehouse.'), rows: Array.from(notRec.values()) },
    { key: 'transfer', group: tx('Warehouse'), level: 'a', title: tx('Transfer not received'), owner: tx('Receiving warehouse'), why: tx('A transfer between projects/warehouses was sent but not received at the other end.'), rows: (transfers ?? []).map((t: any) => ({ label: t.number, sub: t.status, href: `/app/warehouse/${t.id}`, when: t.doc_date })) },
    { key: 'mrr', group: tx('Warehouse'), level: 'a', title: tx('Material receiving report (MRR) awaiting approval'), owner: tx('Responsible unit · purchasing · quality'), why: tx('Received, but the approval chain is not complete.'), rows: (mrr ?? []).map((t: any) => ({ label: t.number, href: `/app/warehouse/${t.id}`, when: t.doc_date })) },
    { key: 'sayim-onay', group: tx('Warehouse'), level: 'a', title: tx('Stock count awaiting approval'), owner: tx('Cost control · warehouse manager'), why: tx('Differences reach the stock only once somebody other than the counter approves.'), rows: (counted ?? []).map((c: any) => ({ label: c.number, sub: c.warehouses?.name, href: `/app/warehouse/sayim?id=${c.id}`, when: c.count_date })) },
    { key: 'skt', group: tx('Warehouse'), level: 'a', title: tx('Expiry date within 30 days'), owner: tx('Chemical warehouse keeper'), why: tx('Keep expired material from piling up.'), rows: (exp ?? []).map((e: any) => ({ label: e.inventory_items?.inv_no ?? tx('Line item'), sub: `${e.inventory_items?.description ?? ''} · ${Number(e.qty)}`, href: `/app/warehouse/envanter/${e.inventory_items?.id}`, when: e.expiry_date })) },
    { key: 'minimum', group: tx('Warehouse'), level: 'a', title: tx('Below minimum stock'), owner: tx('Warehouse · purchasing'), why: tx('Time to reorder frequently used consumables.'), rows: below.map(({ m, p }: any) => ({ label: m.stock_code ?? m.description, sub: tx('on hand {h} · on the way {o} · requested {r} · min {min} · suggested {q}', { h: p.h, o: p.onOrder, r: p.openReq, min: p.min, q: p.q }), href: '/app/warehouse/minimum' })) },
    { key: 'uosd', group: tx('Warehouse'), level: 'a', title: tx('Open UOS&D (over/short/damage)'), owner: tx('Warehouse · purchasing'), why: tx('Delivery discrepancy not closed yet.'), rows: (uosd ?? []).map((u: any) => ({ label: u.number, href: '/app/warehouse/uosd', when: u.opening_date })) },
    { key: 'alicisiz', group: tx('Purchasing'), level: 'b', title: tx('MR items with no buyer assigned'), owner: tx('Purchasing chief'), why: tx('Approved but not assigned to a buyer.'), rows: open.filter((l: any) => !l.buyer_name).map((l: any) => ({ label: l.mr_number, sub: l.description, href: `/app/requisitions/${l.mr_id}` })) },
    { key: 'rfqsuz', group: tx('Purchasing'), level: 'b', title: tx('Items not sent to RFQ, not ordered'), owner: tx('Buyer'), why: tx('Approved requisition line not sent out for quotes yet.'), rows: open.filter((l: any) => !Number(l.rfq_qty)).map((l: any) => ({ label: l.mr_number, sub: l.description, href: `/app/requisitions/${l.mr_id}` })) },
    { key: 'rfq-suresi', group: tx('Purchasing'), level: 'a', title: tx('Open RFQ past its bid due date'), owner: tx('Buyer'), why: tx('Waiting for evaluation or extension.'), rows: (rfqOld ?? []).map((r: any) => ({ label: r.number, sub: r.title, href: `/app/rfq/${r.id}`, when: r.due_date })) },
    { key: 'vdr', group: tx('Purchasing'), level: 'a', title: tx('Overdue vendor document (VDR)'), owner: tx('Expediting · VDR follower'), why: tx('Past due, not submitted.'), rows: (vdr ?? []).map((v: any) => ({ label: v.code, sub: v.title, href: `/app/orders/${v.po_id}?sekme=takip`, when: v.due_date })) },
    { key: 'onay-mr', group: tx('Approval'), level: 'a', title: tx('MR awaiting approval'), owner: tx('Approvers'), why: tx('Requisitions waiting in the approval chain.'), rows: (mrW ?? []).map((m: any) => ({ label: m.number, sub: m.title, href: `/app/requisitions/${m.id}`, when: istDay(m.created_at) })) },
    { key: 'onay-po', group: tx('Approval'), level: 'a', title: tx('PO awaiting approval'), owner: tx('Approvers'), why: tx('Orders waiting in the approval chain.'), rows: (poW ?? []).map((m: any) => ({ label: m.number, sub: m.title, href: `/app/orders/${m.id}`, when: istDay(m.created_at) })) },
    { key: 'onay-hakedis', group: tx('Approval'), level: 'a', title: tx('Progress payment awaiting approval'), owner: tx('Progress payment chief · project manager'), why: tx('Subcontractor payment is waiting.'), rows: (hkW ?? []).map((h: any) => ({ label: `${h.po?.number} · #${h.period_no}`, href: `/app/cost/progress-payments/${h.id}` })) },
    { key: 'fatura-istisna', group: tx('Finance'), level: 'r', title: tx('Invoice in exception (3-way match)'), owner: tx('Accounting · buyer'), why: tx('Quantity or price does not match the order/receipt.'), rows: (invE ?? []).map((i: any) => ({ label: i.invoice_no, href: `/app/cost/invoices/${i.id}`, when: i.invoice_date })) },
    { key: 'ncr', group: tx('Quality'), level: 'r', title: tx('Overdue NCR'), owner: 'QA/QC', why: tx('Corrective action is late.'), rows: (ncr ?? []).map((n: any) => ({ label: n.number, sub: n.title, href: '/app/site/ncr', when: n.due_date })) },
  ];
  // From the work tracking archive: due dates / stalled items, official instruction deadlines, routines with no entry for yesterday
  const y = new Date(Date.now() - 864e5); if (y.getDay() === 0) y.setTime(y.getTime() - 864e5); const yIso = y.toISOString().slice(0, 10);
  const [[{ data: co }, { data: tal }], [{ data: kira }, { data: gateT }, { data: gateR }, { data: hired }]] = await Promise.all([tracking, gate]);
  const overFree = (x: any) => (Date.now() - Date.parse(x.gate_arrived_at)) / 60000 > (x.free_minutes ?? 120);
  // Task management (tm_items, T-08): the alerts of the old coordination card / routine / meeting action are fed from here
  const tm = (co ?? []) as any[];
  const ti = (c: any) => ({ label: c.key, sub: c.title, href: `/app/tasks/i/${c.key}`, when: c.due_date });
  A.push(
    { key: 'koord-gecik', group: tx('Work tracking'), level: 'r', title: tx('Overdue task'), owner: tx('Assigned person'), why: tx('Due date passed: close it or set a new date with a reason.'), rows: tm.filter((c) => c.type_code !== 'ACT' && c.source !== 'recurrence' && c.due_date && c.due_date < today).map(ti) },
    { key: 'koord-durgun', group: tx('Work tracking'), level: 'a', title: tx('Task not updated for 7+ days'), owner: tx('Assigned person'), why: tx('The system reminds before anyone has to write "status update, please".'), rows: tm.filter((c) => c.source !== 'recurrence' && Date.now() - Date.parse(c.updated_at) >= 7 * 864e5).map((c) => ({ ...ti(c), when: istDay(c.updated_at) })) },
    { key: 'rutin-dun', group: tx('Work tracking'), level: 'b', title: tx('Recurring task left open since yesterday'), owner: tx('Assigned person'), why: tx('No "done" entry and no "not done" entry with a reason.'), rows: tm.filter((c) => c.source === 'recurrence' && c.due_date && c.due_date <= yIso).map(ti) },
    { key: 'talimat', group: tx('Quality'), level: 'r', title: tx('Official instruction past its closing date'), owner: tx('QA/QC · related discipline'), why: tx('The time for a client / audit instruction has expired.'), rows: (tal ?? []).map((n: any) => ({ label: n.number, sub: n.title, href: `/app/site/talimat?id=${n.id}`, when: n.due_date })) },
    { key: 'kira', group: tx('Cost'), level: 'r', title: tx('Rental past its planned return date'), owner: tx('Using team · purchasing'), why: tx('Rent keeps running on equipment not returned.'), rows: [...(kira ?? []).map((r: any) => ({ label: r.number, sub: r.item, href: `/app/site/kira?id=${r.id}`, when: r.planned_end })), ...(hired ?? []).map((r: any) => ({ label: r.number, sub: r.description, href: '/app/equipment/rentals', when: r.planned_off_hire }))] },
    { key: 'kapi-bekleme', group: tx('Warehouse'), level: 'a', title: tx('Truck past free time at the gate'), owner: tx('Warehouse · gate'), why: tx('Risk of a waiting-time invoice: let the truck in or record the reason.'), rows: [...(gateT ?? []).filter(overFree).map((x: any) => ({ label: x.number, sub: x.plate ?? '', href: `/app/site/arac?id=${x.id}`, when: x.gate_arrived_at })), ...(gateR ?? []).filter(overFree).map((x: any) => ({ label: x.number, sub: x.truck_no ?? '', href: `/app/warehouse/${x.id}`, when: x.gate_arrived_at }))] },
    { key: 'aksiyon', group: tx('Work tracking'), level: 'a', title: tx('Overdue meeting action'), owner: tx('Action owner'), why: tx('Minutes item not closed.'), rows: tm.filter((c) => c.type_code === 'ACT' && c.due_date && c.due_date < today).map(ti) },
  );
  A.push(unownedAlert(tm));
  // Logistics: follow-up day, shipments arriving late, expiring temporary imports
  const [{ data: follow }, { data: ships }, { data: temp }] = await logistics;
  // Only the newest note of an order says when to follow up next.
  const latest = new Map<string, any>();
  for (const x of (follow ?? []) as any[]) if (!latest.has(x.po_id)) latest.set(x.po_id, x);
  const undelivered = new Set(((pol ?? []) as any[]).filter((x) => Number(x.received_qty) < Number(x.qty)).map((x) => x.po_id)); // nobody calls about an order that has arrived
  const ros = new Map<string, string>();
  for (const x of (pol ?? []) as any[]) if (x.ros_date && Number(x.received_qty) < Number(x.qty) && (!ros.has(x.po_id) || x.ros_date < ros.get(x.po_id)!)) ros.set(x.po_id, x.ros_date);
  const late = ((ships ?? []) as any[]).filter((x) => x.consignments?.eta && ros.has(x.po_id) && x.consignments.eta.slice(0, 10) > ros.get(x.po_id)!);
  A.push(
    { key: 'takip-gunu', group: tx('Logistics'), level: 'a', title: tx('Order due for follow-up'), owner: tx('Expediting'), why: tx('The date written in the last follow-up note has arrived.'), rows: Array.from(latest.values()).filter((x) => undelivered.has(x.po_id) && x.next_action_date && x.next_action_date <= today).map((x) => ({ label: x.po?.number ?? tx('Order'), sub: x.body, href: `/app/orders/${x.po_id}?sekme=takip`, when: x.next_action_date })) },
    { key: 'eta-ros', group: tx('Logistics'), level: 'r', title: tx('Estimated arrival is after the required date'), owner: tx('Logistics · expediting'), why: tx('The shipment looks unlikely to arrive in time.'), rows: late.map((x) => ({ label: x.scn, sub: tx('arrival {eta} · required {ros}', { eta: x.consignments.eta.slice(0, 10), ros: ros.get(x.po_id) }), href: `/app/shipments/${x.id}`, when: ros.get(x.po_id) })) },
    { key: 'gecici-ithalat', group: tx('Logistics'), level: 'r', title: tx('Customs record expiring within 30 days'), owner: tx('Customs'), why: tx('Exit or extension is needed before it expires.'), rows: ((temp ?? []) as any[]).map((c) => ({ label: c.declaration_no ?? c.consignments?.number ?? tx('Declaration'), href: c.consignments?.voyage_id ? `/app/shipments/voyages/${c.consignments.voyage_id}` : '/app/shipments', when: c.expiration_date })) },
  );
  // Procurement float vs ROS (0075) and bonds expiring (0074). Owner = named buyer / expeditor / bond owner when set.
  const [floats, { data: bonds }] = await packages;
  const ids = Array.from(new Set([...floats.flatMap((f) => [f.buyer, f.expeditor]), ...((bonds ?? []) as any[]).map((b) => b.owner)].filter(Boolean))) as string[];
  const { data: ppl } = ids.length ? await s.from('profiles').select('id, first_name, last_name, email').in('id', ids) : { data: [] as any[] };
  const nm = (id?: string | null) => { const p = (ppl ?? []).find((x: any) => x.id === id); return p ? ([p.first_name, p.last_name].filter(Boolean).join(' ') || p.email) : null; };
  const pkgRow = (f: any) => ({ label: f.package_code, sub: `${f.title} · ${tx('float {f} d · ROS {ros} · expected {e}', { f: f.float, ros: fmtDay(f.ros), e: fmtDay(f.expected) })} · ${[nm(f.buyer), nm(f.expeditor)].filter(Boolean).join(' / ') || tx('no owner')}`, href: f.po_id ? `/app/orders/${f.po_id}?sekme=takip` : `/app/expediting/calendar?p=${f.id}`, when: f.ros });
  A.push(
    { key: 'float-negatif', group: tx('Purchasing'), level: 'r', title: tx('Negative procurement float'), owner: tx('Buyer · expeditor'), why: tx('ROS minus lead time and buffers is already behind: order now or agree a new ROS.'), rows: floats.filter((f) => f.float !== null && f.float < 0 && f.basis !== 'forecast').map(pkgRow) },
    { key: 'teslim-ros-sonra', group: tx('Purchasing'), level: 'r', title: tx('Expected delivery later than ROS'), owner: tx('Expeditor · buyer'), why: tx('The vendor forecast or PO delivery date is after the required-on-site date.'), rows: floats.filter((f) => f.lateVsRos && f.basis === 'forecast').map(pkgRow) },
    { key: 'teminat-bitis', group: tx('Finance'), level: 'a', title: tx('Bond or guarantee expiring within 30 days'), owner: tx('Bond owner · finance'), why: tx('Extend, release or call it before it expires.'), rows: ((bonds ?? []) as any[]).map((b) => ({ label: b.bond_no ?? b.bond_type, sub: `${b.vendors?.name ?? ''} · ${Number(b.amount).toLocaleString()} ${b.currency} · ${nm(b.owner) ?? tx('no owner')}`, href: `/app/cost/bonds?id=${b.id}&durum=all`, when: b.expiry_date })) },
  );
  const [supplyRisk, earnedValue, vendorDocs, chronicNcr, contracts, tenders, design, handover, camps, people, property, siteDay, rentLabour, cashDesk, supplyGaps, oversight, financing, fabrication, land, ventures, moneyOpen, material, crews, management] = await more;
  // Single-source strategic/bottleneck packages and supply risks past review (0080).
  A.push(...supplyRisk);
  // Earned value: cost codes with CPI below the project threshold (0085).
  A.push(...earnedValue);
  // Unacknowledged orders and late PO milestones (0095).
  if (want('teyitsiz-siparis', 'kilometre-gecik', 'sozlesme-imzasiz', 'tedarikci-alacak', 'kabul-bekleyen')) A.push(...(await controlAlerts(s, today, (pol ?? []) as any[])));
  // Vendor documents expiring and expired NDAs on open RFQs (0093).
  A.push(...vendorDocs);
  // Chronic NCR causes: the same cause three times in 90 days (0098).
  A.push(...chronicNcr);
  // Claim dates, verbal instructions and papers (0140).
  A.push(...contracts);
  // Bid days, offers that run out, won jobs not handed over (0141).
  A.push(...tenders);
  // Old prints on site, works without drawings, late interfaces (0142).
  A.push(...design);
  // Certificates and commissioning steps past their day, warranty repairs, weld tests, welder certificates (0143).
  A.push(...handover);
  A.push(...camps);
  A.push(...people);
  A.push(...property);
  A.push(...siteDay);
  A.push(...rentLabour);
  A.push(...cashDesk);
  // Free days of containers, orders to close, the same material at another site (0150).
  A.push(...supplyGaps);
  A.push(...oversight);
  // Instalments, letters of credit, bank limits (0162).
  A.push(...financing);
  // Cranes and missing pieces, revisions nobody has judged, scaffolds (0163).
  A.push(...fabrication);
  // Closed land ahead of a crew, neighbours, papers before the occupancy permit, machines abroad (0164).
  A.push(...land);
  // Late partner payments, decisions of the partners, damages and claims on insurers (0165).
  A.push(...ventures);
  // Bank against books, late clients, subcontracts to close (0166).
  A.push(...moneyOpen);
  // Returned goods, common purchases, material given away, concrete and fuel (0167).
  A.push(...material);
  // Plan of tomorrow, papers, journeys home, severance, man-days, confirmed documents (0168).
  A.push(...crews);
  // Ends that moved, meters, subscriptions, corrections, the lowest price (0169).
  A.push(...management);
  return A;
}
