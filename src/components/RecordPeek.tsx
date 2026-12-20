'use client';
import Link from 'next/link';
import { useRef } from 'react';
import { tx } from '@/lib/tx';

/** Side panel: what is being approved, before going to the record. Approval itself stays on the record page (its rules and permissions). */
export default function RecordPeek({ kind, title, href, amount, rows }: { kind: string; title: string; href: string; amount: string; rows: [string, string][] }) {
  const d = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" onClick={() => d.current?.showModal()} className="btn-gold !px-3 !py-1 text-[12px]">{tx('Review record')}</button>
      <dialog ref={d} aria-label={title} onClick={(e) => { if (e.target === d.current) d.current?.close(); }}
        className="m-0 ms-auto h-dvh max-h-dvh w-[min(440px,100vw)] border-s border-ink bg-surface p-0 text-ink backdrop:bg-black/40">
        <div className="flex h-full flex-col gap-4 overflow-y-auto p-6">
          <div><p className="text-[12px] text-muted">{kind}</p><h2 className="text-[26px] leading-tight">{title}</h2></div>
          <div><p className="text-[12px] text-muted">{tx('Amount')}</p><p className="big-fig mt-1 text-[38px]">{amount}</p></div>
          <dl className="text-[13px]">{rows.map(([k, v]) => <div key={k} className="flex justify-between gap-4 border-t border-border py-2"><dt className="text-muted">{k}</dt><dd className="text-end">{v}</dd></div>)}</dl>
          <div className="mt-auto flex justify-end gap-2">
            <button type="button" onClick={() => d.current?.close()} className="btn-ghost">{tx('Close')}</button>
            <Link href={href} className="btn-gold">{tx('Open and approve')}</Link>
          </div>
        </div>
      </dialog>
    </>
  );
}
