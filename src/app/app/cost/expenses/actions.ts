'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { str, num } from '@/lib/form';
import { fail, ok } from '@/lib/fail';
import { orgPath } from '@/lib/storage-path';
import { expenseAsked, expenseDecided } from '../../hr/notices';

const refresh = () => revalidatePath('/app', 'layout');
const MAX = 10 * 1024 * 1024; // fiş fotoğrafı en çok 10 MB (sunucu eylemi sınırı 12 MB)

export async function addExpense(f: FormData) {
  const { supabase, user } = await requireActive();
  const spent_on = str(f, 'spent_on'), description = str(f, 'description'), amount = num(f, 'amount');
  if (!spent_on || !description || !amount) fail('Tarih, açıklama ve tutar gerekli.');
  const file = f.get('receipt');
  const receipt = file instanceof File && file.size > 0 ? file : null;
  if (receipt && receipt.size > MAX) fail('Fiş dosyası 10 MB\'tan büyük. Fotoğrafı daha düşük çözünürlükte çekin ya da PDF\'i küçültün.');
  if (receipt && !/^(image\/|application\/pdf$)/.test(receipt.type || '')) fail('Fiş olarak fotoğraf (JPG, PNG, HEIC) ya da PDF yükleyin.');
  const { data, error } = await supabase.from('exp_claims').insert({ spent_on, description, amount, currency: str(f, 'currency') ?? 'TRY', category: str(f, 'category') ?? 'other', project_id: str(f, 'project_id') }).select('id').single();
  if (error) fail(error);
  // Fiş: ortak ekler deposu ve `attachments` tablosu (NCR / belge ekleriyle aynı yol: <kuruluş>/exp_claim/<id>/…).
  let note = '';
  if (receipt) {
    try {
      const path = await orgPath(supabase, `exp_claim/${data.id}/${Date.now()}-${receipt.name.replace(/[^\w.\-]+/g, '_')}`);
      const up = await supabase.storage.from('attachments').upload(path, receipt, { contentType: receipt.type || 'application/octet-stream' });
      if (up.error) throw up.error;
      const { error: ae } = await supabase.from('attachments').insert({ doc_type: 'exp_claim', doc_id: data.id, category: 'receipt', file_name: receipt.name, storage_path: path, size_bytes: receipt.size, uploaded_by: user.id });
      if (ae) throw ae;
      note = ' Fiş eklendi.';
    } catch {
      note = ' Ancak fiş yüklenemedi; satırdaki "Fiş ekle" ile yeniden deneyin.';
    }
  }
  await expenseAsked(supabase, user.id, { id: data.id, description: description!, amount: amount!, currency: str(f, 'currency') ?? 'TRY' }, user.email ?? '');
  refresh();
  ok(`Masraf onaya gönderildi.${note}`);
}

/** Kayıtlı (bekleyen) masrafa sonradan fiş ekler. */
export async function addReceipt(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!;
  const file = f.get('receipt');
  if (!(file instanceof File) || !file.size) fail('Fiş fotoğrafı ya da PDF seçin.');
  if (file.size > MAX) fail('Fiş dosyası 10 MB\'tan büyük.');
  const { data: c } = await supabase.from('exp_claims').select('id, requested_by').eq('id', id).maybeSingle();
  if (!c || c.requested_by !== user.id) fail('Yalnız kendi masrafınıza fiş ekleyebilirsiniz.');
  const path = await orgPath(supabase, `exp_claim/${id}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`);
  const up = await supabase.storage.from('attachments').upload(path, file, { contentType: file.type || 'application/octet-stream' });
  if (up.error) fail(up.error);
  const { error } = await supabase.from('attachments').insert({ doc_type: 'exp_claim', doc_id: id, category: 'receipt', file_name: file.name, storage_path: path, size_bytes: file.size, uploaded_by: user.id });
  if (error) fail(error);
  refresh();
  ok('Fiş eklendi.');
}

export async function decideExpense(f: FormData) {
  const { supabase, user } = await requireActive();
  const status = str(f, 'status');
  const r = await supabase.from('exp_claims').update({ status }).eq('id', str(f, 'id')!).select('id, status, description, amount, currency, requested_by');
  if (r.error) fail(r.error);
  if (!r.data?.length) fail('Bunun için yetkiniz yok (kendi masrafınızı onaylayamazsınız).');
  if (status === 'approved' || status === 'rejected') await expenseDecided(supabase, user.id, r.data[0] as any);
  refresh();
  ok(status === 'approved' ? 'Masraf onaylandı; ödenecekler listesine geçti.' : status === 'paid' ? 'Ödendi olarak işaretlendi.' : status === 'rejected' ? 'Masraf reddedildi.' : 'Kaydedildi.');
}

export async function withdrawExpense(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  const { data: files } = await supabase.from('attachments').select('id, storage_path').eq('doc_type', 'exp_claim').eq('doc_id', id);
  const r = await supabase.from('exp_claims').delete().eq('id', id).select('id');
  if (r.error) fail(r.error);
  if (!r.data?.length) fail('Yalnız kendi bekleyen talebinizi geri çekebilirsiniz.');
  // Geri çekilen masrafın fişi de silinir (sahipsiz dosya kalmasın).
  if (files?.length) {
    await supabase.storage.from('attachments').remove(files.map((x) => x.storage_path));
    await supabase.from('attachments').delete().in('id', files.map((x) => x.id));
  }
  refresh();
  ok('Masraf talebi geri çekildi.');
}
