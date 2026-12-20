import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import DataGrid from '@/components/grid/DataGrid';
import { requireActive } from '@/lib/session';
import { GRIDS } from '@/lib/grids';
import { tx } from '@/lib/tx';

/** RFQ line item search: every requested line, with the terms of its RFQ. */
export default async function RfqLineSearch({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const { supabase } = await requireActive();
  return (
    <div>
      <PageHead title={tx('RFQ items')} kicker={tx('Procurement · all requested lines with the delivery and payment terms of their RFQ')}>
        <span className="seg"><Link href="/app/rfq" className="">{tx('RFQs')}</Link><Link href="/app/rfq/items" className="on">{tx('Items')}</Link></span>
        <Link href="/app/rfq/new" className="btn-gold">{tx('+ New RFQ')}</Link>
      </PageHead>
      <div className="p-4 sm:p-6"><DataGrid supabase={supabase} def={GRIDS.rfq_lines} sp={searchParams} statusKey="rfq_status" /></div>
    </div>
  );
}
