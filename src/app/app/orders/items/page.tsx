import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import DataGrid from '@/components/grid/DataGrid';
import { requireActive } from '@/lib/session';
import { GRIDS } from '@/lib/grids';

/** PO kalemleri: PO durumuna göre sekmeli. */
export default async function PoLineSearch({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const { supabase } = await requireActive();
  return (
    <div>
      <PageHead title="PO kalemleri" kicker="Procurement · ambara giren miktarla">
        <span className="seg"><Link href="/app/orders" className={''}>Siparişler</Link><Link href="/app/orders/items" className={"on"}>Kalemler</Link></span>
        <Link href="/app/orders/new" className="btn-gold">+ Yeni PO</Link>
      </PageHead>
      <div className="p-4 sm:p-6"><DataGrid supabase={supabase} def={GRIDS.po_lines} sp={searchParams} statusKey="po_status" /></div>
    </div>
  );
}
