'use server';
import { dbMessage } from '@/lib/db-message';
import { tx } from '@/lib/tx';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireActive, displayName } from '@/lib/session';
import { audit } from '@/lib/audit';
import { KIND, QC, TEST_TYPE, addDays, itemFails, parseItems, today, type Answer, type CItem } from '@/lib/qaqc';
import { systemOf } from './ui';
import { fail } from '@/lib/fail';
import { moneyIn } from '@/lib/form';
import { readNumber } from '@/lib/form-number';
import { todayIst } from '@/lib/day';

const S = (fd: FormData, k: string) => { const v = String(fd.get(k) ?? '').trim(); return v || null; };
const N = (fd: FormData, k: string) => readNumber(String(fd.get(k) ?? ''));
const B = (fd: FormData, k: string) => fd.get(k) === 'on' || fd.get(k) === '1';
const back = (to: string, q: Record<string, string>): never => redirect(`${to}${to.includes('?') ? '&' : '?'}${new URLSearchParams(q)}`);
/** Turns trigger / RLS messages into user language. */
const why = (m: string) => (/row-level security/i.test(m) ? tx('This action is open to the Quality department only (QC team membership required).') : m.replace(/^(HOLD|REV|CAL|CERT|PUNCH):\s*/, '').replace(/^.*?ERROR:\s*/, ''));
const tsOf = (d: string | null, t: string | null) => (d ? new Date(`${d}T${t || '09:00'}:00+03:00`).toISOString() : null);
const done = (...paths: string[]) => { revalidatePath(QC); for (const p of paths) revalidatePath(p); };

async function ncrNumber(supabase: any) {
  const y = Number(todayIst().slice(0, 4));
  const { count } = await supabase.from('ncr').select('id', { count: 'exact', head: true }).like('number', `NCR-${y}-%`);
  return `NCR-${y}-${String((count ?? 0) + 1).padStart(4, '0')}`;
}
/** Opens an NCR from a quality record (the NCR flow continues in site/ncr). */
async function openNcr(c: Awaited<ReturnType<typeof requireActive>>, row: Record<string, any>) {
  for (let i = 0; i < 3; i++) {
    const number = (await ncrNumber(c.supabase)) + (i ? `-${i}` : '');
    const { data, error } = await c.supabase.from('ncr').insert({ number, status: 'open', raised_by: displayName(c.profile), created_by: c.user.id, ...row }).select('id, number').single();
    if (!error) {
      await c.supabase.from('ncr_entries').insert({ ncr_id: data!.id, kind: 'system', body: tx('Opened from a quality record · {v0}', { v0: row.source_ref ?? '' }) });
      await audit(c.supabase, c.user, 'ncr_create', data!.number, { source: row.source, ref: row.source_ref });
      return data!;
    }
    if (error.code !== '23505') throw new Error(error.message);
  }
  return null;
}

// ═════════════ Inspection requests ═════════════
export async function createInspection(fd: FormData) {
  const c = await requireActive();
  const s = c.supabase;
  const kind = S(fd, 'kind') ?? 'WIR', to = `${QC}/inspections/new`;
  let project = S(fd, 'project_id');
  const activity = S(fd, 'activity_id'), location = S(fd, 'location_id');
  let act: any = null, itp: any = null;
  if (activity) {
    act = (await s.from('qc_itp_activities').select('*').eq('id', activity).single()).data;
    itp = act ? (await s.from('qc_itps').select('id, project_id, discipline, wps_code, vendor_id, status').eq('id', act.itp_id).single()).data : null;
    if (itp && !['APPROVED', 'APPROVED_NOTES'].includes(itp.status)) back(to, { err: tx('This ITP is not approved yet; inspections cannot be requested on an unapproved ITP.') });
    project = project ?? itp?.project_id ?? null;
  }
  let loc: any = null;
  if (location) { loc = (await s.from('site_locations').select('id, project_id, code, name').eq('id', location).single()).data; project = loc?.project_id ?? project; }
  if (!project) back(to, { err: tx('Select a project or a location.') });
  const title = S(fd, 'title') ?? (act ? `${act.activity}${loc ? ' · ' + loc.code : ''}` : null);
  if (!title) back(to, { err: tx('Enter a title or select an ITP activity.') });
  const { data: sys } = await s.from('qc_systems').select('id, parent_id, location_ids').eq('project_id', project!);
  const { data: locs } = await s.from('site_locations').select('id, parent_id').eq('project_id', project!);
  const system = S(fd, 'system_id') ?? systemOf(sys ?? [], Object.fromEntries((locs ?? []).map((l: any) => [l.id, l])), location)?.id ?? null;
  const submit = S(fd, 'go') !== 'draft';
  const k = act?.form_type ?? kind;
  const { data: num } = await s.rpc('qc_next', { p: KIND[k]?.prefix ?? 'WIR' });
  const { data, error } = await s.from('qc_inspections').insert({
    number: num, kind: k, project_id: project, title, discipline: S(fd, 'discipline') ?? itp?.discipline ?? null,
    itp_id: act?.itp_id ?? null, activity_id: activity, checklist_id: S(fd, 'checklist_id') ?? act?.checklist_id ?? null,
    location_id: location, location_text: loc ? `${loc.code} · ${loc.name}` : S(fd, 'location_text'), system_id: system,
    wps_code: S(fd, 'wps_code') ?? itp?.wps_code ?? null, cost_code: S(fd, 'cost_code'), vendor_id: S(fd, 'vendor_id') ?? itp?.vendor_id ?? null,
    po_id: S(fd, 'po_id'), po_line_id: S(fd, 'po_line_id'), qty: N(fd, 'qty'), unit: S(fd, 'unit'), dc_revision_id: S(fd, 'dc_revision_id'),
    description: S(fd, 'description'), planned_at: tsOf(S(fd, 'planned_date'), S(fd, 'planned_time')),
    hold_override: S(fd, 'hold_override'), status: submit ? (S(fd, 'hold_override') ? 'HOLD_REQUEST' : 'SUBMITTED') : 'DRAFT', requested_by: c.user.id,
  }).select('number, short_notice, status').single();
  if (error || !data) back(to + (activity ? `?activity=${activity}` : ''), { err: why(error?.message ?? tx('Could not save')) });
  if (data!.status === 'HOLD_REQUEST') { done(`${QC}/inspections`); back(`${QC}/inspections/${data!.number}`, { warn: tx('The hold point override request was sent to the Quality manager for approval. The consultant will be notified once approved.') }); }
  await audit(s, c.user, 'qc_inspection_create', data!.number);
  done(`${QC}/inspections`);
  back(`${QC}/inspections/${data!.number}`, data!.short_notice ? { warn: tx('Sent, but shorter than the notice period: the consultant may not attend. Write the reason in the description.') } : { ok: submit ? tx('Inspection request sent.') : tx('Draft saved.') });
}

export async function moveInspection(number: string, fd: FormData) {
  const c = await requireActive();
  const to = S(fd, 'to'), page = `${QC}/inspections/${number}`;
  const patch: Record<string, any> = { status: to };
  if (to === 'SCHEDULED' && S(fd, 'planned_date')) patch.planned_at = tsOf(S(fd, 'planned_date'), S(fd, 'planned_time'));
  if (fd.has('hold_override')) patch.hold_override = S(fd, 'hold_override');
  const { error } = await c.supabase.from('qc_inspections').update(patch).eq('number', number);
  if (error) back(page, { err: why(error.message) });
  done(page, `${QC}/inspections`);
  back(page, { ok: to === 'CANCELLED' ? tx('Cancelled.') : tx('Updated.') });
}

/** Digital signature (Q-17): the user gives A / B / C for their own party. Quality also fills in the checklist.
 *  The result is computed in the database (any C → C; once all H parties sign, the worst code).
 *  Once the result is final, nonconforming items open punch; on C (if requested / critical item / limit exceeded) an NCR is opened. */
export async function recordResult(number: string, fd: FormData) {
  const c = await requireActive();
  const s = c.supabase, page = `${QC}/inspections/${number}`;
  const { data: ins } = await s.from('qc_inspections').select('*').eq('number', number).single();
  if (!ins) back(QC, { err: tx('Record not found.') });
  const { data: party } = await s.rpc('qc_party');
  const items: CItem[] = ins!.checklist_id ? ((await s.from('qc_checklists').select('items').eq('id', ins!.checklist_id).single()).data?.items ?? []) : [];
  let failed: { it: CItem; a: Answer }[] = [];
  let decision = S(fd, 'result');
  if (party === 'QC') {
    const answers: Answer[] = items.map((it, i) => { const v = S(fd, `a_${i}`) ?? ''; return { i, v: it.k === 'number' && v !== 'na' ? String(readNumber(v) ?? '') : v, note: S(fd, `n_${i}`) ?? undefined }; });
    failed = items.map((it, i) => ({ it, a: answers[i], f: itemFails(it, answers[i]) })).filter((x) => x.f === true);
    const critical = failed.filter((x) => x.it.crit);
    if (!decision) decision = critical.length ? 'C' : failed.length ? 'B' : 'A';
    if (decision === 'A' && failed.length) decision = 'B';
    if (critical.length && decision !== 'C' && !B(fd, 'accept_critical')) back(page, { err: tx('{v0} critical items are nonconforming: your decision must be C (or tick “accept despite critical item”).', { v0: critical.length }) });
    const { error: e1 } = await s.from('qc_inspections').update({ answers, items_total: items.length, items_failed: failed.length, inspector_name: S(fd, 'inspector_name') ?? displayName(c.profile), result_note: S(fd, 'result_note') }).eq('number', number);
    if (e1) back(page, { err: why(e1.message) });
  }
  if (!decision) back(page, { err: tx('Select your decision (A / B / C).') });
  const { error } = await s.from('qc_signoffs').insert({ inspection_id: ins!.id, party, decision, comment: party === 'QC' ? null : S(fd, 'result_note') });
  if (error) back(page, { err: error.code === '23505' ? tx('The {v0} party has already signed this inspection.', { v0: party }) : why(error.message.replace(/^SIGN:\s*/, '')) });
  await audit(s, c.user, 'qc_signoff', number, { party, decision });
  const msg = await finalize(c, number, fd);
  done(page, `${QC}/inspections`, `${QC}/punch`);
  back(page, { ok: tx('{v0} signature recorded ({v1}).{v2}', { v0: party, v1: decision, v2: msg }) });
}

/** Automatic punch / NCR once the result is final (only once). */
async function finalize(c: Awaited<ReturnType<typeof requireActive>>, number: string, fd?: FormData) {
  const s = c.supabase;
  const { data: ins } = await s.from('qc_inspections').select('*').eq('number', number).single();
  if (!ins?.result) return tx(' Waiting for the other parties to sign.');
  const items: CItem[] = ins.checklist_id ? ((await s.from('qc_checklists').select('items').eq('id', ins.checklist_id).single()).data?.items ?? []) : [];
  const failed = items.map((it, i) => ({ it, a: (ins.answers ?? []).find((x: Answer) => x.i === i) as Answer, f: itemFails(it, (ins.answers ?? []).find((x: Answer) => x.i === i)) })).filter((x) => x.f === true);
  let msg = tx(' Result: {v0}.', { v0: ins.result });
  const { count } = await s.from('qc_punch').select('id', { count: 'exact', head: true }).eq('inspection_id', ins.id);
  const minor = failed.filter((x) => !x.it.crit || ins.result !== 'C');
  if (minor.length && !count && (!fd || !fd.has('auto_punch') || B(fd, 'auto_punch'))) {
    const { data: st } = await s.from('qc_settings').select('value').eq('key', 'punch_due_days').maybeSingle();
    for (const x of minor) {
      const { data: pn } = await s.rpc('qc_next', { p: 'PCH' });
      const cat = x.it.crit ? 'A' : 'B';
      const { error: punchError } = await s.from('qc_punch').insert({
        number: pn, project_id: ins.project_id, title: x.it.t + (x.a?.v && x.it.k === 'number' ? tx(' (measured {v0}{v1})', { v0: x.a.v, v1: x.it.u ? ' ' + x.it.u : '' }) : ''),
        description: x.a?.note ?? null, category: cat, discipline: ins.discipline, location_id: ins.location_id, location_text: ins.location_text, system_id: ins.system_id,
        vendor_id: ins.vendor_id, manager_id: c.user.id, approver_id: c.user.id, status: 'OPEN', inspection_id: ins.id,
        due_date: addDays(today(), Number((st?.value as any)?.[cat] ?? 14)), created_by: c.user.id,
      });
      if (punchError) fail(tx('Could not open punch: {v0}', { v0: punchError.message }));
    }
    msg += tx(' {v0} punch items opened.', { v0: minor.length });
  }
  const { data: lim } = await s.from('qc_settings').select('value').eq('key', 'reinspect_limit').maybeSingle();
  const forceNcr = ins.result === 'C' && ins.attempt >= Number(lim?.value ?? 3);
  if (ins.result === 'C' && !ins.ncr_id && (forceNcr || failed.some((x) => x.it.crit) || (fd && B(fd, 'open_ncr')))) {
    const n = await openNcr(c, {
      project_id: ins.project_id, title: tx('{title} · inspection rejected', { title: ins.title }), discipline: ins.discipline, location: ins.location_text, location_id: ins.location_id,
      wps_code: ins.wps_code, severity: failed.some((x) => x.it.crit) ? 'major' : 'minor', vendor_id: ins.vendor_id, category: 'workmanship',
      description: [ins.result_note, ...failed.map((x) => `• ${x.it.t}: ${x.a?.v ?? ''}${x.a?.note ? ' — ' + x.a.note : ''}`)].filter(Boolean).join('\n'),
      due_date: addDays(today(), 7), source: 'INSPECTION', source_ref: number,
    }).catch(() => null);
    if (n) { await s.from('qc_inspections').update({ ncr_id: (n as any).id }).eq('number', number); msg += tx(' NCR opened: {v0}.', { v0: (n as any).number }); }
  }
  if (forceNcr) msg += tx(' (Re-inspection limit exceeded: NCR is mandatory.)');
  return msg;
}

/** The witness (W) party did not attend: recorded by Quality; cannot be used for an H party (database). */
export async function markNoShow(number: string, fd: FormData) {
  const c = await requireActive();
  const page = `${QC}/inspections/${number}`;
  const { data: ins } = await c.supabase.from('qc_inspections').select('id').eq('number', number).single();
  const { error } = await c.supabase.from('qc_signoffs').insert({ inspection_id: ins?.id, party: S(fd, 'party'), decision: 'NOSHOW', comment: tx('Invited, did not attend') });
  if (error) back(page, { err: why(error.message.replace(/^SIGN:\s*/, '')) });
  const msg = await finalize(c, number);
  done(page);
  back(page, { ok: tx('{v0} recorded as no-show.{v1}', { v0: S(fd, 'party'), v1: msg }) });
}

/** Second level of the hold point override: the Quality manager approves / rejects (Q-18). */
export async function decideHold(number: string, fd: FormData) {
  const c = await requireActive();
  const page = `${QC}/inspections/${number}`;
  const ok = S(fd, 'decision') === 'approve';
  const { error } = await c.supabase.from('qc_inspections').update(ok ? { status: 'SUBMITTED' } : { status: 'DRAFT', result_note: tx('Override rejected: {v0}', { v0: S(fd, 'note') ?? '' }), hold_override: null }).eq('number', number);
  if (error) back(page, { err: why(error.message) });
  await audit(c.supabase, c.user, ok ? 'qc_hold_approve' : 'qc_hold_reject', number);
  done(page, `${QC}/inspections`);
  back(page, { ok: ok ? tx('Override approved; the request was sent to the consultant.') : tx('Override rejected; the request returned to draft.') });
}

/** Re-inspection after C: same activity and location, attempt+1. */
export async function reinspect(number: string, fd: FormData) {
  const c = await requireActive();
  const s = c.supabase;
  const { data: p } = await s.from('qc_inspections').select('*').eq('number', number).single();
  if (!p || p.result !== 'C') back(`${QC}/inspections/${number}`, { err: tx('A re-inspection can only be opened after a C result.') });
  const { data: num } = await s.rpc('qc_next', { p: KIND[p!.kind]?.prefix ?? 'WIR' });
  const { error } = await s.from('qc_inspections').insert({
    number: num, kind: p!.kind, project_id: p!.project_id, title: p!.title.replace(/ · (yeniden muayene|re-inspection).*$/, '') + tx(' · re-inspection'), discipline: p!.discipline,
    itp_id: p!.itp_id, activity_id: p!.activity_id, checklist_id: p!.checklist_id, location_id: p!.location_id, location_text: p!.location_text, system_id: p!.system_id,
    wps_code: p!.wps_code, cost_code: p!.cost_code, vendor_id: p!.vendor_id, po_id: p!.po_id, po_line_id: p!.po_line_id, qty: p!.qty, unit: p!.unit, dc_revision_id: p!.dc_revision_id,
    description: S(fd, 'description') ?? tx('Correction completed, re-inspection requested.'), planned_at: tsOf(S(fd, 'planned_date'), S(fd, 'planned_time')),
    status: 'SUBMITTED', attempt: (p!.attempt ?? 1) + 1, parent_id: p!.id, requested_by: c.user.id,
  });
  if (error) back(`${QC}/inspections/${number}`, { err: why(error.message) });
  await s.from('qc_inspections').update({ status: 'CLOSED' }).eq('id', p!.id);
  done(`${QC}/inspections/${number}`, `${QC}/inspections`);
  redirect(`${QC}/inspections/${num}?ok=${encodeURIComponent(tx('Re-inspection request sent.'))}`);
}

export async function ncrFromInspection(number: string) {
  const c = await requireActive();
  const { data: i } = await c.supabase.from('qc_inspections').select('*').eq('number', number).single();
  if (!i) back(QC, { err: tx('Record not found') });
  if (i!.ncr_id) redirect(`/app/site/ncr/${i!.ncr_id}`);
  const n = await openNcr(c, { project_id: i!.project_id, title: tx('{title} · nonconformance', { title: i!.title }), discipline: i!.discipline, location: i!.location_text, location_id: i!.location_id, wps_code: i!.wps_code, severity: 'minor', vendor_id: i!.vendor_id, description: i!.result_note, source: 'INSPECTION', source_ref: number });
  if (!n) back(`${QC}/inspections/${number}`, { err: tx('Could not open the NCR.') });
  await c.supabase.from('qc_inspections').update({ ncr_id: (n as any).id }).eq('number', number);
  redirect(`/app/site/ncr/${(n as any).id}?sekme=sohbet`);
}

// ═════════════ Punch ═════════════
export async function createPunch(fd: FormData) {
  const c = await requireActive();
  const s = c.supabase, to = S(fd, 'back') ?? `${QC}/punch`;
  const location = S(fd, 'location_id');
  let project = S(fd, 'project_id'), loc: any = null;
  if (location) { loc = (await s.from('site_locations').select('project_id, code, name').eq('id', location).single()).data; project = loc?.project_id ?? project; }
  if (!project || !S(fd, 'title')) back(to, { err: tx('Title and project / location are required.') });
  const cat = S(fd, 'category') ?? 'B';
  const { data: st } = await s.from('qc_settings').select('value').eq('key', 'punch_due_days').maybeSingle();
  const { data: sys } = await s.from('qc_systems').select('id, parent_id, location_ids').eq('project_id', project!);
  const { data: locs } = await s.from('site_locations').select('id, parent_id').eq('project_id', project!);
  const { data: pn } = await s.rpc('qc_next', { p: 'PCH' });
  const { error } = await s.from('qc_punch').insert({
    number: pn, project_id: project, title: S(fd, 'title'), description: S(fd, 'description'), category: cat, discipline: S(fd, 'discipline'),
    location_id: location, location_text: loc ? `${loc.code} · ${loc.name}` : S(fd, 'location_text'),
    system_id: systemOf(sys ?? [], Object.fromEntries((locs ?? []).map((l: any) => [l.id, l])), location)?.id ?? null,
    vendor_id: S(fd, 'vendor_id'), assignee_id: S(fd, 'assignee_id'), manager_id: S(fd, 'manager_id') ?? c.user.id, approver_id: S(fd, 'approver_id') ?? c.user.id,
    due_date: S(fd, 'due_date') ?? addDays(today(), Number((st?.value as any)?.[cat] ?? 14)), root_cause: S(fd, 'root_cause'),
    cost_est: moneyIn(fd, 'cost_est'), backcharge: B(fd, 'backcharge'), status: S(fd, 'go') === 'draft' ? 'DRAFT' : 'OPEN', created_by: c.user.id,
  });
  if (error) back(to, { err: why(error.message) });
  done(`${QC}/punch`);
  back(to, { ok: tx('{v0} opened.', { v0: pn }) });
}

export async function movePunch(number: string, fd: FormData) {
  const c = await requireActive();
  const to = S(fd, 'back') ?? `${QC}/punch?id=${number}`;
  const patch: Record<string, any> = { status: S(fd, 'to') };
  if (S(fd, 'response')) patch.response = S(fd, 'response');
  for (const k of ['category', 'vendor_id', 'assignee_id', 'due_date', 'root_cause']) if (fd.has(k)) patch[k] = S(fd, k);
  if (fd.has('deduct_form')) { patch.backcharge = B(fd, 'backcharge'); patch.deduct = B(fd, 'deduct'); patch.deduct_amount = moneyIn(fd, 'deduct_amount'); patch.po_id = S(fd, 'po_id'); patch.cost_est = moneyIn(fd, 'cost_est'); }
  if (!patch.status) delete patch.status;
  const { error } = await c.supabase.from('qc_punch').update(patch).eq('number', number);
  if (error) back(to, { err: why(error.message) });
  done(`${QC}/punch`);
  back(to, { ok: tx('Updated.') });
}

/** Deducts the back-charge from the selected subcontractor progress payment / reverts it (Q-20; the database function deducts only once). */
export async function deductPunch(number: string, fd: FormData) {
  const c = await requireActive();
  const to = `${QC}/punch?id=${number}`;
  const undo = S(fd, 'undo') === '1';
  const { data, error } = undo ? await c.supabase.rpc('qc_punch_undeduct', { p_number: number }) : await c.supabase.rpc('qc_punch_deduct', { p_number: number, p_hakedis: S(fd, 'hakedis_id') });
  if (error) back(to, { err: why(error.message.replace(/^DED:\s*/, '')) });
  await audit(c.supabase, c.user, undo ? 'qc_punch_undeduct' : 'qc_punch_deduct', number);
  done(`${QC}/punch`, '/app/cost/progress-payments');
  back(to, { ok: dbMessage(String(data)) });
}

export async function ncrFromPunch(number: string) {
  const c = await requireActive();
  const { data: p } = await c.supabase.from('qc_punch').select('*').eq('number', number).single();
  if (!p) back(`${QC}/punch`, { err: tx('Record not found') });
  if (p!.ncr_id) redirect(`/app/site/ncr/${p!.ncr_id}`);
  const n = await openNcr(c, { project_id: p!.project_id, title: p!.title, discipline: p!.discipline, location: p!.location_text, location_id: p!.location_id, severity: p!.category === 'A' ? 'major' : 'minor', vendor_id: p!.vendor_id, description: p!.description, root_cause_code: p!.root_cause, source: 'PUNCH', source_ref: number, backcharge: p!.backcharge });
  if (!n) back(`${QC}/punch?id=${number}`, { err: tx('Could not open the NCR.') });
  await c.supabase.from('qc_punch').update({ ncr_id: (n as any).id }).eq('number', number);
  redirect(`/app/site/ncr/${(n as any).id}?sekme=sohbet`);
}

// ═════════════ ITP ═════════════
export async function createItp(fd: FormData) {
  const c = await requireActive();
  const s = c.supabase, tpl = S(fd, 'template_id'), isTpl = B(fd, 'is_template');
  const to = `${QC}/itp${isTpl ? '?tab=tpl' : ''}`;
  if (!isTpl && !S(fd, 'project_id')) back(to, { err: tx('Select a project.') });
  const src = tpl ? (await s.from('qc_itps').select('*').eq('id', tpl).single()).data : null;
  const { data: num } = await s.rpc('qc_next', { p: isTpl ? 'TPL' : 'ITP' });
  const { data: row, error } = await s.from('qc_itps').insert({
    is_template: isTpl, source_id: tpl, project_id: isTpl ? null : S(fd, 'project_id'), number: num,
    title: S(fd, 'title') ?? src?.title ?? tx('New ITP'), discipline: S(fd, 'discipline') ?? src?.discipline, work_type: S(fd, 'work_type') ?? src?.work_type,
    wps_code: S(fd, 'wps_code'), vendor_id: S(fd, 'vendor_id'), manager_id: S(fd, 'manager_id') ?? c.user.id, approver_id: S(fd, 'approver_id'),
    status: isTpl ? 'APPROVED' : 'DRAFT', rev: '00',
  }).select('id').single();
  if (error || !row) back(to, { err: why(error?.message ?? tx('Could not save')) });
  if (src) {
    const { data: acts } = await s.from('qc_itp_activities').select('*').eq('itp_id', src.id).order('seq');
    if (acts?.length) await s.from('qc_itp_activities').insert(acts.map(({ id, itp_id, created_at, ...a }: any) => ({ ...a, itp_id: row!.id })));
  }
  done(`${QC}/itp`);
  redirect(`${QC}/itp/${row!.id}?ok=${encodeURIComponent(src ? tx('{v1} created from template {v0}.', { v0: src.number, v1: num }) : tx('{v0} created.', { v0: num }))}`);
}

export async function saveActivity(itpId: string, fd: FormData) {
  const c = await requireActive();
  const id = S(fd, 'id'), page = `${QC}/itp/${itpId}`;
  const row: Record<string, any> = {
    itp_id: itpId, seq: N(fd, 'seq') ?? 1, phase: S(fd, 'phase') ?? 'DURING', activity: S(fd, 'activity'), reference: S(fd, 'reference'), criteria: S(fd, 'criteria'),
    method: S(fd, 'method'), frequency: S(fd, 'frequency'), checklist_id: S(fd, 'checklist_id'), record: S(fd, 'record'), form_type: S(fd, 'form_type') ?? 'WIR',
  };
  for (const k of ['p_contractor', 'p_qc', 'p_consultant', 'p_client', 'p_third']) row[k] = S(fd, k) ?? '-';
  if (!row.activity) back(page, { err: tx('Activity name is required.') });
  const { error } = id ? await c.supabase.from('qc_itp_activities').update(row).eq('id', id) : await c.supabase.from('qc_itp_activities').insert(row);
  if (error) back(page, { err: why(error.message) });
  done(page);
  back(page, { ok: tx('Activity saved.') });
}

export async function deleteActivity(itpId: string, fd: FormData) {
  const c = await requireActive();
  const { error } = await c.supabase.from('qc_itp_activities').delete().eq('id', S(fd, 'id')!);
  if (error) back(`${QC}/itp/${itpId}`, { err: why(error.message) });
  done(`${QC}/itp/${itpId}`);
  back(`${QC}/itp/${itpId}`, { ok: tx('Activity deleted.') });
}

export async function setItpStatus(itpId: string, fd: FormData) {
  const c = await requireActive();
  const to = S(fd, 'to')!, page = `${QC}/itp/${itpId}`;
  const patch: Record<string, any> = { status: to, updated_at: new Date().toISOString() };
  if (to === 'APPROVED' || to === 'APPROVED_NOTES') patch.approved_on = today();
  if (fd.has('dcc_document_id')) patch.dcc_document_id = S(fd, 'dcc_document_id');
  if (fd.has('approval_note')) patch.approval_note = S(fd, 'approval_note');
  if (to === 'DRAFT') { // revision: re-editing after approval with notes / rejection
    const { data: cur } = await c.supabase.from('qc_itps').select('rev, status').eq('id', itpId).single();
    if (cur && cur.status !== 'DRAFT') patch.rev = String(Number(cur.rev || 0) + 1).padStart(2, '0');
  }
  const { error } = await c.supabase.from('qc_itps').update(patch).eq('id', itpId);
  if (error) back(page, { err: why(error.message) });
  done(page, `${QC}/itp`);
  back(page, { ok: tx('ITP status updated.') });
}

// ═════════════ Checklist templates ═════════════
export async function saveChecklist(fd: FormData) {
  const c = await requireActive();
  const id = S(fd, 'id'), items = parseItems(String(fd.get('items') ?? '')), to = `${QC}/checklists`;
  const odd = items.find((x) => Number.isNaN(x.min) || Number.isNaN(x.max));
  if (odd) back(to + (id ? `?id=${id}` : '?new=1'), { err: tx('The limits of “{item}” are not numbers. Example: 40 or 12.5', { item: odd.t }) });
  if (!S(fd, 'code') || !S(fd, 'name') || !items.length) back(to + (id ? `?id=${id}` : '?new=1'), { err: tx('Code, name and at least one item are required.') });
  const row = { code: S(fd, 'code'), name: S(fd, 'name'), discipline: S(fd, 'discipline'), form_type: S(fd, 'form_type') ?? 'WIR', items, note: S(fd, 'note'), is_active: !B(fd, 'passive'), updated_at: new Date().toISOString() };
  const { error } = id
    ? await c.supabase.from('qc_checklists').update({ ...row, version: (N(fd, 'version') ?? 1) + 1 }).eq('id', id)
    : await c.supabase.from('qc_checklists').insert(row);
  if (error) back(to + (id ? `?id=${id}` : '?new=1'), { err: why(error.message) });
  done(to);
  back(to, { ok: tx('{code} saved ({n} items).', { code: row.code, n: items.length }) });
}

// ═════════════ Testler ═════════════
export async function createTest(fd: FormData) {
  const c = await requireActive();
  const s = c.supabase, type = S(fd, 'test_type') ?? 'OTHER', to = `${QC}/tests`;
  const location = S(fd, 'location_id');
  let project = S(fd, 'project_id');
  if (location) project = (await s.from('site_locations').select('project_id').eq('id', location).single()).data?.project_id ?? project;
  if (!project) back(to, { err: tx('Select a project.') });
  const sampled = S(fd, 'sampled_on') ?? today();
  const types = type === 'CUBESET' ? ['CUBE7', 'CUBE28'] : [type], lo = N(fd, 'spec_min'), hi = N(fd, 'spec_max');
  const made: string[] = [];
  for (const t of types) {
    const tt = TEST_TYPE[t] ?? TEST_TYPE.OTHER;
    const { data: num } = await s.rpc('qc_next', { p: 'TST' });
    const { error } = await s.from('qc_tests').insert({
      number: num, project_id: project, test_type: t, title: S(fd, 'title') ?? tt.l, inspection_id: S(fd, 'inspection_id'), location_id: location, location_text: S(fd, 'location_text'),
      wps_code: S(fd, 'wps_code'), sample_ref: S(fd, 'sample_ref'), sampled_on: sampled, due_on: tt.days ? addDays(sampled, tt.days) : S(fd, 'due_on') ?? sampled,
      lab_vendor_id: S(fd, 'lab_vendor_id'), spec_text: S(fd, 'spec_text') ?? tt.spec ?? null, spec_min: t === 'CUBE7' ? Math.round((lo ?? tt.min ?? 37) * 0.65) : lo ?? tt.min ?? null,
      spec_max: hi, unit: S(fd, 'unit') ?? tt.unit ?? null,
    });
    if (error) back(to, { err: why(error.message) });
    made.push(num as string);
  }
  done(to);
  back(to, { ok: tx('{v0} opened.', { v0: made.join(', ') }) });
}

export async function recordTest(id: string, fd: FormData) {
  const c = await requireActive();
  const s = c.supabase, to = `${QC}/tests?id=${id}`;
  const { data: t, error } = await s.from('qc_tests').update({
    result_value: N(fd, 'result_value'), tested_on: S(fd, 'tested_on') ?? today(), instrument_id: S(fd, 'instrument_id'), report_no: S(fd, 'report_no'), note: S(fd, 'note'),
    ...(N(fd, 'result_value') === null && S(fd, 'result') ? { result: S(fd, 'result') } : {}),
  }).eq('id', id).select('*').single();
  if (error || !t) back(to, { err: why(error?.message ?? tx('Could not save')) });
  let msg = tx('Result: {v0}.', { v0: t!.result === 'PASS' ? tx('conforming') : t!.result === 'FAIL' ? tx('NONCONFORMING') : tx('pending') });
  if (t!.result === 'FAIL' && !t!.ncr_id && B(fd, 'open_ncr')) {
    const n = await openNcr(c, {
      project_id: t!.project_id, title: tx('{v0} failed ({v1} {v2})', { v0: t!.title ?? TEST_TYPE[t!.test_type]?.l, v1: t!.result_value, v2: t!.unit ?? '' }), location: t!.location_text, location_id: t!.location_id,
      wps_code: t!.wps_code, severity: ['CUBE28', 'CORE', 'HYDRO', 'PNEU'].includes(t!.test_type) ? 'critical' : 'major', category: 'material',
      description: tx('{v0} · requirement: {v1} · result {v2} {v3} · report {v4}', { v0: t!.sample_ref ?? '', v1: t!.spec_text ?? [t!.spec_min, t!.spec_max].filter((x: any) => x != null).join('–'), v2: t!.result_value, v3: t!.unit ?? '', v4: t!.report_no ?? '—' }),
      due_date: addDays(today(), 5), source: 'TEST', source_ref: t!.number,
    }).catch(() => null);
    if (n) { await s.from('qc_tests').update({ ncr_id: (n as any).id }).eq('id', id); msg += tx(' NCR opened: {v0}.', { v0: (n as any).number }); }
  }
  done(`${QC}/tests`);
  back(to, { [t!.result === 'FAIL' ? 'warn' : 'ok']: msg });
}

// ═════════════ Measuring instruments ═════════════
export async function saveInstrument(fd: FormData) {
  const c = await requireActive();
  const id = S(fd, 'id'), to = `${QC}/instruments`;
  const row: Record<string, any> = {
    name: S(fd, 'name'), kind: S(fd, 'kind'), make: S(fd, 'make'), model: S(fd, 'model'), serial_no: S(fd, 'serial_no'), project_id: S(fd, 'project_id'), holder: S(fd, 'holder'),
    interval_months: N(fd, 'interval_months') ?? 12, status: S(fd, 'status') ?? 'IN_USE', note: S(fd, 'note'),
  };
  if (!row.name) back(to, { err: tx('Instrument name is required.') });
  if (!id) {
    const { count } = await c.supabase.from('qc_instruments').select('id', { count: 'exact', head: true });
    row.code = S(fd, 'code') ?? `CAL-${String((count ?? 0) + 1).padStart(4, '0')}`;
    if (S(fd, 'last_cal')) { row.last_cal = S(fd, 'last_cal'); row.cert_no = S(fd, 'cert_no'); row.cal_vendor_id = S(fd, 'cal_vendor_id'); }
  }
  const { error } = id ? await c.supabase.from('qc_instruments').update(row).eq('id', id) : await c.supabase.from('qc_instruments').insert(row);
  if (error) back(to, { err: why(error.message) });
  done(to);
  back(to, { ok: tx('Instrument saved.') });
}
export async function calibrate(id: string, fd: FormData) {
  const c = await requireActive();
  const { error } = await c.supabase.from('qc_instruments').update({ last_cal: S(fd, 'last_cal') ?? today(), cert_no: S(fd, 'cert_no'), cal_vendor_id: S(fd, 'cal_vendor_id'), status: 'IN_USE' }).eq('id', id);
  if (error) back(`${QC}/instruments`, { err: why(error.message) });
  done(`${QC}/instruments`);
  back(`${QC}/instruments`, { ok: tx('Calibration recorded; the next date was calculated from the interval.') });
}

// ═════════════ Audits and CAR ═════════════
export async function createAudit(fd: FormData) {
  const c = await requireActive();
  const { data: num } = await c.supabase.rpc('qc_next', { p: 'AUD' });
  const { error } = await c.supabase.from('qc_audits').insert({
    number: num, project_id: S(fd, 'project_id'), kind: S(fd, 'kind') ?? 'INTERNAL', title: S(fd, 'title'), standard: S(fd, 'standard'), scope: S(fd, 'scope'),
    auditee_vendor_id: S(fd, 'auditee_vendor_id'), planned_on: S(fd, 'planned_on'), lead_auditor: S(fd, 'lead_auditor') ?? displayName(c.profile),
  });
  if (error) back(`${QC}/audits`, { err: why(error.message) });
  done(`${QC}/audits`);
  back(`${QC}/audits`, { ok: tx('{v0} planned.', { v0: num }) });
}
export async function setAudit(id: string, fd: FormData) {
  const c = await requireActive();
  const to = S(fd, 'to')!;
  const { error } = await c.supabase.from('qc_audits').update({ status: to, summary: S(fd, 'summary'), ...(to === 'DONE' ? { done_on: S(fd, 'done_on') ?? today() } : {}) }).eq('id', id);
  if (error) back(`${QC}/audits?id=${id}`, { err: why(error.message) });
  done(`${QC}/audits`);
  back(`${QC}/audits?id=${id}`, { ok: tx('Updated.') });
}
export async function addFinding(fd: FormData) {
  const c = await requireActive();
  const audit_id = S(fd, 'audit_id');
  const project = S(fd, 'project_id') ?? (audit_id ? (await c.supabase.from('qc_audits').select('project_id').eq('id', audit_id).single()).data?.project_id : null);
  const { data: num } = await c.supabase.rpc('qc_next', { p: 'CAR' });
  const { error } = await c.supabase.from('qc_findings').insert({
    number: num, audit_id, project_id: project, grade: S(fd, 'grade') ?? 'MINOR', requirement: S(fd, 'requirement'), description: S(fd, 'description'),
    root_cause: S(fd, 'root_cause'), vendor_id: S(fd, 'vendor_id'), owner_name: S(fd, 'owner_name'), due_date: S(fd, 'due_date') ?? addDays(today(), 14),
  });
  const to = audit_id ? `${QC}/audits?id=${audit_id}` : `${QC}/audits?tab=car`;
  if (error) back(to, { err: why(error.message) });
  done(`${QC}/audits`);
  back(to, { ok: tx('{v0} opened.', { v0: num }) });
}
export async function moveFinding(id: string, fd: FormData) {
  const c = await requireActive();
  const patch: Record<string, any> = {};
  for (const k of ['correction', 'corrective_action', 'root_cause', 'owner_name']) if (fd.has(k)) patch[k] = S(fd, k);
  if (S(fd, 'to')) patch.status = S(fd, 'to');
  if (patch.status === 'CLOSED') { patch.effective = S(fd, 'effective') !== 'no'; patch.verified_at = today(); if (!patch.effective) patch.status = 'ACTION'; }
  const { error } = await c.supabase.from('qc_findings').update(patch).eq('id', id);
  const to = S(fd, 'back') ?? `${QC}/audits?tab=car`;
  if (error) back(to, { err: why(error.message) });
  done(`${QC}/audits`);
  back(to, patch.effective === false ? { warn: tx('Not found effective: the finding went back to action.') } : { ok: tx('Updated.') });
}

// ═════════════ Completions ═════════════
export async function createSystem(fd: FormData) {
  const c = await requireActive();
  const locs = fd.getAll('location_ids').map(String).filter(Boolean);
  const { error } = await c.supabase.from('qc_systems').insert({
    project_id: S(fd, 'project_id'), parent_id: S(fd, 'parent_id'), code: S(fd, 'code'), name: S(fd, 'name'), kind: S(fd, 'kind') ?? 'BUILDING', discipline: S(fd, 'discipline'), location_ids: locs,
  });
  if (error) back(`${QC}/completions`, { err: why(error.message) });
  done(`${QC}/completions`);
  back(`${QC}/completions`, { ok: tx('System added.') });
}
export async function signCertificate(fd: FormData) {
  const c = await requireActive();
  const system = S(fd, 'system_id')!, kind = S(fd, 'kind')!, to = `${QC}/completions?id=${system}`;
  const { data: sys } = await c.supabase.from('qc_systems').select('project_id').eq('id', system).single();
  const { data: ex } = await c.supabase.from('qc_certificates').select('id, status').eq('system_id', system).eq('kind', kind).not('status', 'in', '(VOID,REJECTED)').maybeSingle();
  const status = S(fd, 'go') === 'draft' ? 'DRAFT' : 'SUBMITTED';   // 1st signature contractor (Quality); 2nd signature employer / consultant
  const row = { status, exceptions: S(fd, 'exceptions'), signed_by_contractor: displayName(c.profile) };
  let error;
  if (ex) ({ error } = await c.supabase.from('qc_certificates').update(row).eq('id', ex.id));
  else {
    const { data: num } = await c.supabase.rpc('qc_next', { p: 'CRT' });
    ({ error } = await c.supabase.from('qc_certificates').insert({ number: num, project_id: sys?.project_id, system_id: system, kind, ...row }));
  }
  if (error) back(to, { err: why(error.message) });
  done(`${QC}/completions`);
  back(to, { ok: status === 'SUBMITTED' ? tx('Contractor signature applied; the employer / consultant signature notification was sent.') : tx('Draft saved.') });
}
/** Employer / consultant acceptance signature or rejection with their own user (Q-17). */
export async function clientSignCertificate(id: string, fd: FormData) {
  const c = await requireActive();
  const to = S(fd, 'back') ?? `${QC}/completions`;
  const ok = S(fd, 'decision') === 'sign';
  const { error } = await c.supabase.from('qc_certificates').update({ status: ok ? 'SIGNED' : 'REJECTED', signed_by_client: displayName(c.profile), ...(ok ? {} : { exceptions: S(fd, 'note') }) }).eq('id', id);
  if (error) back(to, { err: why(error.message) });
  await audit(c.supabase, c.user, ok ? 'qc_cert_sign' : 'qc_cert_reject', id);
  done(`${QC}/completions`);
  back(to, { ok: ok ? tx('Certificate signed.') : tx('Certificate rejected; the contractor was notified.') });
}
/** Selects the handover unit and creates subsystems from locations (Q-21). */
export async function generateUnits(fd: FormData) {
  const c = await requireActive();
  const pj = S(fd, 'project_id')!, unit = S(fd, 'handover_unit') ?? 'FLOOR', to = `${QC}/completions?p=${pj}`;
  await c.supabase.from('qc_project_settings').upsert({ project_id: pj, handover_unit: unit, cert_track: S(fd, 'cert_track') ?? 'BUILDING', updated_at: new Date().toISOString() });
  if (unit === 'SYSTEM') { done(`${QC}/completions`); back(to, { ok: tx('Handover unit: system. Define the systems in the form on the right.') }); }
  const { data, error } = await c.supabase.rpc('qc_generate_units', { pj, unit });
  if (error) back(to, { err: why(error.message.replace(/^UNIT:\s*/, '')) });
  done(`${QC}/completions`);
  back(to, { ok: tx('{v0} handover units created.', { v0: data }) });
}

// ═════════════ Ayarlar ═════════════
export async function saveSettings(fd: FormData) {
  const c = await requireActive();
  const rows = [
    { key: 'notice_hours', value: { WIR: N(fd, 'n_WIR') ?? 24, MIR: N(fd, 'n_MIR') ?? 24, TEST: N(fd, 'n_TEST') ?? 48, SURV: N(fd, 'n_SURV') ?? 0 } },
    { key: 'punch_due_days', value: { A: N(fd, 'd_A') ?? 7, B: N(fd, 'd_B') ?? 14, C: N(fd, 'd_C') ?? 30 } },
    { key: 'cal_warn_days', value: N(fd, 'cal_warn_days') ?? 30 },
    { key: 'reinspect_limit', value: N(fd, 'reinspect_limit') ?? 3 },
    { key: 'default_parties', value: Object.fromEntries(['WIR', 'MIR', 'TEST', 'SURV'].map((k) => [k, ['QC', ...['CONSULTANT', 'CLIENT', 'THIRD'].filter((p) => B(fd, `p_${k}_${p}`))]])) },
  ].map((r) => ({ ...r, updated_at: new Date().toISOString() }));
  const { error } = await c.supabase.from('qc_settings').upsert(rows, { onConflict: 'org_id,key' });
  if (error) back(`${QC}/settings`, { err: why(error.message) });
  done(`${QC}/settings`);
  back(`${QC}/settings`, { ok: tx('Settings saved.') });
}
export async function addRootCause(fd: FormData) {
  const c = await requireActive();
  const { error } = await c.supabase.from('qc_root_causes').upsert({ code: S(fd, 'code'), category: S(fd, 'category'), name: S(fd, 'name'), is_active: !B(fd, 'passive') });
  if (error) back(`${QC}/settings`, { err: why(error.message) });
  done(`${QC}/settings`);
  back(`${QC}/settings`, { ok: tx('Root cause saved.') });
}

// ═════════════ Wet-signed form (Q-23) ═════════════
/** Project setting: which records require a wet-signed form (Quality only). */
export async function saveWetSettings(fd: FormData) {
  const c = await requireActive();
  const pj = S(fd, 'project_id'), to = `${QC}/settings${pj ? `?p=${pj}` : ''}`;
  if (!pj) back(to, { err: tx('Select a project.') });
  const kinds = ['WIR', 'MIR', 'TEST', 'SURV', 'CERT'].filter((k) => B(fd, `w_${k}`));
  const { error } = await c.supabase.from('qc_project_settings').upsert({ project_id: pj, wet_sign_kinds: kinds, updated_at: new Date().toISOString() });
  if (error) back(to, { err: why(error.message) });
  await audit(c.supabase, c.user, 'qc_wet_settings', pj!, { kinds });
  done(`${QC}/settings`);
  back(to, { ok: kinds.length ? tx('Wet-signed form required: {v0}.', { v0: kinds.join(', ') }) : tx('A wet-signed form is not required in this project (digital signature only).') });
}
/** Requirement on a single record: empty = project setting, 1 = required, 0 = not required (Quality only). */
export async function setWetRequired(fd: FormData) {
  const c = await requireActive();
  const kind = S(fd, 'kind'), id = S(fd, 'id')!, to = S(fd, 'back') ?? QC;
  const v = S(fd, 'value'), val = v === '1' ? true : v === '0' ? false : null;
  const { error } = await c.supabase.from(kind === 'CERT' ? 'qc_certificates' : 'qc_inspections').update({ wet_sign_required: val }).eq('id', id);
  if (error) back(to, { err: why(error.message.replace(/^WET:\s*/, '')) });
  done(`${QC}/inspections`, `${QC}/completions`);
  back(to, { ok: val === null ? tx('The project setting is applied.') : val ? tx('A wet-signed form is required for this record.') : tx('A wet-signed form is not requested for this record.') });
}
/** Links the scanned wet-signed form to the record; the file was uploaded from the client directly to storage. */
export async function attachWet(fd: FormData): Promise<{ ok: boolean; msg: string }> {
  const c = await requireActive();
  const kind = S(fd, 'kind') === 'CERT' ? 'CERT' : 'INSP', id = S(fd, 'id')!, path = S(fd, 'storage_path')!;
  const { data: a, error } = await c.supabase.from('attachments').insert({
    doc_type: kind === 'CERT' ? 'qc_certificate' : 'qc_inspection', doc_id: id, category: 'wet_signed',
    file_name: S(fd, 'file_name') ?? 'islak-imza.pdf', storage_path: path, size_bytes: N(fd, 'size'), uploaded_by: c.user.id,
  }).select('id').single();
  if (error) { await c.supabase.storage.from('attachments').remove([path]); return { ok: false, msg: why(error.message) }; }
  const r = await c.supabase.rpc('qc_wet_attach', { p_kind: kind, p_id: id, p_attachment: a!.id });
  if (r.error) {
    await c.supabase.from('attachments').delete().eq('id', a!.id);
    await c.supabase.storage.from('attachments').remove([path]);
    return { ok: false, msg: why(r.error.message.replace(/^WET:\s*/, '')) };
  }
  await audit(c.supabase, c.user, 'qc_wet_attach', id, { kind, attachment: a!.id });
  done(`${QC}/inspections`, `${QC}/completions`);
  return { ok: true, msg: kind === 'CERT' ? tx('Wet-signed minutes added; the acceptance signature can be applied.') : tx('Wet-signed form added; the record is closed.') };
}

// ═════════════ External user invitation (Q-22) ═════════════
const site = () => process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]!));
/** "email; Full Name; Job Title" rows (pasted from Excel: tab / semicolon / comma). */
function parseInvites(text: string) {
  const rows: { email: string; first: string | null; last: string | null; title: string | null }[] = [];
  for (const line of text.split(/\r?\n/)) {
    const parts = line.split(/\t|;|,/).map((x) => x.trim().replace(/^"|"$/g, '')).filter(Boolean);
    const ei = parts.findIndex((x) => x.includes('@'));
    if (ei < 0) continue;
    const email = parts[ei].replace(/^<|>$/g, '').toLowerCase();
    const rest = parts.filter((_, i) => i !== ei);
    if (/^e-?posta|^email/i.test(parts[0] ?? '')) continue;       // header row
    const name = rest[0] ?? '';
    const [first, ...ln] = name.split(/\s+/);
    rows.push({ email, first: first || null, last: ln.join(' ') || null, title: rest[1] ?? null });
  }
  return rows;
}
async function mailInvite(c: Awaited<ReturnType<typeof requireActive>>, inv: { id: string; email: string; first_name: string | null; last_name: string | null; note?: string | null }, orgName: string) {
  const { createAdminClient } = await import('@/lib/supabase/server');
  const admin = createAdminClient();
  let sent = false, how = '';
  if (admin) {
    // Supabase invite email: the login account is created immediately (the 0034 approval rule applies for access); the invitee sets a password from the link.
    const r = await admin.auth.admin.inviteUserByEmail(inv.email, { data: { first_name: inv.first_name, last_name: inv.last_name }, redirectTo: `${site()}/auth/callback?next=/app/qaqc` });
    sent = !r.error; how = 'supabase';
  }
  if (!sent) {
    const { sendMail } = await import('@/lib/mail');
    const name = [inv.first_name, inv.last_name].filter(Boolean).join(' ') || inv.email;
    sent = await sendMail(inv.email, tx('ImeceOS invitation · {orgName}', { orgName }),
      tx('<p>Hello {v0},</p><p>{v1} invited you to ImeceOS on behalf of <b>{v2}</b>. Inspection requests, signatures and quality records are handled in the system.</p>', { v0: esc(name), v1: esc(displayName(c.profile)), v2: esc(orgName) })
      + (inv.note ? `<p>${esc(inv.note)}</p>` : '')
      + tx('<p>Sign up at <a href="{v0}">{v1}</a> with the address <b>{v2}</b> (Google / Apple or email). {v3}</p><p>The invitation is valid for 30 days.</p>', { v0: site(), v1: site(), v2: esc(inv.email), v3: c.profile.role === 'admin' ? tx('Your account opens without waiting for approval.') : tx('Your account opens after admin approval.') }));
    how = 'mail';
  }
  if (sent) await c.supabase.from('user_invites').update({ mailed_at: new Date().toISOString() }).eq('id', inv.id);
  return { sent, how };
}
/** Bulk invite: pasted list or CSV file; a company is selected or created, projects are ticked. */
export async function inviteBulk(fd: FormData) {
  const c = await requireActive();
  const to = `${QC}/invites`;
  let org = S(fd, 'org_id');
  if (org === 'new' || (!org && S(fd, 'new_org_name'))) {
    const { data, error } = await c.supabase.rpc('user_invite_org', { p_name: S(fd, 'new_org_name') ?? '', p_kind: S(fd, 'new_org_kind') ?? 'consultant', p_code: S(fd, 'new_org_code') });
    if (error) back(to, { err: why(error.message.replace(/^INVITE:\s*/, '')) });
    org = data as string;
  }
  if (!org) back(to, { err: tx('Select a company or enter a new company name.') });
  let text = String(fd.get('list') ?? '');
  const file = fd.get('file') as File | null;
  if (file && file.size) text += '\n' + (await file.text());
  const rows = parseInvites(text);
  if (!rows.length) back(to, { err: tx('No email found in the list. One person per line: email; Full Name; Job Title') });
  if (rows.length > 300) back(to, { err: tx('At most 300 people at a time ({v0} rows).', { v0: rows.length }) });
  const projects = fd.getAll('project').map(String).filter(Boolean);
  const note = S(fd, 'note'), send = B(fd, 'send'), batch = crypto.randomUUID();
  const { data: o } = await c.supabase.from('dc_orgs').select('name').eq('id', org!).single();
  const count: Record<string, number> = {}, bad: string[] = [];
  let mailed = 0;
  for (const r of rows) {
    const { data, error } = await c.supabase.rpc('user_invite_add', { p_email: r.email, p_first: r.first, p_last: r.last, p_title: r.title, p_org: org, p_projects: projects, p_note: note, p_batch: batch });
    if (error) { bad.push(`${r.email} (${why(error.message.replace(/^INVITE:\s*/, ''))})`); continue; }
    const x = (data as any[])?.[0];
    count[x.outcome] = (count[x.outcome] ?? 0) + 1;
    if (x.outcome === 'INVALID') bad.push(r.email);
    if (send && ['PENDING', 'RENEWED'].includes(x.outcome)) { const m = await mailInvite(c, { id: x.invite_id, email: r.email, first_name: r.first, last_name: r.last, note }, o?.name ?? ''); if (m.sent) mailed++; }
  }
  await audit(c.supabase, c.user, 'invite_bulk', o?.name ?? org!, { batch, count, projects: projects.length });
  done(to);
  const msg = [
    count.PENDING && tx('{n} invitations', { n: count.PENDING }), count.RENEWED && tx('{n} renewed', { n: count.RENEWED }), count.ACTIVATED && tx('{v0} pending accounts activated', { v0: count.ACTIVATED }),
    count.LINKED && tx('{v0} existing users linked to the company', { v0: count.LINKED }), send && tx('{v0} emails sent', { v0: mailed }),
  ].filter(Boolean).join(' · ');
  back(`${to}?batch=${batch}`, bad.length ? { warn: tx('{v0} · not processed: {v1}{v2}', { v0: msg || tx('No invitations'), v1: bad.slice(0, 10).join(', '), v2: bad.length > 10 ? ` +${bad.length - 10}` : '' }) } : { ok: msg || tx('Done.') });
}
export async function resendInvite(id: string) {
  const c = await requireActive();
  const { data: i } = await c.supabase.from('user_invites').select('id, email, first_name, last_name, note, status, org:org_id(name)').eq('id', id).single();
  if (!i || i.status !== 'PENDING') back(`${QC}/invites`, { err: tx('Only pending invitations can be resent.') });
  await c.supabase.from('user_invites').update({ expires_at: new Date(Date.now() + 30 * 864e5).toISOString() }).eq('id', id);
  const m = await mailInvite(c, i as any, (i as any).org?.name ?? '');
  done(`${QC}/invites`);
  back(`${QC}/invites`, m.sent ? { ok: tx('Invitation resent to {v0}; validity extended by 30 days.', { v0: i!.email }) } : { warn: tx('Email could not be sent (RESEND_API_KEY / SUPABASE_SERVICE_ROLE_KEY not set). Send the sign-up link to the person; validity extended by 30 days.') });
}
export async function cancelInvite(id: string) {
  const c = await requireActive();
  const { error } = await c.supabase.from('user_invites').update({ status: 'CANCELLED' }).eq('id', id);
  if (error) back(`${QC}/invites`, { err: why(error.message.replace(/^INVITE:\s*/, '')) });
  done(`${QC}/invites`);
  back(`${QC}/invites`, { ok: tx('Invitation cancelled.') });
}
