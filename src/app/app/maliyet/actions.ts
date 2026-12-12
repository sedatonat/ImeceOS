'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { fail } from '@/lib/fail';
import { str, num } from '@/lib/form';

export async function saveBudgetLine(f: FormData) {
  const { supabase } = await requireActive();
  const row = { project_id: str(f, 'project_id'), wps_code: str(f, 'wps_code'), cost_code: str(f, 'cost_code'), budget_item: str(f, 'budget_item'), cost_type: str(f, 'cost_type'), description: str(f, 'description'), original_amount: num(f, 'original_amount') ?? 0, approved_changes: num(f, 'approved_changes') ?? 0, currency: str(f, 'currency') ?? 'TRY', work_code: str(f, 'work_code'), qty: num(f, 'qty'), unit: str(f, 'unit') };
  if (row.work_code) { const { data: w } = await supabase.from('work_items').select('unit').eq('code', row.work_code).maybeSingle(); if (!w) fail(`Ortak iş kalemi tanımlı değil: ${row.work_code}. Maliyet → Ortak iş kalemleri'nden ekleyin.`); if (w.unit && !row.unit) row.unit = w.unit; if (w.unit && row.unit && row.unit !== w.unit) fail(`${row.work_code} birimi ${w.unit}; bütçe satırı da ${w.unit} ile girilmeli.`); }
  if (!row.project_id || !row.wps_code) fail('Proje ve WPS zorunlu.');
  const id = str(f, 'id');
  const { error } = id ? await supabase.from('budget_lines').update(row).eq('id', id) : await supabase.from('budget_lines').insert(row);
  if (error) fail(error.message.includes('kilitli') ? 'Bütçe kilitli: değişiklikleri Bütçe değişikliği (BCH) ile yapın.' : error.message);
  revalidatePath('/app/maliyet/butce'); revalidatePath('/app/maliyet');
}
export async function deleteBudgetLine(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('budget_lines').delete().eq('id', str(f, 'id')!);
  if (error) fail(error.message);
  revalidatePath('/app/maliyet/butce');
}
export async function saveForecast(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('cost_forecasts').insert({ project_id: str(f, 'project_id'), wps_code: str(f, 'wps_code'), cost_code: str(f, 'cost_code'), etc_amount: num(f, 'etc_amount') ?? 0, basis: str(f, 'basis'), notes: str(f, 'notes') });
  if (error) fail(error.message);
  revalidatePath('/app/maliyet');
}

// Fatura: PO'dan oluştur, kalemleri 3'lü eşleştir (PO · ambar girişi · fatura)
export async function createInvoice(f: FormData) {
  const { supabase } = await requireActive();
  const po_id = str(f, 'po_id');
  if (!po_id) fail('Sipariş seçin.');
  const { data: po } = await supabase.from('v_po').select('id, vendor_id, currency, status, job_no').eq('id', po_id!).single();
  if (!po || po.status !== 'approved') fail('Fatura yalnızca onaylı siparişe girilir.');
  const { data: prj } = await supabase.from('projects').select('id').eq('job_no', po!.job_no).maybeSingle();
  const { data, error } = await supabase.from('invoices').insert({ po_id, vendor_id: po!.vendor_id, project_id: prj?.id ?? null, currency: po!.currency, invoice_no: str(f, 'invoice_no'), invoice_date: str(f, 'invoice_date'), due_date: str(f, 'due_date'), notes: str(f, 'notes') }).select('id').single();
  if (error) fail(error.code === '23505' ? 'Bu tedarikçide aynı fatura numarası zaten kayıtlı (mükerrer fatura).' : error.message);
  // açık miktar = ambara giren − faturalanan
  const { data: m } = await supabase.from('v_match').select('*').eq('po_id', po_id!);
  const rows = (m ?? []).map((x) => ({ invoice_id: data!.id, po_line_id: x.po_line_id, description: x.description, qty: Math.max(Number(x.received_qty) - Number(x.invoiced_qty), 0), unit_price: x.po_price })).filter((x) => x.qty > 0);
  if (rows.length) await supabase.from('invoice_lines').insert(rows);
  await recalcInvoice(supabase, data!.id);
  redirect(`/app/maliyet/faturalar/${data!.id}`);
}
async function recalcInvoice(supabase: any, id: string) {
  const [{ data: inv }, { data: lines }] = await Promise.all([supabase.from('invoices').select('id, po_id, status').eq('id', id).single(), supabase.from('invoice_lines').select('po_line_id, qty, unit_price').eq('invoice_id', id)]);
  const { data: m } = await supabase.from('v_match').select('*').eq('po_id', inv.po_id);
  const { data: pl } = await supabase.from('po_lines_r').select('id, vat_pct').eq('po_id', inv.po_id);
  let exc = false, net = 0, vat = 0;
  for (const l of lines ?? []) {
    const x = (m ?? []).find((y: any) => y.po_line_id === l.po_line_id);
    const amt = Number(l.qty) * Number(l.unit_price);
    net += amt; vat += (amt * Number((pl ?? []).find((p: any) => p.id === l.po_line_id)?.vat_pct ?? 20)) / 100;
    if (!x) { exc = true; continue; }
    if (Number(x.invoiced_qty) > Number(x.received_qty) + 1e-6) exc = true;           // faturalanan > teslim alınan
    if (Math.abs(Number(l.unit_price) - Number(x.po_price)) > Number(x.po_price) * 0.01) exc = true; // fiyat toleransı %1
  }
  const status = ['approved', 'paid'].includes(inv.status) ? inv.status : exc ? 'exception' : (lines ?? []).length ? 'matched' : 'received';
  await supabase.from('invoices').update({ net_amount: net, vat_amount: vat, status }).eq('id', id);
}
export async function saveInvoiceLine(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'invoice_id')!;
  const lid = str(f, 'id');
  const { data: inv } = await supabase.from('invoices').select('status').eq('id', id).single();
  if (inv && ['approved', 'paid'].includes(inv.status)) fail('Onaylı faturada kalem değiştirilemez.');
  const row = { qty: num(f, 'qty') ?? 0, unit_price: num(f, 'unit_price') ?? 0 };
  const { error } = lid ? (row.qty === 0 ? await supabase.from('invoice_lines').delete().eq('id', lid) : await supabase.from('invoice_lines').update(row).eq('id', lid))
    : await supabase.from('invoice_lines').insert({ invoice_id: id, po_line_id: str(f, 'po_line_id'), description: str(f, 'description'), ...row });
  if (error) fail(error.message);
  await recalcInvoice(supabase, id);
  revalidatePath(`/app/maliyet/faturalar/${id}`);
}
export async function setInvoiceStatus(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, to = str(f, 'to')!;
  // Onaydan önce 3'lü eşleşme yeniden hesaplanır: yalnız onaylı giriş "alındı" sayılır, tedarikçiye iade düşülür (v_match, 0053).
  const { data: before } = await supabase.from('invoices').select('status').eq('id', id).single();
  if (to === 'approved' && before && !['approved', 'paid'].includes(before.status)) await recalcInvoice(supabase, id);
  const { data: inv } = await supabase.from('invoices').select('status, created_by').eq('id', id).single();
  if (to === 'approved' && inv?.created_by === user.id) fail('Görevler ayrılığı: faturayı açan kişi onaylayamaz.');
  if (to === 'approved' && inv?.status === 'exception' && !str(f, 'reason')) fail('İstisnalı faturayı onaylamak için gerekçe yazın (teslim alınandan fazla faturalanmış ya da fiyat farkı var).');
  const patch: any = { status: to };
  if (to === 'paid') patch.paid_date = str(f, 'paid_date') ?? new Date().toISOString().slice(0, 10);
  if (str(f, 'reason')) patch.notes = `Onay gerekçesi: ${str(f, 'reason')}`;
  const { error } = await supabase.from('invoices').update(patch).eq('id', id);
  if (error) fail(error.message);
  if (to === 'received') await recalcInvoice(supabase, id);
  revalidatePath(`/app/maliyet/faturalar/${id}`); revalidatePath('/app/maliyet/faturalar');
}

// Hakediş (taşeron / hizmet sözleşmesi ilerleme ödemesi)
export async function createHakedis(f: FormData) {
  const { supabase } = await requireActive();
  const po_id = str(f, 'po_id')!;
  const { data: po } = await supabase.from('po').select('status, retention_pct').eq('id', po_id).single();
  if (!po || po.status !== 'approved') fail('Hakediş yalnızca onaylı sözleşmeye/siparişe yapılır.');
  const { data: last } = await supabase.from('hakedis').select('id, period_no, status, vat_pct').eq('po_id', po_id).order('period_no', { ascending: false }).limit(1).maybeSingle();
  if (last && last.status === 'draft') fail(`${last.period_no} no'lu hakediş hâlâ taslak; önce onaya gönderin.`);
  const { data, error } = await supabase.from('hakedis').insert({ po_id, period_no: (last?.period_no ?? 0) + 1, period_start: str(f, 'period_start'), period_end: str(f, 'period_end'), retention_pct: po!.retention_pct ?? 0, vat_pct: last?.vat_pct ?? 20 }).select('id').single();
  if (error) fail(error.message);
  const { data: pl } = await supabase.from('po_lines_r').select('id').eq('po_id', po_id).eq('deleted', false);
  const prev = last ? (await supabase.from('hakedis_lines').select('po_line_id, cum_qty').eq('hakedis_id', last.id)).data ?? [] : [];
  await supabase.from('hakedis_lines').insert((pl ?? []).map((l) => ({ hakedis_id: data!.id, po_line_id: l.id, cum_qty: prev.find((p) => p.po_line_id === l.id)?.cum_qty ?? 0 })));
  redirect(`/app/maliyet/hakedis/${data!.id}`);
}
export async function saveHakedis(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const { data: h } = await supabase.from('hakedis').select('status').eq('id', id).single();
  if (h?.status !== 'draft') fail('Yalnızca taslak hakediş düzenlenir.');
  const { error } = await supabase.from('hakedis').update({ period_start: str(f, 'period_start'), period_end: str(f, 'period_end'), retention_pct: num(f, 'retention_pct') ?? 0, advance_deduction: num(f, 'advance_deduction') ?? 0, price_escalation: num(f, 'price_escalation') ?? 0, other_deductions: num(f, 'other_deductions') ?? 0, deduction_note: str(f, 'deduction_note'), vat_pct: num(f, 'vat_pct') ?? 20, notes: str(f, 'notes') }).eq('id', id);
  if (error) fail(error.message);
  const { data: lines } = await supabase.from('v_hakedis_lines').select('id, contract_qty, prev_qty, item_no').eq('hakedis_id', id);
  for (const l of lines ?? []) {
    const v = num(f, `q_${l.id}`);
    if (v === null) continue;
    if (v < Number(l.prev_qty)) fail(`Kalem ${l.item_no}: kümülatif miktar önceki hakedişin altına inemez.`);
    if (v > Number(l.contract_qty) * 1.1) fail(`Kalem ${l.item_no}: sözleşme miktarının %10 üstü; önce sözleşme revizyonu (keşif artışı) yapın.`);
    await supabase.from('hakedis_lines').update({ cum_qty: v }).eq('id', l.id);
  }
  revalidatePath(`/app/maliyet/hakedis/${id}`);
}
export async function setHakedisStatus(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, to = str(f, 'to')!;
  const { data: h } = await supabase.from('hakedis').select('status, created_by').eq('id', id).single();
  if (to === 'approved' && h?.created_by === user.id) fail('Görevler ayrılığı: hakedişi hazırlayan onaylayamaz.');
  const { error } = await supabase.from('hakedis').update({ status: to }).eq('id', id);
  if (error) fail(error.message);
  revalidatePath(`/app/maliyet/hakedis/${id}`); revalidatePath('/app/maliyet/hakedis');
}

/** Ortak iş kalemi (alt kademeli BOQ kodu): üst kod varsa önce o tanımlı olmalı; kod üst kodla başlamalı. */
export async function saveWorkItem(f: FormData) {
  const { supabase } = await requireActive();
  const code = str(f, 'code')?.trim(), parent = str(f, 'parent_code');
  if (!code || !str(f, 'name')) fail('Kod ve ad zorunlu.');
  const p = parent ?? (code.includes('.') ? code.slice(0, code.lastIndexOf('.')) : null);
  if (p) { const { data: pp } = await supabase.from('work_items').select('code').eq('code', p).maybeSingle(); if (!pp) fail(`Üst kademe ${p} önce tanımlanmalı.`); if (!code.startsWith(p + '.')) fail(`Kod üst kademeyle başlamalı: ${p}.xx`); }
  const { error } = await supabase.from('work_items').upsert({ code, parent_code: p, name: str(f, 'name'), unit: str(f, 'unit'), description: str(f, 'description') });
  if (error) fail(error.message);
  revalidatePath('/app/maliyet/is-kalemleri');
}

/** Ödeme (kısmi de olur). Yetki, açık tutar ve durum veritabanında denetlenir. */
export async function addPayment(f: FormData) {
  const { supabase } = await requireActive();
  const amount = num(f, 'amount');
  if (!amount || amount <= 0) fail('Ödeme tutarını yazın.');
  const { error } = await supabase.from('fin_payments').insert({ invoice_id: str(f, 'invoice_id'), hakedis_id: str(f, 'hakedis_id'), paid_on: str(f, 'paid_on') ?? new Date().toISOString().slice(0, 10), amount, cash_account_id: str(f, 'cash_account_id') });
  if (error) fail(/row-level security/.test(error.message) ? 'Ödeme kaydetme yetkiniz yok (Finans onayı profili gerekir).' : error.message);
  revalidatePath('/app/maliyet/odemeler');
}
