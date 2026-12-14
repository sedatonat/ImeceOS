import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import DataGrid from '@/components/grid/DataGrid';
import { requireActive } from '@/lib/session';
import { GRIDS } from '@/lib/grids';
import { tx } from '@/lib/tx';

/** MR list: status tabs, quick search, filter chips (U-07). */
export default async function MrSearch({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const { supabase } = await requireActive();
  return (
    <div>
      <PageHead title={tx('Material requisitions (MR)')} kicker={`${tx('Procurement')} · WPS → MR → RFQ → PO`}>
        <span className="seg"><Link href="/app/requisitions" className={"on"}>{tx('Requisitions')}</Link><Link href="/app/requisitions/items" className={''}>{tx('Items')}</Link></span>
        <Link href="/app/requisitions/new" className="btn-gold">{tx('+ New MR')}</Link>
      </PageHead>
      <div className="p-4 sm:p-6"><DataGrid supabase={supabase} def={GRIDS.mr} sp={searchParams} emptyAction={<Link href="/app/requisitions/new" className="btn-gold">{tx('+ Open the first MR')}</Link>} /></div>
    </div>
  );
}
