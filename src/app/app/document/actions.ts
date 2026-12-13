'use server';
import { orgPath } from '@/lib/storage-path';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { audit } from '@/lib/audit';
import { str, num, bool } from '@/lib/form';
import { fail } from '@/lib/fail';
import { requirePrice } from '@/lib/price';

const base = (t: string) => (t === 'stock_doc' ? '/app/warehouse/' : t === 'mr' ? '/app/requisitions/' : t === 'inv' ? '/app/warehouse/envanter/' : t === 'shp' ? '/app/shipments/' : '/app/orders/');
const back = (f: FormData) => revalidatePath(base(str(f, 'doc_type')!) + str(f, 'doc_id'));

export async function uploadAttachment(f: FormData) {
  const { supabase, user } = await requireActive();
  const file = f.get('file') as File | null;
  if (!file || !file.size) fail('Dosya seçin.');
  const doc_type = str(f, 'doc_type')!, doc_id = str(f, 'doc_id')!;
  const path = await orgPath(supabase, `${doc_type}/${doc_id}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`);
  const up = await supabase.storage.from('attachments').upload(path, file, { contentType: file.type || 'application/octet-stream' });
  if (up.error) fail(up.error.message);
  { const { error: dbErr } = await supabase.from('attachments').insert({ doc_type, doc_id, category: str(f, 'category') ?? 'general', file_name: file.name, storage_path: path, size_bytes: file.size, uploaded_by: user.id }); if (dbErr) fail(dbErr.message); }
  await audit(supabase, user, 'attach', `${doc_type}:${doc_id}`, { file: file.name });
  back(f);
}

export async function removeAttachment(f: FormData) {
  const { supabase } = await requireActive();
  const { data } = await supabase.from('attachments').select('storage_path').eq('id', str(f, 'id')!).single();
  if (data) await supabase.storage.from('attachments').remove([data.storage_path]);
  { const { error: dbErr } = await supabase.from('attachments').delete().eq('id', str(f, 'id')!); if (dbErr) fail(dbErr.message); }
  back(f);
}

export async function addMilestone(f: FormData) {
  const { supabase } = await requireActive();
  { const { error: dbErr } = await supabase.from('milestones').insert({ doc_type: str(f, 'doc_type'), doc_id: str(f, 'doc_id'), title: str(f, 'title'), notes: str(f, 'notes'), planned_date: str(f, 'planned_date') }); if (dbErr) fail(dbErr.message); }
  back(f);
}
export async function completeMilestone(f: FormData) {
  const { supabase } = await requireActive();
  { const { error: dbErr } = await supabase.from('milestones').update({ actual_date: str(f, 'actual_date') ?? new Date().toISOString().slice(0, 10) }).eq('id', str(f, 'id')!); if (dbErr) fail(dbErr.message); }
  back(f);
}
export async function removeMilestone(f: FormData) {
  const { supabase } = await requireActive();
  { const { error: dbErr } = await supabase.from('milestones').delete().eq('id', str(f, 'id')!); if (dbErr) fail(dbErr.message); }
  back(f);
}

const CLS = ['cls_area_expediting', 'cls_expediting', 'cls_inspection', 'cls_sds', 'cls_supplier_quality'];
export async function saveClassifications(f: FormData) {
  const { supabase, user } = await requireActive();
  const t = str(f, 'doc_type')!;
  const patch: Record<string, boolean> = {};
  CLS.forEach((k) => (patch[k] = bool(f, k)));
  const { error } = await supabase.from(t).update(patch).eq('id', str(f, 'doc_id')!);
  if (error) fail(error.message);
  await audit(supabase, user, 'classify', `${t}:${str(f, 'doc_id')}`, patch);
  back(f);
}

/** Numara değiştir: bölüm / tür / emtia değişince sıra numarası yeniden verilir. */
export async function changeNumber(f: FormData) {
  const { supabase, user } = await requireActive();
  const t = str(f, 'doc_type')!, id = str(f, 'doc_id')!;
  if (t === 'mr') {
    const { data: mr } = await supabase.from('mr').select('project_id, number').eq('id', id).single();
    const division = str(f, 'division')!, mr_type = str(f, 'mr_type')!, commodity = str(f, 'commodity')!.toUpperCase();
    const { data: last } = await supabase.from('mr').select('seq').eq('project_id', mr!.project_id).eq('division', division).eq('mr_type', mr_type).eq('commodity', commodity).order('seq', { ascending: false }).limit(1).maybeSingle();
    const { error } = await supabase.from('mr').update({ division, mr_type, commodity, seq: (last?.seq ?? 0) + 1 }).eq('id', id);
    if (error) fail(error.message);
    await audit(supabase, user, 'change_number', mr!.number, { division, mr_type, commodity });
  } else {
    const { data: po } = await supabase.from('po').select('number').eq('id', id).single();
    const { error } = await supabase.from('po').update({ number: str(f, 'number'), division: str(f, 'division'), commodity: str(f, 'commodity') }).eq('id', id);
    if (error) fail(error.message);
    await audit(supabase, user, 'change_number', po!.number, { to: str(f, 'number') });
  }
  back(f);
}

/**
 * Satır listesi yükle: şablon sütunları; tüm satırlar doğrulanır, hata varsa hiçbiri yüklenmez.
 * Mod "değiştir": güncel revizyondaki mevcut kalemler silinmiş işaretlenir (siparişe bağlı olanlar korunur).
 */
export async function uploadLines(f: FormData) {
  const { supabase, user } = await requireActive();
  const t = str(f, 'doc_type')!, id = str(f, 'doc_id')!;
  const file = f.get('file') as File | null;
  let text = str(f, 'text') ?? '';
  if (file && file.size) text = await file.text();
  text = text.replace(/^\ufeff/, '');
  const sep = text.includes('\t') ? '\t' : text.split('\n')[0].includes(';') ? ';' : ',';
  let rows = text.split(/\r?\n/).map((r) => r.split(sep).map((c) => c.replace(/^"|"$/g, '').trim())).filter((r) => r.some(Boolean));
  if (rows.length && isNaN(Number((rows[0][2] ?? '').replace(',', '.')))) rows = rows.slice(1);
  if (!rows.length) fail('Yüklenecek satır bulunamadı.');
  const table = t === 'mr' ? 'mr_lines' : 'po_lines';
  const { data: doc } = await supabase.from(t).select('status, rev, budget_item').eq('id', id).single();
  if (doc?.status !== 'draft') fail('Satır yalnız taslak belgeye yüklenir.');
  const [{ data: units }, { data: stock }, { data: bcc }] = await Promise.all([
    supabase.from('units').select('code'), supabase.from('stock_codes').select('code, unit, status'),
    doc.budget_item ? supabase.from('budget_cost_codes').select('cost_code').eq('budget_code', doc.budget_item) : Promise.resolve({ data: null }),
  ]);
  const U = new Set((units ?? []).map((u) => u.code)); const S = new Map((stock ?? []).map((x) => [x.code, x]));
  const types = ['permanent', 'consumable', 'service', 'subcontract', 'equipment', 'temporary'];
  const n2 = (v?: string) => (v ? Number(v.replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) : null);
  const errors: string[] = []; const recs: any[] = [];
  const { data: last } = await supabase.from(table).select('item_no').eq(`${t}_id`, id).order('item_no', { ascending: false }).limit(1).maybeSingle();
  let auto = f.get('mode') === 'append' ? Math.floor(Number(last?.item_no ?? 0)) : 0;
  rows.forEach((r, i) => {
    const line = i + 1; const [no, desc, qty, unit, mtype, sc, cc, wps, price, cur, ros, tag, drw, man, note] = r;
    const e: string[] = [];
    const q = n2(qty);
    if (!desc) e.push('tanım boş');
    if (q === null || isNaN(q) || q <= 0) e.push('miktar geçersiz');
    const u = (unit || 'EA').toUpperCase(); if (!U.has(u)) e.push(`birim tanımsız (${u})`);
    const mt = (mtype || 'permanent').toLowerCase(); if (!types.includes(mt)) e.push(`malzeme tipi geçersiz (${mtype})`);
    if (sc) { const s = S.get(sc); if (!s) e.push(`stok kodu yok (${sc})`); else if (s.status === 'closed') e.push(`stok kodu kapalı (${sc})`); else if (s.unit && s.unit !== u) e.push(`birim stok koduyla uyumsuz (${u}≠${s.unit})`); }
    if (cc && bcc && !bcc.some((x: any) => x.cost_code === cc)) e.push(`maliyet kodu BLIO'ya bağlı değil (${cc})`);
    if (ros && !/^\d{4}-\d{2}-\d{2}$/.test(ros)) e.push('ROS tarihi YYYY-AA-GG olmalı');
    const p = n2(price); if (price && (p === null || isNaN(p))) e.push('fiyat geçersiz');
    if (e.length) { errors.push(`Satır ${line}: ${e.join(', ')}`); return; }
    const item_no = n2(no) ?? ++auto;
    const common: any = { [`${t}_id`]: id, item_no, description: desc, qty: q, unit: u, stock_code: sc || null, cost_code: cc || null, wps_code: wps || null, ros_date: ros || null, tag_no: tag || null, drawing_no: drw || null, manufacturer: man || null, notes: note || null, material_type: mt };
    recs.push(t === 'mr' ? { ...common, rev: doc.rev, est_unit_price: p, currency: (cur || 'TRY').toUpperCase(), item_code: sc || null } : { ...common, unit_price: p ?? 0 });
  });
  if (errors.length) fail(`${errors.length} satırda hata, hiçbiri yüklenmedi. ${errors.slice(0, 8).join(' | ')}${errors.length > 8 ? ' …' : ''}`);
  if (f.get('mode') !== 'append') {
    let q: any = supabase.from(table).update({ deleted: true }).eq(`${t}_id`, id).eq('deleted', false);
    if (t === 'mr') q = q.eq('rev', doc.rev);
    if (t === 'mr') { const { data: linked } = await supabase.from('po_lines_r').select('mr_line_id').not('mr_line_id', 'is', null); const keep = (linked ?? []).map((x: any) => x.mr_line_id); if (keep.length) q = q.not('id', 'in', `(${keep.join(',')})`); }
    await q;
  }
  const { error } = await supabase.from(table).insert(recs);
  if (error) fail(error.message);
  await audit(supabase, user, 'upload_lines', `${t}:${id}`, { count: recs.length, mode: f.get('mode') });
  back(f);
}

/** Hızlı düzenleme: bir satırın sık değişen alanları. */
export async function quickEditLine(f: FormData) {
  const { supabase } = await requireActive();
  const t = str(f, 'doc_type')!;
  const table = t === 'mr' ? 'mr_lines' : 'po_lines';
  const patch: any = { description: str(f, 'description'), qty: num(f, 'qty'), unit: str(f, 'unit'), cost_code: str(f, 'cost_code'), wps_code: str(f, 'wps_code'), tag_no: str(f, 'tag_no'), drawing_no: str(f, 'drawing_no'), manufacturer: str(f, 'manufacturer'), supplier_part_no: str(f, 'supplier_part_no') };
  if (t === 'po') patch.unit_price = num(f, 'unit_price');
  else patch.est_unit_price = num(f, 'unit_price');
  Object.keys(patch).forEach((k) => patch[k] === null && k !== 'cost_code' && k !== 'wps_code' && delete patch[k]);
  if (patch.unit) {
    const { data: cur } = await supabase.from(table).select('stock_code, unit').eq('id', str(f, 'id')!).single();
    if (cur?.stock_code && String(patch.unit).toUpperCase() !== cur.unit) {
      const { unitFromCode } = await import('@/lib/units');
      const U = await unitFromCode(supabase, cur.stock_code, patch.unit, patch.qty ?? null);
      patch.unit = U.unit; if (U.qty != null) patch.qty = U.qty;
    }
  }
  const { error } = await supabase.from(table).update(patch).eq('id', str(f, 'id')!);
  if (error) fail(error.message);
  back(f);
}

/** PO revizyonu: mevcut durumun anlık görüntüsünü saklar, rev +1, taslağa döner. */
export async function snapshotPoRevision(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'doc_id')!;
  await requirePrice(supabase);
  const [{ data: po }, { data: lines }, { data: plan }] = await Promise.all([
    supabase.from('po').select('*').eq('id', id).single(),
    supabase.from('po_lines_r').select('*').eq('po_id', id),
    supabase.from('po_payment_plan').select('*').eq('po_id', id),
  ]);
  { const { error: dbErr } = await supabase.from('po_revisions').insert({ po_id: id, rev: po!.rev, snapshot: { po, lines, plan } }); if (dbErr) fail(dbErr.message); }
  { const { error: dbErr } = await supabase.from('po').update({ rev: po!.rev + 1, status: 'draft' }).eq('id', id); if (dbErr) fail(dbErr.message); }
  await audit(supabase, user, 'po_revision', po!.number, { rev: po!.rev + 1 });
  back(f);
}

/** Çerçeve sipariş çekişi: çerçeveden yeni bir alt PO açar. */
export async function createRelease(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'doc_id')!;
  const { data: po } = await supabase.from('po').select('*').eq('id', id).single();
  const { count } = await supabase.from('po').select('id', { count: 'exact', head: true }).eq('blanket_id', id);
  const { data, error } = await supabase.from('po').insert({
    project_id: po.project_id, vendor_id: po.vendor_id, currency: po.currency, incoterms: po.incoterms,
    title: `${po.title} · çekiş ${(count ?? 0) + 1}`, blanket_id: id, number: `${po.number}-R${String((count ?? 0) + 1).padStart(2, '0')}`,
  }).select('id').single();
  if (error) fail(error.message);
  await audit(supabase, user, 'blanket_release', po.number);
  redirect('/app/orders/' + data.id);
}
