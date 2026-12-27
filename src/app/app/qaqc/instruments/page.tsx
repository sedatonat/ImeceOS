import { canWrite } from '@/lib/rights';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import DateField from '@/components/DateField';
import { requireActive } from '@/lib/session';
import { Pill, StatusTabs, MoreFields, May } from '@/components/ui';
import { CAL_STATE, INSTR_STATUS, QC, today } from '@/lib/qaqc';
import { Empty, F, Head, NotInstalled, VendorSelect, lookups } from '../ui';
import { calibrate, saveInstrument } from '../actions';
import { fmtDay } from '@/lib/format';

export const dynamic = 'force-dynamic';

/** Measuring and test instruments · calibration (ISO 9001 7.1.5). An expired instrument is locked: it cannot be used in a test record. */
export default async function Instruments(props: { searchParams: Promise<{ all?: string; s?: string; ok?: string; err?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['@quality']);
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const [{ data }, { data: dept }] = await Promise.all([supabase.from('qc_instrument_status').select('*').order('code'), supabase.rpc('qc_is_dept')]);
  const rows = data ?? [];
  const tab = sp.s ?? 'all';
  const list = rows.filter((r: any) => tab === 'all' || r.cal_state === tab || (tab === 'LOCK' && ['EXPIRED', 'MISSING'].includes(r.cal_state)));
  return (
    <div className="min-w-0">
      <Head kicker={tx('calibration')} title={tx('Measuring instruments')}
        sub={tx('Total station, level, compression machine, pressure gauge, torque wrench, megger, cover meter… When the calibration date is entered, the next date is calculated from the interval. An expired or uncalibrated instrument cannot be selected in a test (database lock); a warning is shown 30 days ahead.')} />
      <div className="space-y-4 p-4 sm:p-6">
        <StatusTabs tabs={[['all', tx('All')], ['VALID', tx('Valid')], ['EXPIRING', tx('Expiring')], ['LOCK', tx('Locked')]].map(([k, l]) => ({ k, l, n: rows.filter((r: any) => k === 'all' || r.cal_state === k || (k === 'LOCK' && ['EXPIRED', 'MISSING'].includes(r.cal_state))).length, tone: k === 'LOCK' ? 'danger' as const : k === 'EXPIRING' ? 'warn' as const : undefined }))} cur={tab} href={(k) => `${QC}/instruments?s=${k}`} />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
          {list.length ? (
            <div className="card overflow-x-auto"><table className="tbl min-w-[860px]">
              <thead><tr><th>{tx('Code')}</th><th>{tx('Instrument')}</th><th>{tx('Serial no')}</th><th>{tx('Custody')}</th><th>{tx('Last cal.')}</th><th>{tx('Next')}</th><th>{tx('Status')}</th><th>{tx('Record calibration')}</th></tr></thead>
              <tbody>{firstRows(list, sp).map((r: any) => (
                <tr key={r.id} className={['EXPIRED', 'MISSING'].includes(r.cal_state) ? 'bg-danger/[0.04]' : ''}>
                  <td className="code">{r.code}</td>
                  <td>{r.name}<span className="block text-[11px] text-muted">{[r.kind, r.make, r.model].filter(Boolean).join(' · ')} · {INSTR_STATUS[r.status]}</span></td>
                  <td className="text-[12px]">{r.serial_no}</td>
                  <td className="text-[12px]">{r.holder}{r.project_id ? <span className="block text-muted">{L.pj[r.project_id]?.job_no}</span> : null}</td>
                  <td className="text-[12px] tabular-nums">{fmtDay(r.last_cal)}<span className="block text-muted">{r.cert_no}</span></td>
                  <td className={`text-[12px] tabular-nums ${r.cal_state === 'EXPIRED' ? 'text-danger' : r.cal_state === 'EXPIRING' ? 'text-warn' : ''}`}>{fmtDay(r.cal_due)}<span className="block text-muted">{r.interval_months}{' '}{tx('mo')}</span></td>
                  <td><Pill tone={CAL_STATE[r.cal_state]?.tone}>{CAL_STATE[r.cal_state]?.l}</Pill></td>
                  <td>{dept ? <May write={may('@quality')}><form action={calibrate.bind(null, r.id)} className="flex gap-1"><DateField name="last_cal" defaultValue={today()} className="input !w-36 !py-1 text-[12px]" /><input name="cert_no" placeholder={tx('Certificate')} className="input !w-24 !py-1 text-[12px]" /><button className="btn-ghost !px-2 !py-1 text-[12px]">{tx('Record it')}</button></form></May> : <span className="text-[11px] text-muted">{tx('Quality')}</span>}</td>
                </tr>))}</tbody></table><MoreRows of={list.length} /></div>) : <Empty t={tx('No instruments')} />}
          <May write={may('@quality')}><form action={saveInstrument} className="card space-y-3 self-start p-4">
            <p className="font-semibold">{tx('Add instrument')}</p>
            <F l={tx('Name')}><input name="name" required className="input" placeholder={tx('Digital spirit level')} /></F>
            <div className="grid grid-cols-2 gap-2">
              <F l={tx('Serial no')}><input name="serial_no" className="input" /></F>
              <F l={tx('Interval (months)')}><input name="interval_months" defaultValue={12} inputMode="numeric" className="input" /></F>
              <F l={tx('Status')}><select name="status" className="input">{Object.entries(INSTR_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></F>
              <F l={tx('Last calibration')}><DateField name="last_cal" className="input" /></F>
              <F l={tx('Certificate no')}><input name="cert_no" className="input" /></F>
              <MoreFields what={[tx('Type / kind'), tx('Brand'), tx('Model')].join(', ')}>
                <F l={tx('Type / kind')}><input name="kind" className="input" placeholder={tx('Measurement')} /></F>
                <F l={tx('Brand')}><input name="make" className="input" /></F>
                <F l={tx('Model')}><input name="model" className="input" /></F>
              </MoreFields>
            </div>
            <F l={tx('Project')}><select name="project_id" className="input"><option value="">{tx('Head office')}</option>{L.projects.map((p: any) => <option key={p.id} value={p.id}>{p.job_no}</option>)}</select></F>
            <F l={tx('Custody (person / team)')}><input name="holder" className="input" /></F>
            <F l={tx('Calibration body')}><VendorSelect vendors={L.vendors} name="cal_vendor_id" types={['service']} /></F>
            <button className="btn-gold w-full" disabled={!dept}>{tx('Save')}</button>
            {!dept && <p className="text-[11px] text-muted">{tx('Instrument records are open to the Quality team only.')}</p>}
          </form></May>
        </div>
      </div>
    </div>
  );
}
