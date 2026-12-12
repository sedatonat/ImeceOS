'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { fail } from '@/lib/fail';
import { str } from '@/lib/form';
import { audit } from '@/lib/audit';
import { taxCheck, similarity } from '@/lib/vendors';
import { syncTradeArtery } from '@/lib/tradeartery';

export async function saveVendor(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id');
  const row: any = { name: str(f, 'name'), vendor_type: str(f, 'vendor_type') ?? 'supplier', tax_no: str(f, 'tax_no'), country: str(f, 'country'), city: str(f, 'city'), email: str(f, 'email'), phone: str(f, 'phone'), contact_name: str(f, 'contact_name'), payment_terms: str(f, 'payment_terms'), approved_until: str(f, 'approved_until'), notes: str(f, 'notes'), category_codes: (str(f, 'category_codes') ?? '').split(',').map((x) => x.trim().toUpperCase()).filter(Boolean) };
  if (!row.name) fail('Unvan zorunlu.');
  const tc = taxCheck(row.country, row.tax_no); if (tc) fail(tc);
  if (!id && str(f, 'force') !== '1') {
    const [{ data: own }, { data: same }] = await Promise.all([
      supabase.from('vendors').select('id, name, tax_no').not('status', 'in', '(merged,candidate)'),
      supabase.from('vendors').select('id, name, tax_no').eq('status', 'candidate').ilike('name', row.name).limit(1),
    ]);
    const all = [...(own ?? []), ...(same ?? [])];
    const dup = all.find((v) => (row.tax_no && v.tax_no === row.tax_no) || similarity(v.name, row.name) >= 0.88);
    if (dup) fail(`Benzer kayıt var: "${dup.name}"${dup.tax_no ? ` (${dup.tax_no})` : ''}. Aynı firmaysa onu kullanın; farklıysa "yine de ekle" kutusunu işaretleyin.`);
  }
  const { data, error } = id ? await supabase.from('vendors').update(row).eq('id', id).select('id').single() : await supabase.from('vendors').insert(row).select('id').single();
  if (error) fail(error.message.includes('duplicate') ? 'Bu vergi numarasıyla kayıtlı tedarikçi var.' : error.message);
  await audit(supabase, user, id ? 'vendor_update' : 'create_vendor', row.name);
  revalidatePath('/app/tedarikciler');
  redirect(`/app/tedarikciler/${data!.id}`);
}
export async function changeVendorStatus(f: FormData) {
  const { supabase, user } = await requireActive();
  const st = str(f, 'status')!;
  if (st !== 'active' && !str(f, 'reason')) fail('Durum değişikliği için gerekçe seçin.');
  const { error } = await supabase.from('vendors').update({ status: st, status_reason: st === 'active' ? null : str(f, 'reason'), status_date: new Date().toISOString().slice(0, 10) }).eq('id', str(f, 'id')!);
  if (error) fail(error.message);
  await audit(supabase, user, 'vendor_status', str(f, 'id') ?? '', { status: st, reason: str(f, 'reason') });
  revalidatePath(`/app/tedarikciler/${str(f, 'id')}`); revalidatePath('/app/tedarikciler');
}
export async function requestMerge(f: FormData) {
  const { supabase } = await requireActive();
  const from = str(f, 'from_id'), to = str(f, 'to_id');
  if (!from || !to || from === to) fail('Birleşecek iki farklı kayıt seçin.');
  const { error } = await supabase.from('vendor_merges').insert({ from_id: from, to_id: to, reason: str(f, 'reason') ?? 'Mükerrer kayıt' });
  if (error) fail(error.message);
  revalidatePath('/app/tedarikciler/mukerrer');
}
/** Birleştirme: eski kimliğe bağlı tüm kayıtlar yeni kimliğe taşınır, eski kayıt "birleştirildi" olur ve yeniye yönlenir. Talep eden onaylayamaz. */
export async function decideMerge(f: FormData) {
  const { supabase, user, profile } = await requireActive();
  const id = str(f, 'id')!;
  const { data: m } = await supabase.from('vendor_merges').select('*').eq('id', id).single();
  if (!m || m.status !== 'requested') fail('Talep bulunamadı.');
  if (str(f, 'to') === 'rejected') { await supabase.from('vendor_merges').update({ status: 'rejected', decided_by: user.id, decided_at: new Date().toISOString() }).eq('id', id); revalidatePath('/app/tedarikciler/mukerrer'); return; }
  if (m!.requested_by === user.id && profile.role !== 'admin') fail('Görevler ayrılığı: birleştirmeyi talep eden onaylayamaz.');
  const moved: Record<string, number> = {};
  for (const t of ['po', 'invoices', 'inventory_items', 'equipment', 'timesheets', 'ncr', 'hse_events', 'shipments', 'stock_docs', 'vendor_ratings']) {
    const { data } = await supabase.from(t).update({ vendor_id: m!.to_id }).eq('vendor_id', m!.from_id).select('id');
    moved[t] = data?.length ?? 0;
  }
  const { data: rv } = await supabase.from('rfq_vendors_r').select('rfq_id').eq('vendor_id', m!.from_id);
  for (const r of rv ?? []) {
    const { data: ex } = await supabase.from('rfq_vendors_r').select('rfq_id').eq('rfq_id', r.rfq_id).eq('vendor_id', m!.to_id).maybeSingle();
    if (!ex) await supabase.from('rfq_vendors').update({ vendor_id: m!.to_id }).eq('rfq_id', r.rfq_id).eq('vendor_id', m!.from_id);
  }
  const q = await supabase.from('rfq_quotes').update({ vendor_id: m!.to_id }).eq('vendor_id', m!.from_id);
  if (q.error) fail(`Birleştirme yarım kaldı: ${q.error.message}`);
  moved.rfq_vendors = rv?.length ?? 0;
  const closed = await supabase.from('vendors').update({ status: 'merged', merged_into: m!.to_id, status_reason: 'Mükerrer kayıt', status_date: new Date().toISOString().slice(0, 10) }).eq('id', m!.from_id);
  if (closed.error) fail(`Birleştirme yarım kaldı: ${closed.error.message}`);
  await supabase.from('vendor_merges').update({ status: 'done', decided_by: user.id, decided_at: new Date().toISOString(), moved }).eq('id', id);
  await audit(supabase, user, 'vendor_merge', id, moved);
  revalidatePath('/app/tedarikciler/mukerrer'); revalidatePath('/app/tedarikciler');
}

/** TradeArtery rehberiyle eşitle. Yazma yetkisi veritabanındaki kurallarla (RLS) sınırlıdır. */
export async function syncDirectory() {
  const { supabase, user } = await requireActive();
  const { data: org, error } = await supabase.rpc('current_org');
  if (error || !org) fail('Kuruluş bulunamadı.');
  let r;
  try { r = await syncTradeArtery(supabase, org as string); } catch (e: any) { fail(e.message); }
  await audit(supabase, user, 'vendor_sync', 'tradeartery', r);
  revalidatePath('/app/tedarikciler');
  redirect(`/app/tedarikciler?sync=${r!.added}.${r!.updated + r!.linked}.${r!.failed}.${r!.left}`);
}
