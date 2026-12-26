'use client';
import Link from 'next/link';
import { Fragment, useState } from 'react';
import ConfirmButton from '@/components/ConfirmButton';
import { tx } from '@/lib/tx';
import { approveLeaves } from './actions';

export type LeaveRow = { id: string; href: string; name: string; title: string; note: string; plain: boolean; on: boolean };

/** Leave is decided in numbers: tick those without a warning in one press, look at the others one by one. */
export default function Leaves({ rows }: { rows: LeaveRow[] }) {
  const [picked, setPicked] = useState<string[]>([]);
  const plain = rows.filter((r) => r.plain).map((r) => r.id), ids = new Set(rows.map((r) => r.id)), on = picked.filter((id) => ids.has(id));
  const all = plain.length > 0 && plain.every((id) => on.includes(id));
  return (
    <form action={approveLeaves} data-nodraft className="flex min-h-0 flex-1 flex-col">
      {plain.length > 0 && (
        <label className="flex cursor-pointer items-center gap-3 border-b border-border px-4 py-3 text-[13px] font-medium">
          <input type="checkbox" checked={all} onChange={() => setPicked(all ? on.filter((id) => !plain.includes(id)) : Array.from(new Set([...on, ...plain])))} className="h-4 w-4 accent-gold" />{tx('Tick the {n} without a warning', { n: plain.length })}
        </label>)}
      <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-2">
        {rows.map((r, i) => (
          <Fragment key={r.id}>
          {!r.plain && (i === 0 || rows[i - 1].plain) && plain.length > 0 && <li className="px-2 pb-1 pt-4 text-[12.5px] font-medium">{tx('Look at these one by one')} <span className="font-normal text-muted">{rows.length - plain.length}</span></li>}
          <li className={`flex items-start gap-1 rounded-xl ${r.on ? 'lg:bg-surface-2 lg:shadow-[var(--in)]' : 'hover:bg-surface-2/60'}`}>
            <label className="flex min-h-[44px] cursor-pointer items-start px-2 pt-3"><input type="checkbox" name="leave" value={r.id} checked={on.includes(r.id)} onChange={() => setPicked(on.includes(r.id) ? on.filter((x) => x !== r.id) : [...on, r.id])} aria-label={r.name} className="h-4 w-4 accent-gold" /></label>
            <Link href={r.href} aria-current={r.on ? 'true' : undefined} className="min-w-0 flex-1 py-2.5 pe-3 !no-underline">
              <span className="block truncate text-[13.5px] font-semibold">{r.name}</span>
              <span className="block text-[12.5px]">{r.title}</span>
              {r.note && <span className={`block text-[12px] ${r.plain ? 'text-muted' : 'text-warn'}`}>{r.note}</span>}
            </Link>
          </li>
          </Fragment>))}
      </ul>
      {on.length > 0 && (
        <div className="sticky bottom-[calc(56px_+_env(safe-area-inset-bottom))] border-t border-border bg-surface p-3 md:static">
          <ConfirmButton good className="btn-gold w-full justify-center" title={tx('Approve {n} leaves?', { n: on.length })} message={tx('Each of these people is told that the leave was approved.')} confirmLabel={tx('Approve')}>{tx('Approve the {n} ticked', { n: on.length })}</ConfirmButton>
        </div>)}
    </form>
  );
}
