'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { audit } from '@/lib/audit';
import { askForCode, codeStates, CODE_SOURCE, type CodeAnswer, type CodeRequest } from '@/lib/material-code';
import { tx } from '@/lib/tx';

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

export async function saveRequestedCode(f: FormData) {
  const { supabase, user } = await requireActive();
  if (!(await mayChange(supabase))) fail(tx('You do not have permission for this action.'));
  const code = text(f.get('code'), 7), description = text(f.get('description'), 300), unit = text(f.get('unit'), 10);
  if (!/^[0-9A-Z]{7}$/.test(code) || !description) fail(tx('The operation could not be completed.'));
  // A unit this company does not use stays empty; the person chooses one on the form.
  const { data: known } = unit ? await supabase.from('units').select('code').eq('code', unit).maybeSingle() : { data: null };
  const row = { code, description, unit: known ? unit : null, status: f.get('approved') ? 'approved' : 'draft', attributes: { source: CODE_SOURCE } };
  const { error } = await supabase.from('stock_codes').insert(row);
  if (error) fail(error);
  await audit(supabase, user, 'master_save', 'stock_codes', row);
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
  }
  if (count.approved + count.closed) await audit(supabase, user, 'master_save', 'stock_codes', { source: CODE_SOURCE, ...count });
  revalidatePath('/app/master-data');
  ok(tx('{approved} approved, {closed} refused and closed, {waiting} still waiting.', { ...count, waiting: codes.length - count.approved - count.closed }));
}
