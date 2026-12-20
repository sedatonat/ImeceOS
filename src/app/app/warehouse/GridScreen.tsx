import { PageHead } from '@/components/Shell';
import DataGrid from '@/components/grid/DataGrid';
import { requireActive } from '@/lib/session';
import { GRIDS } from '@/lib/grids';

/** A search screen: page head + the common list (column filters, chips, Excel, column chooser, refresh). */
export default async function GridScreen({ grid, title, kicker, sp, actions, above, statusKey }: { grid: string; title: string; kicker?: string; sp: Record<string, string | undefined>; actions?: React.ReactNode; above?: React.ReactNode; statusKey?: string | false }) {
  const { supabase } = await requireActive();
  return (
    <div>
      <PageHead title={title} kicker={kicker}>{actions}</PageHead>
      <div className="space-y-3 p-4 sm:p-6">{above}<DataGrid supabase={supabase} def={GRIDS[grid]} sp={sp} statusKey={statusKey} /></div>
    </div>
  );
}
