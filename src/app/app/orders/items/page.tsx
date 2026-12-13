import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import DataGrid from '@/components/grid/DataGrid';
import { requireActive } from '@/lib/session';
import { GRIDS } from '@/lib/grids';
import { tx } from '@/lib/tx';

/** PO items: tabbed by PO status. */
export default async function PoLineSearch({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const { supabase } = await requireActive();
  return (
    <div>
      <PageHead title={tx('PO items')} kicker={tx('Procurement · with quantity received into the warehouse')}>
        <span className="seg"><Link href="/app/orders" className={''}>{tx('Orders')}</Link><Link href="/app/orders/items" className={"on"}>{tx('Items')}</Link></span>
        <Link href="/app/orders/new" className="btn-gold">{tx('+ New PO')}</Link>
      </PageHead>
      <div className="p-4 sm:p-6"><DataGrid supabase={supabase} def={GRIDS.po_lines} sp={searchParams} statusKey="po_status" /></div>
    </div>
  );
}
