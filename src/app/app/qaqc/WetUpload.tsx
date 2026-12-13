'use client';
import { tx } from '@/lib/tx';
import { orgPath } from '@/lib/storage-path';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { attachWet } from './actions';

/** Uploads a scanned wet-signed form (PDF / photo) to storage and links it to the record (Q-23). */
export default function WetUpload({ kind, id, label }: { kind: 'INSP' | 'CERT'; id: string; label?: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const submit = (fd: FormData) => start(async () => {
    const file = fd.get('file') as File | null;
    if (!file || !file.size) { setMsg({ ok: false, t: tx('Choose the scanned form (PDF or photo).') }); return; }
    if (file.size > 25 * 1024 * 1024) { setMsg({ ok: false, t: tx('The file cannot be larger than 25 MB.') }); return; }
    setMsg({ ok: true, t: tx('Uploading…') });
    const sb = createClient();
    const path = await orgPath(sb, `qaqc/wet/${id}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`);
    const up = await sb.storage.from('attachments').upload(path, file, { contentType: file.type || 'application/pdf' });
    if (up.error) { setMsg({ ok: false, t: tx('Could not upload: {v0}', { v0: up.error.message }) }); return; }
    const f = new FormData();
    f.set('kind', kind); f.set('id', id); f.set('storage_path', path); f.set('file_name', file.name); f.set('size', String(file.size));
    const r = await attachWet(f);
    setMsg({ ok: r.ok, t: r.msg });
    if (r.ok) router.refresh();
  });
  return (
    <form action={submit} className="flex flex-wrap items-center gap-2">
      <input name="file" type="file" accept="application/pdf,image/*" capture="environment" className="input min-w-0 flex-1 !py-1.5 text-[12px]" aria-label={tx('Wet-signed form')} />
      <button disabled={busy} className="btn-gold">{label ?? tx('Upload wet-signed form')}</button>
      {msg && <p className={`w-full text-[12px] ${msg.ok ? 'text-muted' : 'text-danger'}`}>{msg.t}</p>}
    </form>
  );
}
