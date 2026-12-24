'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail, ok } from '@/lib/fail';
import { num, str } from '@/lib/form';
import { audit } from '@/lib/audit';
import { monthOf } from '@/lib/camp';
import { readTable } from '@/lib/paste';
import { months, TRADES } from '@/lib/people-plan';
import { tradeNames } from '@/lib/people-plan-server';
import { todayIst } from '@/lib/supply-chain-server';
import { tx } from '@/lib/tx';

const refresh = () => { for (const p of ['/app/hr/headcount', '/app/hr/recruitment', '/app/hr/moves', '/app/it/moves', '/app/camp/moves']) revalidatePath(p); };
/** A row rule that lets nothing through returns no row and no error: say so. */
const must = (r: { data: unknown; error: { message: string } | null }) => { if (r.error) fail(r.error.message); if (!r.data || (Array.isArray(r.data) && !r.data.length)) fail(tx('You do not have permission for this action.')); };
const back = (f: FormData, to: string) => { const v = str(f, 'back'); return v && /^\/app\/(hr|it|camp)(\/|\?|$)/.test(v) ? v : to; };

// ── Headcount plan ──
export async function savePlan(f: FormData) {
  const { supabase, user } = await requireActive();
  const project = str(f, 'project_id'), text = str(f, 'paste'), first = monthOf(todayIst()), list = months(first, 12);
  let rows: { project_id: string | null; trade: string; month: string; planned: number }[] = []; const unknown: string[] = [];
  if (text) {
    // First column the trade, then one column per month, beginning with this month unless the title row says otherwise.
    const { lines } = readTable(text, []), names = tradeNames(), low = (v: string) => v.trim().toLocaleLowerCase('tr'), trade = (v: string) => TRADES.concat('general').find((t) => t === v.trim().toLowerCase() || low(names(t)) === low(v));
    const read = (v: string) => { const m = /^(\d{1,2})[./-](\d{4})$/.exec(v.trim()) ?? /^(\d{4})-(\d{1,2})/.exec(v.trim()); return m ? (m[1].length === 4 ? `${m[1]}-${m[2].padStart(2, '0')}-01` : `${m[2]}-${m[1].padStart(2, '0')}-01`) : null; };
    const head = (lines[0] ?? []).slice(1).map(read), dated = head.some(Boolean);
    for (const l of dated ? lines.slice(1) : lines) { const t = trade(l[0] ?? ''); if (!t) { if (l[0]) unknown.push(l[0]); continue; } l.slice(1).forEach((v, i) => { const month = dated ? head[i] : list[i], n = Number(v.replace(/[.\s]/g, '')); if (month && v && Number.isInteger(n) && n >= 0) rows.push({ project_id: project, trade: t, month, planned: n }); }); }
    if (!rows.length) fail(unknown.length ? tx('These trades are not known: {t}', { t: unknown.slice(0, 5).join(', ') }) : tx('No numbers found. First column: the trade; then one column per month.'));
  } else rows = [...f.keys()].flatMap((k) => { const m = /^n_([a-z_]+)_(\d{4}-\d{2}-01)$/.exec(k), n = m ? num(f, k) : null; return m && n !== null ? [{ project_id: project, trade: m[1], month: m[2], planned: n }] : []; });
  rows = [...new Map(rows.map((r) => [`${r.trade}|${r.month}`, r])).values()];
  if (!project || !rows.length) fail(tx('Enter at least one number.'));
  must(await supabase.from('hr_headcount').upsert(rows, { onConflict: 'project_id,trade,month' }).select('trade'));
  await audit(supabase, user, 'headcount_plan', project!, { n: rows.length });
  refresh();
  ok([tx('The plan is saved: {n} numbers.', { n: rows.length }), unknown.length ? tx('Left out, trade not known: {t}', { t: unknown.slice(0, 5).join(', ') }) : ''].filter(Boolean).join(' '), `/app/hr/headcount?p=${project}`);
}

// ── Recruitment ──
export async function askPeople(f: FormData) {
  const { supabase, user } = await requireActive();
  const title = str(f, 'title'), needed = str(f, 'needed_on');
  if (!title || !needed) fail(tx('Say which job it is and from which day the people are needed.'));
  const { data: known } = await supabase.from('hr_trade_titles').select('trade').eq('title', title!).maybeSingle();
  const r = await supabase.from('hr_openings').insert({ title, trade: known?.trade ?? null, project_id: str(f, 'project_id'), unit_id: str(f, 'unit_id'), people: num(f, 'people') ?? 1, needed_on: needed, reason: str(f, 'reason') ?? 'new', detail: str(f, 'detail') }).select('id, number');
  must(r);
  const row = (r.data as { id: string; number: string }[])[0];
  await audit(supabase, user, 'opening_create', row.id, { number: row.number });
  refresh();
  ok(tx('{n} is with Human Resources now. You hear when it is decided.', { n: row.number }), `/app/hr/recruitment?id=${row.id}`);
}
export async function saveOpening(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id')!, status = str(f, 'status');
  const row = status === 'open' ? { status, owner_id: str(f, 'owner_id') } : status === 'cancelled' ? { status, answer: str(f, 'answer') } : status === 'filled' ? { status } : { people: num(f, 'people') ?? 1, needed_on: str(f, 'needed_on'), owner_id: str(f, 'owner_id'), detail: str(f, 'detail') };
  must(await supabase.from('hr_openings').update(row).eq('id', id).select('id'));
  await audit(supabase, user, 'opening_change', id, { status });
  refresh();
  ok(status === 'open' ? tx('The search has begun; the person who asked was told.') : status === 'cancelled' ? tx('Turned down; the person who asked was told.') : tx('Saved'), back(f, `/app/hr/recruitment?id=${id}`));
}
export async function addCandidates(f: FormData) {
  const { supabase } = await requireActive();
  const opening = str(f, 'opening_id'), source = str(f, 'source') ?? 'other', rows = (str(f, 'names') ?? '').split('\n').map((l) => l.split(/[\t;]/).map((x) => x.trim())).filter((l) => l[0]).map(([name, phone]) => ({ opening_id: opening, name, phone: phone || null, source }));
  if (!rows.length) fail(tx('Write the names, one per line.'));
  must(await supabase.from('hr_candidates').insert(rows).select('id'));
  refresh();
  ok(tx('{n} candidates added.', { n: rows.length }), back(f, `/app/hr/recruitment?id=${opening}`));
}
export async function moveCandidate(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'id')!, stage = str(f, 'stage'), note = str(f, 'note'), start = str(f, 'start_on');
  if (stage === 'hired' && start) {
    const { data, error } = await supabase.rpc('hr_hire', { p_candidate: id, p_start: start, p_reg_no: str(f, 'reg_no') });
    if (error) fail(error.message);
    refresh(); revalidatePath('/app/hr');
    ok(data ? tx('The personnel card is ready. The start is on the list of joiners now.') : tx('Saved'), back(f, '/app/hr/recruitment'));
  }
  must(await supabase.from('hr_candidates').update({ ...(stage ? { stage, refused_by: stage === 'refused' ? str(f, 'refused_by') ?? 'us' : null } : {}), ...(f.has('note') ? { note } : {}) }).eq('id', id).select('id'));
  refresh();
  ok(tx('Saved'), back(f, '/app/hr/recruitment'));
}

// ── Joiners and leavers ──
export async function tickMove(f: FormData) {
  const { supabase, user } = await requireActive();
  const employee = str(f, 'employee_id'), rule = str(f, 'rule_id'), off = str(f, 'what') === 'undo';
  must(off ? await supabase.from('hr_move_done').delete().eq('employee_id', employee).eq('rule_id', rule).select('rule_id')
    : await supabase.from('hr_move_done').upsert({ employee_id: employee, rule_id: rule, done_on: str(f, 'done_on') ?? todayIst(), done_by: user.id, note: str(f, 'note') }, { onConflict: 'employee_id,rule_id' }).select('rule_id'));
  await audit(supabase, user, off ? 'move_undo' : 'move_done', `${employee}:${rule}`);
  refresh();
  ok(off ? tx('Open again.') : tx('Done.'), back(f, '/app/hr/moves'));
}
export async function saveMoveRule(f: FormData) {
  const { supabase, user } = await requireActive();
  const id = str(f, 'id'), days = num(f, 'days') ?? 0;
  if (str(f, 'what') === 'delete') must(await supabase.from('hr_move_rules').delete().eq('id', id).select('id'));
  else if (id) must(await supabase.from('hr_move_rules').update({ days, dept: str(f, 'dept'), who: str(f, 'who') }).eq('id', id).select('id'));
  else { const title = str(f, 'title'); if (!title) fail(tx('Write what has to be done.')); must(await supabase.from('hr_move_rules').insert({ kind: str(f, 'kind') ?? 'join', title, days, dept: str(f, 'dept') ?? 'hr', who: str(f, 'who') ?? 'all', sort: 50 }).select('id')); }
  await audit(supabase, user, 'move_rule', id ?? 'new');
  refresh();
  ok(tx('Saved'), back(f, '/app/hr/moves?rules=1'));
}
