'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { audit } from '@/lib/audit';
import { askForCode, codeStates, CODE_SOURCE, type CodeAnswer, type CodeRequest } from '@/lib/material-code';
import { MASTERS } from '@/lib/master';
import { readNumber } from '@/lib/form-number';
import { fillSiteInfo } from '@/lib/site-code';
import { redirect } from 'next/navigation';
import { tx } from '@/lib/tx';

/** What a company writes next to a code. Code, name and status come from the site. */
const OWN_FIELDS = new Set(['group_code', 'unit', 'min_stock_qty', 'size_info', 'color', 'supplier_part_no', 'official_unit', 'third_party_code', 'classification_1', 'classification_2']);

type Client = Awaited<ReturnType<typeof requireActive>>['supabase'];
/** The organisation, if the person may change stock codes in it. */
async function mayChange(supabase: Client): Promise<string | null> {
  const { data: org } = await supabase.rpc('current_org');
  const { data } = await supabase.rpc('has_perm', { p_org: org, p_key: 'anaveri.stock_codes.change' });
  return data ? org : null;
}
const text = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);

/** One question to malzemekodu.com. Answers the form on the page; writes nothing here. */
export async function requestCode(asked: CodeRequest): Promise<CodeAnswer & { owned?: boolean }> {
  const { supabase } = await requireActive();
  const org = await mayChange(supabase);
  if (!org) return { status: 'failed', message: tx('You do not have permission for this action.') };
  const about = text(asked?.text, 500);
  if (about.length < 2) return { status: 'failed', message: tx('Describe the material') };
  const { data: company } = await supabase.from('organizations').select('name').eq('id', org).maybeSingle();
  const details = Object.fromEntries(Object.entries(asked.details ?? {}).slice(0, 30).map(([k, v]) => [text(k, 120), text(v, 120)]));
  const answer = await askForCode({ text: about, product: text(asked.product, 200) || undefined, details, confirm: asked.confirm === true }, text(company?.name, 200) || 'ImeceOS');
  if (answer.status !== 'ready') return answer;
  const { data: own } = await supabase.from('stock_codes').select('code').eq('code', answer.code).maybeSingle();
  return { ...answer, owned: !!own };
}

/** Writes a code the site gave, with what the company adds of its own. The site is asked once more, so that no other code gets in. */
export async function saveRequestedCode(f: FormData) {
  const { supabase, user } = await requireActive();
  if (!(await mayChange(supabase))) fail(tx('You do not have permission for this action.'));
  const code = text(f.get('code'), 7), description = text(f.get('description'), 300), unit = text(f.get('site_unit'), 10);
  if (!/^[0-9A-Z]{7}$/.test(code) || !description) fail(tx('The operation could not be completed.'));
  const own: Record<string, string | number | null> = {};
  for (const fd of MASTERS.find((m) => m.key === 'stok')!.fields.filter((x) => OWN_FIELDS.has(x.key))) {
    const v = text(f.get(fd.key), 300);
    if (v) own[fd.key] = fd.type === 'num' ? readNumber(v) : v;
  }
  const { states, error: silent } = await codeStates([code]);
  if (!states) fail(silent);
  const status = states.get(code);
  if (status !== 'approved' && status !== 'draft') fail(tx('{code} is not a code of malzemekodu.com. Leave the code empty; it comes by itself.', { code }));
  // A unit this company does not use stays empty; the person chooses one on the form.
  const { data: known } = unit ? await supabase.from('units').select('code').eq('code', unit).maybeSingle() : { data: null };
  const row = { code, description, unit: known ? unit : null, ...own, status, attributes: { source: CODE_SOURCE } };
  const { error } = await supabase.from('stock_codes').insert(row);
  if (error) fail(error);
  await audit(supabase, user, 'master_save', 'stock_codes', row);
  if (status === 'approved') await fillSiteInfo(supabase, [code]); // full code and label numbers; the list offers it again if this fails
  revalidatePath('/app/master-data');
  ok(tx('{code} was added to your stock codes.', { code }), `/app/master-data?t=stok&q=${code}&e=${code}`);
}

/** Asks what became of the codes that waited for approval. */
export async function refreshRequestedCodes() {
  const { supabase, user } = await requireActive();
  if (!(await mayChange(supabase))) fail(tx('You do not have permission for this action.'));
  const { data } = await supabase.from('stock_codes').select('code').eq('status', 'draft').eq('attributes->>source', CODE_SOURCE).order('code').limit(100);
  const codes = (data ?? []).map((r) => r.code as string);
  if (!codes.length) ok(tx('No code is waiting for approval.'));
  const { states, error } = await codeStates(codes);
  if (!states) fail(error);
  const count = { approved: 0, closed: 0 };
  for (const status of ['approved', 'closed'] as const) {
    const now = codes.filter((c) => states.get(c) === status);
    if (!now.length) continue;
    const { data: saved, error: refused } = await supabase.from('stock_codes').update({ status }).in('code', now).eq('status', 'draft').select('code');
    if (refused) fail(refused);
    count[status] = saved?.length ?? 0;
    if (status === 'approved') await fillSiteInfo(supabase, (saved ?? []).map((r) => r.code as string));
  }
  if (count.approved + count.closed) await audit(supabase, user, 'master_save', 'stock_codes', { source: CODE_SOURCE, ...count });
  revalidatePath('/app/master-data');
  ok(tx('{approved} approved, {closed} refused and closed, {waiting} still waiting.', { ...count, waiting: codes.length - count.approved - count.closed }));
}

/** The label sheet of the ticked stock codes. */
export async function printLabels(f: FormData) {
  await requireActive();
  const codes = f.getAll('sel').map(String).slice(0, 200);
  if (!codes.length) fail(tx('Select the materials first.'));
  redirect(`/api/material-label?codes=${encodeURIComponent(codes.join(','))}`);
}

/** Asks the site again about one code: its category may have been corrected there. */
export async function refreshSiteCode(f: FormData) {
  const { supabase } = await requireActive();
  if (!(await mayChange(supabase))) fail(tx('You do not have permission for this action.'));
  const code = text(f.get('code'), 7);
  const { error, missing } = await fillSiteInfo(supabase, [code]);
  if (error) fail(error);
  revalidatePath(`/app/master-data/code/${code}`);
  ok(missing ? tx('malzemekodu.com has no approved material with this code.') : tx('Updated from malzemekodu.com.'), `/app/master-data/code/${code}`);
}
