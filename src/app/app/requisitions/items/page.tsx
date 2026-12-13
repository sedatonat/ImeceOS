import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import DataGrid from '@/components/grid/DataGrid';
import { requireActive } from '@/lib/session';
import { GRIDS } from '@/lib/grids';

/** MR kalemleri: MR durumuna göre sekmeli. */
export default async function MrLineSearch({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const { supabase } = await requireActive();
  return (
    <div>
      <PageHead title="MR kalemleri" kicker="Procurement · tüm talep kalemleri · alıcı, RFQ ve sipariş miktarıyla">
        <span className="seg"><Link href="/app/requisitions" className={''}>Talepler</Link><Link href="/app/requisitions/items" className={"on"}>Kalemler</Link></span>
        <Link href="/app/requisitions/new" className="btn-gold">+ Yeni MR</Link>
      </PageHead>
      <div className="p-4 sm:p-6"><DataGrid supabase={supabase} def={GRIDS.mr_lines} sp={searchParams} statusKey="mr_status" /></div>
    </div>
  );
}
