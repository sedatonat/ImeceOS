import Link from 'next/link';
import { Empty, Field, Pill, Section, Select } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { addDays } from '@/lib/claims';
import { loadProjects } from '@/lib/design-server';
import { loadVendors } from '@/lib/completions-server';
import { fetchAll } from '@/lib/fetch-all';
import { fmtNum, amountInput } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { loadRights } from '@/lib/rights';
import { drift } from '@/lib/site-day';
import { loadCrews, loadHourCosts, loadJobRates, loadJobs, type Job } from '@/lib/site-day-server';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { ProjectPick } from '../../../contracts/parts';
import { PageTitle } from '../../../supply-chain/PageTitle';
import { saveCrewFirms, saveHourCost, saveJob, takeRealRate } from '../actions';

/** What one unit should take, what it really takes, what an hour costs, and which firm a crew belongs to. */
export default async function ResultSetup(props: { searchParams: Promise<{ p?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), today = todayIst(), projects = await loadProjects(supabase), project = projects.of(sp.p) ?? projects.live[0];
  if (!project) return <div><PageTitle title={tx('Norms and crews')} /><div className="p-4 sm:p-6"><Empty title={tx('No project yet')} /></div></div>;
  const [jobs, real, costs, crews, vendors, rights, wps, { data: price }] = await Promise.all([loadJobs(supabase, project.id), loadJobRates(supabase, addDays(today, -60), project.id), loadHourCosts(supabase), loadCrews(supabase, 30).then((l) => l.filter((c) => c.project_id === project.id)), loadVendors(supabase), loadRights(supabase, 'saha'),
    fetchAll<{ code: string; name: string }>(() => supabase.from('wps_nodes').select('code, name'), 'code').then((r) => r.data), supabase.rpc('can_see_price')]);
  const can = rights.has('saha.jobs.change'), cost = costs.get(project.id), names = [...new Set([...crews.map((c) => c.crew), ...jobs.map((j) => j.crew ?? '')])].filter(Boolean).sort((a, b) => a.localeCompare(b, 'tr'));
  const JobForm = ({ j }: { j?: Job }) => <form action={saveJob} data-reset={j ? undefined : ''} className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1.4fr)_90px_110px_minmax(0,1fr)_120px_auto] sm:items-end">{j && <input type="hidden" name="id" value={j.id} />}<input type="hidden" name="project_id" value={project.id} />
    <div className="col-span-2 sm:col-span-1"><Field label={tx('Job')}><input name="name" required maxLength={120} defaultValue={j?.name} className="input" placeholder={tx('e.g. Formwork, floor slab')} /></Field></div>
    <Field label={tx('Unit')}><input name="unit" required maxLength={20} defaultValue={j?.unit} className="input" placeholder="m²" /></Field>
    <Field label={tx('Hours per unit')}><input name="hours" required inputMode="decimal" defaultValue={amountInput(j?.hours ?? null, 6)} className="input text-end" /></Field>
    <Field label={tx('Usual crew')}><Select name="crew" defaultValue={j?.crew ?? ''} className="input"><option value="">—</option>{names.map((c) => <option key={c} value={c}>{c}</option>)}</Select></Field>
    <Field label={tx('Work item code')}><input name="work_code" list="job-wps" defaultValue={j?.work_code ?? ''} className="input" /></Field>
    <span className="flex items-center gap-3 pb-0.5">{j && <label className="flex items-center gap-1.5 text-[12px]"><input type="checkbox" name="is_active" defaultChecked={j.is_active} />{tx('in use')}</label>}<button className={j ? 'btn-ghost' : 'btn-gold'}>{j ? tx('Save') : tx('Add')}</button></span></form>;
  return (
    <div>
      <PageTitle title={tx('Norms and crews')} sub={tx('Four or five jobs are enough: those that take most of the hours')}><ProjectPick list={projects.live} cur={project.id} one /><Link href={`/app/site/result?p=${project.id}`} className="btn-ghost">{tx('Back to the result')}</Link></PageTitle>
      <datalist id="job-wps">{wps.map((w) => <option key={w.code} value={w.code}>{w.name}</option>)}</datalist>
      <div className="space-y-4 p-4 sm:p-6">
        <Section title={tx('Jobs')} n={jobs.length} sub={tx('The real figure comes from the daily reports and timesheets of the last 60 days')} pad={false}>
          {jobs.length ? <ul className="divide-y divide-border/60">{jobs.map((j) => { const r = real.get(j.id), per = r && r.qty > 0 ? r.hours / r.qty : null, d = per === null ? 0 : drift(j.hours, per); return (
            <li key={j.id} className={`px-4 py-2.5 text-[13px] ${j.is_active ? '' : 'opacity-60'}`}><details><summary className="grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 lg:grid-cols-[minmax(0,1fr)_150px_170px_200px]">
              <span className="min-w-0"><span className="block truncate font-medium">{j.name}</span><span className="block truncate text-[12px] text-muted">{[j.crew, j.work_code, !j.is_active && tx('not in use')].filter(Boolean).join(' · ')}</span></span>
              <span className="text-end tabular-nums">{tx('{h} h for one {u}', { h: fmtNum(j.hours, 2), u: j.unit })}</span>
              <span className="hidden text-end tabular-nums text-muted lg:block">{per === null ? tx('no quantity yet') : tx('really {h} h', { h: fmtNum(per, 2) })}</span>
              <span className="hidden text-end lg:block">{per !== null && <Pill tone={d > 10 ? 'danger' : d > 3 ? 'warn' : 'ok'}>{Math.abs(d) <= 3 ? tx('as written') : d > 0 ? tx('{n}% more than written', { n: fmtNum(d) }) : tx('{n}% less than written', { n: fmtNum(-d) })}</Pill>}</span>
            </summary>{can && <div className="space-y-3 pt-3"><JobForm j={j} />{per !== null && Math.abs(d) > 3 && <form action={takeRealRate} className="flex flex-wrap items-center gap-2 text-[12px] text-muted"><input type="hidden" name="id" value={j.id} /><input type="hidden" name="project_id" value={project.id} /><input type="hidden" name="hours" value={numberInput(per.toFixed(3))} /><button className="btn-ghost">{tx('Take the real figure, {h} h', { h: fmtNum(per, 2) })}</button>{tx('Only if the norm was wrong; otherwise the loss disappears from sight.')}</form>}</div>}</details></li>); })}</ul>
            : <Empty compact title={tx('No jobs yet')} />}
          {can && <div className="border-t border-border/60 p-4"><JobForm /></div>}
        </Section>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
          <Section title={tx('Whose crew is it?')} sub={tx('The timesheets know the firm of a crew from here')} pad={false}>
            {crews.length ? <form action={saveCrewFirms}><input type="hidden" name="project_id" value={project.id} /><ul className="divide-y divide-border/60">{crews.map((c, i) => <li key={c.crew} className="grid grid-cols-1 items-center gap-2 px-4 py-2 text-[13px] sm:grid-cols-[minmax(0,1fr)_minmax(0,300px)]"><input type="hidden" name={`crew:${i}`} value={c.crew} /><span className="min-w-0 truncate font-medium">{c.crew}<span className="ms-2 text-[12px] font-normal text-muted">{tx('{n} people', { n: c.people })}</span></span>
              <Select name={`firm:${i}`} defaultValue={c.vendor_id ?? ''} disabled={!can} aria-label={tx('Firm of {c}', { c: c.crew })} className="input"><option value="">{tx('Our own people')}</option>{vendors.list.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select></li>)}</ul>{can && <div className="border-t border-border/60 p-4"><button className="btn-ghost">{tx('Save the firms')}</button></div>}</form>
              : <Empty compact title={tx('No timesheets in the last 30 days')} />}
          </Section>
          {price && <Section title={tx('What an hour costs')} sub={tx('Wage, insurance, food, bed and transport of one person, for one hour')}>
            <form action={saveHourCost} className="flex flex-wrap items-end gap-2"><input type="hidden" name="project_id" value={project.id} /><Field label={tx('One man-hour')}><input name="hour_cost" required inputMode="decimal" defaultValue={amountInput(cost?.cost ?? null, 6)} disabled={!can} className="input !w-32 text-end" /></Field>
              <Field label={tx('Currency')}><Select name="currency" defaultValue={cost?.currency ?? 'TRY'} disabled={!can} className="input !w-24">{['TRY', 'USD', 'EUR'].map((c) => <option key={c}>{c}</option>)}</Select></Field>{can && <button className="btn-ghost">{tx('Save')}</button>}</form>
            <p className="mt-2 text-[12px] text-muted">{tx('Only people who may see prices see this figure and the money next to the hours.')}</p>
          </Section>}
        </div>
      </div>
    </div>
  );
}
