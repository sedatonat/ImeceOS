import Link from 'next/link';
import { tx } from '@/lib/tx';

/** A record that is gone, or that this person may not see: the menu stays, and there is a way on. */
export default function NotFound() {
  return (
    <div className="p-10">
      <p className="kicker">{tx('Not found')}</p>
      <h1 className="mt-2 text-xl font-semibold">{tx('There is no such page or record.')}</h1>
      <p className="mt-2 max-w-xl text-sm text-muted">{tx('It may have been deleted, or you may not have the right to see it. If somebody sent you the link, ask them to check it.')}</p>
      <div className="mt-4 flex flex-wrap gap-2"><Link href="/app" className="btn-gold">{tx('Back to module selection')}</Link><Link href="/app/why" className="btn-ghost">{tx('Why can’t I do this?')}</Link></div>
    </div>
  );
}
