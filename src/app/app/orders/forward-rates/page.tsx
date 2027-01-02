import { amountInput } from '@/lib/format';
import { canWrite } from '@/lib/rights';
import Link from 'next/link';
import DateField from '@/components/DateField';
import DataGrid from '@/components/grid/DataGrid';
import { PageHead } from '@/components/Shell';
import { Select, May } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { GRIDS } from '@/lib/grids';
import { procLookups } from '@/lib/lookups';
import { saveForwardRate, addRatesFromPo, uploadForwardRates } from './actions';
import { tx } from '@/lib/tx';
import { todayIst } from '@/lib/day';

export default async function ForwardRates(props: { searchParams: Promise<Record<string, string | undefined>> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['procurement.forward_rates.create']);
  const [lk, { data: pos }, { data: edit }] = await Promise.all([
    procLookups(supabase),
    supabase.from('po').select('id, number, title').order('created_at', { ascending: false }).limit(1000),
    searchParams.edit ? supabase.from('forward_rates').select('*').eq('id', searchParams.edit).maybeSingle() : Promise.resolve({ data: null as any }),
  ]);
  const poList = (pos ?? []).map((p) => <option key={p.id} value={p.id}>{p.number} · {p.title}</option>);
  const ccy = (name: string, v: string | undefined, label: string) => <label className="text-[11px] text-muted">{label}<select name={name} defaultValue={v ?? ''} required className="input"><option value="" disabled>—</option>{lk.currencies.map((c) => <option key={c}>{c}</option>)}</select></label>;
  return (
    <div>
      <PageHead title={tx('Forward rates')} kicker={tx('Agreed future exchange rates by stock code and order')} />
      <div className="space-y-4 p-4 sm:p-6">
        <May key={edit?.id ?? 'new'} write={may('procurement.forward_rates.create')}><form key={edit?.id ?? 'new'} action={saveForwardRate} data-nodraft className="card grid gap-2 p-4 sm:grid-cols-6">
          <p className="kicker sm:col-span-6">{edit ? tx('Edit the selected row') : tx('Add a row')}</p>
          {edit && <input type="hidden" name="id" value={edit.id} />}
          <label className="text-[11px] text-muted">{tx('Stock code')}<input name="stock_code" defaultValue={edit?.stock_code ?? ''} className="input font-mono" /></label>
          <label className="text-[11px] text-muted">PO<Select name="po_id" defaultValue={edit?.po_id ?? ''} className="input"><option value="">—</option>{poList}</Select></label>
          <label className="text-[11px] text-muted">{tx('Date')}<DateField name="rate_date" defaultValue={edit?.rate_date ?? todayIst()} className="input" /></label>
          {ccy('from_currency', edit?.from_currency, tx('From currency'))}
          {ccy('to_currency', edit?.to_currency, tx('To currency'))}
          <label className="text-[11px] text-muted">{tx('Rate')}<input name="rate" defaultValue={amountInput(edit?.rate, 6)} inputMode="decimal" className="input" /></label>
          <div className="flex gap-2 sm:col-span-6"><button className="btn-gold">{tx('Save')}</button><button type="reset" className="btn-ghost">{tx('Undo')}</button>{edit && <Link href="/app/orders/forward-rates" className="btn-ghost">{tx('Cancel')}</Link>}</div>
        </form></May>
        <div className="grid gap-4 lg:grid-cols-2">
          <May write={may('procurement.forward_rates.create')} hide><form action={addRatesFromPo} className="card flex flex-wrap items-end gap-2 p-4">
            <label className="min-w-[200px] flex-1 text-[11px] text-muted">PO<select name="po_id" className="input">{poList}</select></label>
            {ccy('to_currency', 'TRY', tx('To currency'))}
            <button className="btn-ghost">{tx('Add from PO')}</button>
          </form></May>
          <May write={may('procurement.forward_rates.create')} hide><form action={uploadForwardRates} className="card flex flex-wrap items-end gap-2 p-4">
            <label className="min-w-[200px] flex-1 text-[11px] text-muted">{tx('File (stock code; PO number; date; from; to; rate)')}<input type="file" name="file" accept=".csv,text/csv" className="input" /></label>
            <a className="btn-ghost" download="forward-rates.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent('\ufeffStock code;PO;Date;From currency;To currency;Rate\r\n')}`}>{tx('Template')}</a>
            <button className="btn-gold">{tx('Bulk upload')}</button>
          </form></May>
        </div>
        <DataGrid supabase={supabase} def={GRIDS.forward_rates} sp={searchParams} />
      </div>
    </div>
  );
}
