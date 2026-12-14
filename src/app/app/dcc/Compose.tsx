'use client';
import { tx } from '@/lib/tx';
import DateField from '@/components/DateField';
import { orgPath } from '@/lib/storage-path';
import { useEffect, useRef, useState, useTransition } from 'react';
import { Paperclip, Send, Save, X, FileText, Search, Lock, Megaphone, Users, ChevronDown, Inbox } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import Picker, { type Opt } from './Picker';
import { sendMail, searchRevs, distFor } from './mail-actions';
import { RESPONSE, needsResponse } from '@/lib/dcc';
import type { MType, LItem } from '@/lib/dcc-config';

export type ComposeDoc = { id: string; number: string; rev: string; title: string; status?: string; date?: string };
export type ComposeInit = {
  project_id?: string; mail_type?: string; subject?: string; body?: string; to?: string[]; cc?: string[]; bcc?: string[];
  response_type?: string; due_date?: string; purpose?: string; parent_id?: string; reply_type?: 'reply' | 'forward'; is_response?: boolean; draft_id?: string;
  docs?: ComposeDoc[]; confidential?: boolean; attrs?: Record<string, string>; details?: Record<string, string>; quote?: string; files?: { path: string; name: string; size?: number }[];
  registered?: boolean; parent_label?: string;
};
type Cfg = { types: MType[]; lists: Record<string, LItem[]>; attrs: { key: string; label: string }[] };

const addDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const safe = (n: string) => n.normalize('NFKD').replace(/[^\w.\-]+/g, '_').slice(-120);
const Row = ({ label, htmlFor, req, children }: { label: string; htmlFor?: string; req?: boolean; children: React.ReactNode }) => (
  <div className="grid items-start gap-1 sm:grid-cols-[150px_1fr] sm:gap-3">
    <label htmlFor={htmlFor} className="pt-2 text-[13px] text-muted">{label}{req && <span className="text-danger"> *</span>}</label>
    <div>{children}</div>
  </div>
);

/** Mail form (Aconex "Blank Mail"): Type · To · Cc · Attachments · Attributes · Response required + date · Subject · Type details · Body. Preview · Save to drafts · Send. */
export default function Compose({ projects, options, init, cfg, lockProject }: { projects: { id: string; label: string }[]; options: Opt[]; init: ComposeInit; cfg: Cfg; lockProject?: boolean }) {
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [type, setType] = useState(init.mail_type ?? (init.registered ? 'LET' : 'GEN'));
  const [project, setProject] = useState(init.project_id ?? projects[0]?.id ?? '');
  const t = cfg.types.find((x) => x.code === type);
  const [resp, setResp] = useState(init.response_type ?? t?.response ?? '');
  const [due, setDue] = useState(init.due_date ?? (t?.days && needsResponse(t.response) ? addDays(t.days) : ''));
  const [touched, setTouched] = useState(!!init.response_type);
  const [docs, setDocs] = useState<ComposeDoc[]>(init.docs ?? []);
  const [found, setFound] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [upl, setUpl] = useState<File[]>([]);
  const [kept, setKept] = useState(init.files ?? []);
  const [to, setTo] = useState<string[]>(init.to ?? []);
  const [cc, setCc] = useState<string[]>(init.cc ?? []);
  const [pk, setPk] = useState(0);
  const [showBcc, setShowBcc] = useState(!!init.bcc?.length);
  const [attach, setAttach] = useState(false);
  const [docSearch, setDocSearch] = useState(!!init.docs?.length || type === 'TRN');
  const intent = useRef<HTMLInputElement>(null);
  const fileIn = useRef<HTMLInputElement>(null);
  const reg = !!init.registered;

  useEffect(() => {
    if (touched) return;
    const m = cfg.types.find((x) => x.code === type);
    setResp(m?.response ?? '');
    setDue(m?.days && needsResponse(m.response) ? addDays(m.days) : '');
    if (m?.transmittal) setDocSearch(true);
  }, [type, touched, cfg.types]);
  useEffect(() => {
    if (q.trim().length < 2) { setFound([]); return; }
    const h = setTimeout(() => searchRevs(project, q).then((r) => setFound(r.filter((x) => !docs.some((y) => y.id === x.id)))).catch(() => setFound([])), 250);
    return () => clearTimeout(h);
  }, [q, project, docs]);

  const preview = () => start(async () => {
    const r = await distFor(project, docs.map((d) => d.id));
    if (!r.n) { setMsg(tx('No distribution rule for this project and these documents.')); return; }
    setTo((x) => Array.from(new Set([...x, ...r.to]))); setCc((x) => Array.from(new Set([...x, ...r.cc]))); setPk((k) => k + 1);
    setMsg(tx('Distribution rules applied: {to} To, {cc} Cc recipients added.', { to: r.to.length, cc: r.cc.length }));
  });
  const submit = (fd: FormData) => start(async () => {
    try {
      const sb = createClient();
      const out = [...kept];
      for (const f of upl) {
        setMsg(tx('Uploading: {name}', { name: f.name }));
        const path = await orgPath(sb, `dcc/mail/${crypto.randomUUID()}/${safe(f.name)}`);
        const up = await sb.storage.from('attachments').upload(path, f, { contentType: f.type || 'application/octet-stream' });
        if (up.error) throw new Error(`${f.name}: ${up.error.message}`);
        out.push({ path, name: f.name, size: f.size });
      }
      fd.set('files', JSON.stringify(out));
      setMsg(fd.get('intent') === 'draft' ? tx('Saving draft…') : reg ? tx('Saving…') : tx('Sending…'));
      await sendMail(fd);
    } catch (e: any) {
      if (String(e?.digest ?? e?.message ?? '').startsWith('NEXT_REDIRECT')) throw e;
      setMsg(`${tx('Could not send:')} ${e?.message ?? e}`);
    }
  });
  const list = (k?: string) => (k ? cfg.lists[k] ?? [] : []);
  const showReason = !!t?.transmittal || docs.length > 0;

  return (
    <form action={submit}>
      <input ref={intent} type="hidden" name="intent" defaultValue="send" />
      {init.parent_id && <input type="hidden" name="parent_id" value={init.parent_id} />}
      {init.reply_type && <input type="hidden" name="reply_type" value={init.reply_type} />}
      {init.draft_id && <input type="hidden" name="draft_id" value={init.draft_id} />}
      {reg && <input type="hidden" name="registered" value="on" />}
      {docs.map((r) => <input key={r.id} type="hidden" name="revs" value={r.id} />)}
      {lockProject && <input type="hidden" name="project_id" value={project} />}

      {/* Aconex top strip: title + Add ▾ · Preview · Save to drafts · Send */}
      <div className="sticky top-10 z-20 flex flex-wrap items-center gap-2 border-b border-border bg-surface px-4 py-2.5 sm:px-6">
        <h1 className="me-2 text-[18px] font-semibold">{reg ? tx('Register incoming mail') : init.reply_type === 'reply' ? tx('Response') : init.reply_type === 'forward' ? tx('Forward') : t?.transmittal && type === 'TRN' ? tx('Transmittal') : tx('New mail')}</h1>
        <div className="relative">
          <button type="button" onClick={() => setAttach((a) => !a)} className="flex h-8 items-center gap-1 rounded-md border border-border px-3 text-[13px] hover:bg-surface-2"><Paperclip size={13} />{tx('Add')}<ChevronDown size={12} /></button>
          {attach && (
            <div className="absolute z-30 mt-1 w-56 rounded-xl border border-border bg-surface p-1 shadow-xl" onMouseLeave={() => setAttach(false)}>
              <button type="button" onClick={() => { setDocSearch(true); setAttach(false); }} className="block w-full rounded-lg px-3 py-1.5 text-start text-[13px] hover:bg-surface-2">{tx('Document from register')}</button>
              <button type="button" onClick={() => { fileIn.current?.click(); setAttach(false); }} className="block w-full rounded-lg px-3 py-1.5 text-start text-[13px] hover:bg-surface-2">{tx('File from computer')}</button>
            </div>
          )}
        </div>
        {!reg && <button type="button" onClick={preview} disabled={busy} className="flex h-8 items-center gap-1 rounded-md border border-border px-3 text-[13px] hover:bg-surface-2"><Users size={13} />{tx('Preview distribution')}</button>}
        <button disabled={busy} formNoValidate onClick={() => { if (intent.current) intent.current.value = 'draft'; }} className="flex h-8 items-center gap-1 rounded-md border border-border px-3 text-[13px] hover:bg-surface-2"><Save size={13} />{tx('Save to drafts')}</button>
        <button disabled={busy} onClick={() => { if (intent.current) intent.current.value = 'send'; }} className="ms-auto flex h-8 items-center gap-1.5 rounded-md bg-ink px-5 text-[13px] font-semibold text-canvas">{reg ? <><Inbox size={13} />{tx('Save')}</> : <><Send size={13} />{tx('Send')}</>}</button>
      </div>
      {msg && <p className="mx-4 mt-3 rounded-lg bg-surface-2 px-3 py-2 text-[13px] sm:mx-6">{msg}</p>}

      <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
        <div className="card space-y-3 p-4">
          {!lockProject && (
            <Row label={tx('Project')} htmlFor="c-project" req>
              <select id="c-project" name="project_id" value={project} onChange={(e) => setProject(e.target.value)} className="input">{projects.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
            </Row>
          )}
          <Row label={tx('Type')} htmlFor="c-type" req>
            <select id="c-type" name="mail_type" value={type} onChange={(e) => setType(e.target.value)} className="input">{cfg.types.map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}</select>
            {t?.description && <p className="mt-1 text-[11px] text-muted">{t.description}</p>}
          </Row>
          {reg && (
            <>
              <Row label={tx('Sender (external)')} htmlFor="c-ext" req><input id="c-ext" name="ext_from" required className="input" placeholder={tx('Company / organisation and person (mail from outside the system)')} /></Row>
              <Row label={tx('Their reference')} htmlFor="c-extref"><div className="grid gap-2 sm:grid-cols-2"><input id="c-extref" name="ext_ref" className="input" placeholder={tx('Number / reference')} /><DateField aria-label={tx('Mail date')} name="ext_date" className="input" /></div></Row>
            </>
          )}
          <Row label={reg ? tx('Distribute to') : tx('To')}>
            <Picker key={`to${pk}`} name="to" options={options} initial={to} onChange={setTo} placeholder={tx('Search person, company or team (Directory)')} />
          </Row>
          <Row label={tx('Cc recipients')}>
            <Picker key={`cc${pk}`} name="cc" options={options} initial={cc} onChange={setCc} placeholder={tx('Recipients for information — no reply expected')} />
            {!showBcc && <button type="button" onClick={() => setShowBcc(true)} className="mt-1 text-[12px] text-gold">{tx('+ Blind copy (Bcc)')}</button>}
          </Row>
          {showBcc && <Row label={tx('Blind copy (Bcc)')}><Picker name="bcc" options={options} initial={init.bcc} placeholder={tx('Other recipients cannot see them')} /></Row>}
          {showReason && (
            <Row label={tx('Reason for issue')} htmlFor="c-purpose" req>
              <select id="c-purpose" name="purpose" defaultValue={init.purpose ?? cfg.lists.reason_for_issue?.[0]?.code ?? ''} required className="input sm:w-80">
                <option value="">{tx('— select —')}</option>{list('reason_for_issue').map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}
              </select>
            </Row>
          )}
          <Row label={tx('Response required')} htmlFor="c-resp">
            <div className="flex flex-wrap gap-2">
              <select id="c-resp" name="response_type" value={resp} onChange={(e) => { setResp(e.target.value); setTouched(true); if (needsResponse(e.target.value) && !due) setDue(addDays(t?.days || 7)); }} className="input sm:w-64">{RESPONSE.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              {needsResponse(resp) && <DateField aria-label={tx('Response date')} name="due_date" value={due} onChange={(e) => { setDue(e.target.value); setTouched(true); }} required className="input sm:w-44" />}
            </div>
            {needsResponse(resp) && <p className="mt-1 text-[11px] text-muted">{tx('To recipients show “Waiting” until this date, then “Overdue”; no reply is expected from Cc recipients.')}</p>}
          </Row>
          <Row label={tx('Subject')} htmlFor="c-subject" req>
            <input id="c-subject" name="subject" required defaultValue={init.subject} className="input text-[15px] font-medium" placeholder={tx('A subject that describes the content and can be searched later')} />
          </Row>
          <Row label={tx('Attributes')}>
            <div className="grid gap-2 sm:grid-cols-2">
              {cfg.attrs.map((a) => (
                <div key={a.key}>
                  <label htmlFor={`c-${a.key}`} className="text-[11px] text-muted">{a.label}</label>
                  <input id={`c-${a.key}`} name={a.key} list={`dl-${a.key}`} defaultValue={init.attrs?.[a.key]} className="input h-9 py-1" />
                  <datalist id={`dl-${a.key}`}>{list(a.key).map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</datalist>
                </div>
              ))}
            </div>
          </Row>
        </div>

        {t && t.fields.length > 0 && (
          <div className="card overflow-hidden">
            <p className="border-b border-border bg-surface-2/50 px-4 py-2 text-[13px] font-semibold">{tx('Type details')} · {t.label}</p>
            <div className="space-y-3 p-4">
              {t.fields.map((fd) => (
                <Row key={fd.key} label={fd.label} htmlFor={`d-${fd.key}`} req={fd.required}>
                  {fd.type === 'textarea' ? <textarea id={`d-${fd.key}`} name={`d_${fd.key}`} rows={3} required={fd.required} defaultValue={init.details?.[fd.key]} maxLength={4000} className="input" />
                    : fd.type === 'yesno' ? <select id={`d-${fd.key}`} name={`d_${fd.key}`} required={fd.required} defaultValue={init.details?.[fd.key] ?? ''} className="input sm:w-40"><option value="">{tx('— select —')}</option><option value="Evet">{tx('Yes')}</option><option value="Hayır">{tx('No')}</option></select>
                    : fd.type === 'list' || fd.type === 'select' ? <select id={`d-${fd.key}`} name={`d_${fd.key}`} required={fd.required} defaultValue={init.details?.[fd.key] ?? ''} className="input sm:w-80"><option value="">{tx('— select —')}</option>{(fd.type === 'list' ? list(fd.list).map((x) => [x.code, x.label]) : (fd.options ?? []).map((o) => [o, o])).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                    : fd.type === 'date' ? <DateField id={`d-${fd.key}`} name={`d_${fd.key}`} required={fd.required} defaultValue={init.details?.[fd.key]} className="input sm:w-80" />
                    : <input id={`d-${fd.key}`} type={fd.type === 'number' ? 'number' : 'text'} name={`d_${fd.key}`} required={fd.required} defaultValue={init.details?.[fd.key]} className="input sm:w-80" />}
                </Row>
              ))}
            </div>
          </div>
        )}

        <div className="card p-4">
          <label htmlFor="c-body" className="sr-only">{tx('Body')}</label>
          <textarea id="c-body" name="body" rows={12} defaultValue={init.body} className="input font-[inherit] leading-relaxed" placeholder={tx('Mail body')} />
          {init.quote && <details className="mt-2 text-[12px] text-muted" open><summary className="cursor-pointer">{init.parent_label ?? tx('Previous mail')}</summary><pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-surface-2 p-3 font-[inherit]">{init.quote}</pre></details>}
          {init.reply_type === 'reply' && <label className="mt-3 flex items-start gap-2 text-[13px]"><input type="checkbox" name="is_response" defaultChecked={init.is_response ?? true} className="mt-0.5" /><span>{tx('This mail is the')} <b>{tx('reply')}</b> {tx('to the mail you received: your company\'s “Waiting” status becomes “Responded”.')}</span></label>}
        </div>

        {/* Attachments: documents from the register (transmittal) + files */}
        <div className="card overflow-hidden">
          <p className="flex items-center justify-between border-b border-border bg-surface-2/50 px-4 py-2 text-[13px] font-semibold">{tx('Attachments')} ({docs.length + kept.length + upl.length})
            <span className="font-normal text-muted">{docs.length ? tx('Documents are entered in the recipient companies\\\' registers') : ''}</span></p>
          {docs.length > 0 && (
            <div className="overflow-x-auto"><table className="tbl min-w-[700px]">
              <thead><tr><th>{tx('File')}</th><th>{tx('Document no.')}</th><th>Rev</th><th>{tx('Title')}</th><th>{tx('Status')}</th><th /></tr></thead>
              <tbody>{docs.map((d) => (
                <tr key={d.id}><td><FileText size={14} className="text-danger" /></td><td className="whitespace-nowrap">{d.number}</td><td>{d.rev}</td><td>{d.title}</td><td className="text-[12px]">{cfg.lists.doc_status?.find((x) => x.code === d.status)?.label ?? d.status}</td>
                  <td><button type="button" aria-label={tx('Take out')} onClick={() => setDocs((x) => x.filter((y) => y.id !== d.id))} className="text-muted hover:text-danger"><X size={14} /></button></td></tr>
              ))}</tbody>
            </table></div>
          )}
          {docSearch && (
            <div className="relative border-t border-border p-3">
              <Search size={14} className="absolute start-6 top-6 text-muted" />
              <label htmlFor="c-docq" className="sr-only">{tx('Search register')}</label>
              <input id="c-docq" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx('Search document no. or title in the register')} className="input ps-8" autoComplete="off" />
              {found.length > 0 && (
                <ul className="absolute z-20 mt-1 max-h-60 w-[calc(100%-1.5rem)] overflow-auto rounded-xl border border-border bg-surface p-1 shadow-xl">
                  {found.map((r) => <li key={r.id}><button type="button" onClick={() => { setDocs((x) => [...x, r]); setQ(''); }} className="w-full truncate rounded-lg px-2 py-1.5 text-start text-[13px] hover:bg-surface-2">{r.label}</button></li>)}
                </ul>
              )}
            </div>
          )}
          <input ref={fileIn} type="file" multiple hidden onChange={(e) => { setUpl((u) => [...u, ...Array.from(e.target.files ?? [])]); e.target.value = ''; }} />
          {(kept.length > 0 || upl.length > 0) && (
            <ul className="space-y-1 border-t border-border p-3 text-[13px]">
              {kept.map((f) => <li key={f.path} className="flex items-center gap-2"><Paperclip size={13} className="text-muted" /><span className="flex-1 truncate">{f.name}</span><button type="button" aria-label={tx('Take out')} onClick={() => setKept((k) => k.filter((x) => x.path !== f.path))} className="text-muted hover:text-danger"><X size={13} /></button></li>)}
              {upl.map((f, i) => <li key={i} className="flex items-center gap-2"><Paperclip size={13} className="text-muted" /><span className="flex-1 truncate">{f.name}</span><span className="text-muted">{Math.max(1, Math.round(f.size / 1024))} KB</span><button type="button" aria-label={tx('Take out')} onClick={() => setUpl((u) => u.filter((_, j) => j !== i))} className="text-muted hover:text-danger"><X size={13} /></button></li>)}
            </ul>
          )}
          {!docs.length && !kept.length && !upl.length && !docSearch && <p className="px-4 py-3 text-[13px] text-muted">{tx('No attachments. Use the “Add” menu to add a document from the register or a file from your computer.')}</p>}
        </div>

        <div className="card flex flex-wrap gap-x-6 gap-y-3 p-4 text-[13px]">
          <label className="flex items-start gap-2"><input type="checkbox" name="confidential" defaultChecked={init.confidential} className="mt-0.5" /><span><Lock size={13} className="me-1 inline" />{tx('Confidential: only sender and recipients can see it')}</span></label>
          {type === 'NOT' && (
            <>
              <label className="flex items-start gap-2"><input type="checkbox" name="broadcast" className="mt-0.5" /><span><Megaphone size={13} className="me-1 inline" />{tx('Send to')} <b>{tx('all companies')}</b> {tx('on the project')}</span></label>
              <label className="flex items-center gap-2">{tx('Pin to board (until)')}<DateField name="pinned_until" defaultValue={addDays(14)} className="input h-8 w-40 py-1" /></label>
            </>
          )}
          <label className="flex items-center gap-2">{tx('Link order no. (PO)')}<input name="link_po" className="input h-8 w-48 py-1" placeholder={tx('Several, comma separated')} /></label>
        </div>
      </div>
    </form>
  );
}
