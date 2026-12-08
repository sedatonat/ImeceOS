'use client';
import { orgPath } from '@/lib/storage-path';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { attachWet } from './actions';

/** Taranmış ıslak imzalı formu (PDF / foto) depoya yükler ve kayda bağlar (Q-23). */
export default function WetUpload({ kind, id, label }: { kind: 'INSP' | 'CERT'; id: string; label?: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const submit = (fd: FormData) => start(async () => {
    const file = fd.get('file') as File | null;
    if (!file || !file.size) { setMsg({ ok: false, t: 'Taranmış formu seçin (PDF ya da fotoğraf).' }); return; }
    if (file.size > 25 * 1024 * 1024) { setMsg({ ok: false, t: 'Dosya 25 MB’tan büyük olamaz.' }); return; }
    setMsg({ ok: true, t: 'Yükleniyor…' });
    const sb = createClient();
    const path = await orgPath(sb, `qaqc/wet/${id}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`);
    const up = await sb.storage.from('attachments').upload(path, file, { contentType: file.type || 'application/pdf' });
    if (up.error) { setMsg({ ok: false, t: `Yüklenemedi: ${up.error.message}` }); return; }
    const f = new FormData();
    f.set('kind', kind); f.set('id', id); f.set('storage_path', path); f.set('file_name', file.name); f.set('size', String(file.size));
    const r = await attachWet(f);
    setMsg({ ok: r.ok, t: r.msg });
    if (r.ok) router.refresh();
  });
  return (
    <form action={submit} className="flex flex-wrap items-center gap-2">
      <input name="file" type="file" accept="application/pdf,image/*" capture="environment" className="input min-w-0 flex-1 !py-1.5 text-[12px]" aria-label="Islak imzalı form" />
      <button disabled={busy} className="btn-gold">{label ?? 'Islak imzalı formu yükle'}</button>
      {msg && <p className={`w-full text-[12px] ${msg.ok ? 'text-muted' : 'text-danger'}`}>{msg.t}</p>}
    </form>
  );
}
