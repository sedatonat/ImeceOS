import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import DataGrid from '@/components/grid/DataGrid';
import { requireActive } from '@/lib/session';
import { GRIDS } from '@/lib/grids';
import { tx } from '@/lib/tx';

/** PO list: status tabs, quick search, filter chips (U-07). */
export default async function PoSearch({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const { supabase } = await requireActive();
  return (
    <div>
      <PageHead title={tx('Orders (PO · SO · SC)')} kicker={tx('Procurement · including blanket orders and releases')}>
        <span className="seg"><Link href="/app/orders" className={"on"}>{tx('Orders')}</Link><Link href="/app/orders/items" className={''}>{tx('Items')}</Link></span>
        <Link href="/app/orders/new" className="btn-gold">{tx('+ New PO')}</Link>
      </PageHead>
      <div className="p-4 sm:p-6"><DataGrid supabase={supabase} def={GRIDS.po} sp={searchParams} /></div>
    </div>
  );
}
