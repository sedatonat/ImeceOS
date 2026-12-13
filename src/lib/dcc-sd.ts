import { fail } from '@/lib/fail';
import { dccNotify, type Ctx } from '@/lib/dcc-server';
import { createMail } from '@/lib/dcc-mail';
import { DCC_BASE, today, addDays } from '@/lib/dcc';
import { tx } from './tx';

// Vendor documents (Aconex Supplier Documents): package → request (Submission Required) → submission (Submitted) → review → Completed / resubmission.

/** Vendor submitted: the item becomes "Submitted" and a transmittal goes to the requesting company. If the owner company marks it, only the status changes (Mark as Submitted). */
export async function sdSubmitted(c: Ctx, itemId: string, revs: string[], comments?: string | null) {
  const s = c.supabase;
  const { data: it } = await s.from('vdr_items').select('id, code, title, submissions, package_id, project_id, required_for, dc_sd_packages(id, number, description, project_id, owner_org, supplied_by, recipients, review_days)').eq('id', itemId).single();
  if (!it) fail(tx('Vendor document item not found.'));
  const pkg: any = (it as any).dc_sd_packages;
  const { data: rv } = revs.length ? await s.from('dc_revisions').select('id, rev, document_id').in('id', revs) : { data: [] as any[] };
  const first: any = rv?.[0];
  const cycle = (it!.submissions ?? 0) + 1;
  await s.from('vdr_items').update({ submission_status: 'submitted', status: 'submitted', document_id: first?.document_id ?? null, last_revision_id: first?.id ?? null, rev: first?.rev ?? null, submitted_date: today(), last_submitted_at: new Date().toISOString(), submissions: cycle, comments_out: comments ?? null, review_code: null, review_id: null }).eq('id', itemId);
  let mailId: string | null = null;
  if (pkg && c.org.id === pkg.supplied_by && revs.length) {
    const to = ((pkg.recipients ?? []) as string[]).length ? (pkg.recipients as string[]) : [`o:${pkg.owner_org}`];
    const m = await createMail(c, {
      project_id: pkg.project_id, mail_type: 'TRN', subject: tx('Vendor document · {pkg} · {item}', { pkg: pkg.number, item: `${it!.code} ${it!.title}` }), purpose: it!.required_for ?? 'IFA',
      body: `${tx('Submitted by {org} for package {pkg} (submission {cycle}).', { org: c.org.name, pkg: pkg.number, cycle })}${comments ? `\n\n${tx('Remarks: {text}', { text: comments })}` : ''}`,
      to, response_type: 'approval', due_date: addDays(today(), pkg.review_days ?? 10), revs, links: [{ type: 'vdr', ref: itemId, label: `${pkg.number} · ${it!.code}` }],
    });
    mailId = m.id;
  }
  await s.from('dc_sd_history').insert({ item_id: itemId, cycle, event: c.org.id === pkg?.supplied_by ? 'submitted' : 'marked_submitted', revision_id: first?.id ?? null, mail_id: mailId, note: comments ?? null, by_org: c.org.id });
}

/** Review finished: rejection → resubmission requested (the same period restarts); other outcomes → completed. */
export async function sdReviewed(c: Ctx, itemId: string, outcome: string | null, reject: boolean, reviewId: string) {
  const s = c.supabase;
  const { data: it } = await s.from('vdr_items').select('id, code, title, submissions, dc_sd_packages(number, supplier_days, supplied_by, send_to)').eq('id', itemId).maybeSingle();
  if (!it) return;
  const pkg: any = (it as any).dc_sd_packages;
  await s.from('vdr_items').update(reject
    ? { submission_status: 'submission_required', status: 'returned', required_date: addDays(today(), pkg?.supplier_days ?? 14), last_outcome: outcome, review_code: outcome, returned_date: today(), review_id: reviewId }
    : { submission_status: 'completed', status: 'accepted', last_outcome: outcome, review_code: outcome, returned_date: today(), review_id: reviewId }).eq('id', itemId);
  await s.from('dc_sd_history').insert({ item_id: itemId, cycle: it.submissions ?? 1, event: 'reviewed', review_id: reviewId, outcome, by_org: c.org.id });
  if (reject && pkg) {
    const { data: mem } = await s.from('dc_org_members').select('user_id').eq('org_id', pkg.supplied_by);
    await dccNotify(s, { event: 'dc_sd_request', userIds: (mem ?? []).map((m) => m.user_id), actorId: c.user.id, title: tx('Resubmission requested · {pkg} · {code}', { pkg: pkg.number, code: it.code }), body: `${it.title}\n${tx('Review outcome: {outcome}. Revise and submit by {date}.', { outcome, date: addDays(today(), pkg.supplier_days ?? 14) })}`, link: `${DCC_BASE}/supplier/items?st=submission_required` });
  }
}
