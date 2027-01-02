'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Download, FileText, Upload } from 'lucide-react';
import { dbMessage } from '@/lib/db-message';
import { createClient } from '@/lib/supabase/client';
import type { Paper } from '@/lib/supplier';
import { L, tx } from '@/lib/tx';

const KINDS = L([['technical', 'Technical'], ['price', 'With prices'], ['other', 'Other']]);
const MAX = 50 * 1024 * 1024;
// The same list as sp_file_kind() in the database.
const TYPES = 'pdf jpg jpeg png webp heic heif tif tiff bmp doc docx xls xlsx xlsm xlsb ppt pptx odt ods odp rtf txt csv zip rar 7z dwg dxf dwf dgn ifc rvt skp step stp igs iges stl mpp xer msg eml p7m p7s asice'.split(' ');
const size = (b: number | null) => (b == null ? '' : b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${Math.round(b / 1024 / 1024)} MB`);

/** Papers of the RFQ and of the firm. A paper with prices stays closed as long as the quote does. */
export default function Files({ rfq, folder, files, looking, add }: { rfq: string; folder: string | null; files: Paper[]; looking: boolean; add: boolean }) {
  const [kind, setKind] = useState('technical'), [busy, setBusy] = useState(''), [bad, setBad] = useState(''), input = useRef<HTMLInputElement>(null), router = useRouter();

  async function open(f: Paper) {
    setBad('');
    const tab = window.open('', '_blank'), sb = createClient(), { data, error } = await sb.rpc('sp_file', { p_id: f.id });
    const link = error ? null : (await sb.storage.from('attachments').createSignedUrl((data as { path: string }).path, 300, { download: f.name })).data?.signedUrl;
    if (link && tab) tab.location.href = link; else { tab?.close(); if (link) window.location.href = link; else setBad(error ? dbMessage(error.message) : tx('The file could not be opened. Try again.')); }
  }
  async function upload(list: FileList | null) {
    setBad('');
    for (const f of Array.from(list ?? [])) {
      if (!TYPES.includes(f.name.split('.').pop()!.toLowerCase())) { setBad(tx('{name} cannot be sent like this. Send a PDF, a picture, an Office file or a drawing, or put it into a ZIP.', { name: f.name })); continue; }
      if (f.size > MAX) { setBad(tx('{name} is larger than 50 MB.', { name: f.name })); continue; }
      setBusy(f.name);
      const sb = createClient(), plain = f.name.normalize('NFKD').replace(/[^\w.-]+/g, '_').slice(-120), path = `${folder}/${kind}/${crypto.randomUUID().slice(0, 8)}-${plain}`;
      const up = await sb.storage.from('attachments').upload(path, f, { contentType: f.type || 'application/octet-stream' });
      const { error } = up.error ? { error: { message: tx('{name} could not be uploaded.', { name: f.name }) } } : await sb.rpc('sp_add_file', { p_rfq: rfq, p_path: path, p_name: f.name, p_size: f.size });
      if (error) setBad(dbMessage(error.message));
    }
    setBusy(''); if (input.current) input.current.value = ''; router.refresh();
  }
  const list = (rows: Paper[]) => rows.map((f) => (
    <li key={f.id} className="flex items-center gap-3 px-4 py-2"><FileText size={17} aria-hidden className="shrink-0 text-muted" /><span className="min-w-0 flex-1"><span className="block truncate">{f.name}</span><span className="text-[12px] text-muted">{[f.mine && KINDS.find(([k]) => k === f.category)?.[1], size(f.size)].filter(Boolean).join(' · ')}</span></span>
      {!looking && <button type="button" onClick={() => void open(f)} aria-label={tx('Download {name}', { name: f.name })} className="grid h-10 w-10 place-items-center rounded-lg hover:bg-surface-2"><Download size={17} aria-hidden /></button>}</li>));
  const theirs = files.filter((f) => !f.mine), own = files.filter((f) => f.mine);
  return (
    <section className="card overflow-hidden pb-2">
      <h2 className="px-4 pb-1.5 pt-3.5 text-[15px]">{tx('Documents')}</h2>
      {files.length === 0 && <p className="px-4 pb-2 text-muted">{tx('No document yet.')}</p>}
      {theirs.length > 0 && <ul>{list(theirs)}</ul>}
      {own.length > 0 && <><h3 className="px-4 pt-2 text-[12px] font-normal text-muted">{tx('From your firm')}</h3><ul>{list(own)}</ul></>}
      {add && folder && (
        <div className="mt-1 flex flex-wrap items-center gap-2 border-t border-border/70 px-4 pb-1.5 pt-3">
          <select className="input w-auto flex-1" value={kind} onChange={(e) => setKind(e.target.value)} aria-label={tx('Kind of document')}>{KINDS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
          <label className={`btn-ghost cursor-pointer gap-2 ${busy ? 'opacity-60' : ''}`}><Upload size={16} aria-hidden />{busy ? tx('Uploading…') : tx('Add a file')}<input ref={input} type="file" multiple accept={TYPES.map((x) => `.${x}`).join()} className="sr-only" disabled={!!busy} onChange={(e) => void upload(e.target.files)} /></label>
          {kind === 'price' && <p className="basis-full text-[12px] text-muted">{tx('The buyer can open it only when your quote is opened.')}</p>}
        </div>)}
      {bad && <p role="alert" className="px-4 py-2 text-danger">{bad}</p>}
    </section>
  );
}
