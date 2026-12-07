import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import DataGrid from '@/components/grid/DataGrid';
import { requireActive } from '@/lib/session';
import { GRIDS } from '@/lib/grids';

/** PO listesi: durum sekmeleri, hızlı arama, süzgeç çipleri (U-07). */
export default async function PoSearch({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const { supabase } = await requireActive();
  return (
    <div>
      <PageHead title="Siparişler (PO · SO · SC)" kicker="Procurement · çerçeve siparişler ve çekişler dahil">
        <span className="seg"><Link href="/app/siparisler" className={"on"}>Siparişler</Link><Link href="/app/siparisler/kalemler" className={''}>Kalemler</Link></span>
        <Link href="/app/siparisler/yeni" className="btn-gold">+ Yeni PO</Link>
      </PageHead>
      <div className="p-4 sm:p-6"><DataGrid supabase={supabase} def={GRIDS.po} sp={searchParams} /></div>
    </div>
  );
}
