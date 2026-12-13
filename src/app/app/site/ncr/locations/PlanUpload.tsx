'use client';
import { tx } from '@/lib/tx';
import { orgPath } from '@/lib/storage-path';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { registerPlan } from '../actions';

/** Uploads the floor plan image (PNG / JPG) directly to storage, then creates the plan record. */
export default function PlanUpload({ projectId, locations }: { projectId: string; locations: { id: string; label: string }[] }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const submit = (fd: FormData) => start(async () => {
    const file = fd.get('file') as File | null;
    if (!file || !file.size) { setMsg(tx('Choose a plan image.')); return; }
    setMsg(tx('Uploading…'));
    const sb = createClient();
    const path = await orgPath(sb, `plans/${projectId}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`);
    const up = await sb.storage.from('attachments').upload(path, file, { contentType: file.type || 'image/png' });
    if (up.error) { setMsg(tx('Could not upload: {v0}', { v0: up.error.message })); return; }
    const f = new FormData();
    f.set('project_id', projectId); f.set('storage_path', path); f.set('file_name', file.name);
    ['location_id', 'title', 'rev'].forEach((k) => fd.get(k) && f.set(k, String(fd.get(k))));
    await registerPlan(f);
    setMsg(tx('Plan uploaded.')); router.refresh();
  });
  return (
    <form action={submit} className="grid gap-2 sm:grid-cols-6">
      <select name="location_id" aria-label={tx('Floor / location')} className="input sm:col-span-2"><option value="">{tx('Select location (floor)')}</option>{locations.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</select>
      <input name="title" placeholder={tx('Title (e.g. Block A 3rd floor architectural)')} className="input sm:col-span-2" aria-label={tx('Plan title')} />
      <input name="rev" placeholder={tx('Rev.')} className="input" aria-label={tx('Revision')} />
      <input name="file" type="file" accept="image/png,image/jpeg,image/webp" className="input sm:col-span-4" aria-label={tx('Plan image')} />
      <button disabled={busy} className="btn-gold sm:col-span-2">{tx('Upload plan')}</button>
      {msg && <p className="text-[12px] text-muted sm:col-span-6">{msg}</p>}
    </form>
  );
}
