import { tx } from '@/lib/tx';
import Link from 'next/link';
import { Megaphone, Mail, GitBranch, PackageCheck, FileEdit, Send, Building2 } from 'lucide-react';
import { companyNames, dccPage, curProject } from '@/lib/dcc-server';
import { loadEff } from '@/lib/perms';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { DCC_BASE, DCC_MOD, MAIL_ST, aconexRcp, today, daysLate, mailTypeLabel, SD_ST } from '@/lib/dcc';
import { MAIL_SEL, senderName, myCounts, isOpen } from '../q';
import { DHead, Tag, Btn } from '../kit';
import { Stat, StatGrid } from '@/components/ui';

/** My Tasks (Aconex Tasks › My Tasks): mail awaiting reply, documents to review, supplier document tasks. */
export default async function MyTasks() {
  const { supabase: s, user, profile, org } = await dccPage();
  const p = curProject();
  const t = today();
  // Document control also enters the answers of companies that have nobody on the system.
  const enters = org.is_home && (await loadEff(s, user.id, profile.role)).can(DCC_MOD.workflows, 'edit');
  const [cnt, { data: notices }, { data: myRcp }, { data: steps }, { data: sd }, { data: sentOpen }, { data: drafts }, { data: owed }, firm] = await Promise.all([
    myCounts(s, user.id),
    s.from('dc_mail').select('id, number, subject, body, sent_at, pinned_until, dc_orgs(code, name)').eq('mail_type', 'NOT').eq('status', 'sent').gte('pinned_until', t).order('sent_at', { ascending: false }).limit(5),
    s.from('dc_mail_recipients').select('mail_id').eq('user_id', user.id).eq('kind', 'to').is('responded_at', null).limit(1000),
    s.from('dc_wf_doc_steps').select('id, review_id, step_id, date_due, date_in, dc_review_steps(name, seq), dc_reviews!dc_wf_doc_steps_review_id_fkey(id, number, title, project_id, initiator_org, dc_orgs!dc_reviews_initiator_org_fkey(code, name))').contains('assignees', [user.id]).eq('status', 'in_progress').order('date_due').limit(1000),
    s.from('vdr_items').select('id, code, title, submission_status, required_date, last_submitted_at, review_id, package_id, dc_sd_packages!inner(id, number, description, project_id, owner_org, supplied_by, status, owner:dc_orgs!dc_sd_packages_owner_org_fkey(code, name), supplier:dc_orgs!dc_sd_packages_supplied_by_fkey(code, name))').in('submission_status', ['submission_required', 'submitted']).eq('dc_sd_packages.status', 'active').limit(2000),
    s.from('dc_mail').select(MAIL_SEL).eq('status', 'sent').eq('from_org', org.id).in('response_type', ['reply', 'action', 'approval']).is('closed_at', null).not('due_date', 'is', null).order('due_date').limit(500),
    s.from('dc_mail').select('id, number, subject, mail_type, created_at').eq('status', 'draft').eq('from_user', user.id).order('created_at', { ascending: false }).limit(20),
    enters ? s.from('dc_wf_doc_steps').select('id, review_id, step_id, date_due, date_in, dc_review_steps(name, reviewers), dc_reviews!dc_wf_doc_steps_review_id_fkey!inner(number, title, project_id, status), dc_revisions(rev, dc_documents!dc_revisions_document_id_fkey(id, number))').eq('status', 'in_progress').eq('assignees', '{}').eq('dc_reviews.status', 'active').order('date_due').limit(1000) : Promise.resolve({ data: [] as any[] }),
    companyNames(s),
  ]);
  const ids = Array.from(new Set((myRcp ?? []).map((x) => x.mail_id)));
  let mq: any = ids.length ? s.from('dc_mail').select(MAIL_SEL).in('id', ids).eq('status', 'sent').in('response_type', ['reply', 'action', 'approval']).is('closed_at', null).not('due_date', 'is', null).order('due_date') : null;
  if (mq && p) mq = mq.eq('project_id', p);
  const { data: mails } = mq ? await mq : { data: [] as any[] };

  // Workflow: group per workflow + step (Aconex "Documents awaiting your review")
  const groups = new Map<string, { wf: any; step: any; n: number; due: string | null; in: string | null; step_id: string }>();
  for (const x of (steps ?? []) as any[]) {
    if (p && x.dc_reviews?.project_id !== p) continue;
    const k = `${x.review_id}:${x.step_id}`;
    const g = groups.get(k) ?? { wf: x.dc_reviews, step: x.dc_review_steps, n: 0, due: x.date_due, in: x.date_in, step_id: x.step_id };
    g.n++; if (x.date_due && (!g.due || x.date_due < g.due)) g.due = x.date_due;
    groups.set(k, g);
  }
  // Supplier: awaiting submission on the supplier side; submitted (review not started) on the owner side
  const sdRows = ((sd ?? []) as any[]).filter((x) => (!p || x.dc_sd_packages.project_id === p));
  const toSubmit = sdRows.filter((x) => x.submission_status === 'submission_required' && x.dc_sd_packages.supplied_by === org.id);
  const toReview = sdRows.filter((x) => x.submission_status === 'submitted' && x.dc_sd_packages.owner_org === org.id && !x.review_id);
  const byPkg = (rows: any[]) => {
    const m = new Map<string, { pkg: any; n: number; late: number; first: string | null }>();
    for (const r of rows) {
      const g = m.get(r.package_id) ?? { pkg: r.dc_sd_packages, n: 0, late: 0, first: null };
      g.n++; if (r.required_date && r.required_date < t) g.late++;
      if (r.required_date && (!g.first || r.required_date < g.first)) g.first = r.required_date;
      m.set(r.package_id, g);
    }
    return Array.from(m.values());
  };
  const answers = ((owed ?? []) as any[]).filter((x) => (!p || x.dc_reviews.project_id === p) && firm(x.dc_review_steps?.reviewers));
  const byFirm = Array.from(answers.reduce((m, x) => { const f = firm(x.dc_review_steps?.reviewers), g = m.get(f) ?? { n: 0, late: 0 }; g.n++; if (x.date_due < t) g.late++; return m.set(f, g); }, new Map<string, { n: number; late: number }>())) as [string, { n: number; late: number }][];
  const waiting = ((sentOpen ?? []) as any[]).filter(isOpen).filter((m) => !p || m.project_id === p);

  const Sec = ({ id, icon, title, n, children, empty }: { id: string; icon: React.ReactNode; title: string; n: number; children: React.ReactNode; empty: string }) => (
    <section id={id} className="card overflow-hidden scroll-mt-16">
      <p className="flex items-center gap-2 border-b border-border bg-surface-2/40 px-4 py-2.5 font-semibold">{icon}{title}<span className="ms-1 rounded-full bg-surface-2 px-2 text-[12px] font-normal">{n}</span></p>
      {n ? children : <p className="px-4 py-6 text-[13px] text-muted">{empty}</p>}
    </section>
  );

  return (
    <div>
      <DHead title={tx('My tasks')} sub={`${org.name} · ${tx('Aconex “My Tasks”: everything waiting for your reply, review or submission')}`} right={<><Btn href={`${DCC_BASE}/documents/upload`}>{tx('Add document')}</Btn><Btn href={`${DCC_BASE}/mail/new`} gold>{tx('New mail')}</Btn></>} />
      <div className="space-y-4 p-4 sm:p-6">
        {/* Tile → Stat (shared indicator card, icon + tone coded by format) */}
        <StatGrid cols={5}>
          <Stat href={`${DCC_BASE}/mail?box=inbox&unread=1`} label={tx('Unread mail')} value={cnt.unread} icon={Mail} />
          <Stat href="#mail" label={tx('Awaiting my reply')} value={(mails ?? []).length} icon={Send} sub={tx('{n} late records', { n: (mails ?? []).filter((m: any) => m.due_date < t).length })} tone={(mails ?? []).some((m: any) => m.due_date < t) ? 'danger' : undefined} />
          <Stat href="#wf" label={tx('Documents for my review')} value={(steps ?? []).length} icon={GitBranch} sub={tx('{n} late records', { n: cnt.tasksLate })} tone={cnt.tasksLate > 0 ? 'danger' : undefined} />
          <Stat href="#sd" label={org.is_home ? tx('Supplier submissions to review') : tx('Documents requested from me')} value={org.is_home ? toReview.length : toSubmit.length} icon={PackageCheck} />
          <Stat href="#waiting" label={tx('Replies our company awaits')} value={waiting.length} icon={FileEdit} sub={tx('{n} late records', { n: waiting.filter((m) => m.due_date < t).length })} tone={waiting.some((m) => m.due_date < t) ? 'warn' : undefined} />
        </StatGrid>

        {(notices ?? []).length > 0 && (
          <section className="card overflow-hidden border-gold/50">
            <p className="flex items-center gap-2 border-b border-border px-4 py-2.5 font-semibold"><Megaphone size={15} className="text-gold" />{tx('Notice board')}</p>
            <ul className="divide-y divide-border">{(notices ?? []).map((n: any) => (
              <li key={n.id} className="px-4 py-3"><Link href={`${DCC_BASE}/mail/${n.id}`} className="font-medium hover:underline">{n.subject}</Link><p className="line-clamp-2 text-[13px] text-muted">{n.body}</p><p className="text-[11px] text-muted">{n.number} · {n.dc_orgs?.name} · {fmtDate(n.sent_at)}</p></li>
            ))}</ul>
          </section>
        )}

        <Sec id="mail" icon={<Mail size={15} />} title={tx('Mail awaiting reply (Mail · Outstanding)')} n={(mails ?? []).length} empty={tx('No mail is waiting for your reply.')}>
          <div className="overflow-x-auto"><table className="tbl min-w-[860px]">
            <thead><tr><th>{tx('Mail no.')}</th><th>{tx('Subject')}</th><th>{tx('Sender')}</th><th>{tx('Type')}</th><th>{tx('Response date')}</th><th>{tx('Status')}</th></tr></thead>
            <tbody>{(mails ?? []).map((m: any) => {
              const st = MAIL_ST[aconexRcp((m.rcp ?? []).find((r: any) => r.user_id === user.id) ?? { kind: 'to' }, m)];
              return (
                <tr key={m.id}>
                  <td className="whitespace-nowrap"><Link href={`${DCC_BASE}/mail/${m.id}`} className="text-gold">{m.number}</Link></td>
                  <td className="max-w-[380px] truncate"><Link href={`${DCC_BASE}/mail/${m.id}`} className="hover:underline">{m.subject}</Link></td>
                  <td className="whitespace-nowrap text-[13px]">{senderName(m)}<div className="text-[11px] text-muted">{m.dc_orgs?.name}</div></td>
                  <td className="text-[13px]">{mailTypeLabel(m.mail_type)}</td>
                  <td className={`whitespace-nowrap text-[13px] ${m.due_date < t ? 'font-semibold text-danger' : ''}`}>{fmtDate(m.due_date)}{m.due_date < t && <div className="text-[11px]">{tx('{n} days late', { n: daysLate(m.due_date) })}</div>}</td>
                  <td><Tag tone={st.tone}>{st.label}</Tag></td>
                </tr>
              );
            })}</tbody>
          </table></div>
        </Sec>

        <Sec id="wf" icon={<GitBranch size={15} />} title={tx('Documents to review (Workflows)')} n={groups.size} empty={tx('No review step is assigned to you.')}>
          <div className="overflow-x-auto"><table className="tbl min-w-[860px]">
            <thead><tr><th>{tx('Workflow')}</th><th>{tx('Step')}</th><th>{tx('Initiator')}</th><th>{tx('Controlled document')}</th><th>{tx('In')}</th><th>{tx('Due by')}</th><th /></tr></thead>
            <tbody>{Array.from(groups.values()).slice(0, 50).map((g) => (
              <tr key={`${g.wf?.id}:${g.step_id}`}>
                <td className="whitespace-nowrap"><Link href={`${DCC_BASE}/workflows/${g.wf?.id}`} className="text-gold">{g.wf?.number}</Link><div className="max-w-[300px] truncate text-[12px] text-muted">{g.wf?.title}</div></td>
                <td className="text-[13px]">{g.step?.name}</td>
                <td className="text-[13px]">{g.wf?.dc_orgs?.name}</td>
                <td className="text-[13px]">{g.n}</td>
                <td className="whitespace-nowrap text-[13px]">{fmtDate(g.in)}</td>
                <td className={`whitespace-nowrap text-[13px] ${g.due && g.due < t ? 'font-semibold text-danger' : ''}`}>{fmtDate(g.due)}{g.due && g.due < t && <div className="text-[11px]">{tx('{n} days late', { n: daysLate(g.due) })}</div>}</td>
                <td><Link href={`${DCC_BASE}/workflows/${g.wf?.id}/review?step=${g.step_id}`} className="btn-gold h-8 px-3 py-1 text-[12px]">{tx('Review now')}</Link></td>
              </tr>
            ))}</tbody>
          </table></div>
          {groups.size > 50 && <p className="px-4 pb-3 text-[12px] text-muted">{tx('The 50 oldest are shown.')} <Link href={`${DCC_BASE}/workflows?mine=1`} className="text-gold">{tx('All my reviews')}</Link></p>}
        </Sec>

        {enters && (
          <Sec id="answers" icon={<Building2 size={15} />} title={tx('Answers awaited from outside companies')} n={answers.length} empty={tx('No outside company owes an answer on a document.')}>
            <p className="px-4 pt-3 text-[13px] text-muted">{tx('These companies do not use the system. When their letter arrives, enter the answer and the document moves on.')} {byFirm.map(([f, g]) => <span key={f} className="me-3 whitespace-nowrap text-ink">{f}: {g.n}{g.late ? <span className="text-danger"> ({tx('{n} late records', { n: g.late })})</span> : null}</span>)}</p>
            <div className="overflow-x-auto"><table className="tbl min-w-[860px]">
              <thead><tr><th>{tx('Controlled document')}</th><th>{tx('Workflow')}</th><th>{tx('Step')}</th><th>{tx('Company')}</th><th>{tx('In')}</th><th>{tx('Due by')}</th><th /></tr></thead>
              <tbody>{answers.slice(0, 50).map((x) => (
                <tr key={x.id}>
                  <td className="whitespace-nowrap font-mono text-[12px]"><Link href={`${DCC_BASE}/documents/${x.dc_revisions?.dc_documents?.id}`} className="hover:text-gold">{x.dc_revisions?.dc_documents?.number} · {x.dc_revisions?.rev}</Link></td>
                  <td><Link href={`${DCC_BASE}/workflows/${x.review_id}`} className="text-gold">{x.dc_reviews.number}</Link><div className="max-w-[300px] truncate text-[12px] text-muted">{x.dc_reviews.title}</div></td>
                  <td className="text-[13px]">{x.dc_review_steps?.name}</td>
                  <td className="text-[13px]">{firm(x.dc_review_steps?.reviewers)}</td>
                  <td className="whitespace-nowrap text-[13px]">{fmtDate(x.date_in)}</td>
                  <td className={`whitespace-nowrap text-[13px] ${x.date_due < t ? 'font-semibold text-danger' : ''}`}>{fmtDate(x.date_due)}{x.date_due < t && <div className="text-[11px]">{tx('{n} days late', { n: daysLate(x.date_due) })}</div>}</td>
                  <td><Link href={`${DCC_BASE}/workflows/${x.review_id}/review?step=${x.step_id}`} className="btn-ghost h-8 whitespace-nowrap px-3 py-1 text-[12px]">{tx('Enter the answer')}</Link></td>
                </tr>
              ))}</tbody>
            </table></div>
            {answers.length > 50 && <p className="px-4 pb-3 text-[12px] text-muted">{tx('The 50 oldest are shown.')} <Link href={`${DCC_BASE}/workflows?wst=active&sst=in_progress`} className="text-gold">{tx('All running workflows')}</Link></p>}
          </Sec>)}

        <Sec id="sd" icon={<PackageCheck size={15} />} title={org.is_home ? tx('Supplier submissions · awaiting review') : tx('Supplier documents · submission required')} n={org.is_home ? toReview.length : toSubmit.length} empty={tx('No pending supplier document tasks.')}>
          <div className="overflow-x-auto"><table className="tbl min-w-[760px]">
            <thead><tr><th>{tx('Package')}</th><th>{org.is_home ? tx('Supplier') : tx('Requesting company (vendor tasks)')}</th><th>{tx('Controlled document')}</th><th>{org.is_home ? tx('Status') : tx('Earliest due date')}</th><th /></tr></thead>
            <tbody>{byPkg(org.is_home ? toReview : toSubmit).map((g) => (
              <tr key={g.pkg.id}>
                <td><Link href={`${DCC_BASE}/supplier/${g.pkg.id}`} className="text-gold">{g.pkg.number}</Link><div className="text-[12px] text-muted">{g.pkg.description}</div></td>
                <td className="text-[13px]">{org.is_home ? g.pkg.supplier?.name : g.pkg.owner?.name}</td>
                <td className="text-[13px]">{g.n}{g.late ? <span className="ms-1 text-danger">({tx('{n} late records', { n: g.late })})</span> : null}</td>
                <td className="text-[13px]">{org.is_home ? <Tag tone={SD_ST.submitted.tone}>{SD_ST.submitted.label}</Tag> : fmtDate(g.first)}</td>
                <td><Link href={`${DCC_BASE}/supplier/${g.pkg.id}?st=${org.is_home ? 'submitted' : 'submission_required'}`} className="btn-gold h-8 px-3 py-1 text-[12px]">{org.is_home ? tx('Take into review') : tx('Submit document')}</Link></td>
              </tr>
            ))}</tbody>
          </table></div>
        </Sec>

        <Sec id="waiting" icon={<Send size={15} />} title={tx('Mail our company awaits a reply to')} n={waiting.length} empty={tx('No open mail is waiting for a reply to your company.')}>
          <div className="overflow-x-auto"><table className="tbl min-w-[760px]">
            <thead><tr><th>{tx('Mail no.')}</th><th>{tx('Subject')}</th><th>{tx('Waiting on')}</th><th>{tx('Response date')}</th></tr></thead>
            <tbody>{waiting.slice(0, 50).map((m: any) => (
              <tr key={m.id}>
                <td className="whitespace-nowrap"><Link href={`${DCC_BASE}/mail/${m.id}`} className="text-gold">{m.number}</Link></td>
                <td className="max-w-[380px] truncate">{m.subject}</td>
                <td className="text-[13px]">{firm((m.rcp ?? []).filter((r: any) => r.kind === 'to' && !r.responded_at).map((r: any) => `o:${r.org_id}`)) || '—'}</td>
                <td className={`whitespace-nowrap text-[13px] ${m.due_date < t ? 'font-semibold text-danger' : ''}`}>{fmtDate(m.due_date)}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </Sec>

        {(drafts ?? []).length > 0 && (
          <section className="card overflow-hidden">
            <p className="flex items-center gap-2 border-b border-border px-4 py-2.5 font-semibold"><FileEdit size={15} />{tx('My drafts')}</p>
            <ul className="divide-y divide-border">{(drafts ?? []).map((d: any) => (
              <li key={d.id} className="flex items-center gap-3 px-4 py-2 text-[13px]"><Link href={`${DCC_BASE}/mail/new?draft=${d.id}`} className="text-gold">{mailTypeLabel(d.mail_type)}</Link><span className="flex-1 truncate">{d.subject}</span><span className="text-muted">{fmtDateTime(d.created_at)}</span></li>
            ))}</ul>
          </section>
        )}
      </div>
    </div>
  );
}
