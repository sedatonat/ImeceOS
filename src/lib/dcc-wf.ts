import { fail } from '@/lib/fail';
import { audit } from '@/lib/audit';
import { nextNo, expand, companyNames, dccNotify, docEvent, who, type Ctx } from '@/lib/dcc-server';
import { createMail } from '@/lib/dcc-mail';
import { loadCfg, lowest, isReject, outcomeOf, type RSet } from '@/lib/dcc-config';
import { sdReviewed } from '@/lib/dcc-sd';
import { DCC_BASE, today, addDays } from '@/lib/dcc';
import { tx } from './tx';

// Workflow engine (Aconex Workflows): template → steps (stage = parallel group) → document × step rows.
// Rules: the workflow outcome is the "last step outcome" or the "lowest step outcome"; parallel steps finish when "all" or "any" are done;
// after a rejection (last label of the set): continue · return to initiator · terminate. Each document moves at its own pace.

export type WStep = { name: string; stage: number; days: number; participants: string[]; cc?: string[] };
export type WStart = {
  revs: string[]; name?: string | null; note?: string | null; template_id?: string | null; steps: WStep[];
  outcome_rule?: 'final' | 'lowest'; parallel_rule?: 'all' | 'any'; on_reject?: 'continue' | 'return' | 'terminate';
  review_set_id?: string | null; reason_for_issue?: string | null; final_cc?: string[]; return_to_org?: string | null; sd_item_id?: string | null;
  parent?: { review_id: string; doc_step_id: string } | null;
};

const uniq = <T,>(a: T[]) => Array.from(new Set(a));
const stagesOf = (steps: { stage: number; days: number }[]) => uniq(steps.map((x) => x.stage)).sort((a, b) => a - b);
export const totalDays = (steps: { stage: number; days: number }[]) => stagesOf(steps).reduce((a, st) => a + Math.max(...steps.filter((x) => x.stage === st).map((x) => x.days || 0)), 0);

async function setFor(c: Ctx, w: { project_id: string; review_set_id?: string | null }): Promise<RSet | null> {
  const cfg = await loadCfg(c.supabase, w.project_id);
  return cfg.set(w.review_set_id);
}

/** Starts the workflow; opens the steps of the first stage. */
export async function startWorkflow(c: Ctx, x: WStart) {
  const s = c.supabase;
  const revs = uniq(x.revs);
  if (!revs.length) fail(tx('Add documents to the workflow.'));
  const steps = x.steps.filter((st) => st.participants.length);
  if (!steps.length) fail(tx('At least one step and one reviewer are required.'));
  const { data: rv } = await s.from('dc_revisions').select('id, rev, document_id, dc_documents!dc_revisions_document_id_fkey(project_id, number, title, locked)').in('id', revs);
  if (!rv?.length) fail(tx('Documents not found.'));
  const project_id = (rv![0] as any).dc_documents.project_id;
  const { data: busy } = await s.from('dc_wf_doc_steps').select('revision_id, dc_reviews!dc_wf_doc_steps_review_id_fkey!inner(number, status)').in('revision_id', revs).in('status', ['in_progress', 'not_started']).eq('dc_reviews.status', 'active').limit(1);
  if (busy?.length && !x.parent) fail(tx('One of the selected revisions is already in workflow {number}.', { number: (busy[0] as any).dc_reviews?.number }));
  // Participants are resolved first (for visibility and the task list), so a refused start leaves nothing behind.
  // A company with nobody on the system answers by letter or e-mail: its step has no assignee and our document control enters the answer.
  const people = await Promise.all(steps.map(async (v) => Array.from((await expand(s, v.participants)).keys())));
  steps.forEach((v, i) => { if (!people[i].length && !v.participants.some((p) => p.startsWith('o:'))) fail(tx('No user found in step “{step}” (the company has no user or the team has no member).', { step: v.name || tx('Step {n}', { n: i + 1 }) })); });
  const total = totalDays(steps);
  const name = x.name?.trim() || (rv!.length === 1 ? `${(rv![0] as any).dc_documents.number} rev ${rv![0].rev} · ${(rv![0] as any).dc_documents.title}` : tx('{n} documents', { n: rv!.length }));
  const number = await nextNo(s, project_id, c.org, 'WF');
  const due = addDays(today(), total);
  const { data: w, error } = await s.from('dc_reviews').insert({
    project_id, number, title: name, note: x.note ?? null, template_id: x.template_id || null, initiator: c.user.id, initiator_org: c.org.id, due_date: due, original_due: due,
    outcome_rule: x.outcome_rule ?? 'final', parallel_rule: x.parallel_rule ?? 'all', on_reject: x.on_reject ?? 'continue', review_set_id: x.review_set_id || null,
    reason_for_issue: x.reason_for_issue || null, final_cc: x.final_cc ?? [], return_to_org: x.return_to_org || null, sd_item_id: x.sd_item_id || null, vdr_item_id: x.sd_item_id || null,
    parent_review_id: x.parent?.review_id ?? null, parent_doc_step_id: x.parent?.doc_step_id ?? null,
  }).select('id, number, title, project_id, review_set_id, initiator').single();
  if (error) fail(error.message);
  await s.from('dc_review_docs').insert(revs.map((r) => ({ review_id: w!.id, revision_id: r })));
  const { data: st, error: e2 } = await s.from('dc_review_steps').insert(steps.map((v, i) => ({ review_id: w!.id, seq: i + 1, stage: v.stage, name: v.name || tx('Step {n}', { n: i + 1 }), mode: 'any', days: v.days || 1, reviewers: v.participants, cc: v.cc ?? [] }))).select('id, seq, stage, name, days, reviewers').order('seq');
  if (e2) fail(e2.message);
  const rows = revs.flatMap((r) => (st ?? []).map((x2) => ({ review_id: w!.id, step_id: x2.id, revision_id: r, status: 'not_started', assignees: people[x2.seq - 1] ?? [] })));
  const { error: e3 } = await s.from('dc_wf_doc_steps').insert(rows);
  if (e3) fail(e3.message);
  const set = await setFor(c, w!);
  await s.from('dc_revisions').update({ review_status: 'in_review', ...(set?.auto_doc_status && set.entry_doc_status ? { doc_status: set.entry_doc_status } : {}) }).in('id', revs);
  await docEvent(s, (rv ?? []).map((r: any) => ({ document_id: r.document_id, revision_id: r.id, event: 'workflow', detail: `${number} · ${name}`, org_id: c.org.id })));
  const first = Math.min(...(st ?? []).map((x2) => x2.stage));
  await openSteps(c, w!, (st ?? []).filter((x2) => x2.stage === first).map((x2) => x2.id), revs);
  if (x.sd_item_id) await s.from('vdr_items').update({ review_id: w!.id, status: 'in_review' }).eq('id', x.sd_item_id);
  if (x.parent) await s.from('dc_wf_doc_steps').update({ sub_review_id: w!.id }).eq('id', x.parent.doc_step_id);
  await audit(s, c.user, 'dc_wf_start', number, { docs: revs.length, steps: steps.length });
  return w!;
}

/** Opens steps for the selected documents: due date, task, notification. */
async function openSteps(c: Ctx, w: { id: string; number: string; title: string; initiator?: string | null }, stepIds: string[], revs: string[]) {
  const s = c.supabase;
  if (!stepIds.length || !revs.length) return;
  const { data: steps } = await s.from('dc_review_steps').select('id, name, days, seq, reviewers').in('id', stepIds);
  const notify = new Map<string, Set<string>>();
  for (const st of steps ?? []) {
    const due = addDays(today(), st.days || 1);
    const { data: ds } = await s.from('dc_wf_doc_steps').update({ status: 'in_progress', date_in: new Date().toISOString(), date_due: due, original_due: due }).eq('step_id', st.id).in('revision_id', revs).eq('status', 'not_started').select('assignees');
    await s.from('dc_review_steps').update({ status: 'active', started_at: new Date().toISOString(), due_date: due }).eq('id', st.id).neq('status', 'active');
    const users = uniq((ds ?? []).flatMap((d) => d.assignees as string[]));
    const { data: have } = await s.from('dc_review_tasks').select('user_id').eq('step_id', st.id).eq('status', 'pending');
    const add = users.filter((u) => !(have ?? []).some((h) => h.user_id === u));
    if (add.length) await s.from('dc_review_tasks').insert(add.map((u) => ({ review_id: w.id, step_id: st.id, user_id: u })));
    users.forEach((u) => { const x = notify.get(st.id) ?? new Set(); x.add(u); notify.set(st.id, x); });
  }
  for (const [sid, us] of Array.from(notify.entries())) {
    const st = (steps ?? []).find((x) => x.id === sid)!;
    await dccNotify(s, { event: 'dc_review', userIds: Array.from(us), actorId: c.user.id, title: tx('Review · {number} : {step}', { number: w.number, step: st.name }), body: `${w.title}\n${tx('{n} documents · review by {date}.', { n: revs.length, date: addDays(today(), st.days || 1) })}`, link: `${DCC_BASE}/workflows/${w.id}/review?step=${sid}`, rows: [[tx('Workflow'), w.number], [tx('Step'), st.name], [tx('Due by'), addDays(today(), st.days || 1)]] });
  }
  const outside = (steps ?? []).filter((x) => !notify.has(x.id));
  const firm = outside.length ? await companyNames(s) : null;
  for (const st of outside) {
    await dccNotify(s, { event: 'dc_review', userIds: [w.initiator ?? ''], actorId: c.user.id, title: tx('Answer awaited from {company} · {number}', { company: firm!(st.reviewers as string[]), number: w.number }),
      body: `${w.title}\n${tx('Nobody of this company uses the system: send them the documents and enter their answer when it arrives, by {date}.', { date: addDays(today(), st.days || 1) })}`, link: `${DCC_BASE}/workflows/${w.id}/review?step=${st.id}` });
  }
}

/** Reviewer decisions (Document Review › Submit Selected Documents). */
export async function submitDocSteps(c: Ctx, items: { id: string; outcome: string; comment?: string | null }[]) {
  const s = c.supabase;
  if (!items.length) fail(tx('Select documents to submit.'));
  const { data: ds } = await s.from('dc_wf_doc_steps').select('id, review_id, step_id, revision_id, status, assignees').in('id', items.map((i) => i.id));
  const reviews = new Set<string>(), step = (id: string) => (ds ?? []).find((x) => x.id === id);
  // All rows are checked before the first one is written: a decision stored without moving its document on would leave the document stuck in the workflow.
  for (const it of items) {
    const d = step(it.id);
    if (!d || d.status !== 'in_progress') fail(tx('One of the selected documents is no longer open in this step.'));
    if (!(d!.assignees as string[]).includes(c.user.id) && !c.org.is_home) fail(tx('This step is not assigned to you.'));
    if (!it.outcome) fail(tx('Select a review outcome for every document.'));
  }
  for (const it of items) {
    const { error } = await s.from('dc_wf_doc_steps').update({ status: 'completed', outcome: it.outcome, comment: it.comment || null, completed_at: new Date().toISOString(), completed_by: c.user.id }).eq('id', it.id).eq('status', 'in_progress');
    if (error) fail(error.message);
    reviews.add(step(it.id)!.review_id);
  }
  for (const rid of Array.from(reviews)) {
    const revs = uniq((ds ?? []).filter((d) => d.review_id === rid).map((d) => d.revision_id));
    for (const r of revs) await advanceDoc(c, rid, r);
    await closeTasks(c, rid);
    await finishIfDone(c, rid);
  }
}

/** Closes the person's open tasks in this workflow that have no work left. */
async function closeTasks(c: Ctx, reviewId: string) {
  const s = c.supabase;
  const [{ data: tasks }, { data: open }] = await Promise.all([
    s.from('dc_review_tasks').select('id, user_id, step_id').eq('review_id', reviewId).eq('status', 'pending'),
    s.from('dc_wf_doc_steps').select('step_id, assignees').eq('review_id', reviewId).eq('status', 'in_progress'),
  ]);
  const done = (tasks ?? []).filter((t) => !(open ?? []).some((o) => o.step_id === t.step_id && (o.assignees as string[]).includes(t.user_id)));
  if (done.length) await s.from('dc_review_tasks').update({ status: 'done', decided_at: new Date().toISOString() }).in('id', done.map((t) => t.id));
  const { data: steps } = await s.from('dc_review_steps').select('id, status').eq('review_id', reviewId);
  for (const st of steps ?? []) {
    const mine = (await s.from('dc_wf_doc_steps').select('status').eq('step_id', st.id)).data ?? [];
    const next = mine.some((x) => x.status === 'in_progress') ? 'active' : mine.every((x) => x.status !== 'not_started') ? (mine.every((x) => x.status === 'skipped') ? 'skipped' : 'done') : 'pending';
    if (next !== st.status) await s.from('dc_review_steps').update({ status: next, ...(next === 'done' ? { completed_at: new Date().toISOString() } : {}) }).eq('id', st.id);
  }
}

/** Moves one document forward in the workflow. */
export async function advanceDoc(c: Ctx, reviewId: string, revisionId: string) {
  const s = c.supabase;
  const [{ data: w }, { data: steps }, { data: ds }] = await Promise.all([
    s.from('dc_reviews').select('id, number, title, project_id, status, initiator, outcome_rule, parallel_rule, on_reject, review_set_id').eq('id', reviewId).single(),
    s.from('dc_review_steps').select('id, stage, seq').eq('review_id', reviewId).order('seq'),
    s.from('dc_wf_doc_steps').select('id, step_id, status, outcome, completed_at').eq('review_id', reviewId).eq('revision_id', revisionId),
  ]);
  if (!w || w.status !== 'active') return;
  const set = await setFor(c, w);
  const stageOf = (sid: string) => (steps ?? []).find((x) => x.id === sid)?.stage ?? 0;
  const rows = (ds ?? []).map((d) => ({ ...d, stage: stageOf(d.step_id) }));
  const rejected = rows.find((d) => d.status === 'completed' && isReject(set, d.outcome));
  const open = rows.filter((d) => d.status === 'in_progress' || d.status === 'not_started');
  if (rejected && open.length && (w.outcome_rule === 'lowest' || w.on_reject !== 'continue')) {
    await s.from('dc_wf_doc_steps').update({ status: 'terminated' }).in('id', open.map((d) => d.id));
    return finalizeDoc(c, w, revisionId, rejected.outcome!, set, w.on_reject === 'return' ? tx('Rejected; returned to the initiator') : null);
  }
  const inProg = rows.filter((d) => d.status === 'in_progress');
  if (inProg.length) {
    const stage = inProg[0].stage;
    const doneHere = rows.some((d) => d.stage === stage && d.status === 'completed');
    if (w.parallel_rule === 'any' && doneHere) await s.from('dc_wf_doc_steps').update({ status: 'skipped' }).in('id', inProg.map((d) => d.id));
    else return;
  }
  const waiting = rows.filter((d) => d.status === 'not_started');
  if (waiting.length) {
    const next = Math.min(...waiting.map((d) => d.stage));
    return openSteps(c, w, uniq(waiting.filter((d) => d.stage === next).map((d) => d.step_id)), [revisionId]);
  }
  const done = rows.filter((d) => d.status === 'completed' && d.outcome);
  if (!done.length) return finalizeDoc(c, w, revisionId, null, set, null);
  const outcome = w.outcome_rule === 'lowest' ? lowest(set, done.map((d) => d.outcome)) : [...done].sort((a, b) => a.stage - b.stage || String(a.completed_at).localeCompare(String(b.completed_at))).at(-1)!.outcome;
  return finalizeDoc(c, w, revisionId, outcome, set, null);
}

async function finalizeDoc(c: Ctx, w: { id: string; number: string }, revisionId: string, outcome: string | null, set: RSet | null, note: string | null) {
  const s = c.supabase;
  await s.from('dc_review_docs').update({ outcome }).eq('review_id', w.id).eq('revision_id', revisionId);
  const lab = outcomeOf(set, outcome);
  await s.from('dc_revisions').update({ review_code: outcome, review_status: outcome ? 'reviewed' : 'none', ...(set?.auto_doc_status && lab?.doc_status ? { doc_status: lab.doc_status } : {}) }).eq('id', revisionId);
  const { data: r } = await s.from('dc_revisions').select('document_id').eq('id', revisionId).single();
  if (r) await docEvent(s, [{ document_id: r.document_id, revision_id: revisionId, event: 'reviewed', detail: `${w.number} · ${lab ? `${lab.code} ${lab.label}` : tx('no outcome')}${note ? ` · ${note}` : ''}`, org_id: c.org.id }]);
}

/** Closes the workflow when all documents are done: overall outcome, notification, final transmittal, vendor record, parent workflow. */
export async function finishIfDone(c: Ctx, reviewId: string) {
  const s = c.supabase;
  const { count } = await s.from('dc_wf_doc_steps').select('id', { count: 'exact', head: true }).eq('review_id', reviewId).in('status', ['in_progress', 'not_started']);
  if (count) return;
  const { data: w } = await s.from('dc_reviews').select('id, number, title, project_id, status, initiator, initiator_org, review_set_id, final_cc, return_to_org, sd_item_id, vdr_item_id, parent_review_id, parent_doc_step_id').eq('id', reviewId).single();
  if (!w || w.status !== 'active') return;
  const set = await setFor(c, w);
  const { data: docs } = await s.from('dc_review_docs').select('revision_id, outcome, dc_revisions(rev, dc_documents!dc_revisions_document_id_fkey(number, title))').eq('review_id', reviewId);
  const overall = lowest(set, (docs ?? []).map((d) => d.outcome));
  await s.from('dc_reviews').update({ status: 'completed', outcome: overall, completed_at: new Date().toISOString() }).eq('id', reviewId);
  await s.from('dc_review_tasks').update({ status: 'skipped' }).eq('review_id', reviewId).eq('status', 'pending');
  const lab = outcomeOf(set, overall);
  if (w.initiator) await dccNotify(s, { event: 'dc_review_done', userIds: [w.initiator], title: `${tx('Workflow completed · {number}', { number: w.number })}${lab ? ` · ${lab.label}` : ''}`, body: w.title, link: `${DCC_BASE}/workflows/${w.id}`, rows: [[tx('Workflow'), w.number], [tx('Outcome'), lab ? `${lab.code} · ${lab.label}` : '—']] });
  // Final transmittal (Aconex): to the initiator, the extra Cc list and the company receiving the outcome
  const lines = (docs ?? []).map((d: any) => `• ${d.dc_revisions?.dc_documents?.number} rev ${d.dc_revisions?.rev} — ${outcomeOf(set, d.outcome)?.label ?? tx('no outcome')}`).join('\n');
  const to = uniq([...(w.initiator && w.initiator !== c.user.id ? [`u:${w.initiator}`] : []), ...(w.return_to_org && w.return_to_org !== c.org.id ? [`o:${w.return_to_org}`] : [])]);
  const cc = ((w.final_cc ?? []) as string[]).filter((v) => v !== `u:${c.user.id}`);
  if (to.length || cc.length) {
    const reject = isReject(set, overall);
    await createMail(c, {
      project_id: w.project_id, mail_type: 'TRN', subject: tx('Workflow outcome · {number} · {title}', { number: w.number, title: w.title }), purpose: reject ? 'IFR' : 'IFI',
      body: `${tx('Workflow {number} has been completed.', { number: w.number })}\n\n${tx('Overall outcome')}: ${lab ? `${lab.code} · ${lab.label}` : '—'}\n\n${lines}${reject ? `\n\n${tx('Rejected documents must be revised and resubmitted.')}` : ''}`,
      to, cc, revs: (docs ?? []).map((d) => d.revision_id), links: [{ type: 'review', ref: w.id, label: w.number }],
      response_type: reject && w.return_to_org ? 'action' : null, due_date: reject && w.return_to_org ? addDays(today(), 14) : null,
    }).catch(() => null);
  }
  const item = w.sd_item_id ?? w.vdr_item_id;
  if (item) await sdReviewed(c, item, overall, isReject(set, overall), w.id);
  // Sub-workflow: write the outcome to the document on the parent step
  if (w.parent_doc_step_id) await s.from('dc_wf_doc_steps').update({ comment: tx('Outcome of sub-workflow {number}: {outcome}', { number: w.number, outcome: lab?.label ?? '—' }) }).eq('id', w.parent_doc_step_id);
}

// ───────── Initiator tools ─────────
export async function reassignDocSteps(c: Ctx, ids: string[], users: string[]) {
  const s = c.supabase;
  if (!users.length) fail(tx('Select a person.'));
  const { data: ds } = await s.from('dc_wf_doc_steps').select('id, review_id, step_id, status, dc_reviews!dc_wf_doc_steps_review_id_fkey(number, title, initiator_org)').in('id', ids);
  if (!c.org.is_home && (ds ?? []).some((d: any) => d.dc_reviews?.initiator_org !== c.org.id)) fail(tx('Only the initiating company can reassign.'));
  for (const d of ds ?? []) {
    if (d.status !== 'in_progress' && d.status !== 'not_started') continue;
    await s.from('dc_wf_doc_steps').update({ assignees: users }).eq('id', d.id);
    if (d.status === 'in_progress') {
      const { data: have } = await s.from('dc_review_tasks').select('user_id').eq('step_id', d.step_id).eq('status', 'pending');
      const add = users.filter((u) => !(have ?? []).some((h) => h.user_id === u));
      if (add.length) await s.from('dc_review_tasks').insert(add.map((u) => ({ review_id: d.review_id, step_id: d.step_id, user_id: u, via: tx('Reassignment') })));
      await dccNotify(s, { event: 'dc_review', userIds: users, actorId: c.user.id, title: tx('A review was assigned to you · {number}', { number: (d as any).dc_reviews?.number }), body: (d as any).dc_reviews?.title, link: `${DCC_BASE}/workflows/${d.review_id}/review?step=${d.step_id}` });
    }
  }
  for (const rid of uniq((ds ?? []).map((d) => d.review_id))) await closeTasks(c, rid);
}
export async function skipDocSteps(c: Ctx, ids: string[]) {
  const s = c.supabase;
  const { data: ds } = await s.from('dc_wf_doc_steps').select('id, review_id, revision_id, status').in('id', ids).in('status', ['in_progress', 'not_started']);
  await s.from('dc_wf_doc_steps').update({ status: 'skipped', completed_at: new Date().toISOString(), completed_by: c.user.id, comment: tx('Skipped by {who}', { who: who(c) }) }).in('id', (ds ?? []).map((d) => d.id));
  for (const d of ds ?? []) await advanceDoc(c, d.review_id, d.revision_id);
  for (const rid of uniq((ds ?? []).map((d) => d.review_id))) { await closeTasks(c, rid); await finishIfDone(c, rid); }
}
export async function terminateDocs(c: Ctx, reviewId: string, revs: string[]) {
  const s = c.supabase;
  await s.from('dc_wf_doc_steps').update({ status: 'terminated' }).eq('review_id', reviewId).in('revision_id', revs).in('status', ['in_progress', 'not_started']);
  await s.from('dc_revisions').update({ review_status: 'none' }).in('id', revs).eq('review_status', 'in_review');
  await closeTasks(c, reviewId);
  await finishIfDone(c, reviewId);
}
export async function terminateWorkflow(c: Ctx, reviewId: string, reason?: string | null) {
  const s = c.supabase;
  const { data: w } = await s.from('dc_reviews').select('id, initiator_org').eq('id', reviewId).single();
  if (w?.initiator_org !== c.org.id && !c.org.is_home) fail(tx('Only the initiating company can terminate.'));
  await s.from('dc_wf_doc_steps').update({ status: 'terminated' }).eq('review_id', reviewId).in('status', ['in_progress', 'not_started']);
  await s.from('dc_reviews').update({ status: 'terminated', completed_at: new Date().toISOString(), notes: reason ?? null }).eq('id', reviewId);
  await s.from('dc_review_tasks').update({ status: 'skipped' }).eq('review_id', reviewId).eq('status', 'pending');
  const { data: d } = await s.from('dc_review_docs').select('revision_id').eq('review_id', reviewId);
  if (d?.length) await s.from('dc_revisions').update({ review_status: 'none' }).in('id', d.map((x) => x.revision_id)).eq('review_status', 'in_review');
  await s.from('dc_review_steps').update({ status: 'skipped' }).eq('review_id', reviewId).in('status', ['pending', 'active']);
  await audit(s, c.user, 'dc_wf_terminate', reviewId);
}
/** Reviewer delegates the document to someone else. */
export async function delegateDocSteps(c: Ctx, ids: string[], to: string) {
  const s = c.supabase;
  const { data: ds } = await s.from('dc_wf_doc_steps').select('id, review_id, step_id, status, assignees, dc_reviews!dc_wf_doc_steps_review_id_fkey(number, title)').in('id', ids).eq('status', 'in_progress');
  if ((ds ?? []).some((d) => !(d.assignees as string[]).includes(c.user.id))) fail(tx('You can only delegate documents assigned to you.'));
  for (const d of ds ?? []) {
    await s.from('dc_wf_doc_steps').update({ assignees: uniq([...(d.assignees as string[]).filter((u) => u !== c.user.id), to]), delegated_from: c.user.id }).eq('id', d.id);
    const { data: have } = await s.from('dc_review_tasks').select('id').eq('step_id', d.step_id).eq('user_id', to).eq('status', 'pending').maybeSingle();
    if (!have) await s.from('dc_review_tasks').insert({ review_id: d.review_id, step_id: d.step_id, user_id: to, via: tx('Delegated by {who}', { who: who(c) }) });
  }
  if (ds?.length) await dccNotify(s, { event: 'dc_review', userIds: [to], actorId: c.user.id, title: tx('A review was delegated to you · {number}', { number: (ds[0] as any).dc_reviews?.number }), body: `${who(c)} · ${tx('{n} documents', { n: ds.length })}`, link: `${DCC_BASE}/workflows/${ds[0].review_id}/review?step=${ds[0].step_id}` });
  for (const rid of uniq((ds ?? []).map((d) => d.review_id))) await closeTasks(c, rid);
}
