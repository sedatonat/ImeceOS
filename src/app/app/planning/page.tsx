import { tx, L } from '@/lib/tx';
import Link from 'next/link';
import { Activity, AlertTriangle, CalendarClock, Gauge, Route, TrendingUp } from 'lucide-react';
import DateField from '@/components/DateField';
import Tabs from '@/components/Tabs';
import { PageHead } from '@/components/Shell';
import { Empty, FilterChips, Pill, Section, Select, Stat, StatGrid, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { rateFn } from '@/lib/cost';
import { fmtDate, fmtNum, pctText, amountInput } from '@/lib/format';
import { actualProject, addDays, cpm, diffDays, earnedValue, isLate, plannedProject, predText, sCurve, varianceDays, type CpmResult } from '@/lib/schedule';
import { computeDates, createSchedule, deleteActivity, deleteSchedule, importSchedule, saveActivity, saveProgress, setBaseline } from './actions';
import { Gantt, SCurve } from './charts';
import { todayIst } from '@/lib/day';
import { numberInput } from '@/lib/number';
import DeleteButton from '@/components/DeleteButton';

type SP = { p?: string; s?: string; sekme?: string; f?: string; q?: string };
const F = L<[string, string][]>([['', 'All'], ['todo', 'Not started'], ['wip', 'Underway (schedule)'], ['done', 'Done'], ['late', 'Overdue'], ['crit', 'Critical path']]);

/** Simple work schedule: WBS / activity, dependencies, critical path, Gantt, baseline, weekly progress, S-curve, earned value, import. */
export default async function Planlama(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const { data: orgId } = await supabase.rpc('current_org');
  const perm = async (k: string) => !!(await supabase.rpc('has_perm', { p_org: orgId, p_key: k })).data;
  const [{ data: projects }, canCreate, canEdit, canProg, canDel] = await Promise.all([
    supabase.from('projects').select('id, job_no, name, is_active').order('job_no'),
    perm('saha.pl_schedules.create'), perm('saha.pl_schedules.change'), perm('saha.pl_progress.create'), perm('saha.pl_schedules.delete'),
  ]);
  const pid = sp.p ?? projects?.find((x) => x.is_active)?.id ?? projects?.[0]?.id ?? '';
  const { data: schedules } = pid ? await supabase.from('pl_schedules').select('*').eq('project_id', pid).order('created_at') : { data: [] as any[] };
  const sch = (schedules ?? []).find((x) => x.id === sp.s) ?? (schedules ?? [])[0];
  const tab = ['program', 'ilerleme', 'aktar'].includes(sp.sekme ?? '') ? sp.sekme! : sch ? 'program' : 'aktar';
  const today = todayIst();

  const [{ data: acts0 }, { data: links0 }] = sch
    ? await Promise.all([
      supabase.from('pl_activities').select('*').eq('schedule_id', sch.id).order('sort').order('code').limit(3000),
      supabase.from('pl_links').select('*').eq('schedule_id', sch.id).limit(10000),
    ])
    : [{ data: [] as any[] }, { data: [] as any[] }];
  const acts = acts0 ?? [], links = links0 ?? [];
  const codeOf = new Map(acts.map((a) => [a.id, a.code]));
  const predsOf = (id: string) => links.filter((l) => l.succ_id === id).map((l) => predText({ code: codeOf.get(l.pred_id) ?? '?', type: l.link_type, lag: l.lag_days })).join(', ');
  let net: CpmResult | null = null, netErr = '';
  try { net = acts.length ? cpm(acts.map((a) => ({ id: a.id, code: a.code, start: a.start_date, finish: a.finish_date, duration: a.duration })), links.map((l) => ({ pred: l.pred_id, succ: l.succ_id, type: l.link_type, lag: l.lag_days }))) : null; }
  catch (e: any) { netErr = e.message; }
  const crit = (id: string) => !!net?.rows.get(id)?.critical;
  const P = acts.map((a) => ({ id: a.id, weight: a.weight, start: a.start_date, finish: a.finish_date, bl_start: a.bl_start, bl_finish: a.bl_finish, progress: a.progress }));
  const actual = actualProject(P), planned = plannedProject(P, today);
  const late = acts.filter((a) => isLate({ start: a.start_date, finish: a.finish_date, progress: a.progress }, today));
  const lateCrit = late.filter((a) => crit(a.id));
  const hasBl = acts.some((a) => a.bl_finish);

  // Filter: status tab + search
  const st = (a: any) => (Number(a.progress) >= 100 ? 'done' : Number(a.progress) > 0 ? 'wip' : 'todo');
  const needle = sp.q?.toLocaleLowerCase('tr-TR').trim();
  const match = (a: any) => !needle || `${a.code} ${a.name} ${a.responsible ?? ''} ${a.wps_code ?? ''}`.toLocaleLowerCase('tr-TR').includes(needle);
  const inTab = (a: any, k: string) => !k || (k === 'late' ? late.includes(a) : k === 'crit' ? crit(a.id) : st(a) === k);
  const rows = acts.filter((a) => match(a) && inTab(a, sp.f ?? ''));
  const href = (patch: Partial<SP>) => { const u = new URLSearchParams(); Object.entries({ p: pid, s: sch?.id, sekme: tab, f: sp.f, q: sp.q, ...patch }).forEach(([k, v]) => v && u.set(k, v)); return `/app/planning?${u}`; };
  const chips = [
    sp.f ? { label: <>{tx('Status')}: {F.find(([k]) => k === sp.f)?.[1]}</>, href: href({ f: undefined }) } : null,
    sp.q ? { label: <>“{sp.q}”</>, href: href({ q: undefined }) } : null,
  ].filter(Boolean) as { label: any; href: string }[];
  const H = ({ n, v }: { n: string; v?: string | null }) => <input type="hidden" name={n} value={v ?? ''} />;
  const proj = (projects ?? []).find((x) => x.id === pid);

  return (
    <div>
      <PageHead title={tx('Work schedule')} kicker={tx('Planning · WBS, dependencies, critical path, progress')}
        sub={tx('Enter activities and dependencies (FS / SS / FF + lag); the critical path is calculated with a forward and backward pass. Once a baseline is taken, variance shows in days. Weekly cumulative progress gives weighted project progress and the S-curve.')}>
        {sch && canEdit && <form action={setBaseline}><H n="schedule_id" v={sch.id} /><H n="project_id" v={pid} /><button className="btn-ghost">{tx('Take baseline')}</button></form>}
        {sch && <Link href={href({ sekme: 'aktar' })} className="btn-ghost">{tx('Import data')}</Link>}
        {sch && canEdit && <Link href={href({ sekme: 'program' }) + '#yeni'} className="btn-gold">{tx('+ Activity')}</Link>}
      </PageHead>

      <div className="flex flex-wrap items-end gap-2 border-b border-border px-4 py-3 sm:px-6">
        <form className="flex flex-wrap items-end gap-2">
          <label className="text-[12px] text-muted">{tx('Project')}<select name="p" defaultValue={pid} className="input mt-1 !w-auto min-w-[220px]">{(projects ?? []).map((x) => <option key={x.id} value={x.id}>{x.job_no} · {x.name}</option>)}</select></label>
          <button className="btn-ghost">{tx('Open item')}</button>
        </form>
        {(schedules ?? []).length > 0 && (
          <nav className="flex flex-wrap gap-1">{(schedules ?? []).map((x) => <Link key={x.id} href={`/app/planning?p=${pid}&s=${x.id}&sekme=${tab}`} className={`rounded-lg border px-3 py-1 text-[12px] ${x.id === sch?.id ? 'border-gold bg-gold/15 text-ink' : 'border-border text-muted hover:text-ink'}`}>{x.name}{x.baseline_no ? ` · BL${x.baseline_no}` : ''}</Link>)}</nav>)}
        {canCreate && pid && (
          <form action={createSchedule} className="ms-auto flex items-end gap-2"><H n="project_id" v={pid} />
            <input name="name" required placeholder={tx('New schedule name')} className="input !w-48" /><button className="btn-ghost">{tx('+ Schedule')}</button></form>)}
      </div>

      {!pid ? <div className="p-6"><Empty title={tx('No project')} text={tx('Create a project first under Master data › Projects.')} /></div> : (
        <>
          {sch && <Tabs base="/app/planning" cur={tab} keep={{ p: pid, s: sch.id }} tabs={[['program', tx('Schedule · {n}', { n: acts.length })], ['ilerleme', tx('Progress · S-curve')], ['aktar', tx('Import data')]]} />}
          <div className="space-y-4 p-4 sm:p-6">
            {sch && tab !== 'aktar' && (
              <StatGrid cols={4}>
                <Stat label={tx('Actual progress')} value={pctText(fmtNum(actual, 1))} icon={TrendingUp} tone="gold" ring={actual} sub={tx('weighted · {n} activities', { n: acts.length })} />
                <Stat label={tx('Planned (today)')} value={pctText(fmtNum(planned, 1))} icon={CalendarClock} sub={hasBl ? tx('baseline {n} · difference {d} points', { n: sch.baseline_no, d: fmtNum(actual - planned, 1) }) : tx('no baseline · current dates')} tone={actual + 0.05 < planned ? 'warn' : 'ok'} />
                <Stat label={tx('Overdue on critical path')} value={lateCrit.length} icon={Route} tone={lateCrit.length ? 'danger' : 'ok'} sub={tx('overdue in total {n}', { n: late.length })} href={href({ sekme: 'program', f: 'late' })} />
                <Stat label={tx('Schedule finish')} value={net ? fmtDate(net.finish) : '—'} icon={Gauge} sub={netErr || (net ? tx('critical path {n} activities', { n: net.critical.length }) : tx('no activities'))} tone={netErr ? 'danger' : undefined} />
              </StatGrid>)}

            {!sch && tab !== 'aktar' && <Section><Empty title={tx('This project has no work schedule')} text={tx('Create an empty schedule at the top right, or import an MS Project / P6 / CSV file.')} action={<Link href={href({ sekme: 'aktar' })} className="btn-gold">{tx('Import data')}</Link>} /></Section>}

            {sch && tab === 'program' && (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="min-w-0 flex-1"><StatusTabs cur={sp.f ?? ''} href={(k) => href({ f: k || undefined })} tabs={F.map(([k, l]) => ({ k, l, n: acts.filter((a) => match(a) && inTab(a, k)).length, tone: k === 'late' || k === 'crit' ? 'danger' : k === 'done' ? 'ok' : k === 'wip' ? 'gold' : undefined }))} /></div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <form className="flex flex-1 flex-wrap gap-2"><H n="p" v={pid} /><H n="s" v={sch.id} /><H n="sekme" v="program" />{sp.f && <H n="f" v={sp.f} />}
                    <input name="q" defaultValue={sp.q} placeholder={tx('Search code, name, responsible, WPS…')} className="input !w-64" /><button className="btn-ghost">{tx('Search')}</button></form>
                  {canEdit && <form action={computeDates}><H n="schedule_id" v={sch.id} /><H n="project_id" v={pid} /><button className="btn-ghost" title={tx('Forward / backward pass: activities with predecessors move to their earliest dates')}>{tx('Calculate critical path')}</button></form>}
                </div>
                <FilterChips chips={chips} clear={chips.length > 1 ? href({ f: undefined, q: undefined }) : undefined} />
                {netErr && <p className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-[13px] text-danger">{netErr}</p>}

                <Section title={tx('Schedule activities')} sub={tx('Edit a row and press Save. Predecessor: A10, A20SS+2, A30FF-1 (FS by default, days)')} pad={false}>
                  <div className="overflow-x-auto">
                    <table className="tbl tbl-sticky min-w-full text-[12px]">
                      <thead><tr><th>{tx('Activity')}</th><th>{tx('Start')} / {tx('Finish')}</th><th className="text-end">{tx('Duration')}</th><th className="text-end">{tx('Weight')}</th><th>{tx('Responsible')} / {tx('Predecessors')}</th><th className="text-end">{tx('Progress')}</th>{hasBl && <th className="text-end">{tx('BL finish')}</th>}<th /></tr></thead>
                      <tbody>
                        {rows.map((a) => {
                          const fid = `r-${a.id}`, n = net?.rows.get(a.id), v = varianceDays(a.finish_date, a.bl_finish), isL = late.includes(a);
                          const ro = !canEdit;
                          return (
                            <tr key={a.id} className={crit(a.id) ? '[&>td:first-child]:border-s-2 [&>td:first-child]:border-s-danger' : ''}>
                              <td className="code min-w-[200px]">{a.code}{crit(a.id) && <span className="ms-1 text-[10px] text-danger" title={tx('Critical path')}>{tx('CP')}</span>}
                                <input form={fid} name="name" defaultValue={a.name} disabled={ro} aria-label={tx('Name')} className="input mt-1 block w-full !py-1 font-sans text-[12px]" /></td>
                              <td><DateField form={fid} name="start_date" defaultValue={a.start_date ?? ''} disabled={ro}  aria-label={tx('Start')} className="input !w-[120px] !py-1 text-[12px]" />
                                <DateField form={fid} name="finish_date" defaultValue={a.finish_date ?? ''} disabled={ro} aria-label={tx('Finish')} className="input mt-1 !w-[120px] !py-1 text-[12px]" /></td>
                              <td className="text-end"><input form={fid} name="duration" defaultValue={numberInput(a.duration)} disabled={ro} inputMode="numeric" className="input !w-16 !py-1 text-end text-[12px]" /></td>
                              <td className="text-end"><input form={fid} name="weight" defaultValue={amountInput(a.weight, 6)} disabled={ro} inputMode="decimal" className="input !w-16 !py-1 text-end text-[12px]" /></td>
                              <td><input form={fid} name="responsible" defaultValue={a.responsible ?? ''} disabled={ro}  aria-label={tx('Responsible')} className="input !w-32 !py-1 text-[12px]" />
                                <input form={fid} name="preds" defaultValue={predsOf(a.id)} disabled={ro} aria-label={tx('Predecessors')} className="input mt-1 !w-32 !py-1 font-mono text-[11px]" /></td>
                              <td className="num whitespace-nowrap">{isL ? <Pill tone="danger" dot={false}>{pctText(fmtNum(a.progress))}</Pill> : pctText(fmtNum(a.progress))}{n && <span className={`mt-1 block text-[11px] ${n.critical ? 'text-danger' : 'text-muted'}`}>{tx('Float: {n} d', { n: n.float })}</span>}</td>
                              {hasBl && <td className="num text-muted">{fmtDate(a.bl_finish)}<span title={tx('Variance')} className={`mt-1 block ${v && v > 0 ? 'text-danger' : v && v < 0 ? 'text-ok' : 'text-muted'}`}>{v === null ? '—' : v > 0 ? `+${v}` : v}</span></td>}
                              <td className="whitespace-nowrap">
                                {canEdit && <form id={fid} action={saveActivity} className="inline"><H n="id" v={a.id} /><H n="schedule_id" v={sch.id} /><H n="project_id" v={pid} /><H n="_finish0" v={a.finish_date} /><H n="_dur0" v={a.duration === null ? '' : String(a.duration)} /><button className="btn-ghost !px-2 !py-1 text-[12px]">{tx('Save')}</button></form>}
                                {canEdit && <form action={deleteActivity} className="ms-1 inline"><H n="id" v={a.id} /><H n="schedule_id" v={sch.id} /><H n="project_id" v={pid} /><DeleteButton what={`${a.code} ${a.name}`} className="text-[11px] text-muted hover:text-danger" hint={tx('Delete schedule activity')}>{tx('Delete')}</DeleteButton></form>}
                              </td>
                            </tr>);
                        })}
                        {canEdit && (
                          <tr id="yeni" className="bg-surface-2/40">
                            <td><input form="r-new" name="code" required placeholder={tx('Code *')} className="input !w-24 !py-1 font-mono text-[12px]" />
                              <input form="r-new" name="name" required placeholder={tx('Activity name *')} className="input mt-1 block w-full !py-1 text-[12px]" /></td>
                            <td><DateField form="r-new" name="start_date" aria-label={tx('Start')} className="input !w-[120px] !py-1 text-[12px]" />
                              <DateField form="r-new" name="finish_date" aria-label={tx('Finish')} className="input mt-1 !w-[120px] !py-1 text-[12px]" /></td>
                            <td className="text-end"><input form="r-new" name="duration" placeholder={tx('days')} inputMode="numeric" className="input !w-16 !py-1 text-end text-[12px]" /></td>
                            <td className="text-end"><input form="r-new" name="weight" placeholder="1" inputMode="decimal" className="input !w-16 !py-1 text-end text-[12px]" /></td>
                            <td><input form="r-new" name="responsible" placeholder={tx('Responsible')} className="input !w-32 !py-1 text-[12px]" />
                              <input form="r-new" name="preds" placeholder="A10FS+2" className="input mt-1 !w-32 !py-1 font-mono text-[11px]" /></td>
                            <td colSpan={hasBl ? 2 : 1} />
                            <td><form id="r-new" action={saveActivity}><H n="schedule_id" v={sch.id} /><H n="project_id" v={pid} /><button className="btn-gold !px-3 !py-1 text-[12px]">{tx('Add')}</button></form></td>
                          </tr>)}
                      </tbody>
                    </table>
                  </div>
                  {!acts.length && <Empty compact title={tx('No schedule activities')} text={tx('Add from the row below or import from a file.')} />}
                  <p className="border-t border-border px-4 py-2 text-[11px] text-muted">{rows.length} / {acts.length} {tx('activities · CP = critical path (float ≤ 0) · Float and variance in days · Duration in calendar days (0 = milestone)')}</p>
                </Section>

                <Section title="Gantt" sub={tx('Red: critical path · thin grey line: baseline · gold vertical line: today · dark fill: progress')} pad={false}>
                  <Gantt today={today} rows={(sp.f || sp.q ? rows : acts).slice(0, 400).map((a) => ({ id: a.id, code: a.code, name: a.name, start: a.start_date, finish: a.finish_date, bl_start: a.bl_start, bl_finish: a.bl_finish, progress: Number(a.progress), critical: crit(a.id), milestone: a.duration === 0, late: late.includes(a) }))} />
                </Section>
                {canDel && <form action={deleteSchedule} className="text-end"><H n="id" v={sch.id} /><H n="project_id" v={pid} /><DeleteButton what={sch.name} whole className="text-[12px] text-muted hover:text-danger">{tx('Delete schedule “{name}”', { name: sch.name })}</DeleteButton></form>}
              </>)}

            {sch && tab === 'ilerleme' && <Progress supabase={supabase} sch={sch} pid={pid} acts={acts} P={P} today={today} canProg={canProg} actual={actual} planned={planned} />}

            {tab === 'aktar' && (
              <Section title={tx('Import · CSV, MS Project XML, Primavera P6 XER')} sub={tx('Activities with the same code are updated; new codes are added. Without a weight, duration (days) is used as weight.')}>
                <form action={importSchedule} className="grid gap-3 sm:grid-cols-2">
                  <H n="project_id" v={pid} />
                  <label className="text-[12px] text-muted">{tx('Target schedule')}<Select name="schedule_id" defaultValue={sch?.id ?? ''} className="input mt-1"><option value="">{tx('Create new schedule')}</option>{(schedules ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></label>
                  <label className="text-[12px] text-muted">{tx('New schedule name (if creating one)')}<input name="name" placeholder={tx('{job} master schedule', { job: proj?.job_no ?? '' })} className="input mt-1" /></label>
                  <label className="text-[12px] text-muted">{tx('File (.csv, .xml, .xer · max 5 MB)')}<input type="file" name="file" required accept=".csv,.txt,.xml,.xer" className="input mt-1" /></label>
                  <label className="text-[12px] text-muted">{tx('Into existing schedule')}<select name="mode" defaultValue="merge" className="input mt-1"><option value="merge">{tx('Merge (same code is updated)')}</option><option value="replace">{tx('Replace (old activities and their progress are deleted)')}</option></select></label>
                  {(canCreate || canEdit) ? <div className="sm:col-span-2"><button className="btn-gold">{tx('Import data')}</button></div> : <p className="text-[12px] text-muted sm:col-span-2">{tx('Importing requires work schedule permission.')}</p>}
                </form>
                <div className="mt-5 grid gap-4 text-[12px] text-muted lg:grid-cols-3">
                  <div><p className="font-semibold text-ink">CSV</p><p>{tx('Header row:')} <code className="break-all">{tx('code;name;start;finish;duration;weight;responsible;progress;predecessors')}</code>. {tx('Date dd.mm.yyyy or yyyy-mm-dd. Predecessors:')} <code>A10, A20SS+2</code>.</p>
                    <a download={tx('schedule-template.csv')} href={`data:text/csv;charset=utf-8,${encodeURIComponent('﻿' + tx('code;name;start;finish;duration;weight;responsible;progress;predecessors') + '\n' + tx('A10;Mobilisation;04.01.2027;;5;1;Site manager;0;\nA20;Excavation;;;10;3;Subcontractor A;0;A10\nA30;Foundation concrete;;;8;4;Subcontractor B;0;A20FS+2\n'))}`} className="mt-1 inline-block text-gold underline">{tx('Download template')}</a></div>
                  <div><p className="font-semibold text-ink">MS Project XML</p><p>{tx('File › Save As › XML. Tasks (Task: WBS, name, start, finish, % complete) and predecessor links (PredecessorLink) are imported; summary tasks are skipped.')}</p></div>
                  <div><p className="font-semibold text-ink">Primavera P6 XER</p><p>{tx('Export › XER. The TASK (code, name, dates, physical %) and TASKPRED (FS / SS / FF, lag) tables are imported. SF links are imported as FS.')}</p></div>
                </div>
              </Section>)}
          </div>
        </>)}
    </div>
  );
}

/** Progress tab: weekly entry, S-curve, earned value. */
async function Progress({ supabase, sch, pid, acts, P, today, canProg, actual, planned }: { supabase: any; sch: any; pid: string; acts: any[]; P: any[]; today: string; canProg: boolean; actual: number; planned: number }) {
  const ids = acts.map((a) => a.id);
  const [{ data: entries }, { data: bl }, { data: inv }, { data: dc }, rate] = await Promise.all([
    ids.length ? supabase.from('pl_progress').select('activity_id, as_of, pct').in('activity_id', ids).order('as_of').limit(20000) : Promise.resolve({ data: [] }),
    supabase.from('budget_lines').select('original_amount, approved_changes, currency').eq('project_id', pid),
    supabase.from('invoices').select('net_amount, currency, status').eq('project_id', pid).in('status', ['approved', 'paid']),
    supabase.from('fin_direct_costs').select('amount, currency, status').eq('project_id', pid).eq('status', 'approved'),
    rateFn(supabase),
  ]);
  const E = (entries ?? []) as any[];
  const curve = sCurve(P, E, { today });
  const bac = (bl ?? []).reduce((s: number, b: any) => s + (Number(b.original_amount) + Number(b.approved_changes)) * rate(b.currency), 0);
  const ac = (inv ?? []).reduce((s: number, i: any) => s + Number(i.net_amount) * rate(i.currency), 0) + (dc ?? []).reduce((s: number, d: any) => s + Number(d.amount) * rate(d.currency), 0);
  const ev = earnedValue(bac, planned, actual, ac);
  const dates = Array.from(new Set(E.map((e) => e.as_of))).sort().reverse().slice(0, 6);
  const wd = new Date(today + 'T00:00:00Z').getUTCDay();
  const friday = addDays(today, wd === 6 ? -1 : wd === 0 ? -2 : 5 - wd);   // Friday of the week (on weekends, the Friday just passed)
  const H = ({ n, v }: { n: string; v?: string | null }) => <input type="hidden" name={n} value={v ?? ''} />;
  const k = (v: number | null, d = 2) => (v === null || !Number.isFinite(v) ? '—' : fmtNum(v, d));
  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Section title={tx('Schedule S-curve')} sub={tx('Planned ({basis}) and actual cumulative progress, weekly', { basis: acts.some((a) => a.bl_finish) ? tx('baseline {n}', { n: sch.baseline_no }) : tx('current dates') })}>
          {curve.length ? <SCurve pts={curve} today={today} /> : <Empty compact title={tx('No dates for the curve')} text={tx('Give activities start and finish dates.')} />}
        </Section>
        <Section title={tx('Earned value')} sub={tx('Budget: budget lines (original + approved changes) · Actual cost: approved / paid invoices + approved direct costs (TRY)')}>
          {bac > 0 ? (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
              <dt className="text-muted">{tx('Budget (BAC)')}</dt><dd className="num">{fmtNum(ev.bac)}</dd>
              <dt className="text-muted">{tx('Planned value (PV)')}</dt><dd className="num">{fmtNum(ev.pv)}</dd>
              <dt className="text-muted">{tx('Earned value (EV)')}</dt><dd className="num">{fmtNum(ev.ev)}</dd>
              <dt className="text-muted">{tx('Actual cost (AC)')}</dt><dd className="num">{fmtNum(ev.ac)}</dd>
              <dt className="text-muted">SPI (EV / PV)</dt><dd className={`num font-semibold ${ev.spi !== null && ev.spi < 0.95 ? 'text-danger' : 'text-ok'}`}>{k(ev.spi)}</dd>
              <dt className="text-muted">CPI (EV / AC)</dt><dd className={`num font-semibold ${ev.cpi !== null && ev.cpi < 0.95 ? 'text-danger' : 'text-ok'}`}>{k(ev.cpi)}</dd>
              <dt className="text-muted">{tx('Estimate at completion (EAC)')}</dt><dd className="num">{ev.eac === null ? '—' : fmtNum(ev.eac)}</dd>
            </dl>
          ) : <Empty compact icon={AlertTriangle} title={tx('No budget visible')} text={tx('The project has no budget lines, or you are not allowed to see prices and amounts. Only schedule progress (without SPI) is shown.')} />}
          <p className="mt-3 text-[11px] text-muted">{tx('SPI or CPI below 1 means behind schedule / over budget. Weights are schedule weights; they are not cost-weighted.')}</p>
        </Section>
      </div>

      <Section title={tx('Weekly progress entry')} sub={tx('Cumulative percentage (done up to that day). Only the rows you change are saved; progress cannot go backwards.')} pad={false}>
        {acts.length ? (
          <form action={saveProgress}>
            <H n="schedule_id" v={sch.id} /><H n="project_id" v={pid} />
            <div className="flex flex-wrap items-end gap-2 px-4 py-3"><label className="text-[12px] text-muted">{tx('Date (week ending)')}<DateField name="as_of" defaultValue={friday} className="input mt-1 !w-36" /></label>
              {canProg ? <button className="btn-gold">{tx('Save progress')}</button> : <span className="text-[12px] text-muted">{tx('You are not allowed to enter progress.')}</span>}</div>
            <div className="max-h-[60vh] overflow-auto">
              <table className="tbl tbl-sticky min-w-full text-[12px]">
                <thead><tr><th>{tx('Code')}</th><th>{tx('Schedule activity')}</th><th>{tx('Plan')}</th>{dates.slice().reverse().map((d) => <th key={d} className="text-end">{fmtDate(d).slice(0, 5)}</th>)}<th className="text-end">{tx('Planned')}</th><th className="text-end">{tx('New %')}</th></tr></thead>
                <tbody>{acts.map((a) => {
                  const pl = P.find((x) => x.id === a.id)!;
                  const pp = plannedProject([{ ...pl, weight: 1 }], today);
                  return (
                    <tr key={a.id}>
                      <td className="code">{a.code}</td><td className="max-w-[280px] truncate">{a.name}</td>
                      <td className="whitespace-nowrap text-muted">{a.start_date ? `${fmtDate(a.start_date).slice(0, 5)} – ${fmtDate(a.finish_date).slice(0, 5)}` : '—'}</td>
                      {dates.slice().reverse().map((d) => { const e = E.find((x) => x.activity_id === a.id && x.as_of === d); return <td key={d} className="num text-muted">{e ? fmtNum(e.pct) : ''}</td>; })}
                      <td className={`num ${Number(a.progress) + 0.5 < pp ? 'text-danger' : 'text-muted'}`}>{fmtNum(pp)}</td>
                      <td className="text-end"><H n={`cur_${a.id}`} v={String(Number(a.progress))} /><input name={`pct_${a.id}`} defaultValue={amountInput(a.progress, 6)} disabled={!canProg} inputMode="decimal" className="input !w-20 !py-1 text-end text-[12px]" /></td>
                    </tr>);
                })}</tbody>
              </table>
            </div>
          </form>
        ) : <Empty compact title={tx('No schedule activities')} />}
      </Section>
      <p className="text-[12px] text-muted"><Activity size={13} className="me-1 inline" />{tx('Planned value is spread linearly over the activity duration; actual is the last cumulative percentage entered. Difference {d} points · last entry {date}', { d: fmtNum(actual - planned, 1), date: dates[0] ? fmtDate(dates[0]) : tx('none') })}{dates[0] ? ` (${tx('{n} days ago', { n: diffDays(today, dates[0]) })})` : ''}.</p>
    </div>
  );
}
