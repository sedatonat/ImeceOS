import { tx, L } from '@/lib/tx';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { Paperclip, Lock, Megaphone, FileText } from 'lucide-react';
import { dccPage, curProject } from '@/lib/dcc-server';
import { loadCfg } from '@/lib/dcc-config';
import { fmtDate } from '@/lib/format';
import { DCC_BASE, MAIL_ST, aconexRcp, aconexMail, today } from '@/lib/dcc';
import { MAIL_SEL, senderName } from '../q';
import { DHead, Tag, Menu, MSubmit, MItem, Btn, Ok, qs, arr } from '../kit';
import SelectAll from '../SelectAll';
import { bulkMail } from '../mail-actions';
import { findWords } from '@/lib/find-words';

const BOXES = L<[string, string][]>([['all', 'All'], ['inbox', 'Received mail'], ['sent', 'Outgoing'], ['draft', 'Draft']]);
const COLS = L<[string, string][]>([['no', 'Mail no.'], ['subject', 'Subject'], ['date', 'Date'], ['from', 'Sender'], ['from_org', 'Sender company'], ['to', 'Recipient companies'], ['type', 'Type'], ['reason', 'Reason for issue'], ['due', 'Response date'], ['status', 'Status'], ['ref', 'Thread (reference)'], ['project', 'Project']]);
const DEF = ['no', 'subject', 'date', 'from', 'from_org', 'type', 'due', 'status'];
const PER = 50;

type SP = { f?: string; box?: string; mine?: string; unread?: string; rt?: string; q?: string; adv?: string; type?: string; st?: string; org?: string; d1?: string; d2?: string; reason?: string; conf?: string; cols?: string | string[]; sort?: string; page?: string; ok?: string };

/** Mail search screen (Aconex Mail › Search): All / Received / Sent / Draft tabs, "Only my mail", recipient type, advanced search, column choice. */
export default async function MailSearch(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase: s, user, org } = await dccPage();
  const p = await curProject();
  const cfg = await loadCfg(s, p || null);
  const box = BOXES.some(([k]) => k === sp.box) ? sp.box! : 'inbox';
  const mine = sp.f ? sp.mine === '1' : box !== 'all';
  const rt = sp.rt === 'to' || sp.rt === 'cc' ? sp.rt : 'any';
  const cols = arr(sp.cols).length ? arr(sp.cols) : DEF;
  const page = Math.max(1, Number(sp.page) || 1);
  const t = today();

  // Received: mail where I (or my company) am a recipient — inner join with the recipient table
  const ME = 'me:dc_mail_recipients!dc_mail_recipients_mail_id_fkey!inner(user_id, org_id, kind, read_at)';
  const MEL = 'me:dc_mail_recipients!dc_mail_recipients_mail_id_fkey(user_id)';
  let q: any;
  if (box === 'inbox') {
    q = s.from('dc_mail').select(`${MAIL_SEL}, ${ME}`, { count: 'exact' }).eq('status', 'sent');
    q = mine ? q.eq('me.user_id', user.id) : q.eq('me.org_id', org.id);
    if (rt !== 'any') q = q.eq('me.kind', rt);
    if (sp.unread === '1') q = q.eq('me.user_id', user.id).is('me.read_at', null);
  } else if (box === 'all' && mine) {
    q = s.from('dc_mail').select(`${MAIL_SEL}, ${MEL}`, { count: 'exact' }).eq('status', 'sent').eq('me.user_id', user.id);
  } else {
    q = s.from('dc_mail').select(MAIL_SEL, { count: 'exact' });
    if (box === 'sent') q = (mine ? q.eq('from_user', user.id) : q.eq('from_org', org.id)).eq('status', 'sent');
    if (box === 'draft') q = q.eq('status', 'draft').eq('from_user', user.id);
    if (box === 'all') q = q.eq('status', 'sent');
  }
  if (p) q = q.eq('project_id', p);
  q = findWords(q, sp.q, ['number', 'subject', 'body']);
  if (sp.type) q = q.eq('mail_type', sp.type);
  if (sp.reason) q = q.eq('purpose', sp.reason);
  if (sp.org) q = q.eq('from_org', sp.org);
  if (sp.d1) q = q.gte('sent_at', sp.d1);
  if (sp.d2) q = q.lte('sent_at', `${sp.d2}T23:59:59`);
  if (sp.conf === '1') q = q.eq('confidential', true);
  if (sp.st === 'closed') q = q.not('closed_at', 'is', null);
  if (sp.st === 'overdue' || sp.st === 'outstanding') q = q.is('closed_at', null).in('response_type', ['reply', 'action', 'approval']).not('due_date', 'is', null);
  if (sp.st === 'overdue') q = q.lt('due_date', t);
  if (sp.st === 'outstanding') q = q.gte('due_date', t);
  const [col, asc] = sp.sort === 'no' ? ['number', true] : sp.sort === 'due' ? ['due_date', true] : sp.sort === 'subject' ? ['subject', true] : ['created_at', false];
  q = q.order(col as string, { ascending: asc as boolean, nullsFirst: false }).range((page - 1) * PER, page * PER - 1);
  const [{ data: raw, count }, { data: orgs }, { data: rcpOrgs }] = await Promise.all([
    q,
    s.from('dc_orgs').select('id, code, name').eq('is_active', true).order('name'),
    s.from('dc_orgs').select('id, code'),
  ]);
  const rows: any[] = (raw ?? []).filter((m: any) => !(box === 'all' && mine) || m.from_user === user.id || (m.me ?? []).length);
  const oc = (id: string) => (rcpOrgs ?? []).find((o) => o.id === id)?.code ?? '';
  const base: Record<string, any> = { ...sp, ok: undefined, page: undefined };
  const sortHref = (k: string) => qs(base, { sort: k });
  const exportHref = `/api/dcc/export?kind=mail${p ? `&p=${p}` : ''}${sp.type ? `&type=${sp.type}` : ''}`;
  const has = (k: string) => cols.includes(k);
  const th = (k: string, l: string, sortable?: string) => has(k) && <th key={k}>{sortable ? <Link href={sortHref(sortable)} className="hover:text-ink">{l}{(sp.sort ?? 'date') === sortable ? ' ↓' : ''}</Link> : l}</th>;

  return (
    <div>
      <DHead title={tx('Mail · Search')} sub={`${org.name} · ${box === 'inbox' ? tx('mail received by your company') : box === 'sent' ? tx('mail sent by your company') : box === 'draft' ? tx('saved draft mail') : tx('received and sent mail')} · ${tx('sent mail cannot be changed or recalled')}`}
        right={<><Btn href={`${DCC_BASE}/mail/new?register=1`}>{tx('Register incoming mail')}</Btn><Btn href={`${DCC_BASE}/mail/new`} gold>{tx('New mail')}</Btn></>} />
      {sp.ok === 'taslak' && <Ok>{tx('Draft saved. Everyone in your company can view and edit it.')}</Ok>}
      <div className="space-y-3 p-4 sm:p-6">
        <nav className="flex gap-1 border-b border-border" aria-label={tx('Mailboxes')}>
          {BOXES.map(([k, l]) => <Link key={k} href={qs({}, { box: k, cols: sp.cols as any })} className={`border-b-2 px-4 py-2 text-[14px] ${k === box ? 'border-gold font-semibold' : 'border-transparent text-muted hover:text-ink'}`}>{l}</Link>)}
        </nav>

        <form className="card space-y-3 bg-surface-2/40 p-3">
          <input type="hidden" name="box" value={box} />
          {cols.map((c) => <input key={c} type="hidden" name="cols" value={c} />)}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]">
            <label className="flex items-center gap-1.5"><input type="checkbox" name="mine" value="1" defaultChecked={mine} />{tx('Only my mail')}</label>
            {box !== 'sent' && box !== 'draft' && <label className="flex items-center gap-1.5"><input type="checkbox" name="unread" value="1" defaultChecked={sp.unread === '1'} />{tx('Unread only')}</label>}
            {box !== 'sent' && box !== 'draft' && (
              <fieldset className="flex items-center gap-2"><legend className="sr-only">{tx('Recipient type')}</legend><span className="text-muted">{tx('Recipient type')}</span>
                {[['any', tx('Any')], ['to', tx('To')], ['cc', tx('Information')]].map(([k, l]) => <label key={k} className="flex items-center gap-1"><input type="radio" name="rt" value={k} defaultChecked={rt === k} />{l}</label>)}
              </fieldset>
            )}
            <input type="hidden" name="f" value="1" />
          </div>
          <div className="flex gap-2">
            <label htmlFor="m-q" className="sr-only">{tx('Search')}</label>
            <input id="m-q" name="q" defaultValue={sp.q} placeholder={tx('Mail no., subject or body')} className="input h-9 flex-1" />
            <button className="btn-gold h-9 rounded-md px-5 py-1">{tx('Search')}</button>
          </div>
          <details open={sp.adv === '1' || !!(sp.type || sp.st || sp.org || sp.d1 || sp.d2 || sp.reason)}>
            <summary className="cursor-pointer text-[13px] text-gold">{tx('Advanced search')}</summary>
            <input type="hidden" name="adv" value="1" />
            <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <div><label htmlFor="m-t" className="label">{tx('Type')}</label><select id="m-t" name="type" defaultValue={sp.type ?? ''} className="input h-9 py-1"><option value="">{tx('All')}</option>{cfg.allTypes.map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}</select></div>
              <div><label htmlFor="m-st" className="label">{tx('Status')}</label><select id="m-st" name="st" defaultValue={sp.st ?? ''} className="input h-9 py-1"><option value="">{tx('All')}</option><option value="outstanding">{tx('Awaiting')}</option><option value="overdue">{tx('Late (mail filter)')}</option><option value="closed">{tx('Mail closed out')}</option></select></div>
              <div><label htmlFor="m-o" className="label">{tx('Sender company')}</label><select id="m-o" name="org" defaultValue={sp.org ?? ''} className="input h-9 py-1"><option value="">{tx('All')}</option>{(orgs ?? []).map((o) => <option key={o.id} value={o.id}>{o.code} · {o.name}</option>)}</select></div>
              <div><label htmlFor="m-r" className="label">{tx('Reason for issue')}</label><select id="m-r" name="reason" defaultValue={sp.reason ?? ''} className="input h-9 py-1"><option value="">{tx('All')}</option>{cfg.list('reason_for_issue').map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}</select></div>
              <div><label htmlFor="m-d1" className="label">{tx('From date')}</label><DateField id="m-d1" name="d1" defaultValue={sp.d1} className="input h-9 py-1" /></div>
              <div><label htmlFor="m-d2" className="label">{tx('To date')}</label><DateField id="m-d2" name="d2" defaultValue={sp.d2} className="input h-9 py-1" /></div>
              <label className="flex items-end gap-1.5 pb-2 text-[13px]"><input type="checkbox" name="conf" value="1" defaultChecked={sp.conf === '1'} />{tx('Confidential mail only')}</label>
              <div className="flex items-end"><Link href={qs({}, { box })} className="text-[13px] text-muted hover:text-ink">{tx('Clear filters')}</Link></div>
            </div>
          </details>
        </form>

        <form>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Btn href={`${DCC_BASE}/mail/new`}>{tx('New mail')}</Btn>
            <Menu label={tx('Tools')}>
              <MSubmit formAction={bulkMail} name="op" value="read">{tx('Mark as read')}</MSubmit>
              <MSubmit formAction={bulkMail} name="op" value="unread">{tx('Mark as unread')}</MSubmit>
              <MSubmit formAction={bulkMail} name="op" value="close">{tx('Close selected (Close Out)')}</MSubmit>
            </Menu>
            <Menu label={tx('Reports')}><MItem href={exportHref}>{tx('Mail log (Excel / CSV)')}</MItem></Menu>
            <Menu label={tx('Columns')}>
              <div className="grid gap-1 p-2">
                {COLS.map(([k, l]) => <Link key={k} href={qs(base, { cols: undefined }) + (has(k) ? cols.filter((c) => c !== k) : [...cols, k]).map((c) => `&cols=${c}`).join('')} className="flex items-center gap-2 rounded px-2 py-1 text-[13px] hover:bg-surface-2"><input type="checkbox" readOnly checked={has(k)} tabIndex={-1} aria-hidden />{l}</Link>)}
              </div>
            </Menu>
            <SelectAll name="sel" />
            <span className="ms-auto text-[12px] text-muted">{tx('{n} mail', { n: count ?? 0 })}{(count ?? 0) > PER ? ` · ${tx('page {n}', { n: page })}` : ''}</span>
          </div>
          <div className="card overflow-x-auto">
            <table className="tbl min-w-[980px]">
              <thead><tr><th className="w-8" /><th className="w-6" />{th('no', tx('Mail no.'), 'no')}{th('subject', tx('Subject'), 'subject')}{th('date', tx('Date'), 'date')}{th('from', tx('Sender'))}{th('from_org', tx('Sender company'))}{th('to', tx('Recipient companies'))}{th('type', tx('Type'))}{th('reason', tx('Reason for issue'))}{th('due', tx('Response date'), 'due')}{th('status', tx('Status'))}{th('ref', tx('Thread'))}{th('project', tx('Project'))}</tr></thead>
              <tbody>
                {rows.map((m) => {
                  const my = (m.rcp ?? []).find((r: any) => r.user_id === user.id);
                  const fromMe = m.from_org === org.id;
                  const stKey = fromMe || box === 'sent' ? aconexMail(m, m.rcp ?? []) : aconexRcp(my ?? (m.rcp ?? []).find((r: any) => r.org_id === org.id) ?? { kind: 'cc' }, m);
                  const st = MAIL_ST[stKey];
                  const unread = my && !my.read_at;
                  const href = m.status === 'draft' ? `${DCC_BASE}/mail/new?draft=${m.id}` : `${DCC_BASE}/mail/${m.id}`;
                  const docs = m.dc_mail_docs?.[0]?.count ?? 0;
                  const toOrgs = Array.from(new Set((m.rcp ?? []).filter((r: any) => r.kind === 'to').map((r: any) => oc(r.org_id)))).join(', ');
                  return (
                    <tr key={m.id} className={unread ? 'font-semibold' : ''}>
                      <td><input type="checkbox" name="sel" value={m.id} aria-label={tx('Select {name}', { name: m.number })} /></td>
                      <td className="text-muted">{docs ? <span title={tx('{n} documents', { n: docs })}><FileText size={13} /></span> : null}{m.confidential && <Lock size={12} />}</td>
                      {has('no') && <td className="whitespace-nowrap"><Link href={href} className="text-gold">{m.status === 'draft' ? tx('Draft') : m.number}</Link></td>}
                      {has('subject') && <td className="max-w-[360px]"><Link href={href} className="block truncate hover:underline">{m.mail_type === 'NOT' && m.pinned_until >= t && <Megaphone size={12} className="me-1 inline text-gold" />}{m.reply_type === 'reply' ? `${tx('Re:')} ` : m.reply_type === 'forward' ? `${tx('Fwd:')} ` : ''}{m.subject}</Link></td>}
                      {has('date') && <td className="whitespace-nowrap text-[13px] font-normal">{fmtDate(m.sent_at ?? m.created_at)}</td>}
                      {has('from') && <td className="whitespace-nowrap text-[13px] font-normal">{m.registered ? (m.details?.ext_from ?? tx('External sender')) : senderName(m)}</td>}
                      {has('from_org') && <td className="whitespace-nowrap text-[13px] font-normal">{m.registered ? <span className="text-muted">{tx('registered by:')} {m.dc_orgs?.code}</span> : m.dc_orgs?.name}</td>}
                      {has('to') && <td className="text-[13px] font-normal">{toOrgs}</td>}
                      {has('type') && <td className="whitespace-nowrap text-[13px] font-normal">{cfg.mtype(m.mail_type)?.label ?? m.mail_type}</td>}
                      {has('reason') && <td className="text-[13px] font-normal">{m.purpose ? cfg.lbl('reason_for_issue', m.purpose) : ''}</td>}
                      {has('due') && <td className={`whitespace-nowrap text-[13px] font-normal ${stKey === 'overdue' ? 'text-danger' : ''}`}>{fmtDate(m.due_date)}</td>}
                      {has('status') && <td className="font-normal"><Tag tone={st.tone} title={st.en}>{st.label}</Tag></td>}
                      {has('ref') && <td className="text-[12px] font-normal text-muted">{m.thread_id === m.id ? '—' : tx('in thread')}</td>}
                      {has('project') && <td className="text-[12px] font-normal">{m.projects?.job_no}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!rows.length && <p className="py-10 text-center text-sm text-muted">{tx('No mail matches the search.')}</p>}
          </div>
        </form>
        {(count ?? 0) > PER && (
          <div className="flex items-center justify-end gap-2 text-[13px]">
            {page > 1 && <Link href={qs(base, { page: String(page - 1) })} className="btn-ghost h-8 py-1">{tx('← Previous')}</Link>}
            <span>{tx('Page')} {page} / {Math.ceil((count ?? 0) / PER)}</span>
            {page * PER < (count ?? 0) && <Link href={qs(base, { page: String(page + 1) })} className="btn-ghost h-8 py-1">{tx('Next →')}</Link>}
          </div>
        )}
        <p className="text-[12px] text-muted"><Paperclip size={11} className="inline" /> {tx('With “Only my mail” off, all mail received and sent by {org} is shown (except confidential). Status: Waiting · Overdue · Partial · Responded · Closed; “Not required” if there is no response date or you are a Cc recipient.', { org: org.name })}</p>
      </div>
    </div>
  );
}
