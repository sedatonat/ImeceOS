import DataGrid from '@/components/grid/DataGrid';
import { requireActive } from '@/lib/session';
import { GRIDS } from '@/lib/grids';
import { tx } from '@/lib/tx';
import AgreementsHead from '../Head';
import BaTabs from '../Tabs';

export default async function AgreementLines(props: { searchParams: Promise<Record<string, string | undefined>> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const { data: projects } = await supabase.from('projects').select('id, job_no, name').eq('is_active', true).order('job_no');
  const sp = { ...searchParams, prj: searchParams.prj ?? projects?.[0]?.id };
  return (
    <div>
      <AgreementsHead cur="items" title={tx('Blanket agreement items')} />
      <div className="space-y-3 p-4 sm:p-6">
        <BaTabs path="/app/agreements/items" sp={sp} projects={projects ?? []} />
        <DataGrid supabase={supabase} def={GRIDS.ba_lines} sp={sp} />
      </div>
    </div>
  );
}
