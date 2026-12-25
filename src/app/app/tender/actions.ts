'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { between, bool, moneyIn, num, str } from '@/lib/form';
import { audit } from '@/lib/audit';
import { addDays } from '@/lib/claims';
import { offerTotal, parseBill, QUESTIONS, usualTasks } from '@/lib/tender';
import { loadItems, loadTender } from '@/lib/tender-server';
import { todayIst } from '@/lib/day';
import { tx, uiLang } from '@/lib/tx';

const refresh = () => revalidatePath('/app/tender', 'layout');
const pick = <K extends string>(f: FormData, keys: K[]) => Object.fromEntries(keys.map((k) => [k, str(f, k)])) as Record<K, string | null>;
/** A row rule that lets nothing through returns no row and no error: say so. */
const must = (r: { data: unknown; error: { message: string } | null }) => { if (r.error) fail(r.error.message); if (!r.data || (Array.isArray(r.data) && !r.data.length)) fail(tx('You do not have permission for this action.')); };
const home = (id: string) => `/app/tender/${id}`;
const whole = (f: FormData, k: string) => { const v = num(f, k); return v === null ? null : Math.round(v); };
const saveFile = async (s: any, id: string, row: Record<string, unknown>) => must(await s.from('td_files').upsert({ tender_id: id, ...row }, { onConflict: 'tender_id' }).select('tender_id'));

/** The card of a tender: what, for whom, how much, and the dates. New ones open on their own page. */
export async function saveTender(f: FormData) {
  const { supabase, user } = await requireActive();
  let id = str(f, 'id');
  const row = { ...pick(f, ['title', 'client', 'contact', 'due_date', 'note']), amount: moneyIn(f, 'amount'), currency: str(f, 'currency') ?? 'TRY', probability: between(f, 'probability', tx('Chance of winning (%)'), 0, 100) ?? 30 };
  if (!row.title || !row.client) fail(tx('Job name and client are required.'));
  const visit = str(f, 'visit_on'), docs = str(f, 'docs_on');
  if (visit && docs && visit < docs) fail(tx('The site visit cannot be before the day the documents came.'));
  const file = { ...pick(f, ['place', 'lead_id', 'visit_on', 'docs_on', 'questions_by', 'opens_on', 'valid_until', 'starts_on']), kind: str(f, 'kind') ?? 'public', work_type: str(f, 'work_type') ?? 'building', country: str(f, 'country')?.toUpperCase() ?? null, duration_days: whole(f, 'duration_days'), bond_amount: moneyIn(f, 'bond_amount') };
  const r = id ? await supabase.from('crm_tenders').update(row).eq('id', id).select('id').maybeSingle() : await supabase.from('crm_tenders').insert(row).select('id').maybeSingle();
  must(r); id = (r.data as { id: string }).id;
  await saveFile(supabase, id, file);
  await audit(supabase, user, 'tender_save', id);
  refresh();
  ok(tx('Saved'), home(id));
}

// ── To bid or not ──
export async function scoreTender(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, decision = str(f, 'decision');
  const scores = Object.fromEntries(QUESTIONS.map((q) => [q.k, Number(str(f, `s_${q.k}`))]).filter(([, v]) => v));
  await saveFile(supabase, id, { scores, decision_note: str(f, 'decision_note'), ...(decision ? { decision } : {}) });
  if (decision) await audit(supabase, user, 'tender_decide', id, { decision });
  refresh();
  ok(decision === 'go' ? tx('Decided: we bid. The preparation has started.') : decision === 'no_go' ? tx('Decided: we do not bid.') : decision === 'open' ? tx('The decision is open again.') : tx('Saved'), home(id));
}

// ── Getting ready ──
export async function addUsualTasks(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!, t = await loadTender(supabase, id);
  if (!t) return fail(tx('Record not found'));
  const today = todayIst(), day = (before: number) => { if (!t.due_date) return null; const d = addDays(t.due_date, -before); return d < today && t.due_date >= today ? today : d; };
  must(await supabase.from('td_tasks').insert(usualTasks(t.kind).map((x, i) => ({ tender_id: id, kind: x.kind, title: x.title, due_on: day(x.before), owner_id: t.lead_id, sort: i }))).select('id'));
  refresh();
  ok(tx('The usual list is added. Take out what this tender does not ask for.'), home(id));
}
export async function saveTask(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'task_id'), tender = str(f, 'id')!, row = { ...pick(f, ['title', 'due_on', 'owner_id', 'paper_id', 'note']), kind: str(f, 'kind') ?? 'paper', status: str(f, 'status') ?? 'open' };
  if (!row.title) fail(tx('Write what has to be ready.'));
  must(id ? await supabase.from('td_tasks').update(row).eq('id', id).select('id') : await supabase.from('td_tasks').insert({ tender_id: tender, sort: 100, ...row }).select('id'));
  refresh();
  ok(tx('Saved'), home(tender));
}
export async function tickTask(f: FormData) {
  const { supabase } = await requireActive();
  must(await supabase.from('td_tasks').update({ status: str(f, 'status') ?? 'done' }).eq('id', str(f, 'task_id')!).select('id'));
  refresh();
}
const removeRow = async (f: FormData, table: string, said: string) => {
  const { supabase } = await requireActive();
  must(await supabase.from(table).delete().eq('id', str(f, 'row_id')!).select('id'));
  refresh();
  ok(said, str(f, 'back') ?? home(str(f, 'id')!));
};
export async function removeTask(f: FormData) { await removeRow(f, 'td_tasks', tx('Taken out of the list')); }
export async function removeQuestion(f: FormData) { await removeRow(f, 'td_questions', tx('Taken out of the list')); }
export async function removeNote(f: FormData) { await removeRow(f, 'td_notes', tx('Taken out of the list')); }
export async function removeItem(f: FormData) { await removeRow(f, 'td_items', tx('Line deleted')); }

export async function saveQuestion(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'question_id'), tender = str(f, 'id')!, row = { ...pick(f, ['question', 'asked_on', 'answer', 'answered_on']), price_effect: f.get('price_effect') === 'on' };
  if (!row.question) fail(tx('Write the question.'));
  if (row.answer && !row.answered_on) row.answered_on = todayIst();
  must(id ? await supabase.from('td_questions').update(row).eq('id', id).select('id') : await supabase.from('td_questions').insert({ tender_id: tender, ...row }).select('id'));
  refresh();
  ok(tx('Saved'), home(tender));
}
export async function addNote(f: FormData) {
  const { supabase } = await requireActive();
  const tender = str(f, 'id')!, body = str(f, 'body');
  if (!body) fail(tx('Write it in one sentence.'));
  const { data: t } = await supabase.from('td_files').select('project_id').eq('tender_id', tender).maybeSingle();
  must(await supabase.from('td_notes').insert({ tender_id: tender, project_id: t?.project_id ?? null, kind: str(f, 'kind') ?? 'assumption', body }).select('id'));
  refresh();
  ok(tx('Added to the list'), home(tender));
}

// ── Result ──
export async function submitBid(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, amount = moneyIn(f, 'amount');
  if (amount === null) fail(tx('Enter the amount we offered.'));
  must(await supabase.from('crm_tenders').update({ stage: 'submitted', amount, due_date: str(f, 'due_date') ?? todayIst() }).eq('id', id).select('id'));
  await saveFile(supabase, id, pick(f, ['valid_until']));
  await audit(supabase, user, 'tender_submit', id);
  refresh();
  ok(tx('The bid is in. The result is awaited.'), home(id));
}
export async function setResult(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, stage = str(f, 'stage'), reason = str(f, 'reason'), said = str(f, 'lost_reason');
  if (stage !== 'won' && stage !== 'lost') return fail(tx('Say whether we won or lost.'));
  if (stage === 'lost' && !said) fail(tx('For a lost job enter the reason.'));
  await saveFile(supabase, id, { result_on: str(f, 'result_on') ?? todayIst(), reason: stage === 'lost' ? reason ?? 'other' : null, bidders: whole(f, 'bidders'), our_rank: stage === 'won' ? 1 : whole(f, 'our_rank'), winner: stage === 'lost' ? str(f, 'winner') : null, winner_amount: stage === 'lost' ? moneyIn(f, 'winner_amount') : null, lesson: str(f, 'lesson') });
  must(await supabase.from('crm_tenders').update({ stage, probability: stage === 'won' ? 100 : 0, lost_reason: stage === 'lost' ? said : null }).eq('id', id).select('id'));
  await audit(supabase, user, 'tender_result', id, { stage });
  refresh();
  ok(stage === 'won' ? tx('Won. Hand it over to the project next.') : tx('Saved'), home(id));
}
export async function handOver(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, project = str(f, 'project_id');
  if (!project) return fail(tx('Choose the project'));
  const { data, error } = await supabase.rpc('td_hand_over', { p_tender: id, p_project: project, p_budget: bool(f, 'budget') });
  if (error) fail(error.message);
  await audit(supabase, user, 'tender_hand_over', id, { project });
  refresh();
  ok(data ? tx('Handed over. {n} budget lines were written.', { n: data as number }) : tx('Handed over. No budget was written.'), home(id));
}
export async function readNote(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.rpc('td_note_seen', { p_id: str(f, 'note_id')! });
  if (error) fail(error.message);
  refresh();
}

// ── Price ──
export async function pasteBill(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!, { items, skipped } = parseBill(f.get('bill')?.toString() ?? '', uiLang());
  if (!items.length) return fail(tx('No line with a quantity was found. Copy the rows from Excel together with their titles.'));
  if (items.length > 3000) fail(tx('At most 3,000 lines at once.'));
  const { data: last } = await supabase.from('td_items').select('sort').eq('tender_id', id).order('sort', { ascending: false }).limit(1).maybeSingle();
  const from = (last?.sort ?? 0) + 1;
  for (let i = 0; i < items.length; i += 500) must(await supabase.from('td_items').insert(items.slice(i, i + 500).map((x, k) => ({ tender_id: id, sort: from + i + k, ...x }))).select('id'));
  refresh();
  ok(skipped.length ? tx('{n} lines added. {m} rows were left out: {x}', { n: items.length, m: skipped.length, x: skipped.slice(0, 3).map((s) => s.text).join(' · ') }) : tx('{n} lines added', { n: items.length }), `${home(id)}/price`);
}
export async function saveItem(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'item_id'), tender = str(f, 'id')!, next = str(f, 'next');
  const row = { ...pick(f, ['code', 'section', 'description', 'unit', 'work_code', 'source', 'source_note']), qty: num(f, 'qty') ?? 0, labour_hours: num(f, 'labour_hours'), material: num(f, 'material'), machine: num(f, 'machine'), subcontract: num(f, 'subcontract') };
  if (!row.description) fail(tx('Write what the line is.'));
  if (id) must(await supabase.from('td_items').update(row).eq('id', id).select('id'));
  else {
    const { data: last } = await supabase.from('td_items').select('sort').eq('tender_id', tender).order('sort', { ascending: false }).limit(1).maybeSingle();
    must(await supabase.from('td_items').insert({ tender_id: tender, sort: (last?.sort ?? 0) + 1, ...row }).select('id'));
  }
  refresh();
  ok(tx('Saved'), `${home(tender)}/price${next ? `?line=${next}` : ''}`);
}
export async function saveRates(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!;
  await saveFile(supabase, id, { labour_rate: moneyIn(f, 'labour_rate'), overhead_pct: num(f, 'overhead_pct') ?? 0, risk_pct: num(f, 'risk_pct') ?? 0, profit_pct: num(f, 'profit_pct') ?? 0 });
  refresh();
  ok(tx('Saved'), `${home(id)}/price`);
}
/** The total of the bill becomes the amount of the offer. */
export async function useTotal(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!, [t, items] = await Promise.all([loadTender(supabase, id), loadItems(supabase, id)]);
  if (!t) return fail(tx('Record not found'));
  const amount = offerTotal(items, t);
  if (!(amount > 0)) fail(tx('The bill has no price yet.'));
  must(await supabase.from('crm_tenders').update({ amount }).eq('id', id).select('id'));
  refresh();
  ok(tx('The amount of the offer is updated.'), `${home(id)}/price`);
}
/** Prices of a line taken from another tender's bill: the same description and unit. */
export async function copyPrices(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!, from = str(f, 'from');
  if (!from) return fail(tx('Choose the tender to copy from.'));
  const [mine, theirs, a, b] = await Promise.all([loadItems(supabase, id), loadItems(supabase, from), loadTender(supabase, id), loadTender(supabase, from)]);
  if (!a || !b) return fail(tx('Record not found'));
  if (a.currency !== b.currency) fail(tx('The two tenders are in different currencies.'));
  const key = (x: { description: string; unit: string | null }) => `${x.description.toLocaleLowerCase('tr').replace(/\s+/g, ' ').trim()}|${(x.unit ?? '').toLocaleLowerCase('tr')}`;
  const by = new Map(theirs.filter((x) => [x.labour_hours, x.material, x.machine, x.subcontract].some((v) => v !== null)).map((x) => [key(x), x]));
  const todo = mine.filter((x) => [x.labour_hours, x.material, x.machine, x.subcontract].every((v) => v === null) && by.has(key(x)));
  for (let i = 0; i < todo.length; i += 20) for (const r of await Promise.all(todo.slice(i, i + 20).map((x) => { const p = by.get(key(x))!; return supabase.from('td_items').update({ labour_hours: p.labour_hours, material: p.material, machine: p.machine, subcontract: p.subcontract, work_code: x.work_code ?? p.work_code, source: 'estimate', source_note: b.title.slice(0, 300) }).eq('id', x.id).select('id'); }))) must(r);
  refresh();
  ok(todo.length ? tx('{n} lines were priced from {t}', { n: todo.length, t: b.title }) : tx('No unpriced line has the same description and unit there.'), `${home(id)}/price`);
}

/** What one unit of a bid line really costs. The next bid shows it beside its lines. */
export async function saveActual(f: FormData) {
  const { supabase } = await requireActive(), cost = moneyIn(f, 'unit_cost'), qty = num(f, 'qty');
  if (cost === null || cost < 0) fail(tx('Enter the cost of one unit.'));
  must(await supabase.from('td_actuals').upsert({ item_id: str(f, 'item'), unit_cost: cost, qty, source: str(f, 'source') ?? 'typed', note: str(f, 'note'), on_day: str(f, 'on_day') ?? todayIst() }, { onConflict: 'item_id' }).select('item_id'));
  refresh();
}
export async function dropActual(f: FormData) {
  const { supabase } = await requireActive();
  must(await supabase.from('td_actuals').delete().eq('item_id', str(f, 'item')!).select('item_id'));
  refresh();
}
