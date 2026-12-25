'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { bool, moneyIn, num, str } from '@/lib/form';
import { audit } from '@/lib/audit';
import { fmtNum } from '@/lib/format';
import { letterText, type LetterData, type Purpose } from '@/lib/claims';
import { loadClaimMoney } from '@/lib/claims-server';
import { createMail } from '@/lib/dcc-mail';
import { dccAct } from '@/lib/dcc-server';
import { DCC_BASE, DCC_MOD } from '@/lib/dcc';
import { tx } from '@/lib/tx';

const refresh = () => revalidatePath('/app/contracts', 'layout');
const pick = (f: FormData, keys: string[]) => Object.fromEntries(keys.map((k) => [k, str(f, k)]));
/** A row rule that lets nothing through returns no row and no error: say so. */
const must = (r: { data: unknown; error: { message: string } | null }) => { if (r.error) fail(r.error.message); if (!r.data || (Array.isArray(r.data) && !r.data.length)) fail(tx('You do not have permission for this action.')); };

// ── Claims ──
async function newEvent(supabase: any, row: { project_id: string; title: string; description: string | null; origin: string; origin_ref?: string | null; aware_date: string }) {
  const { data: number, error } = await supabase.rpc('fin_next', { p_project: row.project_id, p_prefix: 'CE', p_width: 4 });
  if (error) fail(error.message);
  const r = await supabase.from('fin_change_events').insert({ ...row, number, scope: 'tbd', ce_type: 'owner_change' }).select('id').maybeSingle();
  must(r);
  return (r.data as { id: string }).id;
}
export async function openClaim(f: FormData) {
  const { supabase } = await requireActive();
  const project_id = str(f, 'project_id'), title = str(f, 'title'), aware_date = str(f, 'aware_date');
  if (!project_id || !title || !aware_date) return fail(tx('Project, title and the day we became aware are required.'));
  const id = await newEvent(supabase, { project_id, title, aware_date, description: str(f, 'description'), origin: str(f, 'origin') ?? 'SITE' });
  refresh();
  ok(tx('Claim opened. The clock is running.'), `/app/contracts/claims/${id}`);
}
/** A change event that had no awareness date: from now on its notice period is followed. */
export async function startClock(f: FormData) {
  const { supabase } = await requireActive();
  must(await supabase.from('fin_change_events').update({ aware_date: str(f, 'aware_date') }).eq('id', str(f, 'id')!).select('id'));
  refresh();
  ok(tx('The clock is running.'));
}
/** The change event becomes a claim file: when we became aware, who is in charge, the clause and what happened. */
export async function saveClaim(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, aware = str(f, 'aware_date');
  if (aware) must(await supabase.from('fin_change_events').update({ aware_date: aware, eot_days: num(f, 'eot_days') ?? 0 }).eq('id', id).select('id'));
  must(await supabase.from('ct_claims').upsert({ event_id: id, ...pick(f, ['clause', 'facts', 'owner_id', 'started_on', 'effects_end_on']), continuing: bool(f, 'continuing') }, { onConflict: 'event_id' }).select('event_id'));
  await audit(supabase, user, 'claim_save', id);
  refresh();
  ok(tx('Saved'));
}
/** A letter that went out by another way: its date stops the clock, its number stays in the file. */
export async function stampStep(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, step = str(f, 'step') as Purpose | 'answer', on = str(f, 'on'), ref = str(f, 'ref');
  if (!on) return fail(tx('Enter the date.'));
  const { data: e } = await supabase.from('fin_change_events').select('claim_status, aware_date').eq('id', id).maybeSingle();
  if (!e) return fail(tx('Record not found'));
  if (step === 'notice') {
    if (e.aware_date && on < e.aware_date) fail(tx('The notice cannot be before the day we became aware.'));
    must(await supabase.from('fin_change_events').update({ notice_date: on, ...(e.claim_status === 'none' ? { claim_status: 'notified' } : {}) }).eq('id', id).select('id'));
  } else {
    const col = { detail: 'submitted_on', update: 'last_update_on', final: 'final_on', answer: 'answered_on' }[step as 'detail'];
    if (!col) return fail(tx('Record not found'));
    must(await supabase.from('ct_claims').upsert({ event_id: id, [col]: on, ...(step === 'answer' ? { answer: str(f, 'answer') } : {}) }, { onConflict: 'event_id' }).select('event_id'));
    if (step === 'detail' && ['none', 'notified'].includes(e.claim_status)) must(await supabase.from('fin_change_events').update({ claim_status: 'submitted' }).eq('id', id).select('id'));
  }
  if (ref) { const { error } = await supabase.from('ct_evidence').insert({ event_id: id, kind: 'letter', label: ref, happened_on: on }); if (error) fail(error.message); }
  await audit(supabase, user, 'claim_step', id, { step, on, ref });
  refresh();
  ok(tx('Date saved'));
}
export async function setResult(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, claim_status = str(f, 'claim_status') ?? 'under_review';
  must(await supabase.from('fin_change_events').update({ claim_status, eot_granted_days: num(f, 'eot_granted_days') ?? 0 }).eq('id', id).select('id'));
  await audit(supabase, user, 'claim_result', id, { claim_status });
  refresh();
  ok(tx('Saved'));
}
/** Ticked days of the site record become evidence. */
export async function addDaysAsEvidence(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!, rows = f.getAll('day').map((v) => { const [ref_id, happened_on, ...label] = v.toString().split('|'); return { event_id: id, kind: 'daily_report', ref_id, happened_on, label: label.join('|').slice(0, 300) }; });
  if (!rows.length) fail(tx('Tick at least one day.'));
  const { data: have } = await supabase.from('ct_evidence').select('ref_id').eq('event_id', id).eq('kind', 'daily_report');
  const old = new Set((have ?? []).map((h) => h.ref_id)), fresh = rows.filter((r) => !old.has(r.ref_id));
  if (fresh.length) must(await supabase.from('ct_evidence').insert(fresh).select('id'));
  refresh();
  ok(tx('{n} days added to the file', { n: fresh.length }));
}
export async function addEvidence(f: FormData) {
  const { supabase } = await requireActive();
  must(await supabase.from('ct_evidence').insert({ event_id: str(f, 'id'), kind: str(f, 'kind') ?? 'other', label: str(f, 'label') ?? '', happened_on: str(f, 'happened_on') }).select('id'));
  refresh();
  ok(tx('Added to the file'));
}
export async function removeEvidence(f: FormData) {
  const { supabase } = await requireActive();
  must(await supabase.from('ct_evidence').delete().eq('id', str(f, 'evidence_id')!).select('id'));
  refresh();
  ok(tx('Taken out of the file'));
}

/** Writes the first draft of the letter in document control and opens it there. Sending it stops the clock (ct_letters). */
export async function draftLetter(f: FormData) {
  const c = await dccAct(DCC_MOD.mail, 'create'), s = c.supabase;
  const purpose = str(f, 'purpose') as Purpose, id = str(f, 'id')!, lang = str(f, 'lang') === 'en' ? 'en' : 'tr';
  let project = '', d: LetterData;
  if (purpose === 'confirm') {
    const { data: i } = await s.from('ct_instructions').select('*').eq('id', id).maybeSingle();
    if (!i) return fail(tx('Record not found'));
    const { data: t } = await s.from('ct_terms').select('silence_days, silence_means').eq('project_id', i.project_id).order('contract_id').limit(1).maybeSingle();
    project = i.project_id; d = { ...i, title: '', silence_days: t?.silence_days, silence_means: t?.silence_means } as LetterData;
  } else {
    const [{ data: v }, { data: ev }, money] = await Promise.all([s.from('v_ct_claims').select('*').eq('id', id).maybeSingle(), s.from('ct_evidence').select('happened_on, label').eq('event_id', id).order('happened_on').limit(200), loadClaimMoney(s, [id])]);
    if (!v) return fail(tx('Record not found'));
    const m = money.get(id);
    project = v.project_id;
    d = { number: v.number, title: v.title, clause: v.clause, facts: v.facts ?? v.description, aware: v.aware_date, notice: v.notice_date, days: v.eot_days || null, amount: m?.asked ? `${fmtNum(m.asked, 0)} ${m.currency}` : null, evidence: ev ?? [],
      claimDue: v.aware_date && v.claim_days ? new Date(Date.parse(v.aware_date) + v.claim_days * 864e5).toISOString().slice(0, 10) : null };
  }
  const r = await createMail(c, { status: 'draft', project_id: project, mail_type: 'LET', ...letterText(purpose, d, lang), to: [] });
  const { error } = await s.from('ct_letters').insert({ mail_id: r.id, purpose, ...(purpose === 'confirm' ? { instruction_id: id } : { event_id: id }) });
  if (error) { await s.from('dc_mail').delete().eq('id', r.id).eq('status', 'draft'); fail(error.message); }
  refresh();
  redirect(`${DCC_BASE}/mail/new?draft=${r.id}`);
}

// ── Verbal instructions ──
export async function saveInstruction(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id'), row = { ...pick(f, ['project_id', 'given_on', 'given_by', 'given_role', 'place', 'instruction']), affects_cost: bool(f, 'affects_cost'), affects_time: bool(f, 'affects_time') };
  const r = id ? await supabase.from('ct_instructions').update(row).eq('id', id).select('id').maybeSingle() : await supabase.from('ct_instructions').insert({ ...row, created_by: user.id, received_by: user.id }).select('id').maybeSingle();
  must(r);
  refresh();
  ok(id ? tx('Saved') : tx('Instruction recorded. Now put it in writing.'), `/app/contracts/instructions?id=${(r.data as any).id}`);
}
/** Confirmed by another way, answered, withdrawn or cancelled. */
export async function setInstruction(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, status = str(f, 'status')!, on = str(f, 'on');
  if (status === 'sent' && !on) fail(tx('Enter the date.'));
  must(await supabase.from('ct_instructions').update({ status, ...(status === 'sent' ? { confirmed_on: on } : {}), ...(['accepted', 'rejected'].includes(status) ? { answered_on: on, answer_note: str(f, 'answer_note') } : {}) }).eq('id', id).select('id'));
  await audit(supabase, user, 'instruction_status', id, { status, on });
  refresh();
  ok(tx('Saved'));
}
/** The instruction costs time or money: open the change event it belongs to. */
export async function instructionToEvent(f: FormData) {
  const { supabase } = await requireActive();
  const { data: i } = await supabase.from('ct_instructions').select('*').eq('id', str(f, 'id')!).maybeSingle();
  if (!i || i.event_id) return fail(tx('Record not found'));
  const id = await newEvent(supabase, { project_id: i.project_id, title: i.instruction.slice(0, 120), description: i.instruction, origin: 'SI', origin_ref: i.number, aware_date: i.given_on });
  must(await supabase.from('ct_instructions').update({ event_id: id }).eq('id', i.id).select('id'));
  await supabase.from('ct_evidence').insert({ event_id: id, kind: 'instruction', ref_id: i.id, label: `${i.number} · ${i.given_by}`, happened_on: i.given_on });
  refresh();
  ok(tx('Change event opened'), `/app/contracts/claims/${id}`);
}

// ── Terms, papers, disputes ──
export async function saveTerms(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'contract_id')!, silence = num(f, 'silence_days');
  must(await supabase.from('ct_terms').upsert({ contract_id: id, ...pick(f, ['form', 'law', 'forum', 'key_points']), notice_days: num(f, 'notice_days') ?? 28, claim_days: num(f, 'claim_days'), answer_days: num(f, 'answer_days'), confirm_days: num(f, 'confirm_days') ?? 2,
    silence_days: silence, silence_means: silence ? str(f, 'silence_means') ?? 'accepted' : null, delay_rate_pct: num(f, 'delay_rate_pct'), delay_cap_pct: num(f, 'delay_cap_pct'), quantity_limit_pct: num(f, 'quantity_limit_pct'), defects_months: num(f, 'defects_months'), late_pct: num(f, 'late_pct'), stop_days: num(f, 'stop_days') }, { onConflict: 'contract_id' }).select('contract_id'));
  await audit(supabase, user, 'contract_terms', id);
  refresh();
  ok(tx('Saved'), '/app/contracts/terms');
}
export async function savePaper(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id'), amount = moneyIn(f, 'amount'), row = { ...pick(f, ['kind', 'title', 'project_id', 'issuer', 'ref_no', 'person', 'issued_on', 'expires_on', 'consequence', 'owner_id', 'note']), remind_days: num(f, 'remind_days') ?? 45, amount, currency: amount ? str(f, 'currency') ?? 'TRY' : null };
  const r = id ? await supabase.from('ct_papers').update(row).eq('id', id).select('id').maybeSingle() : await supabase.from('ct_papers').insert(row).select('id').maybeSingle();
  must(r);
  refresh();
  ok(tx('Saved'), `/app/contracts/papers?id=${(r.data as any).id}`);
}
export async function renewPaper(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, { data, error } = await supabase.rpc('ct_paper_renew', { p_id: id, p_ref: str(f, 'ref_no'), p_issued: str(f, 'issued_on'), p_expires: str(f, 'expires_on'), p_amount: moneyIn(f, 'amount') });
  if (error) fail(error.message);
  await audit(supabase, user, 'paper_renew', id);
  refresh();
  ok(tx('Renewed. The old paper stays in the history.'), `/app/contracts/papers?id=${data}`);
}
export async function cancelPaper(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!;
  must(await supabase.from('ct_papers').update({ status: 'cancelled' }).eq('id', id).select('id'));
  await audit(supabase, user, 'paper_cancel', id);
  refresh();
  ok(tx('Saved'), '/app/contracts/papers');
}
export async function saveCase(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id'), status = str(f, 'status') ?? 'open';
  const row = { ...pick(f, ['kind', 'our_side', 'other_party', 'subject', 'forum', 'file_no', 'project_id', 'risk', 'lawyer', 'owner_id', 'next_on', 'next_what', 'result']), opened_on: str(f, 'opened_on') ?? undefined, amount: moneyIn(f, 'amount'), currency: str(f, 'currency') ?? 'TRY', provision: moneyIn(f, 'provision'), status, closed_on: status === 'open' ? null : str(f, 'closed_on') };
  if (status !== 'open' && !row.closed_on) fail(tx('Enter the date it ended.'));
  const r = id ? await supabase.from('ct_cases').update(row).eq('id', id).select('id').maybeSingle() : await supabase.from('ct_cases').insert(row).select('id').maybeSingle();
  must(r);
  await audit(supabase, user, 'case_save', (r.data as any).id, { status });
  refresh();
  ok(tx('Saved'), `/app/contracts/cases?id=${(r.data as any).id}`);
}
/** What happened, and at once the next date: the file never stays without one. */
export async function addCaseStep(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  must(await supabase.from('ct_case_steps').insert({ case_id: id, kind: str(f, 'kind') ?? 'note', happened_on: str(f, 'happened_on'), body: str(f, 'body') ?? '' }).select('id'));
  if (str(f, 'next_on')) must(await supabase.from('ct_cases').update({ next_on: str(f, 'next_on'), next_what: str(f, 'next_what') }).eq('id', id).select('id'));
  refresh();
  ok(tx('Added to the file'));
}
