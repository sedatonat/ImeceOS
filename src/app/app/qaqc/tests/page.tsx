import { canWrite } from '@/lib/rights';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { Pill, Props, SidePanel, StatusTabs, MoreFields, Select, May } from '@/components/ui';
import { pctText, fmtDay } from '@/lib/format';
import { CAL_STATE, QC, TEST_RESULT, TEST_TYPE, addDays, today } from '@/lib/qaqc';
import { Empty, F, Head, LocSelect, NotInstalled, VendorSelect, lookups } from '../ui';
import { createTest, recordTest } from '../actions';
import { numberInput } from '@/lib/number';

export const dynamic = 'force-dynamic';

/** Test register: sample → expected result date (cube 7/28) → result (pass / fail automatically from the limit) → NCR if failed. Instruments past calibration cannot be selected. */
export default async function Tests(props: { searchParams: Promise<{ all?: string; tab?: string; id?: string; new?: string; ok?: string; err?: string; warn?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['qc_tests']);
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const [{ data }, { data: ins }] = await Promise.all([
    supabase.from('qc_tests').select('*').order('due_on', { ascending: false }).limit(1500),
    supabase.from('qc_instrument_status').select('id, code, name, cal_due, cal_state').order('code'),
  ]);
  const rows = data ?? [], t = today();
  const tf: Record<string, (x: any) => boolean> = { due: (x) => x.result === 'PENDING' && x.due_on && x.due_on <= addDays(t, 2), pending: (x) => x.result === 'PENDING', fail: (x) => x.result === 'FAIL', all: () => true };
  const tab = sp.tab && tf[sp.tab] ? sp.tab : 'pending';
  const list = rows.filter(tf[tab]).sort((a: any, b: any) => (tab === 'all' ? 0 : String(a.due_on).localeCompare(String(b.due_on))));
  const cur = rows.find((x: any) => x.id === sp.id);
  const ok = (ins ?? []).filter((i: any) => ['VALID', 'EXPIRING'].includes(i.cal_state));
  // cube strength curve: 7 / 28 days per location
  const cubes = rows.filter((x: any) => ['CUBE7', 'CUBE28'].includes(x.test_type) && x.result_value != null);
  const passRate = rows.filter((x: any) => x.result !== 'PENDING').length ? Math.round((rows.filter((x: any) => x.result === 'PASS').length / rows.filter((x: any) => x.result !== 'PENDING').length) * 100) : null;
  const href = (o: Record<string, string | undefined>) => `${QC}/tests?${new URLSearchParams(Object.entries({ tab, ...o }).filter(([, v]) => v) as [string, string][])}`;
  return (
    <div className="min-w-0">
      <Head kicker={tx('test · laboratory')} title={tx('Tests')}
        sub={tx('Concrete cube 7 and 28 days, slump, fill compaction, NDT, pressure test, insulation resistance. Opening a cube set creates the 7 and 28 day result dates automatically. When the result value is entered, pass / fail is calculated against the specification limit; no result is accepted with an instrument past calibration.')}>
        <May write={may('qc_tests')} hide><Link href={href({ new: '1' })} className="btn-gold">{tx('Open sample / test')}</Link></May>
      </Head>
      <div className="space-y-4 p-4 sm:p-6">
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="card p-4"><p className="text-[12px] text-muted">{tx('Results within 2 days')}</p><p className="text-[24px] font-semibold tabular-nums">{rows.filter(tf.due).length}</p></div>
          <div className="card p-4"><p className="text-[12px] text-muted">{tx('Waiting')}</p><p className="text-[24px] font-semibold tabular-nums">{rows.filter(tf.pending).length}</p></div>
          <div className="card p-4"><p className="text-[12px] text-muted">{tx('Failed')}</p><p className="text-[24px] font-semibold tabular-nums text-danger">{rows.filter(tf.fail).length}</p></div>
          <div className="card p-4"><p className="text-[12px] text-muted">{tx('Pass rate')}</p><p className="text-[24px] font-semibold tabular-nums">{passRate === null ? '—' : pctText(passRate)}</p></div>
        </div>
        <StatusTabs tabs={[['due', tx('Within 2 days')], ['pending', tx('Waiting')], ['fail', tx('Failed')], ['all', tx('All')]].map(([k, l]) => ({ k, l, n: rows.filter(tf[k]).length, tone: k === 'fail' ? 'danger' as const : undefined }))} cur={tab} href={(k) => href({ tab: k })} />
        {list.length ? (
          <div className="card overflow-x-auto"><table className="tbl min-w-[900px]">
            <thead><tr><th>{tx('No.')}</th><th>{tx('Test')}</th><th>{tx('Sample')}</th><th>{tx('Site location')}</th><th>{tx('Taken')}</th><th>{tx('Result day')}</th><th className="num">{tx('Requirement')}</th><th className="num">{tx('Value')}</th><th>{tx('Result')}</th></tr></thead>
            <tbody>{firstRows(list, sp).map((x: any) => (
              <tr key={x.id}>
                <td><Link href={href({ id: x.id })} scroll={false} className="code hover:text-gold">{x.number}</Link></td>
                <td><Link href={href({ id: x.id })} scroll={false} className="hover:text-gold">{x.title ?? TEST_TYPE[x.test_type]?.l}</Link><span className="block text-[11px] text-muted">{TEST_TYPE[x.test_type]?.l}{x.lab_vendor_id ? ` · ${L.vn[x.lab_vendor_id]}` : ''}</span></td>
                <td className="text-[12px]">{x.sample_ref}</td>
                <td className="text-[12px]">{L.loc[x.location_id]?.code ?? x.location_text ?? '—'}</td>
                <td className="text-[12px] tabular-nums">{fmtDay(x.sampled_on)}</td>
                <td className={`text-[12px] tabular-nums ${x.result === 'PENDING' && x.due_on && x.due_on < t ? 'text-danger' : x.result === 'PENDING' && x.due_on === t ? 'text-gold font-semibold' : ''}`}>{fmtDay(x.due_on)}</td>
                <td className="num text-[12px]">{x.spec_min != null ? `≥ ${Number(x.spec_min)}` : ''}{x.spec_max != null ? ` ≤ ${Number(x.spec_max)}` : ''} {x.unit}</td>
                <td className="num font-semibold">{x.result_value != null ? Number(x.result_value) : '—'}</td>
                <td><Pill tone={TEST_RESULT[x.result]?.tone}>{TEST_RESULT[x.result]?.l}</Pill>{x.ncr_id && <Link href={`/app/site/ncr/${x.ncr_id}`} className="ms-1 text-[11px] text-danger">NCR</Link>}</td>
              </tr>))}</tbody></table><MoreRows of={list.length} /></div>) : <Empty t={tx('No tests in this tab')} />}
        {cubes.length > 0 && (
          <div className="card p-4"><p className="font-semibold">{tx('Cube strength (MPa)')}</p>
            <div className="mt-3 space-y-2">{cubes.map((x: any) => { const w = Math.min(100, (Number(x.result_value) / 50) * 100), m = (Number(x.spec_min ?? 0) / 50) * 100; return (
              <div key={x.id} className="grid grid-cols-[150px_1fr_60px] items-center gap-2 text-[12px]"><span className="truncate">{x.sample_ref} · {x.test_type === 'CUBE7' ? '7 g' : '28 g'}</span>
                <div className="relative h-3 rounded-full bg-surface-2"><div className={`h-3 rounded-full ${x.result === 'FAIL' ? 'bg-danger' : 'bg-ok/70'}`} style={{ width: `${w}%` }} /><div className="absolute top-[-3px] h-[18px] w-0.5 bg-ink/60" style={{ left: `${m}%` }} title={tx('requirement {v0}', { v0: x.spec_min })} /></div>
                <span className="text-end tabular-nums">{Number(x.result_value)}</span></div>); })}</div>
            <p className="mt-2 text-[11px] text-muted">{tx('The vertical line is the specification lower limit.')}</p></div>)}
      </div>

      {sp.new && (
        <SidePanel title={tx('Open sample / test')} close={href({ new: undefined })}>
          <May write={may('qc_tests')} hide><form action={createTest} className="space-y-3">
            <F l={tx('Test type')}><select name="test_type" className="input"><option value="CUBESET">{tx('Cube set · 7 + 28 days')}</option>{Object.entries(TEST_TYPE).map(([k, v]) => <option key={k} value={k}>{v.l}</option>)}</select></F>
            <div className="grid grid-cols-2 gap-2">
              <F l={tx('Sample / pour no')}><input name="sample_ref" className="input" placeholder={tx('POUR-104')} /></F>
              <F l={tx('Sample date')}><DateField name="sampled_on" defaultValue={t} className="input" /></F>
              <F l={tx('Result date (except cube)')}><DateField name="due_on" className="input" /></F>
              <F l="WPS"><input name="wps_code" className="input" /></F>
              <F l={tx('Requirement lower limit')}><input name="spec_min" inputMode="decimal" className="input" placeholder={tx('cube: 37')} /></F>
              <F l={tx('Requirement upper limit')}><input name="spec_max" inputMode="decimal" className="input" /></F>
            </div>
            <F l={tx('Site location')}><LocSelect locations={L.locations} projects={L.projects} /></F>
            <F l={tx('Project')}><select name="project_id" className="input">{L.projects.map((p: any) => <option key={p.id} value={p.id}>{p.job_no}</option>)}</select></F>
            <MoreFields what={[tx('Requirement text'), tx('Laboratory')].join(', ')}>
              <F l={tx('Requirement text')}><input name="spec_text" className="input" placeholder={tx('C30/37 · fck,cube ≥ 37 MPa')} /></F>
              <F l={tx('Laboratory')}><VendorSelect vendors={L.vendors} name="lab_vendor_id" types={['service']} /></F>
            </MoreFields>
            <button className="btn-gold w-full">{tx('Open sample')}</button>
            <p className="text-[11px] text-muted">{tx('In a cube set, the 7 day lower limit is suggested as 65% of the 28 day value.')}</p>
          </form></May>
        </SidePanel>)}

      {cur && (
        <SidePanel title={<><span className="code me-2">{cur.number}</span>{cur.title ?? TEST_TYPE[cur.test_type]?.l}</>} sub={tx('{v0} · sample {v1} · result day {v2}', { v0: cur.sample_ref ?? '', v1: fmtDay(cur.sampled_on), v2: fmtDay(cur.due_on) })} close={href({ id: undefined })}>
          <div className="space-y-4">
            <May write={may('qc_tests')}><form action={recordTest.bind(null, cur.id)} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <F l={tx('Result value {v0}', { v0: cur.unit ? `(${cur.unit})` : '' })}><input name="result_value" defaultValue={numberInput(cur.result_value)} inputMode="decimal" className="input text-[18px]" /></F>
                <F l={tx('Test date')}><DateField name="tested_on" defaultValue={cur.tested_on ?? t} className="input" /></F>
                <F l={tx('Measuring instrument')}><Select name="instrument_id" defaultValue={cur.instrument_id ?? ''} className="input"><option value="">—</option>{ok.map((i: any) => <option key={i.id} value={i.id}>{i.code} · {i.name} ({CAL_STATE[i.cal_state].l}, {fmtDay(i.cal_due)})</option>)}</Select></F>
                <F l={tx('Report no')}><input name="report_no" defaultValue={cur.report_no ?? ''} className="input" /></F>
              </div>
              <F l={tx('Result without a value (NDT, loop)')}><select name="result" defaultValue="" className="input"><option value="">{tx('— calculate from value —')}</option><option value="PASS">{tx('Pass')}</option><option value="FAIL">{tx('Fail')}</option></select></F>
              <F l={tx('Note')}><textarea name="note" defaultValue={cur.note ?? ''} rows={2} className="input" /></F>
              <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="open_ncr" defaultChecked className="h-4 w-4" />{' '}{tx('Open NCR if nonconforming')}</label>
              <button className="btn-gold w-full">{tx('Save result')}</button>
              <p className="text-[11px] text-muted">{tx('Only instruments with valid calibration are listed; the database also rejects results with an invalid instrument.')}</p>
            </form></May>
            <Props rows={[[tx('Type / kind'), TEST_TYPE[cur.test_type]?.l], [tx('Requirement'), cur.spec_text], [tx('Limit'), `${cur.spec_min ?? '—'} / ${cur.spec_max ?? '—'} ${cur.unit ?? ''}`], [tx('Result'), TEST_RESULT[cur.result]?.l], [tx('Lab'), L.vn[cur.lab_vendor_id]], [tx('Site location'), L.loc[cur.location_id]?.code ?? cur.location_text], ['WPS', cur.wps_code], ['NCR', cur.ncr_id ? <Link href={`/app/site/ncr/${cur.ncr_id}`} className="text-danger">{tx('open it')}</Link> : null]]} />
          </div>
        </SidePanel>)}
    </div>
  );
}
