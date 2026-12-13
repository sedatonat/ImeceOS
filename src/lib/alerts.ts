import { minStockPlan } from '@/lib/minstock';
import type { SupabaseClient } from '@supabase/supabase-js';

/** Hafif uyarı merkezi: her süreç için yalnızca sayı ve tıklanınca açılan liste. Ana ekranı yavaşlatmamak için tek seferde, sade sorgularla. */
export type ARow = { label: string; sub?: string; href: string; when?: string | null };
export type Alert = { key: string; group: string; title: string; owner: string; why: string; rows: ARow[]; level: 'r' | 'a' | 'b' };

export async function alertCenter(s: SupabaseClient): Promise<Alert[]> {
  const today = new Date().toISOString().slice(0, 10);
  const in30 = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  const [{ data: match }, { data: pol }, { data: transfers }, { data: mrr }, { data: exp }, { data: mins }, { data: mrl }, { data: mrW }, { data: poW }, { data: hkW }, { data: invE }, { data: uosd }, { data: rfqOld }, { data: vdr }, { data: ncr }] = await Promise.all([
    s.from('v_match').select('po_id, po_number, vendor_name, description, received_qty, invoiced_qty, material_type'),
    s.from('v_po_lines').select('po_id, po_number, vendor_name, description, qty, received_qty, ros_date, po_status, deleted').eq('po_status', 'approved').eq('deleted', false),
    s.from('stock_docs').select('id, number, doc_date, status').eq('doc_type', 'transfer').neq('status', 'approved'),
    s.from('stock_docs').select('id, number, doc_date').eq('doc_type', 'receipt').eq('status', 'waiting'),
    s.from('stock_moves').select('expiry_date, qty, inventory_items(id, description, inv_no)').not('expiry_date', 'is', null).lte('expiry_date', in30),
    s.from('min_stock').select('id, stock_code, description, min_qty, reorder_qty, lead_days, daily_usage, policy, cover_days'),
    s.from('v_mr_lines').select('mr_id, mr_number, description, buyer_name, rfq_qty, ordered_qty, qty, mr_status, deleted').eq('mr_status', 'approved').eq('deleted', false),
    s.from('mr').select('id, number, title, created_at').eq('status', 'waiting'),
    s.from('po').select('id, number, title, created_at').eq('status', 'waiting'),
    s.from('hakedis').select('id, period_no, po(number)').eq('status', 'waiting'),
    s.from('invoices').select('id, invoice_no, invoice_date').eq('status', 'exception'),
    s.from('uosd').select('id, number, opening_date').eq('status', 'open'),
    s.from('rfq_r').select('id, number, title, due_date').eq('status', 'open').lt('due_date', today),
    s.from('vdr_items').select('po_id, code, title, due_date, submitted_date').is('submitted_date', null).lt('due_date', today),
    s.from('ncr').select('id, number, title, due_date, status').not('status', 'in', '(closed,void)').lt('due_date', today),
  ]);
  const paidNot = (match ?? []).filter((m: any) => m.material_type !== 'service' && Number(m.invoiced_qty) > Number(m.received_qty) + 1e-6);
  const notRec = new Map<string, ARow>();
  (pol ?? []).filter((l: any) => Number(l.received_qty) < Number(l.qty) && l.ros_date && l.ros_date < today).forEach((l: any) => notRec.set(l.po_id, { label: l.po_number, sub: `${l.vendor_name ?? ''} · ROS ${l.ros_date}`, href: `/app/orders/${l.po_id}?sekme=takip`, when: l.ros_date }));
  // Same rule as the minimum stock screen (v_min_stock + minStockPlan): on hand + on the way + already requested.
  const { data: vmin } = (mins ?? []).length ? await s.from('v_min_stock').select('id, on_hand, on_order, open_req').in('id', (mins ?? []).map((m: any) => m.id)) : { data: [] as any[] };
  const vBy = new Map((vmin ?? []).map((v: any) => [v.id, v]));
  const below = (mins ?? []).map((m: any) => ({ m, p: minStockPlan(m, vBy.get(m.id) ?? {}) })).filter((x: any) => x.p.state !== 'ok');
  const open = (mrl ?? []).filter((l: any) => Number(l.ordered_qty) < Number(l.qty));
  const A: Alert[] = [
    { key: 'odenen-gelmeyen', group: 'Ambar', level: 'r', title: 'Ödendi / faturalandı ama gelmedi', owner: 'Talep sahibi · ambar şefi', why: 'Fatura miktarı ambar girişini aşıyor. Hizmet kabulü ya da malzeme girişi eksik.', rows: paidNot.map((m: any) => ({ label: m.po_number, sub: `${m.vendor_name ?? ''} · ${m.description} · fatura ${Number(m.invoiced_qty)} / giriş ${Number(m.received_qty)}`, href: `/app/orders/${m.po_id}` })) },
    { key: 'teslim-alinmamis', group: 'Ambar', level: 'r', title: 'ROS geçti, teslim alınmadı', owner: 'Takip (expediting)', why: 'İhtiyaç tarihi geçmiş ama ambara girmemiş sipariş.', rows: Array.from(notRec.values()) },
    { key: 'transfer', group: 'Ambar', level: 'a', title: 'Teslim alınmamış transfer', owner: 'Alıcı ambar', why: 'Projeler/depolar arası transfer gönderildi, karşı tarafta alınmadı.', rows: (transfers ?? []).map((t: any) => ({ label: t.number, sub: t.status, href: `/app/warehouse/${t.id}`, when: t.doc_date })) },
    { key: 'mrr', group: 'Ambar', level: 'a', title: 'Onay bekleyen malzeme kabul raporu (MRR)', owner: 'Sorumlu birim · satın alma · kalite', why: 'Giriş yapılmış ama onay zinciri tamamlanmamış.', rows: (mrr ?? []).map((t: any) => ({ label: t.number, href: `/app/warehouse/${t.id}`, when: t.doc_date })) },
    { key: 'skt', group: 'Ambar', level: 'a', title: 'Son kullanma tarihi 30 gün içinde', owner: 'Kimyasal ambar sorumlusu', why: 'SKT geçen malzeme birikmesin.', rows: (exp ?? []).map((e: any) => ({ label: e.inventory_items?.inv_no ?? 'Kalem', sub: `${e.inventory_items?.description ?? ''} · ${Number(e.qty)}`, href: `/app/warehouse/envanter/${e.inventory_items?.id}`, when: e.expiry_date })) },
    { key: 'minimum', group: 'Ambar', level: 'a', title: 'Minimum stok altında', owner: 'Ambar · satın alma', why: 'Sık kullanılan sarfta yeniden sipariş zamanı.', rows: below.map(({ m, p }: any) => ({ label: m.stock_code ?? m.description, sub: `eldeki ${p.h} · yolda ${p.onOrder} · talepte ${p.openReq} · min ${p.min} · öneri ${p.q}`, href: '/app/warehouse/minimum' })) },
    { key: 'uosd', group: 'Ambar', level: 'a', title: 'Açık UOS&D (fazla/eksik/hasar)', owner: 'Ambar · satın alma', why: 'Kapanmamış teslimat uygunsuzluğu.', rows: (uosd ?? []).map((u: any) => ({ label: u.number, href: '/app/warehouse/uosd', when: u.opening_date })) },
    { key: 'alicisiz', group: 'Satın alma', level: 'b', title: 'Alıcısı atanmamış MR kalemi', owner: 'Satınalma şefi', why: 'Onaylı ama alıcıya dağıtılmamış.', rows: open.filter((l: any) => !l.buyer_name).map((l: any) => ({ label: l.mr_number, sub: l.description, href: `/app/requisitions/${l.mr_id}` })) },
    { key: 'rfqsuz', group: 'Satın alma', level: 'b', title: 'RFQ\'ya çıkmamış, siparişsiz kalem', owner: 'Alıcı', why: 'Onaylı talep satırı henüz teklife çıkmadı.', rows: open.filter((l: any) => !Number(l.rfq_qty)).map((l: any) => ({ label: l.mr_number, sub: l.description, href: `/app/requisitions/${l.mr_id}` })) },
    { key: 'rfq-suresi', group: 'Satın alma', level: 'a', title: 'Teklif süresi dolmuş açık RFQ', owner: 'Alıcı', why: 'Değerlendirme veya uzatma bekliyor.', rows: (rfqOld ?? []).map((r: any) => ({ label: r.number, sub: r.title, href: `/app/rfq/${r.id}`, when: r.due_date })) },
    { key: 'vdr', group: 'Satın alma', level: 'a', title: 'Gecikmiş tedarikçi dokümanı (VDR)', owner: 'Takip · VDR takipçisi', why: 'Termini geçti, gönderilmedi.', rows: (vdr ?? []).map((v: any) => ({ label: v.code, sub: v.title, href: `/app/orders/${v.po_id}?sekme=takip`, when: v.due_date })) },
    { key: 'onay-mr', group: 'Onay', level: 'a', title: 'Onay bekleyen MR', owner: 'Onaycılar', why: 'Onay zincirinde bekleyen talepler.', rows: (mrW ?? []).map((m: any) => ({ label: m.number, sub: m.title, href: `/app/requisitions/${m.id}`, when: m.created_at?.slice(0, 10) })) },
    { key: 'onay-po', group: 'Onay', level: 'a', title: 'Onay bekleyen PO', owner: 'Onaycılar', why: 'Onay zincirinde bekleyen siparişler.', rows: (poW ?? []).map((m: any) => ({ label: m.number, sub: m.title, href: `/app/orders/${m.id}`, when: m.created_at?.slice(0, 10) })) },
    { key: 'onay-hakedis', group: 'Onay', level: 'a', title: 'Onay bekleyen hakediş', owner: 'Hakediş şefi · proje müdürü', why: 'Taşeron ödemesi bekliyor.', rows: (hkW ?? []).map((h: any) => ({ label: `${h.po?.number} · #${h.period_no}`, href: `/app/cost/progress-payments/${h.id}` })) },
    { key: 'fatura-istisna', group: 'Finans', level: 'r', title: 'İstisnadaki fatura (3\'lü eşleşme)', owner: 'Muhasebe · alıcı', why: 'Miktar veya fiyat sipariş/girişle uyuşmuyor.', rows: (invE ?? []).map((i: any) => ({ label: i.invoice_no, href: `/app/cost/invoices/${i.id}`, when: i.invoice_date })) },
    { key: 'ncr', group: 'Kalite', level: 'r', title: 'Termini geçmiş NCR', owner: 'QA/QC', why: 'Düzeltici faaliyet gecikiyor.', rows: (ncr ?? []).map((n: any) => ({ label: n.number, sub: n.title, href: '/app/site/ncr', when: n.due_date })) },
  ];
  // İş takip arşivinden: termin/durgunluk, resmi talimat süresi, dün kaydı girilmeyen rutinler
  const y = new Date(Date.now() - 864e5); if (y.getDay() === 0) y.setTime(y.getTime() - 864e5); const yIso = y.toISOString().slice(0, 10);
  const [{ data: co }, { data: tal }] = await Promise.all([
    s.from('tm_items').select('key, title, type_code, due_date, updated_at, source').is('resolved_at', null).limit(5000),
    s.from('authority_notices').select('id, number, title, due_date').not('status', 'in', '(closed,void)').lt('due_date', today),
  ]);
  const [{ data: kira }, { data: gateT }, { data: gateR }] = await Promise.all([
    s.from('rentals').select('id, number, item, planned_end').not('status', 'in', '(returned,cancelled)').lt('planned_end', today),
    s.from('truck_orders').select('id, number, plate, gate_arrived_at, free_minutes').not('gate_arrived_at', 'is', null).is('gate_entered_at', null),
    s.from('stock_docs').select('id, number, truck_no, gate_arrived_at, free_minutes').eq('doc_type', 'receipt').not('gate_arrived_at', 'is', null).is('gate_entered_at', null),
  ]);
  const overFree = (x: any) => (Date.now() - Date.parse(x.gate_arrived_at)) / 60000 > (x.free_minutes ?? 120);
  // Görev yönetimi (tm_items, T-08): eski koordinasyon kartı / rutin / toplantı aksiyonu uyarıları buradan beslenir
  const tm = (co ?? []) as any[];
  const ti = (c: any) => ({ label: c.key, sub: c.title, href: `/app/tasks/i/${c.key}`, when: c.due_date });
  A.push(
    { key: 'koord-gecik', group: 'İş takibi', level: 'r', title: 'Termini geçmiş görev', owner: 'Atanan kişi', why: 'Termin geçti; ya kapanmalı ya gerekçeli yeni termin almalı.', rows: tm.filter((c) => c.type_code !== 'ACT' && c.source !== 'recurrence' && c.due_date && c.due_date < today).map(ti) },
    { key: 'koord-durgun', group: 'İş takibi', level: 'a', title: '7+ gündür güncellenmeyen görev', owner: 'Atanan kişi', why: '"Durum güncellemesi lütfen" yazmadan önce sistem hatırlatır.', rows: tm.filter((c) => c.source !== 'recurrence' && Date.now() - Date.parse(c.updated_at) >= 7 * 864e5).map((c) => ({ ...ti(c), when: c.updated_at?.slice(0, 10) })) },
    { key: 'rutin-dun', group: 'İş takibi', level: 'b', title: 'Dünden açık kalan tekrar eden görev', owner: 'Atanan kişi', why: 'Yapıldı ya da gerekçeli "yapılmadı" kaydı yok.', rows: tm.filter((c) => c.source === 'recurrence' && c.due_date && c.due_date <= yIso).map(ti) },
    { key: 'talimat', group: 'Kalite', level: 'r', title: 'Kapanış süresi geçmiş resmi talimat', owner: 'QA/QC · ilgili disiplin', why: 'İşveren / denetim talimatının süresi doldu.', rows: (tal ?? []).map((n: any) => ({ label: n.number, sub: n.title, href: `/app/site/talimat?id=${n.id}`, when: n.due_date })) },
    { key: 'kira', group: 'Maliyet', level: 'r', title: 'Planlanan iade tarihi geçmiş kiralama', owner: 'Kullanan ekip · satınalma', why: 'İade edilmeyen ekipmanın kirası işlemeye devam ediyor.', rows: (kira ?? []).map((r: any) => ({ label: r.number, sub: r.item, href: `/app/site/kira?id=${r.id}`, when: r.planned_end })) },
    { key: 'kapi-bekleme', group: 'Ambar', level: 'a', title: 'Kapıda ücretsiz süreyi aşan araç', owner: 'Ambar · kapı', why: 'Bekleme faturası riski; aracı içeri alın ya da sebebini yazın.', rows: [...(gateT ?? []).filter(overFree).map((x: any) => ({ label: x.number, sub: x.plate ?? '', href: `/app/site/arac?id=${x.id}`, when: x.gate_arrived_at?.slice(0, 16) })), ...(gateR ?? []).filter(overFree).map((x: any) => ({ label: x.number, sub: x.truck_no ?? '', href: `/app/warehouse/${x.id}`, when: x.gate_arrived_at?.slice(0, 16) }))] },
    { key: 'aksiyon', group: 'İş takibi', level: 'a', title: 'Termini geçmiş toplantı aksiyonu', owner: 'Aksiyon sahibi', why: 'Tutanak maddesi kapanmadı.', rows: tm.filter((c) => c.type_code === 'ACT' && c.due_date && c.due_date < today).map(ti) },
  );
  // Lojistik: takip günü, geç gelecek sevkiyat, süresi dolan geçici ithalat, ücretsiz süreyi aşan konteyner
  const [{ data: follow }, { data: ships }, { data: temp }, { data: boxes }] = await Promise.all([
    s.from('expediting_log').select('po_id, body, next_action_date, created_at, po(number)').order('created_at', { ascending: false }).limit(2000),
    s.from('shipments').select('id, scn, status, po_id, consignments(eta)').neq('status', 'at_site').limit(2000),
    s.from('customs').select('id, declaration_no, expiration_date, consignments(number, voyage_id)').not('expiration_date', 'is', null).is('at_out', null).lte('expiration_date', in30),
    s.from('containers').select('id, container_no, voyage_id, ata_port, allowance_days, at_site, export_date').not('ata_port', 'is', null).not('allowance_days', 'is', null).is('export_date', null),
  ]);
  // Only the newest note of an order says when to follow up next.
  const latest = new Map<string, any>();
  for (const x of (follow ?? []) as any[]) if (!latest.has(x.po_id)) latest.set(x.po_id, x);
  const ros = new Map<string, string>();
  for (const x of (pol ?? []) as any[]) if (x.ros_date && Number(x.received_qty) < Number(x.qty) && (!ros.has(x.po_id) || x.ros_date < ros.get(x.po_id)!)) ros.set(x.po_id, x.ros_date);
  const late = ((ships ?? []) as any[]).filter((x) => x.consignments?.eta && ros.has(x.po_id) && x.consignments.eta.slice(0, 10) > ros.get(x.po_id)!);
  const over = ((boxes ?? []) as any[]).filter((c) => !c.at_site && Date.now() > Date.parse(c.ata_port) + c.allowance_days * 864e5);
  A.push(
    { key: 'takip-gunu', group: 'Lojistik', level: 'a', title: 'Takip günü gelen sipariş', owner: 'Takip (expediting)', why: 'Son takip notunda yazılan tarih geldi.', rows: Array.from(latest.values()).filter((x) => x.next_action_date && x.next_action_date <= today).map((x) => ({ label: x.po?.number ?? 'Sipariş', sub: x.body, href: `/app/orders/${x.po_id}?sekme=takip`, when: x.next_action_date })) },
    { key: 'eta-ros', group: 'Lojistik', level: 'r', title: 'Tahmini varış ihtiyaç tarihinden sonra', owner: 'Lojistik · takip', why: 'Sevkiyat yetişmeyecek görünüyor.', rows: late.map((x) => ({ label: x.scn, sub: `varış ${x.consignments.eta.slice(0, 10)} · ihtiyaç ${ros.get(x.po_id)}`, href: `/app/shipments/${x.id}`, when: ros.get(x.po_id) })) },
    { key: 'gecici-ithalat', group: 'Lojistik', level: 'r', title: 'Süresi 30 gün içinde dolan gümrük kaydı', owner: 'Gümrük', why: 'Süre dolmadan çıkış ya da uzatma gerekir.', rows: ((temp ?? []) as any[]).map((c) => ({ label: c.declaration_no ?? c.consignments?.number ?? 'Beyanname', href: c.consignments?.voyage_id ? `/app/shipments/voyages/${c.consignments.voyage_id}` : '/app/shipments', when: c.expiration_date })) },
    { key: 'demuraj', group: 'Lojistik', level: 'a', title: 'Ücretsiz süreyi aşan konteyner', owner: 'Lojistik', why: 'Demuraj işliyor.', rows: over.map((c) => ({ label: c.container_no, href: c.voyage_id ? `/app/shipments/voyages/${c.voyage_id}` : '/app/shipments', when: c.ata_port?.slice(0, 10) })) },
  );
  return A;
}
