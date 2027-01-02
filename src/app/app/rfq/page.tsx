import { Suspense } from 'react';
import Link from 'next/link';
import AuctionAgenda from '@/components/AuctionAgenda';
import { PageHead } from '@/components/Shell';
import DataGrid from '@/components/grid/DataGrid';
import { Section } from '@/components/ui';
import { agenda } from '@/lib/auction-links';
import { loadAuctions } from '@/lib/auction-links-server';
import { todayIst } from '@/lib/day';
import { requireActive } from '@/lib/session';
import { GRIDS } from '@/lib/grids';
import { tx } from '@/lib/tx';

export default async function RfqList(props: { searchParams: Promise<Record<string, string | undefined>> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  return (
    <div>
      <PageHead title={tx('Requests for quotation (RFQ)')} kicker={tx('Opened from an approved MR · bidder invitation · technical + commercial evaluation · award by item · PO from award')}>
        <Link href="/app/rfq/new" className="btn-ghost">{tx('+ RFQ without MR')}</Link>
        <Link href="/app/requisitions?f_status=approved" className="btn-gold">{tx('Open RFQ from an approved MR')}</Link>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <Suspense fallback={null}><Auctions /></Suspense>
        <DataGrid supabase={supabase} def={GRIDS.rfq} sp={searchParams} />
      </div>
    </div>
  );
}

/** The auctions that need eyes stand above the list; without one nothing is shown. */
async function Auctions() {
  const { supabase } = await requireActive(), list = await loadAuctions(supabase, 60);
  return agenda(list).length > 0 && <Section title={tx('E-auctions')} pad={false}><AuctionAgenda list={list} today={todayIst()} max={4} /></Section>;
}
