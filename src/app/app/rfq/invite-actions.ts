'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail, humanError, ok } from '@/lib/fail';
import { todayIst } from '@/lib/day';
import { bool, str } from '@/lib/form';
import { audit } from '@/lib/audit';
import { orgPath } from '@/lib/storage-path';
import { mailReady, sendFirmMails, type FirmMail } from '@/lib/supplier-mail';
import { tx } from '@/lib/tx';

// The invitation board of an RFQ. Who may be invited, reminded or told is decided in the database (0189); the mails leave here.
const again = (id: string) => revalidatePath(`/app/rfq/${id}`);
type Invited = { invited: number; mails: FirmMail[]; skipped: { name: string; why: 'status' | 'expired' | 'nda' }[] };

/** What happened to the mails, in words. */
const post = (m: { sent: number; failed: number }) => [m.sent ? tx('{n} e-mails sent.', { n: m.sent }) : '', m.failed ? (mailReady() ? tx('{n} e-mails could not be sent, the board shows which.', { n: m.failed }) : tx('E-mail is switched off on this site, so nothing was sent. The firms see it when they sign in.')) : ''].filter(Boolean).join(' ');
const left = (r: Invited) => (r.skipped.length ? tx('Left out: {list}.', { list: r.skipped.slice(0, 4).map((x) => `${x.name} (${x.why === 'nda' ? tx('no valid NDA') : x.why === 'expired' ? tx('approval has expired') : tx('not an active vendor')})`).join(', ') + (r.skipped.length > 4 ? ` +${r.skipped.length - 4}` : '') }) : '');

/** A choice of this person that stays until it is changed: whom "Invite all firms" covers, and how the board is drawn. */
export async function keepChoice(key: 'rfq.invite_scope' | 'rfq.invite_view', value: string): Promise<void> {
  const { supabase } = await requireActive();
  await supabase.from('core_choices').upsert({ key, value: value.slice(0, 40) });
}

export async function inviteAll(f: FormData) {
  const { supabase } = await requireActive(), rfq = str(f, 'rfq_id')!, due = str(f, 'due');
  // A request without a last day gets it here, before the invitations name it.
  if (due) {
    if (due < todayIst()) fail(tx('The last day for quotes is in the past.'));
    const { error } = await supabase.from('rfq').update({ due_date: due }).eq('id', rfq).is('due_date', null);
    if (error) fail(error);
  }
  const { data, error } = await supabase.rpc('rfq_invite_all', { p_rfq: rfq, p_scope: str(f, 'scope') === 'all' ? 'all' : 'approved' });
  if (error) fail(error);
  const r = data as Invited, m = await sendFirmMails(supabase, r.mails, 'invite', rfq);
  again(rfq);
  if (!r.invited) fail(left(r) || tx('There is no firm left to invite.'));
  ok([tx('{n} firms invited.', { n: r.invited }), post(m), left(r)].filter(Boolean).join(' '));
}

/** One or more firms, chosen by hand. */
export async function inviteFirms(f: FormData) {
  const { supabase } = await requireActive(), rfq = str(f, 'rfq_id')!, ids = f.getAll('vendor_id').map(String);
  if (!ids.length) fail(tx('Choose at least one firm.'));
  const { data, error } = await supabase.rpc('rfq_invite', { p_rfq: rfq, p_vendors: ids, p_source: 'manual' });
  if (error) fail(error);
  const r = data as Invited, m = await sendFirmMails(supabase, r.mails, 'invite', rfq);
  again(rfq);
  if (!r.invited) fail(left(r) || tx('This firm is already invited.'));
  ok([tx('{n} firms invited.', { n: r.invited }), post(m), left(r)].filter(Boolean).join(' '));
}

/** A person of a firm: the address is kept with the firm, and the invitation goes out to it. Invites the firm if it was not. */
export async function inviteAddress(f: FormData) {
  const { supabase } = await requireActive(), rfq = str(f, 'rfq_id')!, vendor = str(f, 'vendor_id')!;
  const { data: person, error } = await supabase.rpc('sp_account_save', { p_vendor: vendor, p_email: str(f, 'email') ?? '', p_name: str(f, 'name'), p_phone: str(f, 'phone') });
  if (error) fail(error);
  const { data, error: no } = await supabase.rpc('rfq_invite', { p_rfq: rfq, p_vendors: [vendor], p_source: 'list' });
  if (no) fail(no);
  const r = data as Invited;
  if (r.skipped.length) fail(left(r));
  let mails = r.mails;
  if (!r.invited) { const a = await supabase.rpc('rfq_invite_person', { p_rfq: rfq, p_account: person }); if (a.error) fail(a.error); mails = a.data as FirmMail[]; }
  const m = await sendFirmMails(supabase, mails, 'invite', rfq);
  again(rfq);
  ok([r.invited ? tx('The firm is invited.') : tx('The address is saved.'), post(m)].filter(Boolean).join(' '));
}

/** Without a firm: everybody who was asked and owes a price. */
export async function remindFirms(f: FormData) {
  const { supabase } = await requireActive(), rfq = str(f, 'rfq_id')!, ids = f.getAll('vendor_id').map(String);
  const { data, error } = await supabase.rpc('rfq_remind', { p_rfq: rfq, p_vendors: ids.length ? ids : null });
  if (error) fail(error);
  const r = data as { reminded: number; mails: FirmMail[] }, m = await sendFirmMails(supabase, r.mails, 'reminder', rfq);
  again(rfq);
  if (!r.reminded) fail(tx('Nobody to remind: a firm is reminded at most once an hour.'));
  ok([tx('{n} firms reminded.', { n: r.reminded }), post(m)].filter(Boolean).join(' '));
}

/** A line in the talk with one firm, or without a firm an announcement to all of them. Whoever is not on the page gets it as a mail. */
export async function sayToFirm(rfq: string, vendor: string | null, body: string): Promise<{ error?: string }> {
  const { supabase } = await requireActive(), { data, error } = await supabase.rpc('rfq_say', { p_rfq: rfq, p_body: body, p_vendor: vendor });
  if (error) return { error: humanError(error) };
  await sendFirmMails(supabase, (data as { mails: FirmMail[] }).mails, vendor ? 'message' : 'notice', rfq, { text: body });
  return {};
}

/** The same words to all firms of the RFQ. */
export async function announce(f: FormData) {
  const { supabase } = await requireActive(), rfq = str(f, 'rfq_id')!, body = str(f, 'body') ?? '';
  const { data, error } = await supabase.rpc('rfq_say', { p_rfq: rfq, p_body: body, p_vendor: null });
  if (error) fail(error);
  const m = await sendFirmMails(supabase, (data as { mails: FirmMail[] }).mails, 'notice', rfq, { text: body });
  again(rfq);
  ok([tx('All firms of this RFQ can read it now.'), post(m)].filter(Boolean).join(' '), str(f, 'back') ?? undefined);
}

/** Open to everybody: approved firms that were not invited see the RFQ on their page and may join. */
export async function openToAll(f: FormData) {
  const { supabase } = await requireActive(), rfq = str(f, 'rfq_id')!, on = bool(f, 'on');
  const { error } = await supabase.from('rfq').update({ open_to_all: on }).eq('id', rfq);
  if (error) fail(error);
  again(rfq);
  ok(on ? tx('Every firm with a sign-in sees this RFQ now and can join it.') : tx('Only invited firms see this RFQ now.'));
}

/** After the award: every firm sees its own result. */
export async function sendResults(f: FormData) {
  const { supabase } = await requireActive(), rfq = str(f, 'rfq_id')!, { data, error } = await supabase.rpc('rfq_send_results', { p_rfq: rfq });
  if (error) fail(error);
  const r = data as { firms: number; mails: FirmMail[] }, m = await sendFirmMails(supabase, r.mails, 'result', rfq);
  again(rfq);
  ok([tx('{n} firms can see their result now.', { n: r.firms }), post(m)].filter(Boolean).join(' '));
}

/** Somebody who left the firm signs in no more. */
export async function closePerson(f: FormData) {
  const { supabase } = await requireActive(), { error } = await supabase.rpc('sp_account_block', { p_id: str(f, 'id') });
  if (error) fail(error);
  again(str(f, 'rfq_id')!);
  ok(tx('This address can no longer sign in.'));
}

/** Papers of the RFQ. Each is stored on its own: one that fails does not take the others with it. */
export async function addFirmFiles(f: FormData) {
  const { supabase, user } = await requireActive(), rfq = str(f, 'rfq_id')!, files = f.getAll('file').filter((x): x is File => x instanceof File && x.size > 0);
  if (!files.length) fail(tx('Select a file.'));
  let n = 0, bad = '';
  for (const file of files) {
    const path = await orgPath(supabase, `rfq/${rfq}/${Date.now()}-${n}-${file.name.normalize('NFKD').replace(/[^\w.-]+/g, '_').slice(-120)}`), up = await supabase.storage.from('attachments').upload(path, file, { contentType: file.type || 'application/octet-stream' });
    if (up.error) { bad = up.error.message; continue; }
    const { error } = await supabase.from('attachments').insert({ doc_type: 'rfq', doc_id: rfq, category: 'general', file_name: file.name, storage_path: path, size_bytes: file.size, uploaded_by: user.id, for_firms: bool(f, 'share') });
    if (error) { bad = error.message; await supabase.storage.from('attachments').remove([path]); } else n++;
  }
  await audit(supabase, user, 'attach', `rfq:${rfq}`, { files: n });
  again(rfq);
  if (bad) fail(n ? tx('{n} files were added. The others could not be stored: {why}', { n, why: humanError(bad) }) : bad);
  ok(tx('{n} files added.', { n }));
}

/** Whether the firms read a paper of the RFQ. */
export async function shareFile(f: FormData) {
  const { supabase, user } = await requireActive(), rfq = str(f, 'rfq_id')!, on = str(f, 'on') === '1';
  const { data, error } = await supabase.from('attachments').update({ for_firms: on }).eq('id', str(f, 'id') ?? '').eq('doc_type', 'rfq').eq('doc_id', rfq).select('file_name');
  if (error || !data?.length) fail(error ?? tx('You do not have permission for this action.'));
  await audit(supabase, user, 'attachment_share', `rfq:${rfq}`, { file: data![0].file_name, on });
  again(rfq);
}
