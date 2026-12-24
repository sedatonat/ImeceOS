'use client';
import { tx } from '@/lib/tx';
import { orgPath } from '@/lib/storage-path';
import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Camera, Video, Mic, Square, Paperclip, Send, MapPin } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { addEntry, registerMedia } from './actions';
import { CMD_HINTS } from '@/lib/ncr';
import { todayIst } from '@/lib/day';

/** Uploads the file directly to storage (not limited by the server action size limit), then opens the record. */
export async function uploadNcrFile(ncrId: string, file: Blob, name: string, extra: Record<string, string> = {}) {
  const sb = createClient();
  const safe = name.replace(/[^\w.\-]+/g, '_');
  const path = await orgPath(sb, `ncr/${ncrId}/${Date.now()}-${safe}`);
  const up = await sb.storage.from('attachments').upload(path, file, { contentType: file.type || 'application/octet-stream' });
  if (up.error) throw new Error(up.error.message);
  const f = new FormData();
  f.set('ncr_id', ncrId); f.set('storage_path', path); f.set('file_name', name); f.set('mime', file.type); f.set('size', String(file.size));
  Object.entries(extra).forEach(([k, v]) => f.set(k, v));
  await registerMedia(f);
}

/** Voice recording: press to start, press again to stop. Uses the format the browser supports (Safari mp4, Chrome webm). */
function useRecorder(onDone: (b: Blob, sec: number) => void) {
  const rec = useRef<MediaRecorder | null>(null);
  const start = useRef(0);
  const [on, setOn] = useState(false);
  const toggle = async () => {
    if (on && rec.current) { rec.current.stop(); return; }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((t) => (window as any).MediaRecorder?.isTypeSupported?.(t)) ?? '';
    const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const parts: BlobPart[] = [];
    r.ondataavailable = (e) => e.data.size && parts.push(e.data);
    r.onstop = () => { stream.getTracks().forEach((t) => t.stop()); setOn(false); onDone(new Blob(parts, { type: r.mimeType || 'audio/webm' }), Math.round((Date.now() - start.current) / 1000)); };
    rec.current = r; start.current = Date.now(); r.start(); setOn(true);
  };
  return { on, toggle };
}

export default function Composer({ ncrId, category = 'evidence', compact = false, planHref }: { ncrId: string; category?: 'evidence' | 'closure'; compact?: boolean; planHref?: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [text, setText] = useState('');
  const photo = useRef<HTMLInputElement>(null), video = useRef<HTMLInputElement>(null), file = useRef<HTMLInputElement>(null);
  const send = (b: Blob, name: string, extra: Record<string, string> = {}) => start(async () => {
    setMsg(tx('Uploading…'));
    try { await uploadNcrFile(ncrId, b, name, { category, ...extra }); setMsg(null); router.refresh(); }
    catch (e: any) { setMsg(tx('Could not upload: {v0}', { v0: e?.message ?? e })); }
  });
  const onFiles = (fl: FileList | null) => { Array.from(fl ?? []).forEach((f) => send(f, f.name)); };
  const mic = useRecorder((b, sec) => send(b, `audio-${todayIst().slice(0, 19).replace(/[:T]/g, '-')}.${b.type.includes('mp4') ? 'm4a' : 'webm'}`, { seconds: String(sec) }));
  const Btn = ({ onClick, label, children, hot }: { onClick: () => void; label: string; children: React.ReactNode; hot?: boolean }) => (
    <button type="button" onClick={onClick} aria-label={label} title={label} disabled={busy} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${hot ? 'bg-danger text-white' : 'bg-surface-2 text-ink hover:bg-border'} disabled:opacity-50`}>{children}</button>
  );
  return (
    <div className={compact ? '' : 'border-t border-border bg-surface'}>
      <input ref={photo} type="file" accept="image/*" capture="environment" multiple hidden onChange={(e) => { onFiles(e.target.files); e.target.value = ''; }} />
      <input ref={video} type="file" accept="video/*" capture="environment" hidden onChange={(e) => { onFiles(e.target.files); e.target.value = ''; }} />
      <input ref={file} type="file" multiple hidden onChange={(e) => { onFiles(e.target.files); e.target.value = ''; }} />
      {!compact && (
        <div className="flex gap-1.5 overflow-x-auto px-3 pt-2">
          {CMD_HINTS.map((h) => <button key={h} type="button" onClick={() => setText((t) => `${t}${t && !t.endsWith(' ') ? ' ' : ''}${h} `)} className="shrink-0 rounded-lg bg-surface-2 px-2.5 py-1 text-[12px] text-ink hover:bg-border">{h}</button>)}
        </div>
      )}
      {msg && <p className="px-3 pt-2 text-[12px] text-muted">{msg}</p>}
      <div className="flex items-center gap-2 p-3">
        <Btn onClick={() => photo.current?.click()} label={tx('Take photo')}><Camera size={19} /></Btn>
        <Btn onClick={() => video.current?.click()} label={tx('Record video')}><Video size={19} /></Btn>
        <Btn onClick={() => mic.toggle().catch((e) => setMsg(tx('Could not open the microphone: {v0}', { v0: e?.message ?? e })))} label={mic.on ? tx('Stop recording') : tx('Voice recording')} hot={mic.on}>{mic.on ? <Square size={17} /> : <Mic size={19} />}</Btn>
        {!compact && <Btn onClick={() => file.current?.click()} label={tx('Add file')}><Paperclip size={18} /></Btn>}
        {!compact && planHref && <a href={planHref} aria-label={tx('Mark on floor plan')} title={tx('Mark on floor plan')} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-ink hover:bg-border"><MapPin size={18} /></a>}
        {!compact && (
          <form action={(f) => start(async () => {
            // The typed note stays in the box until the server has it.
            try {
              const r = await addEntry(f);
              if (r?.error) return setMsg(tx('Note could not be saved: {v0}', { v0: r.error }));
              setText(''); setMsg(''); router.refresh();
            } catch { setMsg(tx('No connection, the note was not sent. What you typed is still there; try again.')); }
          })} className="flex min-w-0 flex-1 items-center gap-2">
            <input type="hidden" name="ncr_id" value={ncrId} />
            <label htmlFor="ncr-composer" className="sr-only">{tx('Write a note')}</label>
            <input id="ncr-composer" name="body" value={text} onChange={(e) => setText(e.target.value)} placeholder={tx('Write a note · / to link · /assign to assign · @ to mention')} autoComplete="off" className="input h-11 min-w-0 flex-1 rounded-full" />
            <button aria-label={tx('Send')} disabled={busy || !text.trim()} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-gold text-on-gold disabled:opacity-40"><Send size={18} /></button>
          </form>
        )}
        {compact && <span className="text-[12px] text-muted">{mic.on ? tx('Saving… press again to finish') : tx('Add evidence: photo, video or audio')}</span>}
      </div>
    </div>
  );
}
