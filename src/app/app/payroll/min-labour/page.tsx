import Link from 'next/link';
import { CalendarCheck, FileBadge, Scale, TriangleAlert } from 'lucide-react';
import Files from '@/components/Files';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Pill, Props, Section, SidePanel, Stat, StatGrid, type Tone } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { dayDiff } from '@/lib/claims';
import { loadVendors } from '@/lib/completions-server';
import { loadProjects } from '@/lib/design-server';
import { addMonths, monthLabel } from '@/lib/finance';
import { fmtDay, fmtNum, pctText } from '@/lib/format';
import { declareBy, siteState, SITE_STATE, type LabourRow, type LabourSite, type SiteState } from '@/lib/labour';
import { loadDeclarations, loadDeclareDay, loadLabour, loadLabourSites, loadRatios, loadUnitCosts } from '@/lib/labour-server';
import { numberInput } from '@/lib/number';
import { loadRights } from '@/lib/rights';
import { todayIst } from '@/lib/day';
import { tx, uiLang } from '@/lib/tx';
import { payDeclaration, saveLists, takeFromPayroll } from '../declaration-actions';
import DeclarationForm from '../DeclarationForm';
import { PayNav } from '../nav';
import SiteForm from './SiteForm';

type SP = { id?: string; edit?: string; m?: string; lists?: string; y?: string };
const TONE: Record<SiteState, Tone> = { setup: 'muted', short: 'danger', close: 'warn', enough: 'ok', letter: 'gold', cleared: 'ok' };
const FILL: Record<SiteState, string> = { setup: 'bg-muted', short: 'bg-danger', close: 'bg-warn', enough: 'bg-ok', letter: 'bg-ok', cleared: 'bg-ok' };
const mio = (n: number) => (Math.abs(n) >= 1e6 ? tx('{n} M', { n: fmtNum(n / 1e6, 1) }) : fmtNum(n, 0));

/** At the end of a job in Türkiye the social security office compares the labour declared with the size of the job. This page does it every month, while a gap can still be closed. */
export default async function MinLabour({ searchParams: sp }: { searchParams: SP }) {
  const { supabase } = await requireActive(), today = todayIst(), rights = await loadRights(supabase, 'payroll'), can = rights.has('payroll.declarations.change');
  const head = (child?: React.ReactNode) => <><PageHead title={tx('Minimum labour')} kicker={tx('Türkiye · social security clearance at the end of a job')}>{child}</PageHead><PayNav at="/app/payroll/min-labour" /></>;
  if (!rights.has('payroll.declarations.view')) return <div>{head()}<div className="p-4 sm:p-6"><div className="card"><Empty title={tx('You cannot see the declarations')} text={tx('This page needs the right “Social security declarations and minimum labour: see”.')} /></div></div></div>;
  const [rows, sites, ratios, costs, projects, { day, share }, { data: runs }] = await Promise.all([loadLabour(supabase), loadLabourSites(supabase), loadRatios(supabase), loadUnitCosts(supabase), loadProjects(supabase), loadDeclareDay(supabase), supabase.from('pr_runs').select('period').order('period', { ascending: false }).limit(3)]);
  const site = new Map(sites.map((s) => [s.project_id, s])), order: SiteState[] = ['short', 'close', 'letter', 'setup', 'enough', 'cleared'], url = (o: Partial<SP>) => `/app/payroll/min-labour${Object.values(o).some(Boolean) ? `?${new URLSearchParams(Object.entries(o).filter(([, v]) => v) as [string, string][])}` : ''}`;
  const list = rows.map((r) => ({ r, s: site.get(r.project_id), p: projects.of(r.project_id), ...siteState(r, site.get(r.project_id), today) })).sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state) || b.gap - a.gap || (a.p?.job_no ?? '').localeCompare(b.p?.job_no ?? ''));
  const short = list.filter((x) => x.gap > 0), letters = list.filter((x) => x.state === 'letter').sort((a, b) => a.s!.finished_on!.localeCompare(b.s!.finished_on!)), gap = short.reduce((a, x) => a + x.gap, 0), rate = rows[0]?.premium_rate ?? 0;
  const own = await loadDeclarations(supabase, { from: addMonths(today.slice(0, 7), -4) }).then((d) => d.filter((x) => !x.vendor_id)), lastOwn = own.map((d) => d.period).sort().at(-1), lastRun = runs?.[0]?.period as string | undefined, next = lastOwn ? addMonths(lastOwn, 1) : lastRun ?? addMonths(today.slice(0, 7), -1), waiting = can && lastRun && lastRun !== lastOwn && (!lastOwn || lastRun > lastOwn) ? lastRun : null;
  const year = Number(today.slice(0, 4)), noCosts = sites.some((s) => s.kind === 'building' && !s.cleared_on) && !costs.some((c) => c.year === year), name = (r: { name: string; name_en: string | null }) => (uiLang() === 'tr' ? r.name : r.name_en ?? r.name), classes = [...new Set(costs.map((c) => c.class))].sort((a, b) => costOf(a) - costOf(b) || a.localeCompare(b));
  function costOf(c: string) { return costs.filter((x) => x.class === c).at(-1)?.amount ?? 0; }
  const sel = list.find((x) => x.r.project_id === sp.id), how = (s?: LabourSite) => (!s ? tx('Say how the job is measured') : s.kind === 'building' ? tx('{a} m², class {c}, {n}%', { a: fmtNum(s.area_m2, 0), c: s.class ?? '', n: fmtNum(s.ratio, 2) }) : tx('by the progress payments, {n}%', { n: fmtNum(s.ratio, 2) }));
  const Line = ({ r, st, need }: { r: LabourRow; st: SiteState; need: number }) => { const top = Math.max(r.need_total ?? 0, r.own + r.firms, 1); return <span className="relative my-1 block h-2 rounded-full bg-surface-2"><span className={`absolute inset-y-0 start-0 rounded-full ${FILL[st]}`} style={{ width: `${Math.min((r.own + r.firms) / top, 1) * 100}%` }} /><span className="absolute -inset-y-1 w-[3px] rounded-full bg-ink" style={{ insetInlineStart: `calc(${Math.min(need / top, 1) * 100}% - 1px)` }} /></span>; };
  const months = sel ? await loadDeclarations(supabase, { project: sel.r.project_id }) : [], vendors = sel ? await loadVendors(supabase) : null, by = [...new Set(months.map((d) => d.period))].sort().reverse().map((m) => ({ m, own: months.find((d) => d.period === m && !d.vendor_id), firms: months.filter((d) => d.period === m && d.vendor_id) }));
  const y = /^\d{4}$/.test(sp.y ?? '') ? Number(sp.y) : year, contract = sel ? (await supabase.from('fin_prime_contracts').select('start_date, end_date').eq('project_id', sel.r.project_id).order('start_date').limit(1).maybeSingle()).data : null;
  return (
    <div>{head(<Link href={url({ lists: '1' })} scroll={false} className="btn-ghost">{tx('Official lists')}</Link>)}
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Sites below the line')} value={short.length} icon={TriangleAlert} tone={short.some((x) => x.state === 'short') ? 'danger' : short.length ? 'warn' : 'ok'} sub={short.length ? tx('{a} TRY of labour is missing so far', { a: mio(gap) }) : tx('every site has declared enough')} />
          <Stat label={tx('Premium on the gap')} value={gap ? `${mio(gap * rate)} TRY` : '—'} icon={Scale} sub={tx('{n}% of the missing labour', { n: fmtNum(rate * 100, 2) })} />
          <Stat label={tx('Letters to ask for')} value={letters.length} icon={FileBadge} tone={letters.length ? 'gold' : 'ok'} sub={letters.length ? tx('{p} ended {n} days ago', { p: letters[0].p?.name ?? '', n: dayDiff(letters[0].s!.finished_on!, today) }) : tx('no finished job is waiting')} />
          <Stat label={tx('Our last declaration')} value={lastOwn ? monthLabel(lastOwn) : '—'} icon={CalendarCheck} sub={tx('{m} is due on {d}', { m: monthLabel(next), d: fmtDay(declareBy(next, day)) })} />
        </StatGrid>
        {waiting && <form action={takeFromPayroll} className="card flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-[13px]"><input type="hidden" name="period" value={waiting} /><span>{tx('The payroll of {m} is calculated, but our own declared labour is not taken over yet.', { m: monthLabel(waiting) })}</span><button className="btn-gold">{tx('Take it from payroll')}</button></form>}
        {noCosts && <p className="card flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-[13px]"><span>{tx('The official unit costs of {y} are not entered yet. Buildings are counted with the last known year.', { y: year })}</span>{can && <Link href={url({ lists: '1', y: String(year) })} scroll={false} className="btn-ghost">{tx('Enter them')}</Link>}</p>}
        <Section title={tx('Sites in Türkiye')} sub={tx('The bar is the labour declared by us and our subcontractors; the mark is what the work done so far asks for')} n={list.length} pad={false}>
          {list.length ? <ul className="divide-y divide-border/60">{list.map(({ r, s, p, state, need, gap: g }) => (
            <li key={r.project_id} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-1 px-4 py-3 text-[13px] lg:grid-cols-[minmax(0,260px)_minmax(0,1fr)_110px_110px_200px] ${sel?.r === r ? 'bg-gold/10' : ''}`}>
              <Link href={url({ id: r.project_id })} scroll={false} className="min-w-0 hover:text-gold"><span className="block truncate font-medium">{p?.name ?? '—'}</span><span className="block truncate text-[12px] text-muted">{p?.job_no} · {how(s)}</span></Link>
              <span className="max-lg:order-last max-lg:col-span-2">{state === 'setup' ? <span className="text-[12px] text-muted">{can ? tx('Two minutes: kind of work and ratio') : ''}</span> : <Line r={r} st={state} need={need} />}</span>
              <span className="hidden text-end tabular-nums lg:block">{state === 'setup' ? '—' : mio(r.own + r.firms)}<span className="block text-[11px] text-muted">{tx('declared')}</span></span>
              <span className="hidden text-end tabular-nums lg:block">{state === 'setup' ? '—' : mio(need)}<span className="block text-[11px] text-muted">{tx('needed so far')}</span></span>
              <span className="text-end"><Pill tone={TONE[state]}>{state === 'short' ? tx('{a} TRY missing', { a: mio(g) }) : SITE_STATE[state]}</Pill></span>
            </li>))}</ul> : <Empty title={tx('No site in Türkiye')} text={tx('The page works for projects whose country is Türkiye.')} />}
        </Section>
      </div>

      {sp.lists && !sel && <SidePanel wide title={tx('Official lists')} sub={tx('Values change by notice in the Official Gazette. Correct them here, no new version is needed.')} close={url({})}>
        <form action={saveLists} key={y}><fieldset disabled={!can} className="space-y-6">
          <div><div className="mb-2 flex flex-wrap items-center justify-between gap-2"><p className="text-[13px] font-semibold">{tx('Unit costs of buildings, TRY for a square metre')}</p><span className="flex gap-1">{[...new Set([...costs.map((c) => c.year), year, year + 1])].sort().slice(-5).map((v) => <Link key={v} href={url({ lists: '1', y: String(v) })} scroll={false} className={`rounded-lg px-2.5 py-1 text-[12px] ${v === y ? 'bg-ink text-canvas' : 'text-muted hover:text-ink'}`}>{v}</Link>)}</span></div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{classes.map((c) => <Field key={c} label={c}><input name={`cost:${c}`} inputMode="decimal" defaultValue={numberInput(costs.find((x) => x.year === y && x.class === c)?.amount)} className="input" /></Field>)}</div></div>
          <div><p className="mb-2 text-[13px] font-semibold">{tx('Labour ratios, percent')}</p><ul className="divide-y divide-border/60 rounded-lg border border-border">{ratios.map((r) => <li key={r.code} className="flex items-center justify-between gap-3 px-3 py-1.5 text-[13px]"><span className="min-w-0">{name(r)}</span><input name={`ratio:${r.code}`} aria-label={name(r)} inputMode="decimal" defaultValue={numberInput(r.ratio)} className="input !w-24 text-end" /></li>)}
            <li className="flex items-center justify-between gap-3 px-3 py-1.5 text-[13px]"><input name="new_name" maxLength={160} placeholder={tx('Another kind of work')} className="input min-w-0 flex-1" /><input name="new_ratio" inputMode="decimal" aria-label={tx('Labour ratio %')} className="input !w-24 text-end" /></li></ul></div>
          {can && <button className="btn-gold w-full">{tx('Save')}</button>}</fieldset><input type="hidden" name="year" value={y} /></form></SidePanel>}

      {sel && <SidePanel wide title={sel.p?.name ?? ''} sub={`${sel.p?.job_no ?? ''}${sel.s?.file_no ? ` · ${sel.s.file_no}` : ''}`} close={url({})} actions={can && sel.s && !sp.edit ? <Link href={url({ id: sel.r.project_id, edit: '1' })} scroll={false} className="btn-ghost">{tx('Edit')}</Link> : undefined}>
        {(!sel.s || sp.edit) ? (can ? <SiteForm project={sel.r.project_id} site={sel.s} ratios={ratios.map((r) => ({ code: r.code, name: `${name(r)} (${pctText(fmtNum(r.ratio, 2))})`, ratio: r.ratio }))} classes={classes} starts={contract?.start_date ?? null} ends={contract?.end_date ? fmtDay(contract.end_date) : null} /> : <Empty compact title={SITE_STATE.setup} />)
          : sp.m ? <div className="space-y-3"><p className="text-[13px] font-semibold">{tx('Our declaration of {m}', { m: monthLabel(sp.m) })}</p><DeclarationForm project={sel.r.project_id} vendor={null} period={sp.m} d={by.find((b) => b.m === sp.m)?.own} back={url({ id: sel.r.project_id })} today={today} /></div>
          : <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2"><Pill tone={TONE[sel.state]}>{SITE_STATE[sel.state]}</Pill>{sel.s.cleared_on && <span className="text-[12px] text-muted">{fmtDay(sel.s.cleared_on)}</span>}{sel.state === 'letter' && <span className="text-[13px]">{tx('The job is finished and enough is declared. Ask the social security office for the clearance letter; the last retention is usually paid against it.')}</span>}</div>
            {sel.gap > 0 && <p className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-[13px]">{tx('{a} TRY of labour is missing. If it stayed so, the office would ask for {b} TRY of premium. First look whether every subcontractor declares its people under this workplace.', { a: fmtNum(sel.gap, 0), b: fmtNum(sel.gap * sel.r.premium_rate, 0) })} <Link href="/app/payroll/firms" className="text-gold hover:underline">{tx('Subcontractor social security')} →</Link></p>}
            <Props title={tx('How it is counted')} rows={[
              ...(sel.s.kind === 'building' ? [[tx('Building area × unit cost'), `${fmtNum(sel.s.area_m2, 0)} m² × ${fmtNum(sel.r.unit_cost, 0)} TRY`] as [string, string]] : [[tx('Contract with price differences'), `${fmtNum(sel.r.base_total, 0)} TRY`] as [string, string]]),
              [tx('Work done so far'), sel.s.kind === 'building' ? tx('{n}%', { n: fmtNum(sel.r.progress * 100, 0) }) : `${fmtNum(sel.r.base_now, 0)} TRY`], [tx('Labour ratio'), tx('{r}%, the office asks for {s}% of it', { r: fmtNum(sel.s.ratio, 2), s: fmtNum(share, 0) })],
              [tx('Needed so far'), `${fmtNum(sel.need, 0)} TRY`], [tx('Needed at the end'), `${fmtNum(sel.r.need_total ?? 0, 0)} TRY`], [tx('Declared by us'), `${fmtNum(sel.r.own, 0)} TRY`], [tx('Declared by subcontractors'), `${fmtNum(sel.r.firms, 0)} TRY`], ...(sel.s.note ? [[tx('Note'), sel.s.note] as [string, string]] : [])]} />
            <Section title={tx('Months')} n={by.length} pad={false} action={can ? <Link href={url({ id: sel.r.project_id, m: addMonths(today.slice(0, 7), -1) })} scroll={false} className="btn-ghost">{tx('Enter by hand')}</Link> : undefined}>{by.length ? <div className="max-h-[420px] overflow-auto"><table className="tbl"><thead><tr><th>{tx('Month')}</th><th className="!text-end">{tx('Our people')}</th><th className="!text-end">{tx('Our earnings')}</th><th className="!text-end">{tx('Subcontractors')}</th><th>{tx('Premium paid on')}</th></tr></thead>
              <tbody>{by.map((b) => <tr key={b.m}><td className="whitespace-nowrap">{can && b.own ? <Link href={url({ id: sel.r.project_id, m: b.m })} scroll={false} className="hover:text-gold">{monthLabel(b.m)}</Link> : monthLabel(b.m)}</td><td className="text-end tabular-nums">{b.own?.people ?? '—'}</td><td className="text-end tabular-nums">{b.own ? fmtNum(b.own.base, 0) : '—'}</td><td className="text-end tabular-nums" title={b.firms.map((d) => `${vendors?.name(d.vendor_id)}: ${fmtNum(d.base, 0)}`).join('\n')}>{b.firms.length ? fmtNum(b.firms.reduce((a, d) => a + d.base, 0), 0) : '—'}</td>
                <td className="whitespace-nowrap">{!b.own ? '—' : b.own.paid_on ? <span className="text-ok">{fmtDay(b.own.paid_on)}</span> : can ? <form action={payDeclaration}><input type="hidden" name="id" value={b.own.id} /><input type="hidden" name="paid_on" value={today} /><input type="hidden" name="back" value={url({ id: sel.r.project_id })} /><button className="text-[12px] text-gold hover:underline">{tx('Paid today')}</button></form> : <span className="text-muted">{tx('not paid')}</span>}</td></tr>)}</tbody></table></div> : <Empty compact title={tx('Nothing declared yet')} text={tx('The site on the personnel card decides where our people are counted.')} />}</Section>
            <Section title={tx('Files')} sub={tx('The clearance letter and what was written to the office')}><Files supabase={supabase} type="pr_site" id={sel.r.project_id} back={url({ id: sel.r.project_id })} can={can} /></Section>
          </div>}
      </SidePanel>}
    </div>
  );
}
