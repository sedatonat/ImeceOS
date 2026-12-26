import { canWrite } from '@/lib/rights';
import Link from 'next/link';
import { tx } from '@/lib/tx';
import { PageHead } from '@/components/Shell';
import { Empty, May } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtNum } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { saveTank, deleteTank } from '../ext-actions';
import DeleteButton from '@/components/DeleteButton';

/** Liquid tanks report: a tank is a warehouse location; its level is the stock held there. */
export default async function Tanks() {
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['warehouse.liquid_tanks.create', 'warehouse.liquid_tanks.change']);
  const [{ data: tanks }, { data: locs }] = await Promise.all([
    supabase.from('liquid_tanks').select('*, locations(code), warehouses(code)').order('name'),
    supabase.from('locations').select('id, code, warehouses(code)').order('code'),
  ]);
  const ids = (tanks ?? []).map((t) => t.location_id);
  const { data: bal } = ids.length ? await supabase.from('stock_balance').select('location_id, qty').in('location_id', ids) : { data: [] as any[] };
  const level = (id: string) => (bal ?? []).filter((b) => b.location_id === id).reduce((a, b) => a + Number(b.qty), 0);
  const fields = (t?: any) => (<>
    <input name="name" required defaultValue={t?.name} placeholder={tx('Tank name')} className="input" />
    <div className="grid grid-cols-3 gap-1"><input name="capacity" required defaultValue={t ? numberInput(t.capacity) : ''} placeholder={tx('Capacity')} className="input" /><input name="min_level" defaultValue={t ? numberInput(t.min_level) : ''} placeholder={tx('Min. level')} className="input" /><input name="unit" defaultValue={t?.unit ?? 'LT'} className="input" /></div>
  </>);
  return (
    <div>
      <PageHead title={tx('Liquid tanks')} kicker={tx('Red zone: below the minimum level · green zone: above it')} />
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-4">
        <div className="grid content-start gap-3 sm:grid-cols-2 xl:grid-cols-3 lg:col-span-3">
          {(tanks ?? []).map((t: any) => { const q = level(t.location_id); return (
            <section key={t.id} className="card p-4">
              <div className="flex items-start gap-2">
                <Link href={`/app/warehouse/reorganize?depo=${t.warehouse_id}`} className="flex-1 font-semibold text-gold hover:underline">{t.name}</Link>
                <details className="relative"><summary className="btn-ghost cursor-pointer list-none !py-1" aria-label={tx('Tank menu')}>⋯</summary>
                  <div className="absolute end-0 top-9 z-20 w-64 space-y-2 rounded-xl border border-border bg-surface p-3 shadow-xl">
                    <May write={may('warehouse.liquid_tanks.create')}><form action={saveTank} className="grid gap-2"><input type="hidden" name="id" value={t.id} />{fields(t)}<button className="btn-gold">{tx('Save')}</button></form></May>
                    <May write={may('warehouse.liquid_tanks.change')}><form action={deleteTank}><input type="hidden" name="id" value={t.id} /><DeleteButton what={t.name} className="text-[12px] text-danger">{tx('Delete')}</DeleteButton></form></May>
                  </div></details>
              </div>
              <p className="text-[12px] text-muted">{t.warehouses?.code} · {t.locations?.code}</p>
              <Gauge value={q} min={Number(t.min_level)} max={Number(t.capacity)} />
              <p className="text-center text-sm"><b className="num">{fmtNum(q, 0)}</b> / {fmtNum(t.capacity, 0)} {t.unit}</p>
              <p className={`text-center text-[12px] ${q < Number(t.min_level) ? 'text-danger' : 'text-muted'}`}>{tx('Min. level')}: {fmtNum(t.min_level, 0)} {t.unit}</p>
            </section>); })}
          {!tanks?.length && <div className="card sm:col-span-2 xl:col-span-3"><Empty title={tx('No tanks yet')} text={tx('Define a tank on a warehouse location; receipts and issues on that location change its level.')} /></div>}
        </div>
        <section className="card h-fit p-4"><p className="kicker">{tx('New tank')}</p>
          <May write={may('warehouse.liquid_tanks.create')}><form action={saveTank} className="mt-3 grid gap-2">
            <select name="location_id" required className="input"><option value="">{tx('Location')}</option>{(locs ?? []).map((l: any) => <option key={l.id} value={l.id}>{l.warehouses?.code} · {l.code}</option>)}</select>
            {fields()}
            <button className="btn-gold">{tx('Add')}</button>
          </form></May>
        </section>
      </div>
    </div>
  );
}

/** Half dial from 0 to capacity: red up to the minimum level, green above, needle at the current level. */
function Gauge({ value, min, max }: { value: number; min: number; max: number }) {
  const at = (v: number, r: number) => { const a = Math.PI * (1 - Math.min(Math.max(v / max, 0), 1)); return `${60 + r * Math.cos(a)} ${60 - r * Math.sin(a)}`; };
  const arc = (a: number, b: number) => `M ${at(a, 48)} A 48 48 0 0 1 ${at(b, 48)}`;
  return (
    <svg viewBox="0 0 120 70" className="mx-auto my-2 w-48" role="img" aria-label={`${fmtNum(value, 0)} / ${fmtNum(max, 0)}`}>
      {min > 0 && <path d={arc(0, min)} fill="none" strokeWidth="10" className="stroke-danger" />}
      <path d={arc(min, max)} fill="none" strokeWidth="10" className="stroke-ok" />
      <path d={`M 60 60 L ${at(value, 40)}`} strokeWidth="3" strokeLinecap="round" stroke="currentColor" />
      <circle cx="60" cy="60" r="4" fill="currentColor" />
    </svg>
  );
}
