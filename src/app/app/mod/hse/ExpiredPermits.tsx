'use client';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { Pill } from '@/components/ui';
import { tx } from '@/lib/tx';
import { closePermit } from './actions';

export type PermitRow = { id: string; number: string; title: string; site: string; ended: string };

/** Permits past their end time that nobody closed. Closing asks for a note first. */
export function ExpiredPermits({ rows, canClose }: { rows: PermitRow[]; canClose: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [busy, start] = useTransition();
  const close = (r: PermitRow) => start(async () => {
    const { error } = await closePermit(r.id, note);
    setMsg(error ? { text: error, bad: true } : { text: tx('{n} was closed.', { n: r.number }) });
    if (!error) { setOpen(null); setNote(''); }
  });
  return (
    <>
      <p role="status" className={msg ? `border-b border-border/70 px-4 py-2 text-[13px] ${msg.bad ? 'text-danger' : 'text-ok'}` : 'sr-only'}>{msg?.text}</p>
      <ul className="divide-y divide-border/70">{rows.map((r) => (
        <li key={r.id} className="px-4 py-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Link href={`/app/site/permits?id=${r.id}`} className="min-w-[180px] flex-1 hover:text-gold"><b className="block text-[14px] font-semibold">{r.title}</b><span className="block text-[12px] text-muted">{[r.site, r.number].filter(Boolean).join(', ')}</span></Link>
            <Pill tone="danger">{tx('Ended {d}', { d: r.ended })}</Pill>
            {canClose && <button type="button" className="btn-ghost" aria-expanded={open === r.id} onClick={() => { setOpen(open === r.id ? null : r.id); setNote(''); setMsg(null); }}>{open === r.id ? tx('Cancel') : tx('Close')}</button>}
          </div>
          {open === r.id && (
            <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); close(r); }}>
              <label className="min-w-[200px] flex-1"><span className="label">{tx('Closing note (work finished, area clean, crew withdrawn)')}</span><input className="input mt-1" autoFocus required maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></label>
              <button className="btn-gold" disabled={busy || !note.trim()}>{busy ? tx('Saving…') : tx('Close permit')}</button>
            </form>)}
        </li>))}</ul>
    </>
  );
}
