import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import DataGrid from '@/components/grid/DataGrid';
import { requireActive } from '@/lib/session';
import { GRIDS } from '@/lib/grids';
import { tx } from '@/lib/tx';

export default async function RfqList({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const { supabase } = await requireActive();
  return (
    <div>
      <PageHead title={tx('Requests for quotation (RFQ)')} kicker={tx('Opened from an approved MR · bidder invitation · technical + commercial evaluation · award by item · PO from award')}>
        <span className="seg"><Link href="/app/rfq" className="on">{tx('RFQs')}</Link><Link href="/app/rfq/items" className="">{tx('Items')}</Link></span>
        <Link href="/app/rfq/new" className="btn-ghost">{tx('+ RFQ without MR')}</Link>
        <Link href="/app/requisitions?f_status=approved" className="btn-gold">{tx('Open RFQ from an approved MR')}</Link>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <DataGrid supabase={supabase} def={GRIDS.rfq} sp={searchParams} />
      </div>
    </div>
  );
}
