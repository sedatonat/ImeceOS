import { canWrite } from '@/lib/rights';
import { MoreFields, May } from '@/components/ui';
import { tx } from '@/lib/tx';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { BASIS, RENTAL_STATUS, addDays, daysBetween, isIdle, money, pill, today } from '@/lib/equipment';
import { Field, Head, NotInstalled, Pill, lookups, pjName } from '../ui';
import { addRental, offHire } from '../actions';
import { fetchAll } from '@/lib/fetch-all';
import { fmtDay } from '@/lib/format';

export const dynamic = 'force-dynamic';

/**
 * External rental (on-hire / off-hire). Rent comes from the MR → RFQ → PO chain in Procurement (P-01, P-03); duration, minimum hire and idleness are tracked here.
 * The most common loss: a rented unit waiting after its job is done. Idle and overdue rentals show in red.
 */
export default async function Rentals(props: { searchParams: Promise<{ new?: string; ok?: string; err?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['@equipment']);
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const t = today();
  const [rn, us, as] = await Promise.all([
    supabase.from('eq_rentals').select('*').order('on_hire', { ascending: false }),
    fetchAll(() => supabase.from('eq_usage').select('asset_id, work_date, work_hours').gte('work_date', addDays(t, -10))),
    supabase.from('eq_assets').select('id, code'),
  ]);
  const by: Record<string, any[]> = {};
  for (const u of us.data ?? []) (by[u.asset_id] ??= []).push(u);
  const A = Object.fromEntries((as.data ?? []).map((a: any) => [a.id, a]));
  const live = (rn.data ?? []).filter((r: any) => ['ON_HIRE', 'OFF_HIRE_REQ'].includes(r.status));
  const perDay = (r: any) => Number(r.rate) / ({ HOUR: 1 / 10, DAY: 1, WEEK: 7, MONTH: 30 } as any)[r.rate_basis];
  const accrued = live.reduce((s: number, r: any) => s + (r.on_hire ? Math.max(r.min_days, daysBetween(r.on_hire, t)) * perDay(r) : 0), 0);
  const monthly = live.reduce((s: number, r: any) => s + perDay(r) * 30, 0);
  return (
    <div className="min-w-0">
      <Head kicker={tx('external rental')} title={tx('Rented equipment')} sub={tx('Rented equipment is also a card in the fleet: document lock, usage and internal charges apply to it. Rate charged to the project = rent + markup.')}>
        <Link href="/app/requisitions/new" className="btn-ghost">{tx('Open rental MR')}</Link>
        {!sp.new && <Link href="?new=1" className="btn-gold">{tx('Rental record')}</Link>}
      </Head>
      <div className={`grid grid-cols-1 gap-6 p-4 sm:p-6 ${sp.new ? 'xl:grid-cols-[minmax(0,1fr)_340px]' : ''}`}>
        <section className="min-w-0 space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="card p-4"><p className="kicker">{tx('On hire')}</p><p className="mt-1 text-2xl font-semibold">{live.length}</p></div>
            <div className="card p-4"><p className="kicker">{tx('Monthly rent load')}</p><p className="mt-1 text-2xl font-semibold">{money(monthly)}</p></div>
            <div className="card p-4"><p className="kicker">{tx('Accrued to date (estimate)')}</p><p className="mt-1 text-2xl font-semibold">{money(accrued)}</p></div>
          </div>
          <div className="card overflow-x-auto">
            <table className="w-full text-[12px]"><thead className="bg-surface-2 text-start text-muted"><tr>{[tx('No.'), tx('Equipment'), tx('Rental company'), tx('Project'), tx('Unit charge'), tx('On hire'), tx('Days'), tx('Usage 7 d'), tx('Status')].map((h, i) => <th key={h} className={`px-3 py-2 font-medium ${[4, 6, 7].includes(i) ? 'text-end' : ''}`}>{h}</th>)}</tr></thead>
              <tbody>{(rn.data ?? []).map((r: any) => {
                const days = r.on_hire ? daysBetween(r.on_hire, r.off_hire ?? t) : 0;
                const late = r.status === 'ON_HIRE' && r.planned_off_hire && r.planned_off_hire < t;
                const idle = r.asset_id && r.status === 'ON_HIRE' && isIdle(by[r.asset_id] ?? []);
                return (
                  <tr key={r.id} className={`border-t border-border/70 ${late || idle ? 'bg-danger/5' : ''}`}>
                    <td className="px-3 py-2 font-mono">{r.number}<span className="block font-sans text-muted">{r.po_code ?? r.mr_code ?? tx('No PO')}</span></td><td className="px-3 py-2">{r.asset_id ? <Link className="text-gold" href={`/app/equipment/assets/${A[r.asset_id]?.code}`}>{A[r.asset_id]?.code}</Link> : '—'} {r.description}{r.wet ? <span className="text-muted"> · {tx('with operator')}</span> : ''}</td>
                    <td className="px-3 py-2">{L.vn[r.vendor_id] ?? '—'}</td><td className="px-3 py-2">{pjName(L.pj[r.project_id])}</td>
                    <td className="text-end px-3 py-2">{money(r.rate, r.currency)} / {BASIS[r.rate_basis]}{Number(r.markup_pct) ? <div className="text-muted">{tx('+{n}% internal', { n: r.markup_pct })}</div> : null}</td>
                    <td className="whitespace-nowrap px-3 py-2">{fmtDay(r.on_hire)}<span className={`block ${late ? 'font-semibold text-danger' : 'text-muted'}`} title={tx('Planned off-hire')}>→ {fmtDay(r.planned_off_hire)}</span></td>
                    <td className="text-end px-3 py-2">{days}{r.min_days ? <span className="text-muted"> / {tx('min.')} {r.min_days}</span> : ''}</td>
                    <td className={`text-end px-3 py-2 ${idle ? 'font-semibold text-danger' : ''}`}>{idle ? tx('idle · return it') : r.asset_id ? `${Math.round((by[r.asset_id] ?? []).filter((x: any) => x.work_date >= addDays(t, -7)).reduce((s: number, x: any) => s + Number(x.work_hours), 0))} ${tx('h')}` : '—'}</td>
                    <td className="px-3 py-2"><Pill p={pill(RENTAL_STATUS, r.status)} />{r.status === 'ON_HIRE' && <May write={may('@equipment')}><form action={offHire.bind(null, r.id)}><input type="hidden" name="status" value="OFF_HIRE_REQ" /><button className="text-[12px] text-gold">{tx('Request off-hire')}</button></form></May>}
                      {['ON_HIRE', 'OFF_HIRE_REQ'].includes(r.status) && <May write={may('@equipment')}><form action={offHire.bind(null, r.id)}><input type="hidden" name="status" value="OFF_HIRED" /><button className="text-[12px] text-gold">{tx('Handed back')}</button></form></May>}</td>
                  </tr>);
              })}</tbody></table>
          </div>
        </section>
        {sp.new && <May write={may('@equipment')} hide><form action={addRental} className="card h-fit space-y-2 p-4 max-xl:-order-1">
          <p className="flex justify-between gap-2 font-semibold">{tx('Rental record')}<Link href="?" className="text-[12px] font-normal text-gold">{tx('Close')}</Link></p>
          <Field l={tx('Rental company')}><select name="vendor_id" className="input">{L.vendors.filter((v: any) => v.vendor_type !== 'subcontractor').map((v: any) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
          <Field l={tx('Project')}><select name="project_id" className="input">{L.projects.map((p: any) => <option key={p.id} value={p.id}>{pjName(p)}</option>)}</select></Field>
          <Field l={tx('Class')}><select name="class_code" className="input">{L.classes.map((c: any) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></Field>
          <Field l={tx('Item name')}><input name="description" required className="input" placeholder={tx('Crawler excavator 45 t')} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field l={tx('Charging basis')}><select name="rate_basis" className="input" defaultValue="MONTH">{['HOUR', 'DAY', 'WEEK', 'MONTH'].map((k) => <option key={k} value={k}>{BASIS[k]}</option>)}</select></Field><Field l={tx('Price / fee')}><input name="rate" className="input" /></Field>
            <Field l={tx('Start')}><DateField name="on_hire" className="input" /></Field><Field l={tx('Planned off-hire')}><DateField name="planned_off_hire" className="input" /></Field>
            <MoreFields what={[tx('MR code'), tx('PO code'), tx('Minimum days'), tx('Internal markup %'), tx('Serial no.'), tx('Licence plate')].join(', ')}>
              <Field l={tx('MR code')}><input name="mr_code" className="input" /></Field>
              <Field l={tx('PO code')}><input name="po_code" className="input" /></Field>
              <Field l={tx('Minimum days')}><input name="min_days" className="input" defaultValue={0} /></Field>
              <Field l={tx('Internal markup %')}><input name="markup_pct" className="input" defaultValue={5} /></Field>
              <Field l={tx('Serial no.')}><input name="serial_no" className="input" /></Field>
              <Field l={tx('Licence plate')}><input name="plate" className="input" /></Field>
            </MoreFields>
          </div>
          <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="wet" /> {tx('With operator (wet)')}</label>
          <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="make_asset" defaultChecked /> {tx('Open an equipment card in the fleet')}</label>
          <button className="btn-gold w-full">{tx('Save')}</button>
        </form></May>}
      </div>
    </div>
  );
}
