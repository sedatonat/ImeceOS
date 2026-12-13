import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import DataGrid from '@/components/grid/DataGrid';
import { requireActive } from '@/lib/session';
import { GRIDS } from '@/lib/grids';
import { tx } from '@/lib/tx';

/** MR items: tabbed by MR status. */
export default async function MrLineSearch({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const { supabase } = await requireActive();
  return (
    <div>
      <PageHead title={tx('MR items')} kicker={tx('Procurement · all requisition items · with buyer, RFQ and ordered quantity')}>
        <span className="seg"><Link href="/app/requisitions" className={''}>{tx('Requisitions')}</Link><Link href="/app/requisitions/items" className={"on"}>{tx('Items')}</Link></span>
        <Link href="/app/requisitions/new" className="btn-gold">{tx('+ New MR')}</Link>
      </PageHead>
      <div className="p-4 sm:p-6"><DataGrid supabase={supabase} def={GRIDS.mr_lines} sp={searchParams} statusKey="mr_status" /></div>
    </div>
  );
}
