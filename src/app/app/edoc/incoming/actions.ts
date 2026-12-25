'use server';
import { revalidatePath } from 'next/cache';
import { readUbl } from '@/lib/edoc/read-ubl';
import { askInbox, runQueue } from '@/lib/edoc/service';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { moneyIn, num, str } from '@/lib/form';
import { audit } from '@/lib/audit';
import { tx } from '@/lib/tx';

const HOME = '/app/edoc/incoming';
const refresh = () => { for (const p of [HOME, '/app/cost/invoices', '/app/cost/cash-weeks']) revalidatePath(p); };

/** Right: the invoice record is opened from it, so nobody types it again. */
export async function takeInvoice(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, p = { vendor: str(f, 'vendor'), po: str(f, 'po'), project: str(f, 'project'), net: moneyIn(f, 'net'), vat: moneyIn(f, 'vat'), due: str(f, 'due'), note: str(f, 'note') };
  const { data, error } = await supabase.rpc('edoc_take', { p_inbox: id, p });
  if (error) fail(error);
  await audit(supabase, user, 'incoming_invoice_recorded', id, { invoice: data, ...p });
  const { data: org } = await supabase.rpc('current_org');
  await runQueue(supabase, org);
  refresh();
  ok(tx('The invoice is recorded and goes on to matching and approval.'), `${HOME}?id=${id}`);
}
export async function objectInvoice(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, note = str(f, 'note');
  const { error } = await supabase.rpc('edoc_object', { p_inbox: id, p_note: note });
  if (error) fail(error);
  await audit(supabase, user, 'incoming_invoice_objected', id, { note });
  const { data: org } = await supabase.rpc('current_org');
  await runQueue(supabase, org);
  refresh();
  ok(tx('The objection is recorded.'), `${HOME}?id=${id}&v=objected`);
}
/** Files saved from the portal of the tax office. Each one is read here; the ones that are not e-invoices are named. */
export async function loadFiles(f: FormData) {
  const { supabase, user } = await requireActive(), files = f.getAll('files').filter((x): x is File => x instanceof File && x.size > 0), received = str(f, 'received');
  if (!files.length) fail(tx('Choose at least one file.'));
  let added = 0, twice = 0; const bad: string[] = [];
  for (const file of files.slice(0, 100)) {
    const xml = file.size > 5e6 ? '' : await file.text(), head = readUbl(xml);
    if (!head) { bad.push(file.name); continue; }
    const { data, error } = await supabase.rpc('edoc_add', { p: { ...head, received, xml } });
    if (error) fail(`${file.name}: ${tx(error.message)}`);
    if (data) added++; else twice++;
  }
  await audit(supabase, user, 'incoming_files', String(added), { files: files.length, twice, bad: bad.length });
  refresh();
  const said = [added ? tx('{n} documents added.', { n: added }) : '', twice ? tx('{n} were here already.', { n: twice }) : '', bad.length ? tx('Not an e-invoice file: {f}', { f: bad.slice(0, 5).join(', ') }) : ''].filter(Boolean).join(' ');
  if (!added && bad.length) fail(said);
  ok(said, HOME);
}
/** Asks the provider for what arrived since the last time. */
export async function fetchNow() {
  const { supabase } = await requireActive(), { data: org } = await supabase.rpc('current_org');
  if (!(await supabase.rpc('has_perm', { p_org: org, p_key: 'edoc.inbox.answer' })).data) fail(tx('You do not have permission for this action.'));
  const got = await askInbox(supabase, org);
  if (!got) fail(tx('The provider can only be asked with the server key (SUPABASE_SERVICE_ROLE_KEY).'));
  const { received, errors } = got!;
  refresh();
  if (errors.length) fail(errors[0]);
  ok(received ? tx('{n} documents added.', { n: received }) : tx('Nothing new.'), HOME);
}
