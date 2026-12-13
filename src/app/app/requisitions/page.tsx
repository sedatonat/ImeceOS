import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import DataGrid from '@/components/grid/DataGrid';
import { requireActive } from '@/lib/session';
import { GRIDS } from '@/lib/grids';

/** MR listesi: durum sekmeleri, hızlı arama, süzgeç çipleri (U-07). */
export default async function MrSearch({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const { supabase } = await requireActive();
  return (
    <div>
      <PageHead title="Malzeme talepleri (MR)" kicker="Procurement · WPS → MR → RFQ → PO">
        <span className="seg"><Link href="/app/requisitions" className={"on"}>Talepler</Link><Link href="/app/requisitions/items" className={''}>Kalemler</Link></span>
        <Link href="/app/requisitions/new" className="btn-gold">+ Yeni MR</Link>
      </PageHead>
      <div className="p-4 sm:p-6"><DataGrid supabase={supabase} def={GRIDS.mr} sp={searchParams} emptyAction={<Link href="/app/requisitions/new" className="btn-gold">+ İlk MR'ı aç</Link>} /></div>
    </div>
  );
}
