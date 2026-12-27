import { tx, L } from '@/lib/tx';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BookOpenCheck, FileText, Lock, Download, Upload, Send, GitBranch, Pencil, QrCode } from 'lucide-react';
import { dccPage } from '@/lib/dcc-server';
import { loadCfg, outcomeOf, ATTR_KEYS } from '@/lib/dcc-config';
import { displayName } from '@/lib/session';
import { fmtDate, fmtDateTime, fmtDay } from '@/lib/format';
import { DCC_BASE, EVENT, WF_ST, fileSize, STATE } from '@/lib/dcc';
import { Tag, Menu, MSubmit, MSep, Ok } from '../../kit';
import { bulkDocs, restoreVersion, editMeta } from '../../doc-actions';
import { confirmRead } from '../../read/actions';
import { loadRights } from '@/lib/rights';

const TABS = L<[string, string][]>([['details', 'Document overview tab'], ['versions', 'Versions'], ['transmittals', 'Transmittals'], ['workflows', 'Workflows'], ['shares', 'Distribution'], ['events', 'Event log']]);

/** Document properties (Aconex Document Properties): details, version history, transmittals, workflows, distribution, event log. */
export default async function DocView(props: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; edit?: string; ok?: string }> }) {
  const sp = await props.searchParams;
  const params = await props.params;
  const { supabase: s, user, org } = await dccPage();
  const { data: d } = await s.from('dc_documents').select('*, projects(job_no, name), dc_orgs(code, name), locker:profiles!dc_documents_locked_by_fkey(first_name, last_name, email)').eq('id', params.id).maybeSingle<any>();
  if (!d) notFound();
  const cfg = await loadCfg(s, d.project_id);
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab! : 'details';
  const { data: revs } = await s.from('dc_revisions').select('*, profiles!dc_revisions_created_by_fkey(first_name, last_name, email)').eq('document_id', d.id).order('created_at', { ascending: false });
  const cur = (revs ?? []).find((r: any) => r.id === d.current_rev_id) ?? (revs ?? [])[0];
  const mine = d.owner_org_id === org.id;
  const revIds = (revs ?? []).map((r: any) => r.id).concat('00000000-0000-0000-0000-000000000000');
  const [{ data: mails }, { data: wfs }, { data: shares }, { data: events }] = await Promise.all([
    tab === 'transmittals' ? s.from('dc_mail_docs').select('revision_id, dc_mail(id, number, subject, mail_type, purpose, sent_at, status, dc_orgs(code, name), rcp:dc_mail_recipients!dc_mail_recipients_mail_id_fkey(kind, dc_orgs(code)))').in('revision_id', revIds) : Promise.resolve({ data: [] as any[] }),
    tab === 'workflows' ? s.from('dc_review_docs').select('revision_id, outcome, dc_reviews(id, number, title, status, started_at, completed_at, due_date, review_set_id)').in('revision_id', revIds) : Promise.resolve({ data: [] as any[] }),
    tab === 'shares' ? s.from('dc_shares').select('revision_id, shared_at, mail_id, dc_orgs(code, name), dc_mail(number)').eq('document_id', d.id).order('shared_at', { ascending: false }) : Promise.resolve({ data: [] as any[] }),
    tab === 'events' ? s.from('dc_doc_events').select('id, event, detail, at, revision_id, profiles(first_name, last_name, email), dc_orgs(code)').eq('document_id', d.id).order('at', { ascending: false }).limit(300) : Promise.resolve({ data: [] as any[] }),
  ]);
  // View record (once an hour)
  const { data: seen } = await s.from('dc_doc_events').select('id').eq('document_id', d.id).eq('actor', user.id).eq('event', 'viewed').gte('at', new Date(Date.now() - 3600000).toISOString()).limit(1);
  if (!seen?.length) await s.from('dc_doc_events').insert({ document_id: d.id, revision_id: cur?.id ?? null, event: 'viewed', org_id: org.id });
  // paper copies out on site; the button shows once a revision is released for the site
  const [{ data: ask }, { data: out }, { data: stage }, rights] = await Promise.all([s.from('dc_reads').select('id, due_on').eq('document_id', d.id).eq('user_id', user.id).is('done_at', null).order('due_on').limit(1).maybeSingle(), s.from('v_dc_prints').select('copies, state').eq('document_id', d.id).is('returned_on', null), s.from('v_en_documents').select('site_rev_id').eq('id', d.id).maybeSingle(), loadRights(s, 'dokuman')]);
  const outside = (out ?? []) as { copies: number; state: string }[], printable = !!stage?.site_rev_id && rights.has('dokuman.prints.change');
  const revOf = (id: string) => (revs ?? []).find((r: any) => r.id === id);
  const oc = cur?.review_code ? outcomeOf(cfg.defSet, cur.review_code) : null;
  const P = ({ k, v }: { k: string; v: React.ReactNode }) => <><dt className="text-muted">{k}</dt><dd>{v || <span className="text-muted/60">—</span>}</dd></>;

  return (
    <div>
      <div className="antet bg-canvas border-b border-border px-4 py-3 sm:px-6">
        <p className="text-[12px] text-muted"><Link href={`${DCC_BASE}/documents`} className="hover:text-ink">{tx('Document register')}</Link> · {d.projects?.job_no} · {mine ? tx('our company\'s document') : tx('{org} document (received by transmittal)', { org: d.dc_orgs?.name })}</p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <h1 className="tracking-[-0.01em] font-mono text-[18px] font-semibold">{d.number}</h1>
          <span className="text-[18px]">· {cur?.title ?? d.title}</span>
          {d.locked && <Tag tone="warn"><Lock size={11} className="me-1" />{tx('Locked')} · {d.locker ? displayName(d.locker) : ''}</Tag>}
          {d.status === 'void' && <Tag tone="danger">{tx('Retired')}</Tag>}
          {cur?.review_status === 'in_review' && <Tag tone="warn">{tx('In review')}</Tag>}
          {oc && <Tag tone={oc.color}>{oc.code} · {oc.label}</Tag>}
        </div>
        <form method="get" className="mt-3 flex flex-wrap items-center gap-2">
          {cur && <input type="hidden" name="revs" value={cur.id} />}
          <input type="hidden" name="doc_id" value={d.id} />
          {cur?.file_name && <a href={`/api/dcc/file/${cur.id}`} className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-3 text-[13px] hover:bg-surface-2"><Download size={13} />{tx('Download')}</a>}
          {mine && <Link href={`${DCC_BASE}/documents/upload?doc=${d.id}`} className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-3 text-[13px] hover:bg-surface-2"><Upload size={13} />{tx('Update (new revision)')}</Link>}
          <button formAction={`${DCC_BASE}/mail/new`} className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-3 text-[13px] hover:bg-surface-2"><Send size={13} />Transmittal</button>
          <button formAction={`${DCC_BASE}/workflows/new`} className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-3 text-[13px] hover:bg-surface-2"><GitBranch size={13} />{tx('Start workflow')}</button>
          {printable && <Link href={`${DCC_BASE}/prints?p=${d.project_id}&new=1&doc=${d.id}`} className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-3 text-[13px] hover:bg-surface-2"><QrCode size={13} />{tx('Hand out a print')}</Link>}
          {!!stage?.site_rev_id && rights.has('dokuman.reads.change') && <Link href={`${DCC_BASE}/read?p=${d.project_id}&t=docs&d=${d.id}`} className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-3 text-[13px] hover:bg-surface-2"><BookOpenCheck size={13} />{tx('Who has read it?')}</Link>}
          {mine && <Link href={`?tab=details&edit=1`} className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-3 text-[13px] hover:bg-surface-2"><Pencil size={13} />{tx('Edit details')}</Link>}
          {mine && (
            <Menu label={tx('More')}>
              {!d.locked ? <MSubmit formAction={bulkDocs} name="op" value="lock">{tx('Lock')}</MSubmit> : <MSubmit formAction={bulkDocs} name="op" value="unlock">{tx('Unlock')}</MSubmit>}
              <MSep />
              {d.status !== 'void' ? <MSubmit formAction={bulkDocs} name="op" value="void" danger>{tx('Retire')}</MSubmit> : <MSubmit formAction={bulkDocs} name="op" value="restore">{tx('Put back in use')}</MSubmit>}
            </Menu>
          )}
        </form>
      </div>
      {ask && <form action={confirmRead} className="flex flex-wrap items-center gap-3 border-b border-gold/40 bg-gold/10 px-4 py-3 text-[13px] sm:px-6"><input type="hidden" name="id" value={ask.id} /><input type="hidden" name="back" value={`${DCC_BASE}/documents/${d.id}`} /><span className="min-w-0 flex-1 basis-64">{tx('You are asked to read this document by {d}. Confirm it when you know what changes for your work.', { d: fmtDay(ask.due_on) })}</span><button className="btn-gold">{tx('I have read and understood it')}</button></form>}
      {sp.ok && <Ok>{sp.ok === 'revizyon' ? tx('The new revision has been entered into the register; the old revision is now “superseded”.') : tx('Saved.')}</Ok>}

      <nav className="tabrow gap-1 border-b border-border px-4 sm:px-6" aria-label={tx('Tabs')}>
        {TABS.map(([k, l]) => <Link key={k} href={`?tab=${k}`} className={`whitespace-nowrap border-b-2 px-3 py-2 text-[13px] ${k === tab ? 'border-gold font-semibold' : 'border-transparent text-muted hover:text-ink'}`}>{l}{k === 'versions' ? ` (${(revs ?? []).length})` : ''}</Link>)}
      </nav>

      <div className="p-4 sm:p-6">
        {tab === 'details' && !sp.edit && cur && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="card p-5">
              <dl className="grid grid-cols-[170px_1fr] gap-x-4 gap-y-2 text-[13px]">
                <P k={tx('Document no.')} v={<span className="font-mono">{d.number}</span>} /><P k={tx('Title')} v={cur.title ?? d.title} />
                <P k={tx('Revision')} v={<b>{cur.rev}</b>} /><P k={tx('Version')} v={cur.version} />
                <P k={tx('Status')} v={cur.placeholder ? tx('Placeholder (awaiting file)') : cfg.lbl('doc_status', cur.doc_status)} />
                <P k={tx('Discipline')} v={cfg.lbl('discipline', d.discipline)} /><P k={tx('Type')} v={cfg.lbl('doc_type', d.doc_type)} /><P k={tx('Category')} v={cur.category ? cfg.lbl('category', cur.category) : ''} />
                <P k={tx('Revision date')} v={fmtDate(cur.revision_date)} /><P k={tx('Date created')} v={fmtDate(cur.date_created)} /><P k={tx('Registered on')} v={fmtDateTime(cur.created_at)} />
                <P k={tx('Registered by')} v={cur.profiles ? displayName(cur.profiles) : ''} /><P k={tx('Author')} v={cur.author} /><P k={tx('Print size')} v={cur.print_size} />
                <P k={tx('Reason for issue')} v={cur.purpose ? cfg.lbl('reason_for_issue', cur.purpose) : ''} />
                <P k={tx('Review outcome')} v={oc ? <Tag tone={oc.color}>{oc.code} · {oc.label}</Tag> : cur.review_status === 'in_review' ? tx('In review') : ''} />
                <P k={tx('WPS / area')} v={[d.wps_code, d.area].filter(Boolean).join(' · ')} />
                {ATTR_KEYS.doc.map((k) => <P key={k} k={cfg.attr(k)} v={cur.attrs?.[k]} />)}
                <P k={tx('Vendor document no. / rev')} v={[cur.vendor_doc_no, cur.vendor_rev].filter(Boolean).join(' / ')} />
                <P k={tx('Contractor document no. / rev')} v={[cur.contractor_doc_no, cur.contractor_rev].filter(Boolean).join(' / ')} />
                <P k={tx('Package no.')} v={cur.package_no} /><P k={tx('Tag number')} v={cur.tag_no} /><P k={tx('Planned submission')} v={fmtDate(cur.planned_submission)} />
                <P k={tx('Confidential')} v={d.confidential ? tx('Yes') : tx('No')} /><P k={tx('Remarks')} v={cur.comments} /><P k={tx('Revision note')} v={cur.description} />
              </dl>
            </div>
            <aside className="card h-fit p-4 text-[13px]">
              <p className="label">{tx('File')}</p>
              {cur.file_name ? <a href={`/api/dcc/file/${cur.id}`} className="flex items-center gap-2 text-gold hover:underline"><FileText size={16} className="text-danger" />{cur.file_name}</a> : <p className="text-muted">{tx('No file (placeholder).')}</p>}
              <p className="mt-1 text-muted">{fileSize(cur.size_bytes)} {cur.mime}</p>
              <p className="label mt-4">{tx('Owner')}</p><p>{d.dc_orgs?.name}</p>
              <p className="label mt-4">{tx('Project')}</p><p>{d.projects?.job_no} · {d.projects?.name}</p>
              {!!outside.length && <><p className="label mt-4">{tx('Prints on site')}</p><p><Link href={`${DCC_BASE}/prints?p=${d.project_id}&q=${encodeURIComponent(d.number)}`} className="text-gold hover:underline">{outside.reduce((n, x) => n + x.copies, 0) === 1 ? tx('1 copy') : tx('{n} copies', { n: outside.reduce((n, x) => n + x.copies, 0) })}</Link>{outside.some((x) => x.state === 'old') && <span className="text-danger"> · {tx('Old')}</span>}</p></>}
            </aside>
          </div>
        )}

        {tab === 'details' && sp.edit && cur && mine && (
          <form action={editMeta} className="card max-w-4xl space-y-4 p-5">
            <input type="hidden" name="doc_id" value={d.id} /><input type="hidden" name="rev_id" value={cur.id} />
            <p className="text-[13px] text-muted">{tx('Details of revision {rev} (version {n}). To change the file upload a new revision with “Update”.', { rev: cur.rev, n: cur.version })}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2"><label htmlFor="e-t" className="label">{tx('Title *')}</label><input id="e-t" name="title" required defaultValue={d.title} className="input" /></div>
              {([['doc_status', tx('Status *'), cur.doc_status], ['discipline', tx('Discipline'), d.discipline], ['doc_type', tx('Type'), d.doc_type], ['category', tx('Category'), cur.category], ['print_size', tx('Print size'), cur.print_size]] as [string, string, string][]).map(([k, l, v]) => (
                <div key={k}><label htmlFor={`e-${k}`} className="label">{l}</label><select id={`e-${k}`} name={k} defaultValue={v ?? ''} required={k === 'doc_status'} className="input"><option value="">—</option>{cfg.list(k).map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select></div>
              ))}
              {([['author', tx('Author'), cur.author], ['revision_date', tx('Revision date'), cur.revision_date], ['date_created', tx('Date created'), cur.date_created], ['planned_submission', tx('Planned submission'), cur.planned_submission], ['wps_code', 'WPS', d.wps_code], ['area', tx('Area'), d.area], ['vendor_doc_no', tx('Vendor document no.'), cur.vendor_doc_no], ['vendor_rev', tx('Vendor rev'), cur.vendor_rev], ['contractor_doc_no', tx('Contractor document no.'), cur.contractor_doc_no], ['contractor_rev', tx('Contractor rev'), cur.contractor_rev], ['package_no', tx('Package no.'), cur.package_no], ['tag_no', tx('Tag number'), cur.tag_no]] as [string, string, string][]).map(([k, l, v]) => (
                <div key={k}><label htmlFor={`e-${k}`} className="label">{l}</label>{/date|submission/.test(k) ? <DateField id={`e-${k}`} name={k} defaultValue={v ?? ''} className="input" /> : <input id={`e-${k}`} type="text" name={k} defaultValue={v ?? ''} className="input" />}</div>
              ))}
              {ATTR_KEYS.doc.map((k) => <div key={k}><label htmlFor={`e-${k}`} className="label">{cfg.attr(k)}</label><input id={`e-${k}`} name={k} defaultValue={cur.attrs?.[k] ?? ''} className="input" /></div>)}
              <div className="sm:col-span-2"><label htmlFor="e-c" className="label">{tx('Remarks')}</label><textarea id="e-c" name="comments" rows={2} defaultValue={cur.comments ?? ''} className="input" /></div>
              <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="confidential" defaultChecked={d.confidential} />{tx('Confidential document')}</label>
            </div>
            <div className="flex gap-2"><button className="btn-gold">{tx('Save')}</button><Link href="?tab=details" className="btn-ghost">{tx('Cancel')}</Link></div>
          </form>
        )}

        {tab === 'versions' && (
          <div className="card overflow-x-auto"><table className="tbl min-w-[900px]">
            <thead><tr><th>{tx('File')}</th><th>Rev</th><th>{tx('Version')}</th><th>{tx('Status')}</th><th>{tx('Rev. date')}</th><th>{tx('Review status')}</th><th>{tx('Registered')}</th><th>{tx('Registered by')}</th><th>{tx('Note')}</th><th /></tr></thead>
            <tbody>{(revs ?? []).map((r: any) => {
              const o = r.review_code ? outcomeOf(cfg.defSet, r.review_code) : null;
              return (
                <tr key={r.id} className={r.id === cur?.id ? 'bg-gold/5' : ''}>
                  <td>{r.file_name ? <a href={`/api/dcc/file/${r.id}`} title={r.file_name}><FileText size={15} className="text-danger" /></a> : '—'}</td>
                  <td className="font-semibold">{r.rev}</td><td>{r.version}</td>
                  <td className="text-[13px]">{r.placeholder ? tx('Placeholder') : cfg.lbl('doc_status', r.doc_status)}<div className="text-[11px] text-muted">{STATE[r.state]?.label}</div></td>
                  <td className="whitespace-nowrap text-[13px]">{fmtDate(r.revision_date)}</td>
                  <td>{o ? <Tag tone={o.color}>{o.code}</Tag> : r.review_status === 'in_review' ? <Tag tone="warn">{tx('In review')}</Tag> : ''}</td>
                  <td className="whitespace-nowrap text-[13px]">{fmtDateTime(r.created_at)}</td>
                  <td className="text-[13px]">{r.profiles ? displayName(r.profiles) : ''}</td>
                  <td className="max-w-[240px] truncate text-[12px] text-muted">{r.description}</td>
                  <td>{mine && r.id !== cur?.id && r.state !== 'void' && <form action={restoreVersion}><input type="hidden" name="rev_id" value={r.id} /><button className="text-[12px] text-gold hover:underline">{tx('Make current')}</button></form>}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}

        {tab === 'transmittals' && (
          <div className="card overflow-x-auto"><table className="tbl min-w-[800px]">
            <thead><tr><th>{tx('Mail no.')}</th><th>{tx('Subject')}</th><th>Rev</th><th>{tx('Reason for issue')}</th><th>{tx('Sender')}</th><th>{tx('Recipient companies')}</th><th>{tx('Date')}</th></tr></thead>
            <tbody>{(mails ?? []).filter((x: any) => x.dc_mail?.status === 'sent').sort((a: any, b: any) => String(b.dc_mail?.sent_at).localeCompare(String(a.dc_mail?.sent_at))).map((x: any) => (
              <tr key={x.dc_mail.id + x.revision_id}>
                <td className="whitespace-nowrap"><Link href={`${DCC_BASE}/mail/${x.dc_mail.id}`} className="text-gold">{x.dc_mail.number}</Link></td>
                <td className="max-w-[320px] truncate">{x.dc_mail.subject}</td><td>{revOf(x.revision_id)?.rev}</td>
                <td className="text-[13px]">{cfg.lbl('reason_for_issue', x.dc_mail.purpose)}</td><td className="text-[13px]">{x.dc_mail.dc_orgs?.name}</td>
                <td className="text-[13px]">{Array.from(new Set((x.dc_mail.rcp ?? []).filter((r: any) => r.kind === 'to').map((r: any) => r.dc_orgs?.code))).join(', ')}</td>
                <td className="whitespace-nowrap text-[13px]">{fmtDate(x.dc_mail.sent_at)}</td>
              </tr>
            ))}</tbody>
          </table>{!(mails ?? []).length && <p className="py-8 text-center text-[13px] text-muted">{tx('This document has not been sent by transmittal yet.')}</p>}</div>
        )}

        {tab === 'workflows' && (
          <div className="card overflow-x-auto"><table className="tbl min-w-[760px]">
            <thead><tr><th>{tx('Workflow')}</th><th>Rev</th><th>{tx('Status')}</th><th>{tx('Start')}</th><th>{tx('Due by')}</th><th>{tx('Outcome')}</th></tr></thead>
            <tbody>{(wfs ?? []).map((x: any) => {
              const o = x.outcome ? outcomeOf(cfg.set(x.dc_reviews?.review_set_id), x.outcome) : null;
              return (
                <tr key={x.dc_reviews?.id + x.revision_id}>
                  <td><Link href={`${DCC_BASE}/workflows/${x.dc_reviews?.id}`} className="text-gold">{x.dc_reviews?.number}</Link><div className="text-[12px] text-muted">{x.dc_reviews?.title}</div></td>
                  <td>{revOf(x.revision_id)?.rev}</td><td><Tag tone={WF_ST[x.dc_reviews?.status]?.tone}>{WF_ST[x.dc_reviews?.status]?.label}</Tag></td>
                  <td className="text-[13px]">{fmtDate(x.dc_reviews?.started_at)}</td><td className="text-[13px]">{fmtDate(x.dc_reviews?.due_date)}</td>
                  <td>{o ? <Tag tone={o.color}>{o.code} · {o.label}</Tag> : '—'}</td>
                </tr>
              );
            })}</tbody>
          </table>{!(wfs ?? []).length && <p className="py-8 text-center text-[13px] text-muted">{tx('This document has not entered a workflow.')}</p>}</div>
        )}

        {tab === 'shares' && (
          <div className="card overflow-x-auto"><table className="tbl min-w-[600px]">
            <thead><tr><th>{tx('Company')}</th><th>Rev</th><th>Transmittal</th><th>{tx('Date')}</th></tr></thead>
            <tbody>{(shares ?? []).map((x: any) => (
              <tr key={x.revision_id + x.dc_orgs?.code}><td>{x.dc_orgs?.name}</td><td>{revOf(x.revision_id)?.rev ?? '—'}</td><td>{x.mail_id ? <Link href={`${DCC_BASE}/mail/${x.mail_id}`} className="text-gold">{x.dc_mail?.number}</Link> : '—'}</td><td className="text-[13px]">{fmtDateTime(x.shared_at)}</td></tr>
            ))}</tbody>
          </table>{!(shares ?? []).length && <p className="py-8 text-center text-[13px] text-muted">{tx('Not shared with another company.')}</p>}</div>
        )}

        {tab === 'events' && (
          <div className="card overflow-x-auto"><table className="tbl min-w-[700px]">
            <thead><tr><th>{tx('Time')}</th><th>{tx('Event')}</th><th>Rev</th><th>{tx('Person')}</th><th>{tx('Company')}</th><th>{tx('Detail')}</th></tr></thead>
            <tbody>{(events ?? []).map((e: any) => (
              <tr key={e.id}><td className="whitespace-nowrap text-[13px]">{fmtDateTime(e.at)}</td><td className="text-[13px]">{EVENT[e.event] ?? e.event}</td><td>{revOf(e.revision_id)?.rev ?? ''}</td><td className="text-[13px]">{e.profiles ? displayName(e.profiles) : ''}</td><td className="text-[13px]">{e.dc_orgs?.code}</td><td className="text-[12px] text-muted">{e.detail}</td></tr>
            ))}</tbody>
          </table></div>
        )}
      </div>
    </div>
  );
}
