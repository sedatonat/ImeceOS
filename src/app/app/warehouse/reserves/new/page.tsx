import { May } from '@/components/ui';
import { canWrite } from '@/lib/rights';
import Link from 'next/link';
import { tx } from '@/lib/tx';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { toCsv } from '@/lib/csv';
import { RESERVE_SHEET } from '@/lib/reserve-sheet';
import ReserveFields from '../../ReserveFields';
import { createReserve, uploadReserves } from '../../ext-actions';

export default async function NewReserve() {
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['inventory_items:create']);
  const template = `data:text/csv;charset=utf-8,${encodeURIComponent(toCsv([RESERVE_SHEET.map(([, l]) => tx(l))]))}`;
  return (
    <div>
      <PageHead title={tx('New reserve item')} back={{ href: '/app/warehouse/reserves', label: tx('Search reserve') }} />
      <div className="space-y-4 p-4 sm:p-6">
        <section className="card p-4">
          <p className="kicker">{tx('Create multiple reserves with Excel')}</p>
          <p className="mt-1 text-[12px] text-muted">{tx('Download the template, fill it in Excel and save it as CSV. Separate several group codes with |.')}</p>
          <May write={may('inventory_items:create')}><form action={uploadReserves} className="mt-3 flex flex-wrap items-center gap-2">
            <a href={template} download="ImeceOS-reserves.csv" className="btn-ghost">{tx('Download template')}</a>
            <input type="file" name="file" accept=".csv,.txt" required className="text-sm" />
            <button className="btn-ghost">{tx('Upload')}</button>
          </form></May>
        </section>
        <May write={may('inventory_items:create')}><form action={createReserve} className="card grid gap-3 p-5 sm:grid-cols-3">
          <ReserveFields supabase={supabase} />
          <div className="flex gap-2 sm:col-span-3"><button className="btn-gold">{tx('Create')}</button><Link href="/app/warehouse/reserves" className="btn-ghost">{tx('Cancel')}</Link></div>
        </form></May>
      </div>
    </div>
  );
}
