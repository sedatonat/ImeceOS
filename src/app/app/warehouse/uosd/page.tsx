import { canWrite } from '@/lib/rights';
import { May } from '@/components/ui';
import { tx } from '@/lib/tx';
import DateField from '@/components/DateField';
import DataGrid from '@/components/grid/DataGrid';
import { GRIDS } from '@/lib/grids';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { createUosd } from '../actions';

export default async function Uosd(props: { searchParams: Promise<Record<string, string | undefined>> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['uosd']);
  const [{ data: rc }] = await Promise.all([
    supabase.from('stock_docs').select('id, number').eq('doc_type', 'receipt').order('created_at', { ascending: false }).limit(200),
  ]);
  return (
    <div>
      <PageHead title="UOS&D" kicker={tx('Unsatisfactory · over · short · damaged material report')} />
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2"><DataGrid supabase={supabase} def={GRIDS.uosd} sp={searchParams} /></div>
        <section className="card h-fit p-4">
          <p className="kicker">{tx('New UOS&D')}</p>
          <May write={may('uosd')} hide><form action={createUosd} className="mt-3 grid gap-2">
            <select name="receipt_id" className="input"><option value="">{tx('Receipt document')}</option>{(rc ?? []).map((r) => <option key={r.id} value={r.id}>{r.number}</option>)}</select>
            <input name="opened_by" required placeholder={tx('Opener')} className="input" />
            <DateField name="opening_date" className="input" />
            <textarea name="notes" placeholder={tx('Note')} className="input" />
            <button className="btn-gold">{tx('View record')}</button>
          </form></May>
        </section>
      </div>
    </div>
  );
}
