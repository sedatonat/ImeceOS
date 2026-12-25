'use server';
import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { fail, ok } from '@/lib/fail';
import { bool, moneyIn, num, str } from '@/lib/form';
import { recall } from '@/lib/recall';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';

const HOME = '/app/reports/decisions';
const refresh = () => { for (const p of [HOME, '/app/alerts']) revalidatePath(p); };
const list = (f: FormData, name: string) => f.getAll(name).map(String).filter(Boolean);

/** Puts a topic before a board, or corrects one that still waits. */
export async function saveTopic(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id'), amount = moneyIn(f, 'amount');
  if (id) await recall(() => supabase.from('bd_decisions').select('title, reason').eq('id', id));
  const { data, error } = await supabase.rpc('bd_ask', { p: { id, board: str(f, 'board'), title: str(f, 'title'), reason: str(f, 'reason'), project: str(f, 'project_id'), needed_on: str(f, 'needed_on'), amount, currency: amount === null ? null : str(f, 'currency'), link: str(f, 'link') } });
  if (error) fail(error);
  await audit(supabase, user, id ? 'board_topic_change' : 'board_topic', String(data), { title: str(f, 'title') });
  refresh();
  ok(id ? tx('Saved') : tx('The topic is on the list of the board. Its chair and secretary get a message.'), `${HOME}?id=${data}`);
}
/** Plans a meeting, or records that it was held and who was there. */
export async function saveMeeting(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id'), held = bool(f, 'held');
  await recall(() => supabase.from('bd_meetings').select('place, minutes').eq('board_id', str(f, 'board')!));
  const { data, error } = await supabase.rpc('bd_meeting_save', { p: { id, board: str(f, 'board'), on: str(f, 'on'), place: str(f, 'place'), held, present: held ? list(f, 'present') : [], minutes: str(f, 'minutes') } });
  if (error) fail(error);
  await audit(supabase, user, held ? 'board_meeting_held' : 'board_meeting', String(data), { on: str(f, 'on') });
  refresh();
  ok(held ? tx('The meeting is recorded. Now write what became of each topic.') : id ? tx('Saved') : tx('The meeting is planned. The members get a message.'), `${HOME}?m=${data}`);
}
/** What the board made of a topic: decided, not approved, or put off. */
export async function decideTopic(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, result = str(f, 'result') ?? '', meeting = str(f, 'meeting');
  const { error } = await supabase.rpc('bd_decide', { p_id: id, p_result: result, p: { meeting: meeting === 'c' ? null : meeting, on: str(f, 'on'), body: str(f, 'body'), owner: str(f, 'owner'), due: str(f, 'due'), registry: bool(f, 'registry'), against: list(f, 'against') } });
  if (error) fail(error);
  await audit(supabase, user, 'board_decision', id, { result });
  refresh();
  ok(result === 'later' ? tx('The topic stays on the list for the next meeting.') : tx('The decision has its number. Collect the signatures now.'), str(f, 'back') ?? HOME);
}
/** Carried out, open again, registered, withdrawn. */
export async function stepDecision(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, step = str(f, 'step') ?? '';
  const { error } = await supabase.rpc('bd_step', { p_id: id, p_step: step, p: { on: str(f, 'on'), note: str(f, 'note'), due: str(f, 'due') } });
  if (error) fail(error);
  await audit(supabase, user, 'board_step', id, { step });
  refresh();
  ok(tx('Saved'), str(f, 'back') ?? HOME);
}
/** One signature in the decision book. */
export async function signDecision(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id')!, person = str(f, 'person');
  const { error } = await supabase.rpc('bd_sign', { p_id: id, p_person: person, p_on: str(f, 'on') });
  if (error) fail(error);
  await audit(supabase, user, 'board_sign', id, { person });
  refresh();
  ok(tx('Saved'), str(f, 'back') ?? HOME);
}
/** The board itself: name, short code, rhythm, members. */
export async function saveBoard(f: FormData) {
  const { supabase, user } = await requireActive(), id = str(f, 'id'), who = f.getAll('person').map(String), duty = f.getAll('duty').map(String), seen = new Set<string>();
  const members = who.map((person, i) => ({ person, duty: duty[i] || 'member' })).filter((m) => m.person && !seen.has(m.person) && seen.add(m.person));
  if (id) await recall(() => supabase.from('bd_boards').select('name, short, note').eq('id', id));
  const { data, error } = await supabase.rpc('bd_board_save', { p: { id, name: str(f, 'name'), kind: str(f, 'kind'), short: str(f, 'short'), project: str(f, 'project_id'), every: num(f, 'every'), active: id ? bool(f, 'active') : true, note: str(f, 'note'), members } });
  if (error) fail(error);
  await audit(supabase, user, 'board_save', String(data), { name: str(f, 'name'), members: members.length });
  refresh();
  ok(tx('Saved'), `${HOME}?b=${data}`);
}
