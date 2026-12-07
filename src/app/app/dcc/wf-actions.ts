'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { fail } from '@/lib/fail';
import { str, num } from '@/lib/form';
import { dccAct, expand } from '@/lib/dcc-server';
import { startWorkflow, submitDocSteps, reassignDocSteps, skipDocSteps, terminateDocs, terminateWorkflow, delegateDocSteps, type WStep } from '@/lib/dcc-wf';
import { DCC_BASE, DCC_MOD } from '@/lib/dcc';

// İş akışı işlemleri (Aconex Workflows): başlat, incele ve gönder, devret, başlatan araçları, şablonlar, yorum listesi.

const all = (f: FormData, k: string) => f.getAll(k).map((v) => v.toString().trim()).filter(Boolean);
const refresh = (...p: string[]) => { revalidatePath('/app/dcc', 'layout'); p.forEach((x) => revalidatePath(x)); };
const stepsOf = (f: FormData): WStep[] => {
  const n = num(f, 'steps_n') ?? 8;
  const out: WStep[] = [];
  for (let i = 1; i <= n; i++) {
    const who = all(f, `s${i}_who`);
    if (!who.length) continue;
    out.push({ name: str(f, `s${i}_name`) ?? `Adım ${i}`, stage: num(f, `s${i}_stage`) ?? i, days: Math.max(1, num(f, `s${i}_days`) ?? 5), participants: who, cc: all(f, `s${i}_cc`) });
  }
  return out;
};

export async function startWf(f: FormData) {
  const c = await dccAct(DCC_MOD.workflows, 'create');
  const w = await startWorkflow(c, {
    revs: all(f, 'revs'), name: str(f, 'name'), note: str(f, 'note'), template_id: str(f, 'template_id'), steps: stepsOf(f),
    outcome_rule: str(f, 'outcome_rule') === 'lowest' ? 'lowest' : 'final', parallel_rule: str(f, 'parallel_rule') === 'any' ? 'any' : 'all',
    on_reject: (['return', 'terminate'].includes(str(f, 'on_reject') ?? '') ? str(f, 'on_reject') : 'continue') as any,
    review_set_id: str(f, 'review_set_id'), reason_for_issue: str(f, 'reason'), final_cc: all(f, 'final_cc'), return_to_org: str(f, 'return_to'), sd_item_id: str(f, 'sd_item'),
    parent: str(f, 'parent_review') && str(f, 'parent_step') ? { review_id: str(f, 'parent_review')!, doc_step_id: str(f, 'parent_step')! } : null,
  });
  refresh(`${DCC_BASE}/workflows`, `${DCC_BASE}/documents`, `${DCC_BASE}/supplier`);
  redirect(`${DCC_BASE}/workflows/${w.id}?ok=basladi`);
}

/** Document Review › Submit Selected Documents: seçili dokümanlar, her birinin sonucu ve yorumu. */
export async function submitReview(f: FormData) {
  const c = await dccAct(DCC_MOD.workflows, 'edit');
  const ids = all(f, 'sel');
  if (!ids.length) fail('Göndermek için doküman seçin (onay kutusu).');
  const bulk = str(f, 'bulk_outcome');
  const items = ids.map((id) => ({ id, outcome: str(f, `o_${id}`) ?? bulk ?? '', comment: str(f, `c_${id}`) ?? str(f, 'bulk_comment') }));
  await submitDocSteps(c, items);
  const wf = str(f, 'review_id');
  refresh(`${DCC_BASE}/workflows`, `${DCC_BASE}/workflows/${wf}`, `${DCC_BASE}/tasks`);
  redirect(`${DCC_BASE}/workflows/${wf}?ok=gonderildi`);
}

export async function delegate(f: FormData) {
  const c = await dccAct(DCC_MOD.workflows, 'edit');
  const to = (str(f, 'to') ?? '').replace(/^u:/, '');
  if (!to) fail('Devredilecek kişiyi seçin.');
  await delegateDocSteps(c, all(f, 'sel'), to);
  refresh(`${DCC_BASE}/workflows`, `${DCC_BASE}/tasks`);
  redirect(`${DCC_BASE}/tasks?ok=devredildi`);
}

/** Başlatan araçları (Initiator Tools): yeniden ata · adımı atla · dokümanı çıkar · iş akışını sonlandır. */
export async function initiatorTool(f: FormData) {
  const c = await dccAct(DCC_MOD.workflows, 'edit');
  const tool = str(f, 'tool');
  const op = tool ? tool.split(':')[0] : str(f, 'op');
  const wf = tool ? tool.split(':')[1] : str(f, 'review_id')!;
  const sel = all(f, 'sel');
  if (op === 'terminate') { await terminateWorkflow(c, wf, str(f, 'reason')); }
  else {
    if (!sel.length) fail('Önce listeden doküman-adım satırı seçin.');
    if (op === 'reassign') await reassignDocSteps(c, sel, Array.from((await expand(c.supabase, all(f, 'to'))).keys()));
    if (op === 'skip') await skipDocSteps(c, sel);
    if (op === 'terminate_doc') {
      const { data } = await c.supabase.from('dc_wf_doc_steps').select('revision_id').in('id', sel);
      await terminateDocs(c, wf, Array.from(new Set((data ?? []).map((x) => x.revision_id))));
    }
  }
  refresh(`${DCC_BASE}/workflows/${wf}`, `${DCC_BASE}/workflows`);
}

// ───────── Şablonlar ─────────
export async function saveTemplate(f: FormData) {
  const c = await dccAct(DCC_MOD.settings, 'edit');
  const id = str(f, 'id');
  const steps = stepsOf(f);
  const name = str(f, 'name');
  if (!name) fail('Şablon adı yazın.');
  const status = str(f, 'intent') === 'activate' ? 'active' : str(f, 'intent') === 'draft' ? 'draft' : (str(f, 'status') ?? 'draft');
  if (status === 'active' && !steps.length) fail('Etkinleştirmek için en az bir adım ve katılımcı gerekli.');
  const row = {
    name, project_id: str(f, 'project_id'), note: str(f, 'note'), status, steps: steps.map((x) => ({ ...x, reviewers: x.participants, mode: 'any' })),
    outcome_rule: str(f, 'outcome_rule') === 'lowest' ? 'lowest' : 'final', parallel_rule: str(f, 'parallel_rule') === 'any' ? 'any' : 'all',
    on_reject: ['return', 'terminate'].includes(str(f, 'on_reject') ?? '') ? str(f, 'on_reject') : 'continue',
    init_change_days: f.has('init_change_days'), init_change_people: f.has('init_change_people'), init_skip: f.has('init_skip'),
    reason_for_issue: str(f, 'reason'), review_set_id: str(f, 'review_set_id'), final_cc: all(f, 'final_cc'),
  };
  const { data, error } = id ? await c.supabase.from('dc_wf_templates').update(row).eq('id', id).select('id').single() : await c.supabase.from('dc_wf_templates').insert(row).select('id').single();
  if (error) fail(error.message);
  refresh(`${DCC_BASE}/workflows/templates`);
  redirect(`${DCC_BASE}/workflows/templates?ok=${status === 'active' ? 'etkin' : 'taslak'}&id=${data!.id}`);
}
export async function templateOp(f: FormData) {
  const c = await dccAct(DCC_MOD.settings, 'edit');
  const id = str(f, 'id')!;
  const op = str(f, 'op');
  if (op === 'delete') await c.supabase.from('dc_wf_templates').delete().eq('id', id);
  if (op === 'copy') {
    const { data: t } = await c.supabase.from('dc_wf_templates').select('*').eq('id', id).single();
    if (t) { const { id: _x, created_at: _y, ...rest } = t as any; await c.supabase.from('dc_wf_templates').insert({ ...rest, name: `${t.name} (kopya)`, status: 'draft' }); }
  }
  if (op === 'draft' || op === 'active') await c.supabase.from('dc_wf_templates').update({ status: op }).eq('id', id);
  refresh(`${DCC_BASE}/workflows/templates`);
}

// ───────── Yorum listesi (Comment Resolution Sheet) ─────────
export async function addComment(f: FormData) {
  const c = await dccAct(DCC_MOD.workflows, 'edit');
  const id = str(f, 'review_id')!;
  const comment = str(f, 'comment');
  if (!comment) fail('Yorum yazın.');
  const { error } = await c.supabase.from('dc_review_comments').insert({ review_id: id, revision_id: str(f, 'revision_id'), ref: str(f, 'ref'), comment, severity: str(f, 'severity') ?? 'minor' });
  if (error) fail(error.message);
  refresh(`${DCC_BASE}/workflows/${id}`);
}
export async function respondComment(f: FormData) {
  const c = await dccAct(DCC_MOD.workflows, 'edit');
  const id = str(f, 'comment_id')!;
  const close = str(f, 'close') === '1';
  const patch = close ? { status: 'closed' } : { response: str(f, 'response'), response_by: c.user.id, response_at: new Date().toISOString(), status: 'responded' };
  const { data } = await c.supabase.from('dc_review_comments').update(patch).eq('id', id).select('review_id').single();
  refresh(`${DCC_BASE}/workflows/${data?.review_id}`);
}
