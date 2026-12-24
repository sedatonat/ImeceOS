import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { csvResponse } from '@/lib/csv';
import { displayName } from '@/lib/session';
import { mailTypeLabel, respLabel, mailStatus } from '@/lib/dcc';
import { tx } from '@/lib/tx';
import { todayIst } from '@/lib/day';

// DCC export (CSV, opens in Excel): document register (MDR), correspondence log, comment sheet (CRS). RLS visibility applies.
export async function GET(req: NextRequest) {
  const s = createClient();
  const { data: { user } } = await s.auth.getUser();
  if (!user) return new NextResponse(tx('No session'), { status: 401 });
  const q = req.nextUrl.searchParams;
  const kind = q.get('kind');
  const stamp = todayIst();
  if (kind === 'register') {
    let dq = s.from('dc_documents').select('id, number, title, discipline, doc_type, wps_code, area, status, current_rev_id, projects(job_no), dc_orgs(code)').order('number').limit(5000);
    if (q.get('p')) dq = dq.eq('project_id', q.get('p')!);
    const { data: docs } = await dq;
    const ids = (docs ?? []).map((d) => d.id).concat('00000000-0000-0000-0000-000000000000');
    const { data: revs } = await s.from('dc_revisions').select('id, document_id, rev, version, purpose, state, doc_status, review_code, review_status, revision_date, file_name, created_at').in('document_id', ids).order('created_at', { ascending: false });
    const rows: any[][] = [[tx('Project'), tx('Owner'), tx('Document no.'), tx('Title'), tx('Discipline'), tx('Type'), 'WPS', tx('Area'), 'Rev', tx('Reason for issue'), tx('Document status'), tx('Review code'), tx('Review'), tx('Rev. date'), tx('File'), tx('Number of revisions')]];
    for (const d of docs ?? []) {
      const rs = (revs ?? []).filter((r) => r.document_id === d.id);
      const r = rs.find((x) => x.id === d.current_rev_id) ?? rs[0];
      rows.push([(d as any).projects?.job_no, (d as any).dc_orgs?.code, d.number, d.title, d.discipline, d.doc_type, d.wps_code, d.area, r ? `${r.rev}${r.version > 1 ? '.' + r.version : ''}` : '', r?.purpose, d.status === 'void' ? tx('Withdrawn from use') : r?.doc_status ?? r?.state, r?.review_code, r?.review_status, r?.revision_date, r?.file_name, rs.length]);
    }
    return csvResponse(rows, `kayit-defteri-${stamp}`);
  }
  if (kind === 'mail') {
    let mq = s.from('dc_mail').select('number, mail_type, subject, sent_at, due_date, response_type, closed_at, status, purpose, projects(job_no), dc_orgs(code), sender:profiles!dc_mail_from_user_fkey(first_name, last_name, email), rcp:dc_mail_recipients!dc_mail_recipients_mail_id_fkey(kind, responded_at, dc_orgs(code))').eq('status', 'sent').order('sent_at', { ascending: false }).limit(10000);
    if (q.get('p')) mq = mq.eq('project_id', q.get('p')!);
    if (q.get('type')) mq = mq.eq('mail_type', q.get('type')!);
    const { data } = await mq;
    const rows: any[][] = [[tx('Project'), 'No', tx('Type'), tx('Subject'), tx('Sending company'), tx('Sender'), tx('Recipient companies'), tx('Sent on'), tx('Purpose'), tx('Reply'), tx('Reply date'), tx('Status')]];
    for (const m of data ?? []) rows.push([(m as any).projects?.job_no, m.number, mailTypeLabel(m.mail_type), m.subject, (m as any).dc_orgs?.code, (m as any).sender ? displayName((m as any).sender) : '', Array.from(new Set(((m as any).rcp ?? []).filter((r: any) => r.kind === 'to').map((r: any) => r.dc_orgs?.code))).join(' '), m.sent_at?.slice(0, 10), m.purpose, respLabel(m.response_type), m.due_date, mailStatus(m, (m as any).rcp ?? []).label]);
    return csvResponse(rows, `yazisma-kutugu-${stamp}`);
  }
  if (kind === 'transmittals') {
    let mq = s.from('dc_mail').select('id, number, subject, purpose, sent_at, projects(job_no), dc_orgs(code), rcp:dc_mail_recipients!dc_mail_recipients_mail_id_fkey(kind, dc_orgs(code)), dc_mail_docs(dc_revisions(rev, dc_documents!dc_revisions_document_id_fkey(number, title)))').eq('status', 'sent').eq('mail_type', 'TRN').order('sent_at', { ascending: false }).limit(5000);
    if (q.get('p')) mq = mq.eq('project_id', q.get('p')!);
    const { data } = await mq;
    const rows: any[][] = [[tx('Project'), tx('Transmittal no.'), tx('Date'), tx('Sender'), tx('Recipient companies'), tx('Reason for issue'), tx('Document no.'), 'Rev', tx('Title')]];
    for (const m of (data ?? []) as any[]) for (const d of m.dc_mail_docs ?? []) rows.push([m.projects?.job_no, m.number, m.sent_at?.slice(0, 10), m.dc_orgs?.code, Array.from(new Set((m.rcp ?? []).filter((r: any) => r.kind === 'to').map((r: any) => r.dc_orgs?.code))).join(' '), m.purpose, d.dc_revisions?.dc_documents?.number, d.dc_revisions?.rev, d.dc_revisions?.dc_documents?.title]);
    return csvResponse(rows, `transmittal-raporu-${stamp}`);
  }
  if (kind === 'crs' && q.get('review')) {
    const { data: w } = await s.from('dc_reviews').select('number').eq('id', q.get('review')!).maybeSingle();
    const { data } = await s.from('dc_review_comments').select('ref, comment, severity, response, status, created_at, response_at, author:profiles!dc_review_comments_created_by_fkey(first_name, last_name, email), dc_revisions(rev, dc_documents!dc_revisions_document_id_fkey(number))').eq('review_id', q.get('review')!).order('created_at');
    const rows: any[][] = [['#', tx('Controlled document'), 'Rev', tx('Place'), tx('Severity'), tx('Comment'), tx('Commented by'), tx('Date'), tx('Reply'), tx('Reply date'), tx('Status')]];
    (data ?? []).forEach((c: any, i) => rows.push([i + 1, c.dc_revisions?.dc_documents?.number, c.dc_revisions?.rev, c.ref, c.severity, c.comment, c.author ? displayName(c.author) : '', c.created_at?.slice(0, 10), c.response, c.response_at?.slice(0, 10), c.status]));
    return csvResponse(rows, `CRS-${w?.number ?? tx('review')}`);
  }
  return new NextResponse(tx('Unknown type'), { status: 400 });
}
