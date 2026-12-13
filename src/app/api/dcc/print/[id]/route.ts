import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { displayName } from '@/lib/session';
import { mailTypeLabel, purposeLabel, respLabel } from '@/lib/dcc';
import { tx, uiLang, uiLocale } from '@/lib/tx';

const e = (v: any) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const d = (v?: string | null) => (v ? new Date(v).toLocaleDateString(uiLocale(), { timeZone: 'Europe/Istanbul' }) : '—');

/** Letter printout; for a transmittal, a cover form with the document list (with a receipt signature field). */
export async function GET(_: NextRequest, { params }: { params: { id: string } }) {
  const s = createClient();
  const { data: { user } } = await s.auth.getUser();
  if (!user) return new NextResponse(tx('No session'), { status: 401 });
  const { data: m } = await s.from('dc_mail').select('*, projects(job_no, name), dc_orgs(code, name), sender:profiles!dc_mail_from_user_fkey(first_name, last_name, email, title)').eq('id', params.id).maybeSingle<any>();
  if (!m) return new NextResponse(tx('Not found'), { status: 404 });
  const [{ data: rcp }, { data: docs }, { data: atts }] = await Promise.all([
    s.from('dc_mail_recipients').select('kind, profiles(first_name, last_name, email), dc_orgs(code, name)').eq('mail_id', m.id).neq('kind', 'bcc'),
    s.from('dc_mail_docs').select('sort, dc_revisions(rev, version, purpose, revision_date, file_name, review_code, dc_documents!dc_revisions_document_id_fkey(number, title, discipline, doc_type))').eq('mail_id', m.id).order('sort'),
    s.from('attachments').select('file_name').eq('doc_type', 'dc_mail').eq('doc_id', m.id),
  ]);
  const who = (k: string) => (rcp ?? []).filter((r: any) => r.kind === k).map((r: any) => `${r.profiles ? displayName(r.profiles) : ''} (${r.dc_orgs?.code})`).join(', ') || '—';
  const trn = m.mail_type === 'TRN' || (docs ?? []).length > 0;
  const html = `<!DOCTYPE html><html lang="${uiLang()}"><head><meta charset="utf-8"><title>${e(m.number)}</title>
<style>body{font:12px/1.5 -apple-system,Segoe UI,Arial,sans-serif;color:#111;margin:28px}h1{font-size:18px;margin:4px 0}.k{color:#666;font-size:10px;text-transform:uppercase;letter-spacing:.14em}
.g{display:grid;grid-template-columns:repeat(3,1fr);gap:8px 16px;margin:14px 0;border:1px solid #ccc;padding:10px}table{width:100%;border-collapse:collapse;margin-top:10px}th,td{border:1px solid #bbb;padding:5px 7px;text-align:left;vertical-align:top}th{background:#f1f1f1;font-size:10px;text-transform:uppercase}
pre{white-space:pre-wrap;font:inherit}.s{margin-top:36px;display:grid;grid-template-columns:1fr 1fr;gap:32px}.s div{border-top:1px solid #333;padding-top:4px;font-size:11px;min-height:40px}@media print{button{display:none}}</style></head><body>
<button onclick="print()" style="float:right">${tx('Print')}</button><p class="k">${e(m.dc_orgs?.name)} · ImeceOS DCC</p><h1>${trn ? tx('TRANSMITTAL / DOCUMENT ISSUE FORM') : e(mailTypeLabel(m.mail_type)).toLocaleUpperCase(uiLocale())}</h1>
<div class="g"><div><div class="k">${tx('Number')}</div><b>${e(m.number)}</b></div><div><div class="k">${tx('Date')}</div>${d(m.sent_at ?? m.created_at)}</div><div><div class="k">${tx('Project')}</div>${e(m.projects?.job_no)} · ${e(m.projects?.name)}</div>
<div><div class="k">${tx('Sender')}</div>${e(m.sender ? displayName(m.sender) : '')} · ${e(m.dc_orgs?.name)}</div><div><div class="k">${tx('To')}</div>${e(who('to'))}</div><div><div class="k">${tx('Cc')}</div>${e(who('cc'))}</div>
${m.purpose ? `<div><div class="k">${tx('Purpose of issue')}</div>${e(purposeLabel(m.purpose))}</div>` : ''}<div><div class="k">${tx('Reply')}</div>${e(respLabel(m.response_type))}${m.due_date ? ` · ${d(m.due_date)}` : ''}</div><div><div class="k">${tx('Type')}</div>${e(mailTypeLabel(m.mail_type))}</div></div>
<p><b>${tx('Subject')}:</b> ${e(m.subject)}</p>${m.body ? `<pre>${e(m.body)}</pre>` : ''}
${(docs ?? []).length ? `<table><thead><tr><th>#</th><th>${tx('Document no.')}</th><th>${tx('Title')}</th><th>${tx('Discipline')}</th><th>${tx('Type')}</th><th>Rev</th><th>${tx('Rev. date')}</th><th>${tx('Purpose')}</th><th>${tx('Code')}</th></tr></thead><tbody>${(docs ?? []).map((x: any, i: number) => { const r = x.dc_revisions; return `<tr><td>${i + 1}</td><td>${e(r?.dc_documents?.number)}</td><td>${e(r?.dc_documents?.title)}</td><td>${e(r?.dc_documents?.discipline)}</td><td>${e(r?.dc_documents?.doc_type)}</td><td>${e(r?.rev)}${r?.version > 1 ? '.' + r.version : ''}</td><td>${d(r?.revision_date)}</td><td>${e(r?.purpose ?? m.purpose)}</td><td>${e(r?.review_code ?? '')}</td></tr>`; }).join('')}</tbody></table>` : ''}
${(atts ?? []).length ? `<p class="k" style="margin-top:12px">${tx('Attachments')}</p><ul>${(atts ?? []).map((a) => `<li>${e(a.file_name)}</li>`).join('')}</ul>` : ''}
<div class="s"><div>${tx('Sender (name, signature)')}</div><div>${tx('Received by (name, signature, date)')}</div></div></body></html>`;
  return new NextResponse(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
}
