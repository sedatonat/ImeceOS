import { canWrite } from '@/lib/rights';
import { May } from '@/components/ui';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx, L } from '@/lib/tx';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { mapTracker } from '@/lib/lojistik';
import { addTracker, toggleTracker } from './actions';

export const dynamic = 'force-dynamic';

const KL: Record<string, string> = L({ TELEMATICS: 'Vehicle telematics', GPS_TRACKER: 'GPS tracker', PHONE: 'Driver phone', AIRTAG: 'AirTag' });
const fmtT = (s: string) => (s ? `${+s.slice(8, 10)}.${s.slice(5, 7)} ${s.slice(11, 16)}` : '—');

export default async function Cihazlar(props: { searchParams: Promise<{ all?: string; k?: string; ok?: string; err?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['lg_tracker']);
  const [tr, tp] = await Promise.all([
    supabase.from('lg_tracker').select('*').order('code').limit(2000),
    supabase.from('lg_trip').select('code,status,vehicle_id,lg_vehicle(plate)').order('code').limit(2000),
  ]);
  if (tr.error) return <div className="p-10 text-sm text-muted">{tx('The tracker table is not set up yet. Run this file:')} <code>supabase/migrations/0021_lojistik_konum_gecmisi.sql</code></div>;
  const all = (tr.data ?? []).map(mapTracker);
  const plate: Record<string, string> = Object.fromEntries((tp.data ?? []).map((t: any) => [t.code, t.lg_vehicle?.plate ?? '']));
  const k = searchParams.k ?? 'ALL';
  const rows = all.filter((x) => k === 'ALL' || x.kind === k);
  const counts = Object.fromEntries(['TELEMATICS', 'GPS_TRACKER', 'PHONE', 'AIRTAG'].map((x) => [x, all.filter((t) => t.kind === x).length]));
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

  return (
    <div className="min-w-0">
      <div className="antet bg-canvas flex flex-wrap items-end justify-between gap-3 border-b border-border px-6 py-5">
        <div><p className="kicker">{tx('Logistics · trackers')}</p><h1 className="tracking-[-0.01em] mt-1 text-[22px] font-semibold">{tx('Trackers')}</h1>
          <p className="mt-1 max-w-2xl text-[13px] text-muted">{tx("Devices fitted to the vehicle, the trailer or the cargo itself. Each device's position is collected at the set interval and written to the trip's location history.")}</p></div>
        <Link href="/app/tracking/history" className="btn-ghost">{tx('Location history')}</Link>
      </div>
      {searchParams.ok && <p className="mx-4 mt-4 sm:mx-6 rounded-lg border border-ok/50 bg-ok/10 px-3 py-2 text-[13px]">{tx('Device {code} added.', { code: searchParams.ok })}</p>}
      <div className="grid gap-6 p-4 sm:p-6 xl:grid-cols-[1fr_380px]">
        <section className="min-w-0 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {[['ALL', `${tx('All')} ${all.length}`], ...Object.entries(KL).map(([x, l]) => [x, `${l} ${counts[x]}`])].map(([x, l]) => <Link key={x} href={`?k=${x}`} className={k === x ? 'btn-gold !py-1.5' : 'btn-ghost !py-1.5'}>{l}</Link>)}
          </div>
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[900px] text-[12px]">
              <thead className="bg-surface-2 text-start text-muted"><tr>{[tx('Code'), tx('Device type'), tx('Name'), tx('Serial / device no.'), tx('Provider'), tx('Trip · vehicle'), tx('Cargo'), tx('Interval'), tx('Last reading'), tx('Status'), ''].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
              <tbody>{firstRows(rows, searchParams).map((t) => (
                <tr key={t.code} className="border-t border-border/70">
                  <td className="px-3 py-2 font-mono">{t.code}</td><td className="px-3 py-2">{KL[t.kind]}</td><td className="px-3 py-2">{t.label}</td><td className="px-3 py-2 font-mono">{t.serial ?? '—'}</td><td className="px-3 py-2">{t.provider ?? '—'}</td>
                  <td className="px-3 py-2">{t.trip_code ? <Link className="text-gold" href={`/app/tracking/history?t=${t.trip_code}`}>{t.trip_code} · {plate[t.trip_code]}</Link> : '—'}</td>
                  <td className="px-3 py-2">{t.cargo_ref ?? '—'}</td><td className="px-3 py-2">{tx('{n} min', { n: t.poll_minutes })}</td><td className="px-3 py-2">{fmtT(t.last_fetch)}</td>
                  <td className="px-3 py-2">{t.active ? <span className="pill border-ok/50 text-ok">{tx('Active')}</span> : <span className="pill border-border text-muted">{tx('Inactive')}</span>}</td>
                  <td className="px-3 py-2"><May write={may('lg_tracker')}><form action={toggleTracker.bind(null, t.code, !t.active)}><button className="text-[12px] text-gold">{t.active ? tx('Set inactive') : tx('Set active')}</button></form></May></td>
                </tr>))}</tbody>
            </table><MoreRows of={rows.length} />
          </div>
        </section>
        <aside className="space-y-4">
          <May write={may('lg_tracker')} hide><form action={addTracker} className="card space-y-3 p-4">
            <p className="text-[14px] font-semibold">{tx('New device')}</p>
            <label className="block"><span className="label">{tx('Device type')}</span><select name="kind" className="input" defaultValue="GPS_TRACKER">{Object.entries(KL).map(([x, l]) => <option key={x} value={x}>{l}</option>)}</select></label>
            <label className="block"><span className="label">{tx('Name')}</span><input name="label" required className="input" placeholder={tx('e.g. Reactor R-101 crate AirTag')} /></label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block"><span className="label">{tx('Serial / device no.')}</span><input name="serial" className="input" /></label>
              <label className="block"><span className="label">{tx('Provider')}</span><input name="provider" className="input" placeholder="Teltonika, Apple…" /></label>
            </div>
            <label className="block"><span className="label">{tx('Linked trip')}</span><select name="trip" className="input"><option value="">{tx('— not selected —')}</option>{(tp.data ?? []).map((t: any) => <option key={t.code} value={t.code}>{t.code} · {t.lg_vehicle?.plate}</option>)}</select></label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block"><span className="label">{tx('Cargo (package / PO)')}</span><input name="cargo" className="input" /></label>
              <label className="block"><span className="label">{tx('Reading interval (min)')}</span><input name="poll" type="number" min={1} max={1440} defaultValue={15} className="input" /></label>
            </div>
            <label className="block"><span className="label">{tx('Note')}</span><input name="note" className="input" /></label>
            <button className="btn-gold w-full justify-center">{tx('Add device')}</button>
          </form></May>
          <div className="card space-y-2 p-4 text-[12px]">
            <p className="text-[14px] font-semibold">{tx('How is the position collected?')}</p>
            <p><strong>{tx('Telematics / GPS tracker:')}</strong> {tx('The device or its provider sends the position to the address below at regular intervals (the most reliable way; position, speed and ignition data every minute).')}</p>
            <p><strong>{tx('Driver phone:')}</strong> {tx('Sends the position while the driver app is open.')}</p>
            <p><strong>AirTag:</strong> {tx('Apple has no official interface that gives AirTag positions to other apps. A position can only be read by a bridge app running on a Mac/iPhone signed in to the Find My account and sent to this address; it is approximate and irregular (updated when an iPhone passes nearby). Suitable as a backup source for cargo tracking, not as the main source for vehicle tracking.')}</p>
            <p className="pt-1 font-semibold">{tx('Position upload address')}</p>
            <pre className="overflow-x-auto rounded-lg bg-surface-2 p-2 text-[11px]">{`POST ${site}/api/tracking/position
x-lg-token: <LG_INGEST_TOKEN>
{ "tracker": "TRK-0001", "lat": 41.01, "lng": 28.97,
  "ts": "2026-11-24T14:05:00+03:00",
  "speed": 64, "accuracy": 15 }`}</pre>
            <p className="text-muted">{tx('You can send a single record or an array of up to 500 records. The serial number can be used instead of the device code.')}</p>
          </div>
        </aside>
      </div>
    </div>);
}
