'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { createAdminClient } from '@/lib/supabase/server';
import { str, bool, num } from '@/lib/form';
import { fail } from '@/lib/fail';
import { providerFor } from '@/lib/edoc/providers';
import { drainOutbox, issueDocument, loadSettings, pullInbox } from '@/lib/edoc/service';
import { despatchFromShipment, invoiceFromBilling, invoiceFromSalesInvoice, senderParty } from '@/lib/edoc/sources';
import { isValidTaxId, isValidTckn, type Party } from '@/lib/edoc/ubl';

const why = (m: string) => (/row-level security|not allowed/.test(m) ? 'Bunun için yetkiniz yok.'
  : /one_per_source|duplicate key/.test(m) ? 'Bu kayıt için açık bir e-belge zaten var.'
  : /check constraint/.test(m) ? 'Alanları kontrol edin (VKN 10, TCKN 11 hane; ön ek EDOC_ ile başlar).' : m);

async function ctx() {
  const c = await requireActive();
  const { data: org } = await c.supabase.rpc('current_org');
  if (!org) fail('Çalışılan kuruluş seçili değil.');
  return { ...c, org: org as string };
}

/** Kuyruğu bu kuruluş için hemen işler (servis anahtarı yoksa zamanlanmış iş işler). */
async function drainNow(org: string) {
  const admin = createAdminClient();
  if (admin) await drainOutbox(admin, { orgId: org, limit: 20 });
}

function party(f: FormData, p = 'c_'): Party {
  const id = (str(f, p + 'id') ?? '').replace(/\D/g, '');
  if (!isValidTaxId(id)) fail('Alıcı VKN (10 hane) ya da TCKN (11 hane) geçersiz.');
  const out: Party = { id, name: str(f, p + 'name') ?? '', taxOffice: str(f, p + 'tax_office') ?? undefined, street: str(f, p + 'street') ?? undefined, district: str(f, p + 'district') ?? undefined, city: str(f, p + 'city') ?? undefined, country: 'Türkiye', email: str(f, p + 'email') ?? undefined };
  if (id.length === 11) {
    out.firstName = str(f, p + 'first_name') ?? undefined; out.familyName = str(f, p + 'family_name') ?? undefined;
    if (!out.firstName || !out.familyName) fail('TCKN\'li alıcıda ad ve soyad gerekli.');
    if (!out.name) out.name = `${out.firstName} ${out.familyName}`;
  }
  if (!out.name) fail('Alıcı unvanı gerekli.');
  return out;
}

export async function saveSettings(f: FormData) {
  const { supabase, org } = await ctx();
  const provider = str(f, 'provider') ?? 'mock';
  const env_prefix = str(f, 'env_prefix')?.toUpperCase() ?? null;
  const sender_vkn = (str(f, 'sender_vkn') ?? '').replace(/\D/g, '') || null;
  if (sender_vkn && !isValidTaxId(sender_vkn)) fail('Firma VKN/TCKN geçersiz.');
  const row = {
    org_id: org, provider, test_mode: bool(f, 'test_mode'), env_prefix, sender_vkn, sender_name: str(f, 'sender_name'), tax_office: str(f, 'tax_office'),
    street: str(f, 'street'), district: str(f, 'district'), city: str(f, 'city'), responsible: str(f, 'responsible'),
    invoice_prefix: (str(f, 'invoice_prefix') ?? 'IME').toUpperCase(), archive_prefix: (str(f, 'archive_prefix') ?? 'IMA').toUpperCase(), despatch_prefix: (str(f, 'despatch_prefix') ?? 'IMI').toUpperCase(),
    updated_at: new Date().toISOString(),
  };
  const { error } = await supabase.from('edoc_settings').upsert(row, { onConflict: 'org_id' });
  if (error) fail(why(error.message));
  revalidatePath('/app/edoc');
}

/** Alıcı e-fatura kullanıcısıysa e-fatura, değilse e-arşiv. */
async function kindFor(supabase: any, org: string, receiver: string): Promise<'efatura' | 'earsiv'> {
  try {
    const info = await providerFor(await loadSettings(supabase, org), org).queryTaxpayer(receiver);
    return info.isEinvoiceUser ? 'efatura' : 'earsiv';
  } catch (e) {
    fail(`Mükellef sorgusu yapılamadı: ${e instanceof Error ? e.message : e}`);
  }
}

export async function draftFromBilling(f: FormData) {
  const { supabase, org } = await ctx();
  const customer = party(f);
  const settings = await loadSettings(supabase, org);
  let src: Awaited<ReturnType<typeof invoiceFromBilling>>;
  try { src = await invoiceFromBilling(supabase, { billingId: str(f, 'billing_id') ?? '', customer, withholdingCode: str(f, 'wh_code') }, settings); }
  catch (e) { fail(e instanceof Error ? e.message : String(e)); }
  const kind = await kindFor(supabase, org, customer.id);
  const { error } = await supabase.from('edoc_documents').insert({
    kind, scenario: kind === 'earsiv' ? 'TEMEL' : (str(f, 'scenario') === 'TEMEL' ? 'TEMEL' : 'TICARI'), type_code: src.data.typeCode,
    issue_date: src.data.issueDate, currency: src.data.currency, fx_rate: num(f, 'fx_rate'),
    receiver_vkn: customer.id, receiver_name: customer.name, data: src.data, source_type: src.source_type, source_id: src.source_id,
  });
  if (error) fail(why(error.message));
  revalidatePath('/app/edoc');
}

export async function draftFromSales(f: FormData) {
  const { supabase, org } = await ctx();
  const settings = await loadSettings(supabase, org);
  let src: Awaited<ReturnType<typeof invoiceFromSalesInvoice>>;
  try { src = await invoiceFromSalesInvoice(supabase, str(f, 'sales_invoice_id') ?? '', settings); }
  catch (e) { fail(e instanceof Error ? e.message : String(e)); }
  const kind = await kindFor(supabase, org, src.customer.id);
  const { error } = await supabase.from('edoc_documents').insert({
    kind, scenario: kind === 'earsiv' ? 'TEMEL' : 'TICARI', type_code: src.data.typeCode,
    issue_date: src.data.issueDate, currency: src.data.currency, fx_rate: num(f, 'fx_rate'),
    receiver_vkn: src.customer.id, receiver_name: src.customer.name, data: src.data, source_type: src.source_type, source_id: src.source_id,
  });
  if (error) fail(why(error.message));
  revalidatePath('/app/edoc');
  redirect('/app/edoc?ok=' + encodeURIComponent('E-fatura taslağı açıldı'));
}

export async function draftManual(f: FormData) {
  const { supabase, org } = await ctx();
  const customer = party(f);
  const settings = await loadSettings(supabase, org);
  const qty = num(f, 'qty') ?? 1, price = num(f, 'price');
  const vat = num(f, 'vat') ?? 20, wh = str(f, 'wh_code'), exemption = str(f, 'exemption');
  if (!(qty > 0) || price == null || !(price >= 0)) fail('Miktar ve birim fiyatı kontrol edin.');
  const whRate = wh ? num(f, 'wh_rate') ?? 40 : undefined;
  const typeCode = wh ? 'TEVKIFAT' : vat === 0 ? 'ISTISNA' : 'SATIS';
  const kind = await kindFor(supabase, org, customer.id);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  const data = {
    scenario: kind === 'earsiv' ? 'TEMEL' : str(f, 'scenario') === 'TICARI' ? 'TICARI' : 'TEMEL', typeCode, issueDate: today, currency: str(f, 'currency') ?? 'TRY',
    supplier: senderParty(settings), customer, notes: str(f, 'note') ? [str(f, 'note')!] : [],
    lines: [{ name: str(f, 'item') ?? '', qty, unit: str(f, 'unit') ?? 'C62', unitPrice: price, vatRate: vat,
      ...(wh ? { withholdingCode: wh, withholdingRate: whRate } : {}), ...(exemption ? { exemptionCode: exemption, exemptionReason: str(f, 'exemption_reason') ?? undefined } : {}) }],
  };
  const { error } = await supabase.from('edoc_documents').insert({
    kind, scenario: data.scenario, type_code: typeCode, issue_date: today, currency: data.currency,
    fx_rate: num(f, 'fx_rate'), receiver_vkn: customer.id, receiver_name: customer.name, data, source_type: 'manual',
  });
  if (error) fail(why(error.message));
  revalidatePath('/app/edoc');
}

export async function draftFromShipment(f: FormData) {
  const { supabase, org } = await ctx();
  const customer = party(f);
  const settings = await loadSettings(supabase, org);
  const tckn = (str(f, 'driver_tckn') ?? '').replace(/\D/g, '');
  if (tckn && !isValidTckn(tckn)) fail('Şoför TCKN geçersiz.');
  const driver = tckn ? { firstName: str(f, 'driver_first') ?? '', familyName: str(f, 'driver_last') ?? '', tckn } : undefined;
  let src: Awaited<ReturnType<typeof despatchFromShipment>>;
  try { src = await despatchFromShipment(supabase, { shipmentId: str(f, 'shipment_id') ?? '', customer, plate: str(f, 'plate')?.toUpperCase().replace(/\s/g, '') ?? undefined, driver }, settings); }
  catch (e) { fail(e instanceof Error ? e.message : String(e)); }
  const { error } = await supabase.from('edoc_documents').insert({
    kind: 'eirsaliye', scenario: 'TEMEL', type_code: 'SEVK', issue_date: src.data.issueDate,
    receiver_vkn: customer.id, receiver_name: customer.name, data: src.data, source_type: src.source_type, source_id: src.source_id,
  });
  if (error) fail(why(error.message));
  revalidatePath('/app/edoc');
}

export async function sendDoc(f: FormData) {
  const { supabase, org } = await ctx();
  const r = await issueDocument(supabase, str(f, 'id') ?? '');
  if (!r.ok) fail(why(r.errors.join(' · ')));
  await drainNow(org);
  revalidatePath('/app/edoc');
}

export async function refreshDoc(f: FormData) {
  const { supabase, org } = await ctx();
  const { error } = await supabase.rpc('edoc_request', { p_doc: str(f, 'id'), p_op: 'status' });
  if (error) fail(why(error.message));
  await drainNow(org);
  revalidatePath('/app/edoc');
}

export async function cancelDoc(f: FormData) {
  const { supabase, org } = await ctx();
  const { error } = await supabase.rpc('edoc_request', { p_doc: str(f, 'id'), p_op: 'cancel', p_reason: str(f, 'reason') });
  if (error) fail(why(error.message));
  await drainNow(org);
  revalidatePath('/app/edoc');
}

export async function deleteDraft(f: FormData) {
  const { supabase } = await ctx();
  const { data, error } = await supabase.from('edoc_documents').delete().eq('id', str(f, 'id')!).select('id');
  if (error || !data?.length) fail(why(error?.message ?? 'Numara almış taslak silinemez.'));
  revalidatePath('/app/edoc');
}

export async function answerInbox(f: FormData) {
  const { supabase, org } = await ctx();
  const { error } = await supabase.rpc('edoc_answer', { p_inbox: str(f, 'id'), p_accept: str(f, 'accept') === '1', p_note: str(f, 'note') });
  if (error) fail(why(error.message));
  await drainNow(org);
  revalidatePath('/app/edoc');
}

export async function processNow() {
  const { supabase, org } = await ctx();
  if (!(await supabase.rpc('has_perm', { p_org: org, p_key: 'edoc.documents.view' })).data) fail('Bunun için yetkiniz yok.');
  const admin = createAdminClient();
  if (!admin) fail('Sunucuda servis anahtarı yok; kuyruk zamanlanmış işle işlenir.');
  await drainOutbox(admin, { orgId: org, limit: 50 });
  await pullInbox(admin, org);
  revalidatePath('/app/edoc');
}
