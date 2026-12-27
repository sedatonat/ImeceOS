import { May } from '@/components/ui';
import { canWrite } from '@/lib/rights';
import Link from 'next/link';
import { tx } from '@/lib/tx';
import { PageHead } from '@/components/Shell';
import DataGrid from '@/components/grid/DataGrid';
import { requireActive } from '@/lib/session';
import { GRIDS } from '@/lib/grids';
import { createVoyage } from '../actions';
import VoyageFields from '../VoyageFields';

export default async function Seferler(props: { searchParams: Promise<Record<string, string | undefined>> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['voyages:create']);
  const { data: projects } = await supabase.from('projects').select('id, job_no, name').order('job_no');
  return (
    <div>
      <PageHead title={tx('Voyages')} kicker={tx('Voyage → bill of lading → customs · container · voyage cost distribution')}>
        <Link href="/app/shipments" className="btn-ghost">{tx('Shipments')}</Link>
        <Link href="/app/shipments/waybills" className="btn-ghost">{tx('Search waybill')}</Link>
        <Link href="/app/tracking" className="btn-ghost">{tx('Vehicle tracking')}</Link>
        <a href="#yeni-sefer" className="btn-gold">+ {tx('New voyage')}</a>
      </PageHead>
      <div className="grid gap-5 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0"><DataGrid supabase={supabase} def={GRIDS.voyages} sp={searchParams} statusKey={false} /></div>
        <section id="yeni-sefer" className="card h-fit p-4 xl:sticky xl:top-4"><p className="text-[14px] font-semibold">{tx('New voyage')}</p>
          <May write={may('voyages:create')} hide><form action={createVoyage} className="mt-3 grid gap-3"><VoyageFields projects={projects ?? []} /><button className="btn-gold">{tx('Create')}</button></form></May></section>
      </div>
    </div>
  );
}
