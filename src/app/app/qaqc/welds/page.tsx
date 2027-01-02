import Link from 'next/link';
import { CircleAlert, Flame, Radiation, ShieldCheck } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import Files from '@/components/Files';
import { Bar, Empty, Field, Pill, Props, Section, SidePanel, Stat, StatGrid, StatusTabs, MoreFields, Select } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDay, fmtNum, amountInput } from '@/lib/format';
import { addDays, dayDiff } from '@/lib/claims';
import { loadProjects, loadSystems, loadVendors } from '@/lib/completions-server';
import { fetchAll } from '@/lib/fetch-all';
import { loadRights } from '@/lib/rights';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { byClass, failRate, METHOD_NAME, penalty, WKIND_NAME, WSTATE_NAME, WSTATE_TONE, WSTATES, type Lot, type Method, type Weld, type WeldClass, type Welder, type WState } from '@/lib/welds';
import { Left, PeopleSelect, ProjectPick } from '../../contracts/parts';
import { SystemSelect } from '../../completions/parts';
import { PageTitle } from '../../supply-chain/PageTitle';
import { Chips } from '../ui';
import { lookedAt, pasteWelds, removeTest, repaired, saveClass, saveReport, saveWeld, saveWelder } from './actions';
import { numberInput } from '@/lib/number';
import { findWords } from '@/lib/find-words';

type SP = { p?: string; t?: string; s?: string; q?: string; sys?: string; who?: string; page?: string; id?: string; edit?: string; report?: string; lot?: string; paste?: string; welder?: string; cls?: string; all?: string };
const COLS = 'id, project_id, system_id, class_id, line, number, kind, shop, size_inch, thick_mm, material, wps, welder_id, welded_on, visual, visual_on, repairs, repaired_on, repair_welder_id, note, class_code, method, pct, extra, tested, failed, last_on, last_report, last_defect, state', SIZE = 100;
const pct = (n: number | null, d = 0) => (n === null ? '—' : tx('{n}%', { n: fmtNum(n, d) }));

/** The weld log: which joints are finished, and which tests a welder's joints still owe before the line can be pressed. */
export default async function Welds(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const today = todayIst(), [projects, rights, { data: lotRows }] = await Promise.all([loadProjects(supabase), loadRights(supabase, 'qaqc'), fetchAll<Lot>(() => supabase.from('v_qc_weld_lots').select('project_id, class_id, welder_id, class_code, method, pct, extra, welded, tested, failed, required, owed, last_on').order('class_id'), 'welder_id')]);
  const most = [...lotRows.reduce((m, l) => m.set(l.project_id, (m.get(l.project_id) ?? 0) + l.welded), new Map<string, number>())].sort((a, b) => b[1] - a[1])[0]?.[0], cur = projects.of(sp.p) ?? projects.of(most) ?? projects.live[0] ?? projects.list[0], can = rights.has('qaqc.welds.change');
  if (!cur) return <PageTitle title={tx('Weld log')} />;
  const [{ data: totals }, { data: classRows }, { data: welderRows }, systems, vendors] = await Promise.all([supabase.rpc('qc_weld_totals', { p_project: cur.id }), supabase.from('qc_weld_classes').select('id, project_id, code, name, method, pct, extra').eq('project_id', cur.id).order('code').limit(200),
    supabase.from('qc_welders').select('id, stamp, name, vendor_id, methods, cert_no, cert_until, active').order('stamp').limit(1000), loadSystems(supabase, cur.id), loadVendors(supabase)]);
  const count = (totals ?? {}) as Partial<Record<WState, number>>, n = (s: WState) => count[s] ?? 0, all = WSTATES.reduce((a, s) => a + n(s), 0), classes = (classRows ?? []) as WeldClass[], welders = (welderRows ?? []) as Welder[], who = new Map(welders.map((w) => [w.id, w]));
  const lots = lotRows.filter((l) => l.project_id === cur.id), owe = lots.filter((l) => l.owed > 0).sort((a, b) => b.owed - a.owed || b.welded - a.welded), owed = owe.reduce((a, l) => a + l.owed, 0), tested = lots.reduce((a, l) => a + l.tested, 0), failed = lots.reduce((a, l) => a + l.failed, 0), extra = owe.reduce((a, l) => a + Math.min(l.owed, penalty(l)), 0), groups = byClass(lots);
  const url = (o: Partial<SP>) => { const x = new URLSearchParams(Object.entries({ p: cur.id, t: sp.t, s: sp.s, q: sp.q, sys: sp.sys, who: sp.who, all: sp.all, ...o }).filter(([, v]) => v) as [string, string][]); return `/app/qaqc/welds?${x}`; };
  const mineHere = new Set(lots.map((l) => l.welder_id)), crew = welders.filter((w) => sp.all || mineHere.has(w.id)), expired = crew.filter((w) => w.active && w.cert_until && w.cert_until < addDays(today, 30));
  const tab = ['joints', 'welders'].includes(sp.t ?? '') ? sp.t! : 'tests', stamp = (id: string | null) => (id ? who.get(id)?.stamp ?? '—' : '—');
  const from = (q: any) => q.from('v_qc_welds').select(COLS, { count: 'exact' }).eq('project_id', cur.id);
  // Joints: a page at a time, filtered by the database.
  const page = Math.max(1, Number(sp.page) || 1), word = sp.q?.replace(/[%_,()*\\]/g, ' ').trim();
  let q = from(supabase); if (sp.s) q = q.eq('state', sp.s); if (sp.sys) q = q.eq('system_id', sp.sys); if (sp.who) q = q.eq('welder_id', sp.who); q = findWords(q, word, ['line', 'number']);
  const lot = sp.lot ? lots.find((l) => `${l.class_id}.${l.welder_id}` === sp.lot) : undefined, wantReport = sp.report === '1';
  const [joints, one, untested, must, tests] = await Promise.all([
    tab === 'joints' ? q.order('line').order('number').range((page - 1) * SIZE, page * SIZE - 1) : null, sp.id ? supabase.from('v_qc_welds').select(COLS).eq('id', sp.id).maybeSingle() : null,
    lot || wantReport ? (() => { let u = from(supabase).eq('tested', false).eq('visual', 'pass').in('state', ['ok', 'test']); if (lot) u = u.eq('class_id', lot.class_id).eq('welder_id', lot.welder_id); return u.order('welded_on', { ascending: false }).limit(lot ? 60 : 400); })() : null,
    lot || wantReport ? (() => { let u = from(supabase).eq('state', 'test').eq('tested', true); if (lot) u = u.eq('class_id', lot.class_id).eq('welder_id', lot.welder_id); return u.order('line').limit(60); })() : null,
    sp.id ? supabase.from('qc_weld_tests').select('id, round, method, tested_on, result, defect, report_no').eq('weld_id', sp.id).order('tested_on', { ascending: false }).order('created_at', { ascending: false }).limit(50) : null]);
  const list = (joints?.data ?? []) as Weld[], sel = one?.data as Weld | undefined, free = (untested?.data ?? []) as Weld[], again = (must?.data ?? []) as Weld[];
  // For a report over the whole project: from every lot only as many joints as it owes, newest first.
  const takes = new Map(owe.map((l) => [`${l.class_id}.${l.welder_id}`, l.owed])), offer = lot ? [...again, ...free] : [...again, ...free.filter((w) => { const k = `${w.class_id}.${w.welder_id}`, left = w.pct === 100 ? 1 : takes.get(k) ?? 0; if (left > 0 && w.pct !== 100) takes.set(k, left - 1); return left > 0; })];
  const cls = sp.cls && sp.cls !== 'new' ? classes.find((c) => c.id === sp.cls) : undefined, wel = sp.welder && sp.welder !== 'new' ? who.get(sp.welder) : undefined;
  const classPick = (value?: string | null) => <select name="class_id" defaultValue={value ?? ''} className="input"><option value="">—</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.code} · {METHOD_NAME[c.method]} {pct(Number(c.pct))}</option>)}</select>;
  const welderPick = (value?: string | null) => <select name="welder_id" defaultValue={value ?? ''} className="input"><option value="">—</option>{welders.filter((w) => w.active || w.id === value).map((w) => <option key={w.id} value={w.id}>{w.stamp} · {w.name}</option>)}</select>;
  return (
    <div>
      <PageTitle title={tx('Weld log')} sub={tx('Which joints are finished, and which tests are still owed')}>
        <ProjectPick list={projects.list} cur={cur.id} keep={{ t: sp.t }} one />
        {can && <Link href={url({ paste: '1', id: undefined })} scroll={false} className="btn-ghost">{tx('Add joints')}</Link>}
        {can && all > 0 && <Link href={url({ report: '1', id: undefined })} scroll={false} className="btn-gold">{tx('Enter a test report')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        {!all ? <div className="card"><Empty title={tx('No joint in this project yet')} text={tx('Copy the list from Excel: line, joint number, size, class, welder, day. First set up how much of each class has to be tested.')} action={can && <Link href={classes.length ? url({ paste: '1' }) : url({ cls: 'new' })} scroll={false} className="btn-gold">{classes.length ? tx('Add joints') : tx('Set up a class')}</Link>} /></div> : <>
          <StatGrid>
            <Stat label={tx('Joints accepted')} value={n('ok')} icon={ShieldCheck} tone="ok" sub={tx('of {n} joints', { n: fmtNum(all, 0) })} bar={{ v: n('ok'), max: all }} href={url({ t: 'joints', s: 'ok' })} />
            <Stat label={tx('Tests owed')} value={owed} icon={Radiation} tone={owed ? 'danger' : 'ok'} sub={extra ? tx('{n} of them because a joint failed', { n: extra }) : tx('the agreed share of every welder')} href={url({ t: undefined })} />
            <Stat label={tx('To be repaired')} value={n('repair')} icon={CircleAlert} tone={n('repair') ? 'warn' : undefined} sub={tx('{n} more have to be looked at', { n: n('visual') })} href={url({ t: 'joints', s: 'repair' })} />
            <Stat label={tx('Failed at the first test')} value={pct(tested ? (failed / tested) * 100 : null, 1)} icon={Flame} tone={tested && failed / tested > 0.05 ? 'danger' : undefined} sub={tx('{a} of {b} joints', { a: failed, b: tested })} href={url({ t: 'welders' })} />
          </StatGrid>
          <section className="card overflow-hidden">
            <StatusTabs tabs={[{ k: 'tests', l: tx('Tests owed'), n: owed, tone: owed ? 'danger' : undefined }, { k: 'joints', l: tx('Joints'), n: all }, { k: 'welders', l: tx('Welders'), n: crew.length, tone: expired.length ? 'warn' : undefined }]} cur={tab} href={(k) => url({ t: k === 'tests' ? undefined : k, s: undefined, q: undefined, sys: undefined, who: undefined, id: undefined })} />
            {tab === 'tests' && (owe.length ? <div className="overflow-x-auto"><table className="tbl">
              <thead><tr><th>{tx('Welder')}</th><th>{tx('Class')}</th><th className="hidden text-end sm:table-cell">{tx('Welded')}</th><th className="hidden text-end md:table-cell">{tx('Must be tested')}</th><th className="hidden text-end md:table-cell">{tx('Tested')}</th><th className="hidden text-end sm:table-cell">{tx('Did not pass')}</th><th className="text-end">{tx('Owed')}</th></tr></thead>
              <tbody>{owe.map((l) => { const w = who.get(l.welder_id), pen = penalty(l); return (
                <tr key={l.class_id + l.welder_id} className="group"><td><Link href={url({ lot: `${l.class_id}.${l.welder_id}` })} scroll={false} className="block"><span className="block font-medium group-hover:text-gold">{w?.name ?? '—'}</span><span className="code text-[12px] text-muted">{w?.stamp}</span></Link></td>
                  <td>{l.class_code}<span className="block text-[12px] text-muted">{METHOD_NAME[l.method]} {pct(Number(l.pct))}</span></td><td className="hidden text-end tabular-nums sm:table-cell">{l.welded}</td><td className="hidden text-end tabular-nums md:table-cell">{l.required}{pen > 0 && <span className="block text-[12px] text-warn">{tx('{n} extra', { n: pen })}</span>}</td>
                  <td className="hidden text-end tabular-nums md:table-cell">{l.tested}</td><td className={`hidden text-end tabular-nums sm:table-cell ${l.failed ? 'text-danger' : ''}`}>{l.failed}</td><td className="text-end"><Pill tone="danger">{l.owed}</Pill></td></tr>); })}</tbody></table></div>
              : <Empty compact title={tx('No test is owed')} text={tx('Of every welder and every class the agreed share is tested.')} />)}

            {tab === 'joints' && <>
              <div className="flex flex-wrap items-center gap-3 px-4 py-3"><Chips items={[['', tx('All')], ...WSTATES.map((s) => [s, `${WSTATE_NAME[s]} ${fmtNum(n(s), 0)}`] as [string, string])]} cur={sp.s ?? ''} href={(k) => url({ s: k || undefined, page: undefined })} />
                <form className="ms-auto flex gap-2" data-nodraft><input type="hidden" name="p" value={cur.id} /><input type="hidden" name="t" value="joints" />{sp.s && <input type="hidden" name="s" value={sp.s} />}{sp.sys && <input type="hidden" name="sys" value={sp.sys} />}<input name="q" defaultValue={sp.q ?? ''} placeholder={tx('Line or joint')} aria-label={tx('Line or joint')} className="input !w-44" /><button className="btn-ghost">{tx('Search')}</button></form></div>
              {(sp.sys || sp.who) && <p className="flex items-center gap-2 border-t border-border/60 px-4 py-2 text-[13px] text-muted">{[sp.sys && systems.find((s) => s.id === sp.sys)?.name, sp.who && who.get(sp.who)?.name].filter(Boolean).join(' · ')}<Link href={url({ sys: undefined, who: undefined, page: undefined })} scroll={false} className="text-gold hover:underline">{tx('Show all')}</Link></p>}
              {list.length ? <><form action={lookedAt}><input type="hidden" name="back" value={url({ page: sp.page })} /><div className="overflow-x-auto"><table className="tbl">
                <thead><tr>{can && sp.s === 'visual' && <th className="w-8" />}<th>{tx('Joint')}</th><th className="text-end hidden sm:table-cell">{tx('Size')}</th><th className="hidden md:table-cell">{tx('Class')}</th><th className="hidden md:table-cell">{tx('Welder')}</th><th className="hidden sm:table-cell">{tx('Welded on')}</th><th>{tx('Status')}</th><th className="hidden lg:table-cell">{tx('Last report')}</th></tr></thead>
                <tbody>{list.map((w) => <tr key={w.id}>{can && sp.s === 'visual' && <td><input type="checkbox" name="id" value={w.id} defaultChecked aria-label={`${w.line} ${w.number}`} className="h-4 w-4" /></td>}
                  <td><Link href={url({ page: sp.page, id: w.id })} scroll={false} className="hover:text-gold"><span className="block font-medium">{w.number}</span><span className="code text-[12px] text-muted">{w.line}</span></Link></td><td className="text-end hidden tabular-nums sm:table-cell">{w.size_inch ? `${fmtNum(Number(w.size_inch), 1)}″` : '—'}</td><td className="hidden md:table-cell">{w.class_code ?? '—'}</td><td className="hidden md:table-cell"><span className="code">{stamp(w.welder_id)}</span></td><td className="hidden sm:table-cell">{fmtDay(w.welded_on)}</td>
                  <td><Pill tone={WSTATE_TONE[w.state]}>{WSTATE_NAME[w.state]}</Pill>{w.repairs > 0 && <span className="mt-0.5 block text-[12px] text-muted">{tx('repaired {n} times', { n: w.repairs })}</span>}</td><td className="hidden text-[12px] text-muted lg:table-cell">{w.last_report ?? '—'}</td></tr>)}</tbody></table></div>
                {can && sp.s === 'visual' && <div className="flex justify-end border-t border-border/60 px-4 py-3"><button className="btn-gold">{tx('The ticked ones look good')}</button></div>}</form>
                {(joints?.count ?? 0) > SIZE && <p className="flex items-center justify-between border-t border-border/60 px-4 py-3 text-[13px] text-muted"><span>{tx('{a} to {b} of {n}', { a: (page - 1) * SIZE + 1, b: Math.min(page * SIZE, joints!.count!), n: joints!.count })}</span><span className="flex gap-4">{page > 1 && <Link href={url({ page: String(page - 1) })} className="text-gold">{tx('Previous')}</Link>}{page * SIZE < joints!.count! && <Link href={url({ page: String(page + 1) })} className="text-gold">{tx('Next')}</Link>}</span></p>}</> : <Empty compact title={tx('Nothing here')} />}</>}

            {tab === 'welders' && <>
              {expired.length > 0 && <p className="border-b border-border/60 px-4 py-2.5 text-[13px] text-warn">{tx('The certificate of {n} welders ends within 30 days or has ended.', { n: expired.length })}</p>}
              {crew.length ? <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Welder')}</th><th className="hidden md:table-cell">{tx('Firm')}</th><th>{tx('Certificate until')}</th><th className="hidden text-end sm:table-cell">{tx('Joints')}</th><th className="hidden text-end sm:table-cell">{tx('Tested')}</th><th className="text-end">{tx('Did not pass')}</th></tr></thead>
                <tbody>{crew.map((w) => { const xs = lots.filter((l) => l.welder_id === w.id), sum = (k: 'welded' | 'tested' | 'failed') => xs.reduce((a, l) => a + l[k], 0), rate = failRate({ tested: sum('tested'), failed: sum('failed') }); return (
                  <tr key={w.id} className={w.active ? '' : 'opacity-60'}><td><Link href={url({ welder: w.id })} scroll={false} className="hover:text-gold"><span className="block font-medium">{w.name}</span><span className="block text-[12px] text-muted"><span className="code">{w.stamp}</span>{w.methods && <> · {w.methods}</>}</span></Link></td><td className="hidden md:table-cell">{vendors.name(w.vendor_id) ?? tx('Our own')}</td>
                    <td>{w.cert_until ? <span className="flex flex-wrap items-center gap-2">{fmtDay(w.cert_until)}{w.active && w.cert_until < addDays(today, 60) && <Left days={dayDiff(today, w.cert_until)} />}</span> : <span className="text-warn">{tx('not entered')}</span>}</td><td className="hidden text-end tabular-nums sm:table-cell"><Link href={url({ t: 'joints', who: w.id })} className="hover:text-gold">{sum('welded')}</Link></td><td className="hidden text-end tabular-nums sm:table-cell">{sum('tested')}</td>
                    <td className={`text-end tabular-nums ${(rate ?? 0) > 5 ? 'font-semibold text-danger' : ''}`}>{pct(rate, 1)}</td></tr>); })}</tbody></table></div> : <Empty compact title={tx('No welder in this project yet')} />}
              <p className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 px-4 py-3 text-[13px]"><Link href={url({ all: sp.all ? undefined : '1' })} scroll={false} className="text-gold hover:underline">{sp.all ? tx('Only this project') : tx('Show the welders of all projects')}</Link>{can && <Link href={url({ welder: 'new' })} scroll={false} className="btn-ghost">{tx('Add a welder')}</Link>}</p></>}
          </section>

          {tab === 'tests' && <Section title={tx('Classes')} sub={tx('How much of each kind of joint has to be tested')} pad={false} action={can && <Link href={url({ cls: 'new' })} scroll={false} className="text-[12px] text-gold hover:underline">{tx('Add a class')}</Link>}>
            <ul className="divide-y divide-border/60">{classes.map((c) => { const g = groups.find((x) => x.class_id === c.id); return (
              <li key={c.id} className="grid grid-cols-1 items-center gap-x-6 gap-y-2 px-4 py-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_120px]"><div className="min-w-0">{can ? <Link href={url({ cls: c.id })} scroll={false} className="text-[14px] font-medium hover:text-gold">{c.code}</Link> : <span className="text-[14px] font-medium">{c.code}</span>}<span className="block text-[12px] text-muted">{[c.name, `${METHOD_NAME[c.method]} ${pct(Number(c.pct))}`].filter(Boolean).join(' · ')}</span></div>
                {g ? <div><Bar value={g.tested} max={Math.max(1, g.required)} tone={g.owed ? 'danger' : 'ok'} h={8} ticks={false} /><span className="mt-1 block text-[12px] tabular-nums text-muted">{tx('{a} tested, {b} must be, {c} joints', { a: g.tested, b: g.required, c: g.welded })}</span></div> : <span className="text-[12px] text-muted">{tx('no joint yet')}</span>}
                <span className="text-[13px] md:text-end">{g ? g.owed ? <span className="text-danger">{tx('{n} owed', { n: g.owed })}</span> : <span className="text-ok">{tx('No test is owed')}</span> : null}</span></li>); })}</ul></Section>}
        </>}
      </div>

      {(lot || wantReport) && !sel && (
        <SidePanel wide title={lot ? `${who.get(lot.welder_id)?.name ?? '—'} · ${lot.class_code}` : tx('Enter a test report')} sub={lot ? tx('{a} welded, {b} must be tested, {c} are tested, {d} failed', { a: lot.welded, b: lot.required, c: lot.tested, d: lot.failed }) : tx('The joints that have to be tested next are offered. Leave the others empty.')} close={url({ lot: undefined, report: undefined })}>
          {offer.length ? (can ? <form action={saveReport} className="grid grid-cols-1 gap-4"><input type="hidden" name="back" value={url({ lot: undefined, report: undefined })} />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3"><Field label={tx('Report number')}><input name="report_no" maxLength={60} className="input" /></Field><Field label={tx('Day')}><DateField name="tested_on" defaultValue={today} /></Field><Field label={tx('Test')}><MethodPick value={lot?.method ?? offer[0]?.method ?? 'RT'} /></Field></div>
            <ul className="divide-y divide-border/60">{offer.slice(0, 80).map((w) => (
              <li key={w.id} className="grid grid-cols-1 items-center gap-x-3 gap-y-2 py-2.5 sm:grid-cols-[minmax(0,1fr)_160px_minmax(0,1fr)]"><span className="min-w-0 text-[14px]"><span className="font-medium">{w.number}</span> <span className="code text-[12px] text-muted">{w.line}</span><span className="block text-[12px] text-muted">{stamp(w.welder_id)} · {w.class_code}{w.state === 'test' && w.repairs > 0 && <span className="text-warn"> · {tx('repaired, test again')}</span>}</span></span>
                <select name={`r_${w.id}`} defaultValue="" aria-label={tx('Result of {n}', { n: w.number })} className="input"><option value="">{tx('not tested')}</option><option value="pass">{tx('Passed')}</option><option value="fail">{tx('Failed')}</option></select>
                <input name={`d_${w.id}`} maxLength={200} placeholder={tx('Defect, if it failed')} aria-label={tx('Defect of {n}', { n: w.number })} className="input" /></li>))}</ul>
            <button className="btn-gold">{tx('Save the report')}</button></form>
            : <ul className="divide-y divide-border/60">{offer.slice(0, 80).map((w) => <li key={w.id} className="py-2 text-[14px]">{w.number} <span className="code text-[12px] text-muted">{w.line}</span></li>)}</ul>) : <Empty compact title={tx('No joint can be tested now')} text={tx('Every joint of this welder is tested, or waits to be looked at first.')} />}
          {lot && <p className="mt-4 text-[12px] text-muted">{tx('The rule of this class: {p} of every welder\'s joints, and {n} more for every joint that fails.', { p: pct(Number(lot.pct)), n: lot.extra })}</p>}
        </SidePanel>)}

      {sel && !sp.edit && (
        <SidePanel title={`${sel.line} · ${sel.number}`} sub={[WKIND_NAME[sel.kind], sel.size_inch && `${fmtNum(Number(sel.size_inch), 1)}″`, sel.class_code].filter(Boolean).join(' · ')} close={url({ page: sp.page })} actions={can ? <Link href={url({ page: sp.page, id: sel.id, edit: '1' })} scroll={false} className="btn-ghost">{tx('Edit')}</Link> : undefined}>
          <div className="space-y-5">
            <Pill tone={WSTATE_TONE[sel.state]}>{WSTATE_NAME[sel.state]}</Pill>
            <Props rows={[[tx('System'), systems.find((s) => s.id === sel.system_id)?.name ?? false], [tx('Welder'), sel.welder_id ? `${stamp(sel.welder_id)} · ${who.get(sel.welder_id)?.name}` : false], [tx('Welded on'), sel.welded_on ? `${fmtDay(sel.welded_on)} · ${sel.shop ? tx('in the workshop') : tx('on site')}` : false], [tx('Looked at on'), sel.visual_on ? fmtDay(sel.visual_on) : false], [tx('Wall thickness'), sel.thick_mm ? `${fmtNum(Number(sel.thick_mm), 1)} mm` : false], [tx('Material'), sel.material ?? false], ['WPS', sel.wps ?? false], [tx('Repairs'), sel.repairs ? tx('{n}, the last on {d}', { n: sel.repairs, d: fmtDay(sel.repaired_on) }) + (sel.repair_welder_id ? ` · ${stamp(sel.repair_welder_id)}` : '') : false], [tx('Note'), sel.note ?? false]]} />
            {can && sel.state === 'visual' && <form action={lookedAt} className="grid grid-cols-1 gap-3 rounded-xl border border-border p-3"><input type="hidden" name="id" value={sel.id} /><input type="hidden" name="back" value={url({ id: sel.id })} /><p className="text-[14px] font-medium">{tx('What does the eye say')}</p><Field label={tx('Day')}><DateField name="on" defaultValue={today} /></Field><Field label={tx('Remark')}><input name="note" maxLength={500} className="input" /></Field><div className="flex gap-2"><button name="visual" value="pass" className="btn-gold">{tx('Looks good')}</button><button name="visual" value="fail" className="btn-ghost">{tx('Has to be repaired')}</button></div></form>}
            {can && sel.state === 'repair' && <form action={repaired} className="grid grid-cols-1 gap-3 rounded-xl border border-border p-3"><input type="hidden" name="id" value={sel.id} /><input type="hidden" name="back" value={url({ id: sel.id })} /><p className="text-[14px] font-medium">{tx('It was repaired')}</p><Field label={tx('Day')}><DateField name="on" defaultValue={today} /></Field><Field label={tx('Who repaired it')}>{welderPick(sel.welder_id)}</Field><button className="btn-gold">{tx('Save')}</button></form>}
            {can && sel.visual === 'pass' && sel.state !== 'repair' && <details open={sel.state === 'test'} className="rounded-xl border border-border p-3"><summary className="cursor-pointer text-[14px] font-medium">{tx('Enter a test')}</summary><form action={saveReport} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2"><input type="hidden" name="back" value={url({ id: sel.id })} /><Field label={tx('Test')}><MethodPick value={sel.method ?? 'RT'} /></Field><Field label={tx('Day')}><DateField name="tested_on" defaultValue={today} /></Field><Field label={tx('Report number')}><input name="report_no" maxLength={60} className="input" /></Field><Field label={tx('Result')} required><select name={`r_${sel.id}`} required defaultValue="" className="input"><option value="">—</option><option value="pass">{tx('Passed')}</option><option value="fail">{tx('Failed')}</option></select></Field><Field label={tx('Defect, if it failed')} wide><input name={`d_${sel.id}`} maxLength={200} className="input" /></Field><button className={sel.state === 'test' ? 'btn-gold sm:col-span-2' : 'btn-ghost sm:col-span-2'}>{tx('Save')}</button></form></details>}
            <div><p className="mb-2 text-[12px] font-semibold text-muted">{tx('Tests')}</p>{tests?.data?.length ? <ul className="divide-y divide-border/60">{tests.data.map((x) => <li key={x.id} className="flex items-center gap-3 py-2 text-[13px]"><span className="min-w-0 flex-1">{METHOD_NAME[x.method as Method]} · {fmtDay(x.tested_on)}{x.report_no && <> · <span className="code">{x.report_no}</span></>}{x.defect && <span className="block text-[12px] text-muted">{x.defect}</span>}</span><Pill tone={x.result === 'pass' ? 'ok' : 'danger'}>{x.result === 'pass' ? tx('Passed') : tx('Failed')}</Pill>{can && <form action={removeTest}><input type="hidden" name="id" value={x.id} /><input type="hidden" name="back" value={url({ id: sel.id })} /><ConfirmButton className="text-[12px] text-muted hover:text-danger" title={tx('Delete this test?')} message={tx('Only for a test that was entered by mistake.')}>{tx('Delete')}</ConfirmButton></form>}</li>)}</ul> : <p className="text-[13px] text-muted">{tx('Not tested. The agreed share decides whether it has to be.')}</p>}</div>
            <div><p className="mb-2 text-[12px] font-semibold text-muted">{tx('Files')}</p><Files supabase={supabase} type="qc_weld" id={sel.id} back={url({ id: sel.id })} can={can} /></div>
          </div>
        </SidePanel>)}

      {can && ((sel && sp.edit) || sp.paste) && (
        <SidePanel wide title={sel ? tx('Edit the joint') : tx('Add joints')} sub={cur.name} close={url({ page: sp.page, id: sel?.id, paste: undefined })}>
          {!sel && <form action={pasteWelds} className="mb-6 grid grid-cols-1 gap-3"><input type="hidden" name="project_id" value={cur.id} /><Field label={tx('Copy the rows from Excel and paste them here')} hint={tx('Titles that are understood: line, joint, size, thickness, class, system, welder, welded on, material, WPS. Without a title row: line, joint, size, class, welder, day.')}><textarea name="text" rows={10} required className="input font-mono text-[12px]" /></Field><button className="btn-gold">{tx('Add them')}</button></form>}
          <details open={!!sel}><summary className={sel ? 'hidden' : 'cursor-pointer text-[13px] text-muted hover:text-ink'}>{tx('Or write a single joint')}</summary>
            <form action={saveWeld} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">{sel ? <input type="hidden" name="id" value={sel.id} /> : <input type="hidden" name="project_id" value={cur.id} />}<input type="hidden" name="back" value={url({ page: sp.page, id: sel?.id, t: 'joints' })} />
              <Field label={tx('Line or part')} required><input name="line" required maxLength={60} defaultValue={sel?.line} className="input" /></Field><Field label={tx('Joint')} required><input name="number" required maxLength={20} defaultValue={sel?.number} className="input" /></Field>
              <Field label={tx('Class')}>{classPick(sel?.class_id)}</Field><Field label={tx('Size (inch)')}><input name="size_inch" inputMode="decimal" defaultValue={amountInput(sel?.size_inch, 6)} className="input" /></Field>
              <Field label={tx('Welder')}>{welderPick(sel?.welder_id)}</Field><Field label={tx('Welded on')}><DateField name="welded_on" defaultValue={sel?.welded_on ?? ''} /></Field><Field label="WPS"><input name="wps" maxLength={40} defaultValue={sel?.wps ?? ''} className="input" /></Field>
            <MoreFields what={[tx('System'), tx('Wall thickness (mm)'), tx('Kind'), tx('Material')].join(', ')}>
              <Field label={tx('System')}><SystemSelect list={systems} value={sel?.system_id} /></Field>
              <Field label={tx('Wall thickness (mm)')}><input name="thick_mm" inputMode="decimal" defaultValue={amountInput(sel?.thick_mm, 6)} className="input" /></Field>
              <Field label={tx('Kind')}><Select name="kind" defaultValue={sel?.kind ?? 'butt'} className="input">{(Object.keys(WKIND_NAME) as Weld['kind'][]).map((k) => <option key={k} value={k}>{WKIND_NAME[k]}</option>)}</Select></Field>
              <Field label={tx('Material')}><input name="material" maxLength={60} defaultValue={sel?.material ?? ''} className="input" /></Field>
            </MoreFields>
              <button className={`${sel ? 'btn-gold' : 'btn-ghost'} sm:col-span-2`}>{tx('Save')}</button></form></details>
        </SidePanel>)}

      {sp.welder && (wel || (sp.welder === 'new' && can)) && (
        <SidePanel title={wel ? wel.name : tx('Add a welder')} sub={wel?.stamp} close={url({ welder: undefined })}>
          {can ? <form action={saveWelder} className="grid grid-cols-1 gap-3 sm:grid-cols-2">{wel && <input type="hidden" name="id" value={wel.id} />}<input type="hidden" name="back" value={url({ t: 'welders', welder: undefined })} />
            <Field label={tx('Stamp')} required><input name="stamp" required maxLength={20} defaultValue={wel?.stamp} className="input" /></Field><Field label={tx('Name')} required><input name="name" required maxLength={120} defaultValue={wel?.name} className="input" /></Field><Field label={tx('Firm')} hint={tx('Empty: our own welder')} wide><PeopleSelect name="vendor_id" list={vendors.list} value={wel?.vendor_id} /></Field>
            <Field label={tx('Methods')}><input name="methods" maxLength={80} defaultValue={wel?.methods ?? ''} placeholder="SMAW, GTAW" className="input" /></Field><Field label={tx('Certificate number')}><input name="cert_no" maxLength={60} defaultValue={wel?.cert_no ?? ''} className="input" /></Field><Field label={tx('Certificate until')}><DateField name="cert_until" defaultValue={wel?.cert_until ?? ''} /></Field>
            {wel && <label className="flex min-h-[44px] items-center gap-2 text-[14px]"><input type="checkbox" name="gone" defaultChecked={!wel.active} className="h-4 w-4" />{tx('No longer works with us')}</label>}<button className="btn-gold sm:col-span-2">{tx('Save')}</button></form> : <Props rows={[[tx('Firm'), vendors.name(wel!.vendor_id) ?? tx('Our own')], [tx('Methods'), wel!.methods ?? false], [tx('Certificate number'), wel!.cert_no ?? false], [tx('Certificate until'), fmtDay(wel!.cert_until)]]} />}
          {wel && <div className="mt-5"><p className="mb-2 text-[12px] font-semibold text-muted">{tx('Certificate files')}</p><Files supabase={supabase} type="qc_welder" id={wel.id} back={url({ t: 'welders', welder: wel.id })} can={can} /></div>}
        </SidePanel>)}

      {sp.cls && can && (cls || sp.cls === 'new') && (
        <SidePanel title={cls ? cls.code : tx('Add a class')} sub={cur.name} close={url({ cls: undefined })}>
          <form action={saveClass} className="grid grid-cols-1 gap-3 sm:grid-cols-2">{cls ? <input type="hidden" name="id" value={cls.id} /> : <input type="hidden" name="project_id" value={cur.id} />}<input type="hidden" name="back" value={url({ cls: undefined })} />
            <Field label={tx('Code')} required><input name="code" required maxLength={20} defaultValue={cls?.code} placeholder="B" className="input" /></Field><Field label={tx('Test')}><MethodPick value={cls?.method ?? 'RT'} /></Field><Field label={tx('What it is for')} wide><input name="name" maxLength={160} defaultValue={cls?.name ?? ''} placeholder={tx('Steam lines above 40 bar')} className="input" /></Field>
            <Field label={tx('Share to be tested (%)')} required><input name="pct" required inputMode="decimal" defaultValue={amountInput(cls ? Number(cls.pct) : '', 6)} className="input" /></Field><Field label={tx('Extra joints for each failure')} hint={tx('Two in most piping codes')}><input name="extra" inputMode="numeric" defaultValue={numberInput(cls?.extra ?? 2)} className="input" /></Field><button className="btn-gold sm:col-span-2">{tx('Save')}</button></form>
        </SidePanel>)}
    </div>
  );
}

const MethodPick = ({ value }: { value: Method }) => <select name="method" defaultValue={value} className="input">{(Object.keys(METHOD_NAME) as Method[]).map((m) => <option key={m} value={m}>{METHOD_NAME[m]} ({m})</option>)}</select>;
