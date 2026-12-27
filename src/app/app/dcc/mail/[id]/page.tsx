import { tx } from '@/lib/tx';
import { Fragment } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Reply, ReplyAll, Forward, Printer, Paperclip, FileText, Lock, Building2, Users, ArrowLeft } from 'lucide-react';
import { dccPage } from '@/lib/dcc-server';
import { loadCfg, ATTR_KEYS, outcomeOf } from '@/lib/dcc-config';
import { displayName } from '@/lib/session';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { DCC_BASE, MAIL_ST, aconexRcp, aconexMail, respLabel, fileSize, needsResponse } from '@/lib/dcc';
import { closeOut, markResponded, markUnread } from '../../mail-actions';
import { MAIL_SEL, senderName, projLabel } from '../../q';
import { Tag, Menu, MSubmit, MItem, MSep, Ok } from '../../kit';
import SelectAll from '../../SelectAll';
import { todayIst } from '@/lib/day';

const LINK_HREF: Record<string, (r: string) => string> = {
  po: (r) => `/app/orders/${r}`, ncr: (r) => `/app/site/ncr/${r}`, wps: () => '/app/wps', review: (r) => `${DCC_BASE}/workflows/${r}`,
  vdr: () => `${DCC_BASE}/supplier/items`, mail: (r) => `${DCC_BASE}/mail/${r}`, document: (r) => `${DCC_BASE}/documents/${r}`, task: () => '/app/tasks', meeting: () => '/app/tasks/meetings',
};

/** Mail view (Aconex): thread on the left, the mail on the right: type, subject, sender / recipients / status, attributes, details, body, attachments. */
export default async function MailView(props: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase: s, user, org } = await dccPage();
  const { data: m } = await s.from('dc_mail').select(`${MAIL_SEL}, body, is_response, closed_by`).eq('id', params.id).maybeSingle<any>();
  if (!m) notFound();
  await s.from('dc_mail_recipients').update({ read_at: new Date().toISOString() }).eq('mail_id', m.id).eq('user_id', user.id).is('read_at', null);
  const cfg = await loadCfg(s, m.project_id);

  const { data: thread } = await s.from('dc_mail').select(`${MAIL_SEL}`).eq('thread_id', m.thread_id).eq('status', 'sent').order('created_at').limit(250);
  const ids = (thread ?? []).map((x: any) => x.id).concat(m.id);
  const [{ data: rcp }, { data: docs }, { data: atts }, { data: links }, { data: closer }] = await Promise.all([
    s.from('dc_mail_recipients').select('mail_id, kind, user_id, org_id, read_at, responded_at, response_mail_id, hard_copy, profiles(first_name, last_name, email), dc_orgs(code, name)').in('mail_id', ids),
    s.from('dc_mail_docs').select('mail_id, sort, dc_revisions(id, rev, version, doc_status, revision_date, review_code, file_name, size_bytes, dc_documents!dc_revisions_document_id_fkey(id, number, title, discipline, doc_type))').eq('mail_id', m.id).order('sort'),
    s.from('attachments').select('id, doc_id, file_name, size_bytes').eq('doc_type', 'dc_mail').in('doc_id', ids),
    s.from('dc_mail_links').select('mail_id, link_type, ref, label').eq('mail_id', m.id),
    m.closed_by ? s.from('profiles').select('first_name, last_name, email').eq('id', m.closed_by).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const senderOrg = m.from_org === org.id;
  const mineR = (rcp ?? []).find((r: any) => r.mail_id === m.id && r.user_id === user.id);
  const myOpen = mineR && mineR.kind === 'to' && needsResponse(m.response_type) && !mineR.responded_at && !m.closed_at;
  const rs = (rcp ?? []).filter((r: any) => r.mail_id === m.id && (r.kind !== 'bcc' || m.from_user === user.id || r.user_id === user.id));
  const overall = MAIL_ST[aconexMail(m, rs)];
  const myst = mineR ? MAIL_ST[aconexRcp(mineR, m)] : null;
  const t = cfg.mtype(m.mail_type);

  // Thread tree: replies sit under the mail they answer
  const th = (thread ?? []) as any[];
  const depth = (x: any): number => { let d = 0, cur = x; while (cur?.parent_id && d < 8) { cur = th.find((y) => y.id === cur.parent_id); if (!cur) break; d++; } return d; };
  const ordered: any[] = [];
  const walk = (pid: string | null) => th.filter((x) => (pid ? x.parent_id === pid : !x.parent_id || !th.some((y) => y.id === x.parent_id))).forEach((x) => { ordered.push(x); walk(x.id); });
  walk(null);

  const who2 = (r: any) => (r.profiles ? displayName(r.profiles) : '—');
  const toR = rs.filter((r: any) => r.kind === 'to'), ccR = rs.filter((r: any) => r.kind === 'cc'), bccR = rs.filter((r: any) => r.kind === 'bcc');
  const ds = (docs ?? []) as any[];
  const as = (atts ?? []).filter((a: any) => a.doc_id === m.id);

  return (
    <div>
      <div className="sticky top-10 z-20 flex flex-wrap items-center gap-2 border-b border-border bg-surface px-4 py-2 sm:px-6">
        <Link href={`${DCC_BASE}/mail`} className="me-1 flex items-center gap-1 text-[13px] text-muted hover:text-ink"><ArrowLeft size={14} />{tx('Back to search')}</Link>
        <Link href={`${DCC_BASE}/mail/new?reply=${m.id}`} className="flex h-8 items-center gap-1 rounded-md border border-border px-3 text-[13px] hover:bg-surface-2"><Reply size={13} />{tx('Reply to mail')}</Link>
        <Link href={`${DCC_BASE}/mail/new?reply=${m.id}&all=1`} className="flex h-8 items-center gap-1 rounded-md border border-border px-3 text-[13px] hover:bg-surface-2"><ReplyAll size={13} />{tx('Reply all')}</Link>
        <Link href={`${DCC_BASE}/mail/new?fwd=${m.id}`} className="flex h-8 items-center gap-1 rounded-md border border-border px-3 text-[13px] hover:bg-surface-2"><Forward size={13} />{tx('Forward')}</Link>
        <form className="contents">
          <input type="hidden" name="mail_id" value={m.id} />
          <Menu label={tx('More')}>
            {senderOrg && !m.closed_at && <MSubmit formAction={closeOut}>{tx('Close Out · no further action')}</MSubmit>}
            {senderOrg && m.closed_at && <MSubmit formAction={closeOut} name="reopen" value="1">{tx('Reopen')}</MSubmit>}
            {myOpen && <MSubmit formAction={markResponded}>{tx('I replied outside the system')}</MSubmit>}
            {mineR && <MSubmit formAction={markUnread}>{tx('Mark as unread')}</MSubmit>}
            <MSep />
            <MItem href={`/api/dcc/print/${m.id}`}>{tx('Print / PDF')}</MItem>
          </Menu>
        </form>
        <a href={`/api/dcc/print/${m.id}`} target="_blank" className="ms-auto flex h-8 items-center gap-1 rounded-md border border-border px-3 text-[13px] hover:bg-surface-2"><Printer size={13} />{tx('Print')}</a>
      </div>
      {searchParams.ok && <Ok>{searchParams.ok === 'kayit' ? tx('Incoming mail registered; the people it was distributed to have been notified.') : tx('Sent: {number}. This mail can no longer be changed.', { number: m.number })}</Ok>}

      <div className="grid grid-cols-1 gap-0 lg:grid-cols-[300px_minmax(0,1fr)]">
        {/* Thread */}
        <aside className="border-b border-border bg-surface-2/30 lg:min-h-[calc(100vh-7rem)] lg:border-b-0 lg:border-e">
          <p className="border-b border-border px-4 py-2.5 text-[13px] font-semibold">{(ordered[0] ?? m).subject}<span className="block text-[11px] font-normal uppercase tracking-wider text-muted">{cfg.mtype((ordered[0] ?? m).mail_type)?.label} · {tx('{n} mail', { n: ordered.length })}</span></p>
          <ul>
            {ordered.map((x) => {
              const xr = (rcp ?? []).filter((r: any) => r.mail_id === x.id && r.kind !== 'bcc');
              const st = MAIL_ST[aconexMail(x, xr)];
              const nAtt = (atts ?? []).filter((a: any) => a.doc_id === x.id).length + (x.dc_mail_docs?.[0]?.count ?? 0);
              return (
                <li key={x.id} style={{ paddingLeft: `${Math.min(depth(x), 5) * 12}px` }} className={`border-b border-border/70 ${x.id === m.id ? 'bg-accent/10' : ''}`}>
                  <Link href={`${DCC_BASE}/mail/${x.id}`} className="block px-3 py-2 hover:bg-surface-2">
                    <div className="flex items-center justify-between gap-2"><span className="truncate text-[13px] font-medium">{x.registered ? x.details?.ext_from : senderName(x)}</span><span className="shrink-0 text-[11px] text-muted">{fmtDate(x.sent_at)}</span></div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-muted"><span className="truncate uppercase">{x.dc_orgs?.name}</span><span className="shrink-0 font-mono">{x.number}</span></div>
                    <div className="mt-1 flex items-center gap-2 text-[11px] text-muted">
                      <span title={tx('Company')}><Building2 size={11} className="inline" /> {new Set(xr.map((r: any) => r.org_id)).size}</span>
                      <span title={tx('Recipient')}><Users size={11} className="inline" /> {xr.length}</span>
                      <span title={tx('Attachment')}><Paperclip size={11} className="inline" /> {nAtt}</span>
                      {st.label !== MAIL_ST.na.label && <span className={`ms-auto ${st.tone === 'ok' ? 'text-ok' : st.tone === 'danger' ? 'text-danger' : st.tone === 'warn' ? 'text-warn' : ''}`}>{st.label}</span>}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </aside>

        {/* Mail */}
        <article className="min-w-0 p-4 sm:p-6">
          <div className="mx-auto max-w-4xl space-y-4">
            <div className="card overflow-hidden">
              <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
                <div>
                  <p className="text-[11px] uppercase tracking-[0.18em] text-muted">{m.registered ? tx('External incoming mail · registered') : m.dc_orgs?.name}</p>
                  <p className="mt-2 text-[10px] uppercase tracking-[0.16em] text-muted">{tx('Mail type')}</p>
                  <p className="text-[14px] font-semibold uppercase">{t?.label ?? m.mail_type}</p>
                </div>
                <div className="text-end"><p className="font-mono text-[15px] font-semibold text-gold">{m.number}</p>{m.confidential && <Tag tone="danger"><Lock size={11} className="me-1" />{tx('Confidential')}</Tag>}</div>
              </div>
              <div className="px-5 py-4">
                <h1 className="text-[20px] font-semibold leading-snug">{m.subject}</h1>
                <dl className="mt-3 grid grid-cols-[130px_1fr] gap-x-3 gap-y-1.5 text-[13px]">
                  <dt className="text-muted">{tx('Sender')}</dt><dd>{m.registered ? <>{m.details?.ext_from} <span className="text-muted">· {tx('registered by')} {senderName(m)} ({m.dc_orgs?.name})</span></> : <>{senderName(m)} <span className="text-muted">· {m.dc_orgs?.name}</span></>}</dd>
                  <dt className="text-muted">{tx('To')}</dt><dd>{toR.map((r: any) => `${who2(r)} (${r.dc_orgs?.code})`).join(', ') || '—'}</dd>
                  {ccR.length > 0 && <><dt className="text-muted">{tx('Information')}</dt><dd>{ccR.map((r: any) => `${who2(r)} (${r.dc_orgs?.code})`).join(', ')}</dd></>}
                  {bccR.length > 0 && <><dt className="text-muted">{tx('Confidential')}</dt><dd>{bccR.map((r: any) => who2(r)).join(', ')}</dd></>}
                  <dt className="text-muted">{tx('Sent at')}</dt><dd>{fmtDateTime(m.sent_at)}{m.registered && m.external_ref && <span className="text-muted"> · {tx('their reference')} {m.external_ref}{m.external_date ? ` (${fmtDate(m.external_date)})` : ''}</span>}</dd>
                  <dt className="text-muted">{tx('Status')}</dt><dd className="flex flex-wrap items-center gap-2"><Tag tone={(myst ?? overall).tone} title={(myst ?? overall).en}>{(myst ?? overall).label}</Tag>{myst && senderOrg && <span className="text-[12px] text-muted">{tx('Overall:')} {overall.label}</span>}{m.closed_at && <span className="text-[12px] text-muted">{closer ? displayName(closer as any) : ''} · {fmtDateTime(m.closed_at)}</span>}</dd>
                  {needsResponse(m.response_type) && <><dt className="text-muted">{tx('Response required')}</dt><dd>{respLabel(m.response_type)} · <b className={m.due_date < todayIst() && overall.tone !== 'ok' ? 'text-danger' : ''}>{fmtDate(m.due_date)}</b></dd></>}
                  {m.purpose && <><dt className="text-muted">{tx('Reason for issue')}</dt><dd>{cfg.lbl('reason_for_issue', m.purpose)}</dd></>}
                  <dt className="text-muted">{tx('Project')}</dt><dd>{projLabel(m.projects)}</dd>
                  {m.thread_id !== m.id && <><dt className="text-muted">{tx('Reference')}</dt><dd>{tx('thread {number}', { number: (ordered[0] ?? m).number })} · {m.reply_type === 'reply' ? tx('reply mail') : m.reply_type === 'forward' ? tx('forwarded mail') : tx('mail')}</dd></>}
                </dl>
              </div>
              {ATTR_KEYS.mail.some((k) => m.attributes?.[k]) && (
                <div className="border-t border-border bg-surface-2/40 px-5 py-3">
                  <p className="text-[10px] uppercase tracking-[0.16em] text-muted">{tx('Attributes')}</p>
                  <dl className="mt-1 grid grid-cols-[130px_1fr] gap-x-3 gap-y-1 text-[13px]">{ATTR_KEYS.mail.filter((k) => m.attributes?.[k]).map((k) => <Fragment key={k}><dt className="text-muted">{cfg.attr(k)}</dt><dd>{cfg.lbl(k, m.attributes[k])}</dd></Fragment>)}</dl>
                </div>
              )}
              {t && t.fields.some((f) => m.details?.[f.key]) && (
                <div className="border-t border-border px-5 py-3">
                  <p className="text-[10px] uppercase tracking-[0.16em] text-muted">{tx('Type details')}</p>
                  <dl className="mt-1 grid grid-cols-[180px_1fr] gap-x-3 gap-y-1.5 text-[13px]">{t.fields.filter((f) => m.details?.[f.key]).map((f) => <Fragment key={f.key}><dt className="text-muted">{f.label}</dt><dd className="whitespace-pre-wrap">{f.type === 'list' ? cfg.lbl(f.list!, m.details[f.key]) : m.details[f.key]}</dd></Fragment>)}</dl>
                </div>
              )}
              <div className="border-t border-border px-5 py-4">
                <pre className="whitespace-pre-wrap font-[inherit] text-[14px] leading-relaxed">{m.body || <span className="text-muted">{tx('No text.')}</span>}</pre>
              </div>
            </div>

            {(ds.length > 0 || as.length > 0) && (
              <form className="card overflow-hidden" method="get">
                <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface-2/50 px-4 py-2">
                  <p className="text-[13px] font-semibold">{tx('Attachments')} ({ds.length + as.length})</p>
                  {ds.length > 0 && <>
                    <SelectAll name="revs" />
                    <Menu label={tx('With selected')}>
                      <MSubmit formAction={`${DCC_BASE}/workflows/new`}>{tx('Start workflow')}</MSubmit>
                      <MSubmit formAction={`${DCC_BASE}/mail/new`}>{tx('Send by transmittal')}</MSubmit>
                    </Menu>
                  </>}
                </div>
                {ds.length > 0 && (
                  <div className="overflow-x-auto"><table className="tbl min-w-[760px]">
                    <thead><tr><th className="w-8" /><th>{tx('File')}</th><th>{tx('Document no.')}</th><th>Rev</th><th>{tx('Rev. date')}</th><th>{tx('Title')}</th><th>{tx('Status')}</th></tr></thead>
                    <tbody>{ds.map((d: any) => {
                      const r = d.dc_revisions; const doc = r?.dc_documents;
                      const oc = r?.review_code ? outcomeOf(cfg.defSet, r.review_code) : null;
                      return (
                        <tr key={r?.id}>
                          <td><input type="checkbox" name="revs" value={r?.id} aria-label={tx('Select {name}', { name: doc?.number })} /></td>
                          <td>{r?.file_name ? <a href={`/api/dcc/file/${r.id}`} title={`${r.file_name} · ${fileSize(r.size_bytes)}`}><FileText size={15} className="text-danger" /></a> : <span className="text-[11px] text-muted">{tx('placeholder')}</span>}</td>
                          <td className="whitespace-nowrap">{doc ? <Link href={`${DCC_BASE}/documents/${doc.id}`} className="text-gold">{doc.number}</Link> : '—'}</td>
                          <td>{r?.rev}{r?.version > 1 ? `.${r.version}` : ''}</td>
                          <td className="whitespace-nowrap text-[13px]">{fmtDate(r?.revision_date)}</td>
                          <td className="text-[13px]">{doc?.title}</td>
                          <td className="text-[12px]">{cfg.lbl('doc_status', r?.doc_status)}{oc && <div><Tag tone={oc.color}>{oc.code} · {oc.label}</Tag></div>}</td>
                        </tr>
                      );
                    })}</tbody>
                  </table></div>
                )}
                {as.length > 0 && <ul className="space-y-1 border-t border-border px-4 py-3 text-[13px]">{as.map((a: any) => <li key={a.id}><a href={`/api/file/${a.id}`} className="flex items-center gap-2 hover:underline"><Paperclip size={13} className="text-muted" />{a.file_name}<span className="text-muted">{fileSize(a.size_bytes)}</span></a></li>)}</ul>}
              </form>
            )}

            {(links ?? []).length > 0 && (
              <div className="card p-4 text-[13px]"><p className="mb-1 font-semibold">{tx('Records linked to this mail')}</p>
                <ul className="space-y-0.5">{(links ?? []).map((l: any) => <li key={l.link_type + l.ref}><Link href={(LINK_HREF[l.link_type] ?? (() => '#'))(l.ref)} className="text-gold hover:underline">{l.label ?? l.ref}</Link></li>)}</ul>
              </div>
            )}

            <div className="card overflow-hidden">
              <p className="border-b border-border px-4 py-2 text-[13px] font-semibold">{tx('Recipients and their status')}</p>
              <div className="overflow-x-auto"><table className="tbl min-w-[640px]">
                <thead><tr><th>{tx('Recipient')}</th><th>{tx('Company')}</th><th>{tx('Type')}</th><th>{tx('Read at')}</th><th>{tx('Status')}</th></tr></thead>
                <tbody>{rs.map((r: any) => {
                  const x = MAIL_ST[aconexRcp(r, m)];
                  return (
                    <tr key={r.user_id + r.kind}>
                      <td className="text-[13px]">{who2(r)}{r.hard_copy && <span className="ms-1 text-[11px] text-muted">({tx('hard copy')})</span>}</td>
                      <td className="text-[13px]">{r.dc_orgs?.name}</td>
                      <td className="text-[12px] uppercase text-muted">{r.kind === 'to' ? tx('To') : r.kind === 'cc' ? tx('Information') : tx('Blind')}</td>
                      <td className="whitespace-nowrap text-[12px] text-muted">{r.read_at ? fmtDateTime(r.read_at) : tx('not read')}</td>
                      <td><Tag tone={x.tone}>{x.label}</Tag>{r.response_mail_id && <Link href={`${DCC_BASE}/mail/${r.response_mail_id}`} className="ms-2 text-[12px] text-gold">{tx('reply mail')} →</Link>}</td>
                    </tr>
                  );
                })}</tbody>
              </table></div>
            </div>
          </div>
        </article>
      </div>
    </div>
  );
}
