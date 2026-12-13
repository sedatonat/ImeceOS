'use client';
import { orgPath } from '@/lib/storage-path';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { registerPlan } from '../actions';

/** Kat planı görselini (PNG / JPG) doğrudan depoya yükler, sonra plan kaydını açar. */
export default function PlanUpload({ projectId, locations }: { projectId: string; locations: { id: string; label: string }[] }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const submit = (fd: FormData) => start(async () => {
    const file = fd.get('file') as File | null;
    if (!file || !file.size) { setMsg('Plan görseli seçin.'); return; }
    setMsg('Yükleniyor…');
    const sb = createClient();
    const path = await orgPath(sb, `plans/${projectId}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`);
    const up = await sb.storage.from('attachments').upload(path, file, { contentType: file.type || 'image/png' });
    if (up.error) { setMsg(`Yüklenemedi: ${up.error.message}`); return; }
    const f = new FormData();
    f.set('project_id', projectId); f.set('storage_path', path); f.set('file_name', file.name);
    ['location_id', 'title', 'rev'].forEach((k) => fd.get(k) && f.set(k, String(fd.get(k))));
    await registerPlan(f);
    setMsg('Plan yüklendi.'); router.refresh();
  });
  return (
    <form action={submit} className="grid gap-2 sm:grid-cols-6">
      <select name="location_id" aria-label="Kat / lokasyon" className="input sm:col-span-2"><option value="">Lokasyon (kat) seçin</option>{locations.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</select>
      <input name="title" placeholder="Başlık (örn. A Blok 3. kat mimari)" className="input sm:col-span-2" aria-label="Plan başlığı" />
      <input name="rev" placeholder="Rev." className="input" aria-label="Revizyon" />
      <input name="file" type="file" accept="image/png,image/jpeg,image/webp" className="input sm:col-span-4" aria-label="Plan görseli" />
      <button disabled={busy} className="btn-gold sm:col-span-2">Planı yükle</button>
      {msg && <p className="text-[12px] text-muted sm:col-span-6">{msg}</p>}
    </form>
  );
}
