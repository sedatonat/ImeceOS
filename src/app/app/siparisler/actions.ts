'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { audit } from '@/lib/audit';
import { fail } from '@/lib/fail';
import { unitFromCode } from '@/lib/units';
import { readNumber } from '@/lib/form-number';
import { requirePrice } from '@/lib/price';

const str = (f: FormData, k: string) => (f.get(k)?.toString().trim() || null);
const num = (v: string | null) => readNumber(v);

export async function createPo(f: FormData) {
  const { supabase, user } = await requireActive();
  const mr_id = str(f, 'mr_id');
  const { data: po, error } = await supabase.from('po').insert({
    project_id: str(f, 'project_id'),
    vendor_id: str(f, 'vendor_id'),
    title: str(f, 'title'),
    remarks: str(f, 'remarks'),
    currency: str(f, 'currency') ?? 'TRY',
    incoterms: str(f, 'incoterms'),
    is_blanket: f.get('is_blanket') === 'on',
    po_type: str(f, 'po_type') ?? 'PO',
    division: str(f, 'division') ?? '200',
    commodity: str(f, 'commodity') ?? 'GEN',
    budget_item: str(f, 'budget_item'),
    originator: str(f, 'originator') ?? user.id,
    bidding_type: str(f, 'bidding_type'),
    sole_reason: str(f, 'sole_reason'),
    delivery_place: str(f, 'delivery_place'),
    delivery_date: str(f, 'delivery_date'),
    retention_pct: num(str(f, 'retention_pct')) ?? 0,
    advance_pct: num(str(f, 'advance_pct')) ?? 0,
  }).select('id, number').single();
  if (['sole_source', 'client_nominated', 'own_initiative'].includes(str(f, 'bidding_type') ?? '') && !str(f, 'sole_reason')) fail('Tek kaynak / işveren atamalı / saha girişimi alımda gerekçe zorunlu.');
  if (error) fail(error.message);

  if (mr_id) {
    await requirePrice(supabase);
    // Seçilen talep satırları; kalan miktarı aşamaz (Tur 32)
    const { data: bal } = await supabase.from('mr_line_balance').select('*').eq('mr_id', mr_id);
    const { data: lines } = await supabase.from('mr_lines_r').select('*').eq('mr_id', mr_id).eq('deleted', false);
    const rows: any[] = [];
    let n = 1;
    for (const l of lines ?? []) {
      if (f.get(`sel_${l.id}`) !== 'on') continue;
      const b = (bal ?? []).find((x: any) => x.mr_line_id === l.id);
      const qty = Math.min(num(str(f, `qty_${l.id}`)) ?? Number(b?.remaining ?? l.qty), Number(b?.remaining ?? l.qty));
      if (qty <= 0) continue;
      rows.push({
        po_id: po.id, mr_line_id: l.id, item_no: n++, description: l.description, qty, unit: l.unit,
        unit_price: num(str(f, `price_${l.id}`)) ?? Number(l.est_unit_price ?? 0),
        vat_pct: num(str(f, 'vat_pct')) ?? 20, cost_code: l.cost_code, wps_code: l.wps_code, ros_date: l.ros_date,
        stock_code: l.stock_code, work_code: l.work_code, material_type: l.material_type, buyer: l.buyer, tag_no: l.tag_no, drawing_no: l.drawing_no,
        manufacturer: l.manufacturer, supplier_part_no: l.supplier_part_no, system_code: l.system_code, size_info: l.size_info, material_info: l.material_info,
      });
    }
    if (rows.length) await supabase.from('po_lines').insert(rows);
  }
  await audit(supabase, user, 'create_po', po.number, { mr_id });
  redirect(`/app/siparisler/${po.id}`);
}

export async function addPoLine(f: FormData) {
  const { supabase } = await requireActive();
  const po_id = str(f, 'po_id')!;
  const { data: po } = await supabase.from('po').select('status, blanket_id').eq('id', po_id).single();
  if (po?.status !== 'draft') fail('Yalnız taslak siparişe kalem eklenir.');
  if (po.blanket_id) fail('Çekiş siparişine yalnız çerçeve sipariş kalemlerinden eklenir (Ödül sekmesi).');
  const { data: last } = await supabase.from('po_lines_r').select('item_no').eq('po_id', po_id).order('item_no', { ascending: false }).limit(1).maybeSingle();
  const U = await unitFromCode(supabase, str(f, 'stock_code'), str(f, 'unit') ?? 'EA', num(str(f, 'qty')));
  await supabase.from('po_lines').insert({
    po_id, item_no: Math.floor(Number(last?.item_no ?? 0)) + 1, stock_code: str(f, 'stock_code'), work_code: str(f, 'work_code'),
    description: str(f, 'description'), qty: U.qty, unit: U.unit,
    unit_price: num(str(f, 'unit_price')) ?? 0, vat_pct: num(str(f, 'vat_pct')) ?? 20,
    cost_code: str(f, 'cost_code'), wps_code: str(f, 'wps_code'),
  });
  revalidatePath(`/app/siparisler/${po_id}`);
}

export async function removePoLine(f: FormData) {
  const { supabase } = await requireActive();
  const { data: rec } = await supabase.from('inventory_summary').select('received').eq('po_line_id', str(f, 'id')).maybeSingle();
  if (Number(rec?.received ?? 0) > 0) fail('Ambara girişi yapılmış kalem silinemez.');
  await supabase.from('po_lines').update({ deleted: true }).eq('id', str(f, 'id'));
  revalidatePath(`/app/siparisler/${str(f, 'po_id')}`);
}

export async function addPayment(f: FormData) {
  const { supabase } = await requireActive();
  const po_id = str(f, 'po_id')!;
  await supabase.from('po_payment_plan').insert({
    po_id, description: str(f, 'description'), pay_type: str(f, 'pay_type'),
    amount: num(str(f, 'amount')), due_date: str(f, 'due_date'),
  });
  revalidatePath(`/app/siparisler/${po_id}`);
}

export async function removePayment(f: FormData) {
  const { supabase } = await requireActive();
  await supabase.from('po_payment_plan').delete().eq('id', str(f, 'id'));
  revalidatePath(`/app/siparisler/${str(f, 'po_id')}`);
}

export async function setPoStatus(f: FormData) {
  const { supabase, user, profile } = await requireActive();
  const id = str(f, 'id')!;
  const status = str(f, 'status')!;
  const { data: po } = await supabase.from('po').select('created_by, status, rev').eq('id', id).single();
  if (status === 'waiting') {
    await requirePrice(supabase);
    const [{ data: lines }, { data: plan }] = await Promise.all([
      supabase.from('po_lines_r').select('qty, unit_price, vat_pct').eq('po_id', id).eq('deleted', false),
      supabase.from('po_payment_plan').select('amount').eq('po_id', id),
    ]);
    if (!lines?.length) fail('Onaya çıkmak için en az bir satır gerekir.');
    const total = lines.reduce((s, l) => s + Number(l.qty) * Number(l.unit_price) * (1 + Number(l.vat_pct) / 100), 0);
    const planned = (plan ?? []).reduce((s, p) => s + Number(p.amount), 0);
    if (Math.abs(total - planned) > 0.01) fail(`Ödeme planı toplamı (${planned.toFixed(2)}) sipariş toplamına (${total.toFixed(2)}) eşit değil.`);
  }
  if (status === 'approved' && po?.created_by === user.id && profile.role !== 'admin') fail('Kendi açtığınız siparişi onaylayamazsınız.');
  // Açık teslim (onay bekleyen giriş, gelmemiş miktar) ya da açık fatura varken sipariş kapanmaz; kural veritabanında da var (0053).
  if (status === 'closed' && po?.status !== 'closed') {
    const { data: open } = await supabase.rpc('po_close_blockers', { p_po: id });
    if ((open as string[] | null)?.length) fail(`Sipariş kapatılamaz: ${(open as string[]).join('; ')}.`);
  }
  const patch: any = { status };
  if (status === 'draft' && po?.status === 'approved') patch.rev = (po.rev ?? 0) + 1; // revizyon
  const { error } = await supabase.from('po').update(patch).eq('id', id);
  if (error) fail(error.message);
  await audit(supabase, user, `po_${status}`, id);
  revalidatePath(`/app/siparisler/${id}`);
}


/** PO onaya çıkar: ≥1 kalem, ödeme planı = KDV dahil toplam; zincir onay matrisinden (tutar eşiğiyle). */
export async function issuePo(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!;
  const { data: po } = await supabase.from('po').select('number, currency, originator, created_by, bidding_type, sole_reason, vendor_id, is_blanket, rfq_id, rev').eq('id', id).single();
  await requirePrice(supabase);
  if (!po?.vendor_id) fail('Tedarikçi seçilmeden onaya çıkılamaz.');
  // Çerçeve anlaşma politikası (saha kuralı): RFQ'suz çerçeve anlaşma olmaz; revizyonda fiyat değişmez, yalnız süre ve kalem ekleme/çıkarma
  if (po.is_blanket && !po.rfq_id) fail('Çerçeve anlaşma RFQ\'ya bağlı olmalı (fiyat kontrolü). Önce RFQ ile fiyat alın veya RFQ\'dan çerçeve anlaşma oluşturun.');
  if (po.is_blanket && Number(po.rev) > 0) {
    const { data: hist } = await supabase.from('line_history').select('op, before, after').eq('doc_type', 'po').eq('doc_id', id).eq('op', 'edit').gte('rev', 1);
    const changed = (hist ?? []).some((h: any) => h.before && h.after && Number(h.before.unit_price) !== Number(h.after.unit_price) && !h.before.deleted);
    if (changed) fail('Çerçeve anlaşma revizyonunda birim fiyat değiştirilemez. Fiyat değişecekse yeni RFQ ve yeni çerçeve anlaşma açın.');
  }
  const [{ data: lines }, { data: plan }] = await Promise.all([
    supabase.from('po_lines_r').select('qty, unit_price, vat_pct').eq('po_id', id).eq('deleted', false),
    supabase.from('po_payment_plan').select('amount').eq('po_id', id),
  ]);
  if (!lines?.length) fail('Onaya çıkmak için en az bir kalem gerekir.');
  if (lines.some((l) => Number(l.unit_price) <= 0)) fail('Birim fiyatı sıfır olan kalem var. Fiyatı sıfırlanmış "gölge" sipariş açılamaz; fiyat değişiyorsa çerçeve anlaşma ve çekiş siparişi kullanın.');
  if (['sole_source', 'client_nominated', 'own_initiative'].includes(po.bidding_type ?? '') && !po.sole_reason) fail('Tek kaynak / işveren atamalı / saha girişimi alımda gerekçe zorunlu; gerekçe onay özetinde proje müdürüne gösterilir.');
  const total = lines.reduce((s2, l) => s2 + Number(l.qty) * Number(l.unit_price) * (1 + Number(l.vat_pct) / 100), 0);
  const planned = (plan ?? []).reduce((s2, p) => s2 + Number(p.amount), 0);
  if (Math.abs(total - planned) > 0.01) fail(`Ödeme planı toplamı (${planned.toFixed(2)}) sipariş toplamına (${total.toFixed(2)}) eşit değil.`);
  const { buildChain, toTry } = await import('@/lib/approval');
  const chain = await buildChain(supabase, 'po', await toTry(supabase, total, po.currency));
  await supabase.from('po_approvals').delete().eq('po_id', id);
  const now = new Date().toISOString();
  await supabase.from('po_approvals').insert(chain.map((role_name, step) => ({ po_id: id, step, role_name, approver: step === 0 ? user.id : null, decision: step === 0 ? 'approved' : 'waiting', decided_at: step === 0 ? now : null })));
  await supabase.from('po').update({ status: chain.length > 1 ? 'waiting' : 'approved' }).eq('id', id);
  await audit(supabase, user, 'issue_po', po.number, { chain });
  revalidatePath(`/app/siparisler/${id}`);
}

export async function decidePo(f: FormData) {
  const { supabase, user, profile } = await requireActive();
  const id = str(f, 'po_id')!;
  const decision = str(f, 'decision')!;
  if (decision !== 'approved' && !str(f, 'remarks')) fail('Ret veya askıda gerekçe zorunlu.');
  const { data: steps } = await supabase.from('po_approvals').select('*').eq('po_id', id).order('step');
  const next = (steps ?? []).find((s2) => s2.decision === 'waiting' || s2.decision === 'suspended');
  if (!next) fail('Bekleyen onay adımı yok.');
  const { canAct, roleLabel } = await import('@/lib/approval');
  const { data: po } = await supabase.from('po').select('created_by, originator, number').eq('id', id).single();
  if ((po?.created_by === user.id || po?.originator === user.id) && next.step > 0 && profile.role !== 'admin') fail('Kendi açtığınız siparişi onaylayamazsınız (görev ayrılığı).');
  const can = await canAct(supabase, user.id, profile.role === 'admin', next.role_name);
  if (!can.ok) fail(`Bu adım "${roleLabel(next.role_name)}" rolünün. Rolünüz ya da vekâletiniz yok.`);
  await supabase.from('po_approvals').update({ decision, approver: user.id, decided_at: new Date().toISOString(), remarks: [str(f, 'remarks'), can.via === 'delegation' ? '(vekâleten)' : null].filter(Boolean).join(' ') }).eq('id', next.id);
  const last = next.step === Math.max(...(steps ?? []).map((s2) => s2.step));
  await supabase.from('po').update({ status: decision === 'approved' ? (last ? 'approved' : 'waiting') : decision === 'declined' ? 'declined' : 'waiting' }).eq('id', id);
  await audit(supabase, user, `po_${decision}`, po?.number ?? id, { step: next.role_name, via: can.via });
  revalidatePath(`/app/siparisler/${id}`);
}

export async function revokePo(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'po_id')!;
  const { data: steps } = await supabase.from('po_approvals').select('*').eq('po_id', id).order('step');
  const done = (steps ?? []).filter((s2) => s2.decision !== 'waiting');
  const mine = done[done.length - 1];
  if (!mine || mine.approver !== user.id || mine.step === 0) fail('Geri alınacak onayınız yok ya da sonraki onaycı işlem yaptı.');
  await supabase.from('po_approvals').update({ decision: 'waiting', approver: null, decided_at: null }).eq('id', mine.id);
  await supabase.from('po').update({ status: 'waiting' }).eq('id', id);
  revalidatePath(`/app/siparisler/${id}`);
}

export async function updatePoHeader(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!;
  const { data: po } = await supabase.from('po').select('status, number').eq('id', id).single();
  if (po?.status !== 'draft') fail('Onaylı / onaydaki sipariş değiştirilemez; revizyon açın.');
  if (['sole_source', 'client_nominated', 'own_initiative'].includes(str(f, 'bidding_type') ?? '') && !str(f, 'sole_reason')) fail('Tek kaynak / işveren atamalı / saha girişimi alımda gerekçe zorunlu.');
  const { error } = await supabase.from('po').update({ title: str(f, 'title'), remarks: str(f, 'remarks'), vendor_id: str(f, 'vendor_id'), currency: str(f, 'currency'), incoterms: str(f, 'incoterms'), budget_item: str(f, 'budget_item'), bidding_type: str(f, 'bidding_type'), sole_reason: str(f, 'sole_reason'), delivery_place: str(f, 'delivery_place'), delivery_date: str(f, 'delivery_date'), retention_pct: num(str(f, 'retention_pct')) ?? 0, advance_pct: num(str(f, 'advance_pct')) ?? 0, print_template: str(f, 'print_template') }).eq('id', id);
  if (error) fail(error.message);
  await audit(supabase, user, 'update_po', po.number);
  revalidatePath(`/app/siparisler/${id}`);
}

/** Ödül: seçilen MR kalemlerinden (ya da çerçeve sipariş kalemlerinden) kalem başına bilgilerle PO kalemi oluşturur. */
export async function addAwardLines(f: FormData) {
  const { supabase, user } = await requireActive();
  const po_id = str(f, 'po_id')!;
  const { data: po } = await supabase.from('po').select('status, blanket_id, number').eq('id', po_id).single();
  if (po?.status !== 'draft') fail('Yalnız taslak siparişe kalem eklenir.');
  await requirePrice(supabase);
  const ids = f.getAll('line').map(String);
  if (!ids.length) fail('Kalem seçilmedi.');
  const { data: last } = await supabase.from('po_lines_r').select('item_no').eq('po_id', po_id).order('item_no', { ascending: false }).limit(1).maybeSingle();
  let n = Math.floor(Number(last?.item_no ?? 0));
  const rows: any[] = [];
  for (const lid of ids) {
    const qty = num(str(f, `qty_${lid}`));
    if (!qty || qty <= 0) fail('Miktar girin.');
    if (po.blanket_id) {
      const { data: bl } = await supabase.from('po_lines_r').select('*').eq('id', lid).single();
      const { data: used } = await supabase.from('po_lines_r').select('qty').eq('blanket_line_id', lid).eq('deleted', false);
      const left = Number(bl.qty) - (used ?? []).reduce((a, u) => a + Number(u.qty), 0);
      if (qty > left + 1e-9) fail(`Çerçeve kalem ${bl.item_no}: tüm çekişlerin toplamı çerçeve miktarını aşamaz (kalan ${left}).`);
      rows.push({ po_id, blanket_line_id: lid, mr_line_id: bl.mr_line_id, item_no: num(str(f, `no_${lid}`)) ?? ++n, description: bl.description, qty, unit: bl.unit, unit_price: bl.unit_price, vat_pct: bl.vat_pct, cost_code: bl.cost_code, wps_code: bl.wps_code, ros_date: str(f, `ros_${lid}`) ?? bl.ros_date, stock_code: bl.stock_code, material_type: bl.material_type });
    } else {
      const { data: ml } = await supabase.from('v_mr_lines').select('*').eq('id', lid).single();
      if (ml.mr_status !== 'approved') fail(`MR ${ml.mr_number} onaylı değil.`);
      if (qty > Number(ml.qty) - Number(ml.ordered_qty) + 1e-9) fail(`${ml.mr_number} #${ml.item_no}: kalan miktar ${Number(ml.qty) - Number(ml.ordered_qty)}.`);
      const { data: full } = await supabase.from('mr_lines_r').select('*').eq('id', lid).single();
      rows.push({ po_id, mr_line_id: lid, item_no: num(str(f, `no_${lid}`)) ?? ++n, description: str(f, `desc_${lid}`) ?? full.description, qty, unit: full.unit, unit_price: num(str(f, `price_${lid}`)) ?? 0, vat_pct: num(str(f, `vat_${lid}`)) ?? 20, cost_code: str(f, `cc_${lid}`) ?? full.cost_code, wps_code: full.wps_code, ros_date: str(f, `ros_${lid}`) ?? full.ros_date, buyer: str(f, `buyer_${lid}`) ?? full.buyer, stock_code: full.stock_code, work_code: full.work_code, material_type: str(f, `mt_${lid}`) ?? full.material_type, tag_no: full.tag_no, drawing_no: full.drawing_no, manufacturer: full.manufacturer, supplier_part_no: full.supplier_part_no, system_code: full.system_code, size_info: full.size_info, material_info: full.material_info, notes: str(f, `note_${lid}`) });
    }
  }
  const { error } = await supabase.from('po_lines').insert(rows);
  if (error) fail(error.message);
  await audit(supabase, user, 'po_award_lines', po.number, { count: rows.length });
  redirect(`/app/siparisler/${po_id}`);
}

/** PO paket kalemi düzenle / böl: ağırlık katsayısı maliyet dağıtımında kullanılır. */
export async function savePackItem(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const { error } = await supabase.from('po_pack_items').update({ weight_coef: num(str(f, 'weight_coef')) ?? 1, net_weight: num(str(f, 'net_weight')), gross_weight: num(str(f, 'gross_weight')), notes: str(f, 'notes'), description: str(f, 'description') }).eq('id', id);
  if (error) fail(error.message);
  revalidatePath(`/app/siparisler/${str(f, 'po_id')}`);
}
export async function splitPackItem(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const parts = (str(f, 'parts') ?? '').split(/[;+\s]+/).map((x) => Number(x.replace(',', '.'))).filter((x) => x > 0);
  const { data: it } = await supabase.from('po_pack_items').select('*').eq('id', id).single();
  const sum = parts.reduce((a, b) => a + b, 0);
  if (!parts.length || sum >= Number(it.qty)) fail(`Parçaların toplamı (${sum}) kalem miktarından (${it.qty}) küçük olmalı; kalan, ilk kalemde kalır.`);
  const { id: _, created_at, ...rest } = it;
  await supabase.from('po_pack_items').update({ qty: Number(it.qty) - sum, weight_coef: Number(it.weight_coef) * (Number(it.qty) - sum) / Number(it.qty) }).eq('id', id);
  await supabase.from('po_pack_items').insert(parts.map((q, i) => ({ ...rest, qty: q, item_no: Number(it.item_no) + (i + 1) / 100, weight_coef: Number(it.weight_coef) * q / Number(it.qty) })));
  revalidatePath(`/app/siparisler/${str(f, 'po_id')}`);
}
