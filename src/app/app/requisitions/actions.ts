'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { unitFromCode } from '@/lib/units';
import { str, num } from '@/lib/form';
import { buildChain, canAct, roleLabel, toTry } from '@/lib/approval';
import { requirePrice } from '@/lib/price';

const touch = () => ({ updated_at: new Date().toISOString() });

export async function createMr(f: FormData) {
  const { supabase, user } = await requireActive();
  // Zorunlu: başlık ve proje (yan karttaki liste bununla aynı). WPS ve ROS önerilir, onaya göndermeden tamamlanabilir.
  if (!str(f, 'title')) fail('Başlık yazın.');
  if (!str(f, 'project_id')) fail('Proje seçin.');
  if (str(f, 'urgency') && str(f, 'urgency') !== 'normal' && !str(f, 'urgency_reason')) fail('Acil / kritik talepte gerekçe zorunlu.');
  const firstDesc = str(f, 'line_description'), firstQty = num(f, 'line_qty');
  if (firstDesc && !(firstQty && firstQty > 0)) fail('İlk kalem için miktar girin (sıfırdan büyük).');
  const { data, error } = await supabase.from('mr').insert({
    project_id: str(f, 'project_id'), division: str(f, 'division') ?? '200', mr_type: str(f, 'mr_type') ?? 'MR',
    commodity: (str(f, 'commodity') ?? 'GEN').toUpperCase(), title: str(f, 'title'), remarks: str(f, 'remarks'),
    private_note: str(f, 'private_note'), wps_code: str(f, 'wps_code'), ros_date: str(f, 'ros_date'),
    budget_item: str(f, 'budget_item'), category_code: str(f, 'category_code'), originator: str(f, 'originator') ?? user.id,
    urgency: str(f, 'urgency') ?? 'normal', urgency_reason: str(f, 'urgency_reason'),
  }).select('id, number, rev').single();
  if (error) fail(error);
  // İsteğe bağlı ilk kalem: talep tek ekranda üç alanla (tanım, miktar, birim) açılabilsin.
  let lineMsg = ' Şimdi kalemleri ekleyin.';
  if (firstDesc && firstQty) {
    const U = await unitFromCode(supabase, null, str(f, 'line_unit') ?? 'EA', firstQty);
    const { error: le } = await supabase.from('mr_lines').insert({ mr_id: data.id, rev: data.rev ?? 0, item_no: 1, description: firstDesc, material_type: 'permanent', qty: U.qty, unit: U.unit, entered_qty: U.entered_qty, entered_unit: U.entered_unit, currency: 'TRY', wps_code: str(f, 'wps_code'), ros_date: str(f, 'ros_date') });
    lineMsg = le ? ` İlk kalem eklenemedi (${le.message}); aşağıdan yeniden ekleyin.` : ' İlk kalem eklendi.';
  }
  await audit(supabase, user, 'create_mr', data.number);
  ok(`Talep ${data.number} oluşturuldu.${lineMsg}`, `/app/requisitions/${data.id}`);
}

/** Başlık düzenleme: başlık, açıklama, özel not, BLIO (onaya bir kez çıktıysa kilitli), ROS, WPS. */
export async function updateMr(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!;
  const { data: mr } = await supabase.from('mr').select('status, issued_once, budget_item, number').eq('id', id).single();
  if (!mr || !['draft'].includes(mr.status)) fail('Yalnız taslak (veya düzenleme için geri alınmış) talep düzenlenir.');
  const patch: any = { title: str(f, 'title'), remarks: str(f, 'remarks'), private_note: str(f, 'private_note'), ros_date: str(f, 'ros_date'), wps_code: str(f, 'wps_code'), urgency: str(f, 'urgency') ?? 'normal', urgency_reason: str(f, 'urgency_reason'), ...touch() };
  if (!mr.issued_once) patch.budget_item = str(f, 'budget_item');
  else if (str(f, 'budget_item') && str(f, 'budget_item') !== mr.budget_item) fail('BLIO, talep bir kez onaya çıktıktan sonra değiştirilemez.');
  const { error } = await supabase.from('mr').update(patch).eq('id', id);
  if (error) fail(error);
  await audit(supabase, user, 'update_mr', mr.number);
  revalidatePath(`/app/requisitions/${id}`);
  ok('Talep bilgileri kaydedildi.');
}

async function lineChecks(supabase: any, mr: any, f: FormData) {
  const r = await unitFromCode(supabase, str(f, 'stock_code'), str(f, 'unit') ?? 'EA', num(f, 'qty'));
  const cc = str(f, 'cost_code');
  if (cc && mr.budget_item) {
    const { data: ok } = await supabase.from('budget_cost_codes').select('cost_code').eq('budget_code', mr.budget_item).eq('cost_code', cc).maybeSingle();
    if (!ok) fail(`Maliyet kodu ${cc}, talebin BLIO'su (${mr.budget_item}) ile ilişkili değil. Diğer → BLIO ~ maliyet kodu ekranından ilişkilendirin.`);
  }
  return r;
}

export async function addLine(f: FormData) {
  const { supabase } = await requireActive();
  const mr_id = str(f, 'mr_id')!;
  const { data: mr } = await supabase.from('mr').select('status, rev, budget_item, blocked').eq('id', mr_id).single();
  if (!mr || mr.status !== 'draft') fail('Yalnız taslak talebe satır eklenir. Onaylı talep için revizyon açın.');
  const U = await lineChecks(supabase, mr, f);
  const { data: last } = await supabase.from('mr_lines_r').select('item_no').eq('mr_id', mr_id).order('item_no', { ascending: false }).limit(1).maybeSingle();
  const item_no = num(f, 'item_no') ?? Math.floor(Number(last?.item_no ?? 0)) + 1;
  const { data: dup } = await supabase.from('mr_lines_r').select('id').eq('mr_id', mr_id).eq('item_no', item_no).eq('deleted', false).maybeSingle();
  if (dup) fail(`${item_no} numaralı satır zaten var. Araya eklemek için ondalık kullanın (ör. ${item_no}.10).`);
  const { error } = await supabase.from('mr_lines').insert({
    mr_id, rev: mr.rev, item_no, description: str(f, 'description'), material_type: str(f, 'material_type') ?? 'permanent',
    stock_code: str(f, 'stock_code'), item_code: str(f, 'stock_code'), cost_code: str(f, 'cost_code'), wps_code: str(f, 'wps_code'),
    qty: U.qty, unit: U.unit, entered_qty: U.entered_qty, entered_unit: U.entered_unit, work_code: str(f, 'work_code'), est_unit_price: num(f, 'est_unit_price'), currency: str(f, 'currency') ?? 'TRY', ros_date: str(f, 'ros_date'),
    tag_no: str(f, 'tag_no'), drawing_no: str(f, 'drawing_no'), notes: str(f, 'notes'), buyer: str(f, 'buyer'),
    manufacturer: str(f, 'manufacturer'), system_code: str(f, 'system_code'), size_info: str(f, 'size_info'),
    supplier_part_no: str(f, 'supplier_part_no'), material_info: str(f, 'material_info'),
  });
  if (error) fail(error);
  await supabase.from('mr').update(touch()).eq('id', mr_id);
  revalidatePath(`/app/requisitions/${mr_id}`);
  ok(`Kalem ${item_no} eklendi.`);
}

export async function removeLine(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!, mr_id = str(f, 'mr_id')!;
  const { data: mr } = await supabase.from('mr').select('status').eq('id', mr_id).single();
  if (mr?.status !== 'draft') fail('Yalnız taslak talepte satır silinir.');
  const { data: ordered } = await supabase.from('po_lines_r').select('id').eq('mr_line_id', id).eq('deleted', false).limit(1);
  if (ordered?.length) fail('Bu satır siparişe bağlanmış; silinemez.');
  const { error } = await supabase.from('mr_lines').update({ deleted: true }).eq('id', id);
  if (error) fail(error);
  revalidatePath(`/app/requisitions/${mr_id}`);
  ok('Kalem kaldırıldı.');
}

export async function issueForApproval(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!;
  const { data: mr } = await supabase.from('mr').select('originator, number, blocked, budget_item').eq('id', id).single();
  if (mr?.originator !== user.id) fail('Onaya yalnız talep sahibi çıkarır.');
  if (mr.blocked) fail('Talep bloke edilmiş; önce blokajı kaldırın.');
  await requirePrice(supabase);
  const { data: lines } = await supabase.from('mr_lines_r').select('qty, est_unit_price, currency, cost_code').eq('mr_id', id).eq('deleted', false);
  if (!lines?.length) fail('Onaya çıkmak için en az bir satır gerekir.');
  let total = 0;
  for (const l of lines) total += await toTry(supabase, Number(l.qty) * Number(l.est_unit_price ?? 0), l.currency);
  const chain = await buildChain(supabase, 'mr', total);
  await supabase.from('mr_approvals').delete().eq('mr_id', id);
  const now = new Date().toISOString();
  const { error } = await supabase.from('mr_approvals').insert(chain.map((role_name, step) => ({ mr_id: id, step, role_name, approver: step === 0 ? user.id : null, decision: step === 0 ? 'approved' : 'waiting', decided_at: step === 0 ? now : null })));
  if (error) fail(error);
  await supabase.from('mr').update({ status: chain.length > 1 ? 'waiting' : 'approved', issued_once: true, ...touch() }).eq('id', id);
  await audit(supabase, user, 'issue_mr', mr.number, { total_try: Math.round(total), chain });
  revalidatePath(`/app/requisitions/${id}`);
  ok(chain.length > 1 ? `Talep onaya gönderildi. Sırada: ${roleLabel(chain[1])}.` : 'Talep onaylandı (onay zincirinde başka adım yok).');
}

export async function decide(f: FormData) {
  const { supabase, user, profile } = await requireActive();
  const id = str(f, 'mr_id')!;
  const decision = str(f, 'decision') as 'approved' | 'declined' | 'suspended';
  if (decision !== 'approved' && !str(f, 'remarks')) fail('Ret veya askıya almada gerekçe zorunlu.');
  const { data: steps } = await supabase.from('mr_approvals').select('*').eq('mr_id', id).order('step');
  const next = (steps ?? []).find((s) => s.decision === 'waiting' || s.decision === 'suspended');
  if (!next) fail('Bekleyen onay adımı yok.');
  const can = await canAct(supabase, user.id, profile.role === 'admin', next.role_name);
  if (!can.ok) fail(`Bu adım "${roleLabel(next.role_name)}" rolünün. Rolünüz ya da vekâletiniz yok.`);
  const remarks = [str(f, 'remarks'), can.via === 'delegation' ? '(vekâleten)' : null].filter(Boolean).join(' ');
  await supabase.from('mr_approvals').update({ decision, approver: user.id, decided_at: new Date().toISOString(), remarks }).eq('id', next.id);
  const last = next.step === Math.max(...(steps ?? []).map((s) => s.step));
  const status = decision === 'approved' ? (last ? 'approved' : 'waiting') : decision === 'declined' ? 'declined' : 'waiting';
  const { data: mr } = await supabase.from('mr').update({ status, ...touch() }).eq('id', id).select('number').single();
  await audit(supabase, user, `mr_${decision}`, mr?.number ?? id, { step: next.role_name, via: can.via });
  revalidatePath(`/app/requisitions/${id}`);
  ok(decision === 'approved' ? (status === 'approved' ? 'Onaylandı. Talep artık siparişe hazır.' : 'Onayınız kaydedildi; talep sıradaki onaycıya geçti.') : decision === 'declined' ? 'Talep reddedildi; talep sahibine döndü.' : 'Talep askıya alındı.');
}

/** Onaylayan ekle: zincirin sonuna (ya da bekleyen adımdan önce) bir rol adımı ekler. */
export async function addApprover(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'mr_id')!, role = str(f, 'role_name')!;
  const { data: steps } = await supabase.from('mr_approvals').select('step').eq('mr_id', id).order('step', { ascending: false }).limit(1);
  await supabase.from('mr_approvals').insert({ mr_id: id, step: (steps?.[0]?.step ?? 0) + 1, role_name: role, approver: str(f, 'approver'), decision: 'waiting' });
  await supabase.from('mr').update({ status: 'waiting' }).eq('id', id).eq('status', 'approved');
  await audit(supabase, user, 'mr_add_approver', id, { role });
  revalidatePath(`/app/requisitions/${id}`);
  ok(`Onay zincirine eklendi: ${roleLabel(role)}.`);
}

/** Onayı geri al: yalnız bir sonraki onaycı işlem yapmadıysa. */
export async function revoke(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'mr_id')!;
  const { data: steps } = await supabase.from('mr_approvals').select('*').eq('mr_id', id).order('step');
  const done = (steps ?? []).filter((s) => s.decision !== 'waiting');
  const mineLast = done[done.length - 1];
  if (!mineLast || mineLast.approver !== user.id || mineLast.step === 0) fail('Geri alınacak onayınız yok ya da sonraki onaycı işlem yaptı.');
  const { data: po } = await supabase.from('po_lines_r').select('id, mr_lines!inner(mr_id)').eq('mr_lines.mr_id', id).limit(1);
  if (po?.length) fail('Bu talepten sipariş açılmış; onay geri alınamaz.');
  await supabase.from('mr_approvals').update({ decision: 'waiting', approver: null, decided_at: null }).eq('id', mineLast.id);
  await supabase.from('mr').update({ status: 'waiting' }).eq('id', id);
  await audit(supabase, user, 'mr_revoke', id, { step: mineLast.role_name });
  revalidatePath(`/app/requisitions/${id}`);
  ok('Onayınız geri alındı.');
}

/** Talep sahibi, tüm onaylar bitmeden düzenleme için geri alır; zincir sıfırlanır. */
export async function claimForEdit(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!;
  const { data: mr } = await supabase.from('mr').select('originator, status').eq('id', id).single();
  if (mr?.originator !== user.id) fail('Yalnız talep sahibi geri alabilir.');
  if (mr.status !== 'waiting' && mr.status !== 'declined') fail('Yalnız onay sürecindeki talep geri alınır.');
  await supabase.from('mr_approvals').delete().eq('mr_id', id);
  await supabase.from('mr').update({ status: 'draft', ...touch() }).eq('id', id);
  await audit(supabase, user, 'mr_claim', id);
  revalidatePath(`/app/requisitions/${id}`);
  ok('Talep düzenleme için geri alındı; onay zinciri sıfırlandı.');
}

/** Onaylı talebe revizyon: başlık aynı, yeni revizyonun satır listesi boş başlar. */
export async function revise(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!;
  const { data: mr } = await supabase.from('mr').select('rev, status').eq('id', id).single();
  if (mr?.status !== 'approved') fail('Yalnız onaylı talep revize edilir.');
  await supabase.from('mr_approvals').delete().eq('mr_id', id);
  await supabase.from('mr').update({ status: 'draft', rev: (mr?.rev ?? 0) + 1, ...touch() }).eq('id', id);
  await audit(supabase, user, 'mr_revise', id, { rev: (mr?.rev ?? 0) + 1 });
  revalidatePath(`/app/requisitions/${id}`);
  ok(`Rev ${(mr?.rev ?? 0) + 1} açıldı. Yeni revizyonun kalemlerini ekleyip onaya gönderin.`);
}

export async function closeMr(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!;
  const { error } = await supabase.from('mr').update({ status: 'closed', ...touch() }).eq('id', id);
  if (error) fail(error);
  await audit(supabase, user, 'mr_close', id, { reason: str(f, 'reason') });
  revalidatePath(`/app/requisitions/${id}`);
  ok('Talep kapatıldı.');
}

/** Blokaj (zorunlu not): talep onaya çıkamaz ve siparişe dönüşemez. */
export async function toggleBlock(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, on = str(f, 'on') === '1';
  if (on && !str(f, 'block_note')) fail('Blokaj notu zorunlu.');
  await supabase.from('mr').update({ blocked: on, block_note: on ? str(f, 'block_note') : null, ...touch() }).eq('id', id);
  await audit(supabase, user, on ? 'mr_block' : 'mr_unblock', id, { note: str(f, 'block_note') });
  revalidatePath(`/app/requisitions/${id}`);
  ok(on ? 'Talep bloke edildi.' : 'Blokaj kaldırıldı.');
}
