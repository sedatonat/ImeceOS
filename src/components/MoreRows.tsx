'use client';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { FIRST_ROWS, MOST_ROWS } from '@/lib/first-rows';
import { tx } from '@/lib/tx';

/** Under a table cut by `firstRows`: how many rows are drawn, and the link that keeps the filters and draws the rest. `limit`: the query stopped there, so there may be more. */
export default function MoreRows({ of, limit }: { of: number; limit?: number }) {
  const path = usePathname(), at = useSearchParams(), all = !!at.get('all');
  const cut = !!limit && of >= limit, n = Math.min(all ? MOST_ROWS : FIRST_ROWS, of);
  if (of === n && !cut) return null;
  const to = new URLSearchParams(at.toString()); to.set('all', '1');
  return (
    <p className="border-t border-border px-4 py-2.5 text-[12px] text-muted">{tx('Showing the first {n} of {m}.', { n, m: cut ? `${of}+` : of })}
      {!all && <> <Link href={`${path}?${to}`} scroll={false} className="text-gold hover:underline">{tx('Show more')}</Link></>}</p>
  );
}
