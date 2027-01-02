import Link from 'next/link';
import { CircleCheck, CircleX, Clock, Fence, ListChecks, TriangleAlert } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import DeleteButton from '@/components/DeleteButton';
import Files from '@/components/Files';
import { Empty, Field, Pill, Props, SidePanel, Stat, StatGrid, StatusTabs, Timeline, MoreFields, Select } from '@/components/ui';
import { addDays, dayDiff } from '@/lib/claims';
import { loadVendors } from '@/lib/completions-server';
import { todayIst } from '@/lib/day';
import { loadProjects } from '@/lib/design-server';
import { fmtDay, fmtNum, amountInput } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { loadRights } from '@/lib/rights';
import { byNeed, CHECK_NAME, checksFor, inTime, OTHER, pointName, SKIND_NAME, SKINDS, tagOf, TAG_NAME, TAG_TONE, type Check, type Scaffold } from '@/lib/scaffolds';
import { loadChecks, loadScaffolds } from '@/lib/scaffolds-server';
import { displayName, requireActive } from '@/lib/session';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import { ProjectPick } from '../../contracts/parts';
import { PageTitle } from '../../supply-chain/PageTitle';
import { afterStorm, dropScaffold, saveScaffold, takenDown } from './actions';
import CheckForm from './CheckForm';
import { only } from '@/lib/only';

type SP = { all?: string; p?: string; t?: string; id?: string; tag?: string; edit?: string; new?: string };
const WEEKS = 8;

/** Which scaffold may be used today, and which has to be looked at before anybody goes up. */
export default async function Scaffolds(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase, profile } = await requireActive(), today = todayIst(), from = addDays(today, -7 * WEEKS), [rows, checks, projects, vendors, rights] = await Promise.all([loadScaffolds(supabase, sp.p), loadChecks(supabase, addDays(from, -31)), loadProjects(supabase), loadVendors(supabase), loadRights(supabase, 'hse')]);
  const can = rights.has('hse.scaffolds.change'), url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries({ p: sp.p, t: sp.t, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/site/scaffolds${q ? `?${q}` : ''}`; };
  const tag = (x: Scaffold) => tagOf(x, today), up = rows.filter((x) => x.status !== 'gone').sort(byNeed(today)), late = up.filter((x) => tag(x) === 'late'), shut = up.filter((x) => tag(x) === 'closed'), open = up.filter((x) => ['open', 'today'].includes(tag(x))), build = up.filter((x) => tag(x) === 'building'), gone = rows.filter((x) => x.status === 'gone').sort((a, b) => b.gone_on!.localeCompare(a.gone_on!) || b.number.localeCompare(a.number, 'tr', { numeric: true }));
  const TABS = [{ k: 'up', l: tx('Standing'), xs: up }, { k: 'late', l: TAG_NAME.late, xs: late, tone: 'danger' as const }, { k: 'closed', l: TAG_NAME.closed, xs: shut, tone: 'danger' as const }, { k: 'building', l: TAG_NAME.building, xs: build }, { k: 'gone', l: TAG_NAME.gone, xs: gone }], tab = TABS.find((t) => t.k === sp.t) ?? TABS[0];
  const last = new Map<string, Check>(); for (const c of checks) if (c.kind !== 'strike' && !last.has(c.scaffold_id)) last.set(c.scaffold_id, c);
  const rate = inTime(rows, checks, from, today), sites = [...new Set(up.map((x) => x.project_id))], cur = projects.of(sp.p), due = up.filter((x) => tag(x) === 'today');
  let sel = rows.find((x) => (sp.tag ? x.token === sp.tag : x.id === sp.id)) ?? null;
  if (!sel && sp.p && (sp.id || sp.tag)) sel = (await loadScaffolds(supabase)).find((x) => (sp.tag ? x.token === sp.tag : x.id === sp.id)) ?? null; // of another project than the chosen one
  const nextText = (x: Scaffold) => { const t = tag(x); return t === 'late' ? tx('{n} days late', { n: dayDiff(x.next_on!, today) }) : x.next_on ? fmtDay(x.next_on) : '—'; };
  return (
    <div>
      <PageTitle title={tx('Scaffolds and temporary works')} sub={tx('Checked before the first use, then every seven days and after every storm. A check that is late closes it.')}>
        {(sites.length > 1 || sp.p) && <ProjectPick list={projects.list.filter((p) => sites.includes(p.id) || p.id === sp.p)} cur={sp.p} />}
        {can && cur && open.length > 0 && <form action={afterStorm}><input type="hidden" name="project_id" value={cur.id} /><ConfirmButton className="btn-ghost" title={tx('Was there a storm, an earthquake or a long stop?')} message={tx('Every tag of {p} turns red until somebody has looked at it again.', { p: cur.name })} confirmLabel={tx('Turn the tags red')}>{tx('After a storm')}</ConfirmButton></form>}
        {can && <Link href={url({ new: '1' })} scroll={false} className="btn-gold">{tx('Add a scaffold')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        {!rows.length ? <div className="card"><Empty icon={Fence} title={tx('No scaffold in the register')} text={tx('Enter it when it is built, print its tag, and anybody can scan whether it may be used.')} action={can && <Link href={url({ new: '1' })} scroll={false} className="btn-gold">{tx('Add a scaffold')}</Link>} /></div> : <>
          <StatGrid>
            <Stat label={TAG_NAME.open} value={open.length} icon={CircleCheck} tone="ok" bar={{ v: open.length, max: Math.max(1, up.length) }} sub={due.length ? tx('{n} have to be checked today', { n: due.length }) : tx('of {n} that stand', { n: up.length })} />
            <Stat label={TAG_NAME.late} value={late.length} icon={Clock} tone={late.length ? 'danger' : 'ok'} href={late.length ? url({ t: 'late' }) : undefined} sub={late.length ? tx('nobody may use them') : tx('every check is up to date')} />
            <Stat label={TAG_NAME.closed} value={shut.length} icon={TriangleAlert} tone={shut.length ? 'warn' : undefined} href={shut.length ? url({ t: 'closed' }) : undefined} sub={shut.length ? tx('something was not in order') : tx('no open defect')} />
            <Stat label={tx('Checked in time')} value={rate.n ? tx('{n}%', { n: Math.round((rate.good / rate.n) * 100) }) : '—'} icon={ListChecks} sub={tx('{a} of {b} checks in {n} weeks', { a: rate.good, b: rate.n, n: WEEKS })} />
          </StatGrid>
          <section className="card overflow-hidden">
            <StatusTabs tabs={TABS.map((t) => ({ k: t.k, l: t.l, n: t.xs.length, tone: t.xs.length ? t.tone : undefined }))} cur={tab.k} href={(k) => url({ t: k === 'up' ? undefined : k })} />
            {tab.xs.length ? <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Tag')}</th><th className="hidden lg:table-cell">{tx('Kind')}</th><th className="hidden md:table-cell">{tx('Built by')}</th><th className="hidden text-end lg:table-cell">{tx('Load (kg/m²)')}</th><th className="hidden md:table-cell">{tx('Last check')}</th><th className="hidden sm:table-cell">{tab.k === 'gone' ? TAG_NAME.gone : tx('Next check')}</th><th className="text-end">{tx('Today')}</th></tr></thead>
              <tbody>{firstRows(tab.xs, sp).map((x) => { const t = tag(x), c = last.get(x.id); return (
                <tr key={x.id} className={`group ${sel?.id === x.id ? 'bg-gold/10' : ''}`}><td><Link href={url({ id: x.id })} scroll={false} className="block"><span className="block font-medium group-hover:text-gold">{x.title}</span><span className="block text-[12px] text-muted"><span className="code">{x.number}</span>{!cur && <> · {projects.of(x.project_id)?.name}</>}</span><span className={`block text-[12px] sm:hidden ${t === 'late' ? 'text-danger' : 'text-muted'}`}>{x.next_on ? t === 'late' ? nextText(x) : tx('next check {d}', { d: nextText(x) }) : ''}</span></Link></td>
                  <td className="hidden lg:table-cell">{SKIND_NAME[x.kind]}{x.height_m ? <span className="text-muted"> · {fmtNum(x.height_m, 1)} m</span> : null}</td><td className="hidden md:table-cell">{x.vendor_id ? vendors.name(x.vendor_id) : tx('Our own people')}</td><td className="hidden text-end tabular-nums lg:table-cell">{x.max_kg ? fmtNum(x.max_kg) : '—'}</td>
                  <td className="hidden md:table-cell">{c ? <><span className="block">{fmtDay(c.on_day)}</span><span className="block text-[12px] text-muted">{c.person}</span></> : x.handed_on ? <span className="text-muted">{tx('more than {n} weeks ago', { n: WEEKS })}</span> : <span className="text-muted">{tx('not yet')}</span>}</td>
                  <td className={`hidden whitespace-nowrap sm:table-cell ${t === 'late' ? 'font-medium text-danger' : ''}`}>{x.status === 'gone' ? fmtDay(x.gone_on) : nextText(x)}</td><td className="text-end"><Pill tone={TAG_TONE[t]}>{TAG_NAME[t]}</Pill></td></tr>); })}</tbody></table><MoreRows of={tab.xs.length} /></div>
              : <Empty compact title={tx('Nothing here')} />}
          </section>
        </>}
      </div>
      {sp.new && can ? <Form /> : sel && (sp.edit && can ? <Form x={sel} /> : <Panel x={sel} />)}
    </div>);

  async function Form({ x }: { x?: Scaffold }) {
    const project = x?.project_id ?? sp.p, { data: places } = project ? await supabase.from('site_locations').select('id, code, name').eq('project_id', project).order('code').order('id').limit(500) : { data: null };
    return (
      <SidePanel wide title={x ? tx('Edit') : tx('Add a scaffold')} sub={x ? `${x.number} · ${x.title}` : tx('Also shoring, a loading platform or the edge of an excavation')} close={x ? url({ id: x.id }) : url({})}>
        <form action={saveScaffold} className="grid grid-cols-1 gap-3 sm:grid-cols-2">{x ? <input type="hidden" name="id" value={x.id} /> : <Field label={tx('Project')} required wide><select name="project_id" required defaultValue={sp.p ?? only(projects.live)} className="input"><option value="">—</option>{projects.live.map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></Field>}
          <Field label={tx('Where it stands and what it is for')} required wide><input name="title" required maxLength={160} defaultValue={x?.title} placeholder={tx('North face, axis 3 to 9, for the cladding')} className="input" /></Field>
          <Field label={tx('Kind')} required><Select name="kind" required defaultValue={x?.kind ?? 'scaffold'} className="input">{SKINDS.map((k) => <option key={k} value={k}>{SKIND_NAME[k]}</option>)}</Select></Field>
          <Field label={tx('Built by')} hint={tx('Empty: our own people')}><Select name="vendor_id" defaultValue={x?.vendor_id ?? ''} className="input"><option value="">{tx('Our own people')}</option>{vendors.list.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select></Field>
          <Field label={tx('Check every (days)')} hint={tx('Seven at the most for a scaffold')}><input name="every_days" inputMode="numeric" defaultValue={numberInput(x?.every_days ?? 7)} className="input tabular-nums" /></Field>
          <label className="flex items-center gap-2 self-center text-[14px]"><input type="checkbox" name="drawn" defaultChecked={x?.drawn} />{tx('It needs the calculation of an engineer')}</label>
          <Field label={tx('Who calculated it')}><input name="drawn_by" maxLength={160} defaultValue={x?.drawn_by ?? ''} className="input" /></Field><Field label={tx('Day of the calculation')}><DateField name="drawn_on" defaultValue={x?.drawn_on ?? ''} /></Field>
            <MoreFields what={[tx('Place on site'), tx('Whom to call'), tx('Height (m)'), tx('Load on one square metre (kg)'), tx('Note')].join(', ')}>
              {places?.length ? <Field label={tx('Place on site')}><Select name="location_id" defaultValue={x?.location_id ?? ''} className="input"><option value="">—</option>{places.map((l) => <option key={l.id} value={l.id}>{l.code} · {l.name}</option>)}</Select></Field> : null}
              <Field label={tx('Whom to call')} hint={tx('Stands on the tag for everybody to read')}><input name="contact" maxLength={120} defaultValue={x?.contact ?? ''} placeholder={tx('Site safety, extension 112')} className="input" /></Field>
              <Field label={tx('Height (m)')}><input name="height_m" inputMode="decimal" defaultValue={amountInput(x?.height_m, 6)} className="input tabular-nums" /></Field>
              <Field label={tx('Load on one square metre (kg)')} hint={tx('Light work 75, general work 200, bricklaying 300')}><input name="max_kg" inputMode="numeric" defaultValue={numberInput(x?.max_kg)} className="input tabular-nums" /></Field>
              <Field label={tx('Note')} wide><textarea name="note" rows={2} maxLength={1000} defaultValue={x?.note ?? ''} className="input" /></Field>
            </MoreFields>
          <button className="btn-gold sm:col-span-2">{tx('Save')}</button></form>
        {x && !x.handed_on && !checks.some((c) => c.scaffold_id === x.id) && <form action={dropScaffold} className="mt-4 border-t border-border pt-4"><input type="hidden" name="id" value={x.id} /><DeleteButton what={x.title} className="text-[13px] text-danger">{tx('Delete')}</DeleteButton></form>}
      </SidePanel>);
  }

  async function Panel({ x }: { x: Scaffold }) {
    const all = await loadChecks(supabase, '2000-01-01', x.id), t = tag(x), c = all.find((k) => k.kind !== 'strike'), good = t === 'open' || t === 'today', bad = t === 'late' || t === 'closed', Icon = good ? CircleCheck : bad ? CircleX : Clock, place = x.location_id ? (await supabase.from('site_locations').select('name').eq('id', x.location_id).maybeSingle()).data?.name : null;
    const wrong = (k: Check) => k.failed.map((p) => (p === OTHER ? null : pointName(x.kind, k.kind, p))).filter(Boolean) as string[];
    const says = t === 'open' ? tx('The next check is on {d}.', { d: fmtDay(x.next_on) }) : t === 'today' ? tx('It has to be checked today, or nobody may use it tomorrow.') : t === 'late' ? tx('The check of {d} was not made. Nobody may use it until somebody has looked at it.', { d: fmtDay(x.next_on) }) : t === 'closed' ? tx('Something was not in order on {d}. Put it right and check it again.', { d: fmtDay(c?.on_day) }) : t === 'building' ? tx('It has not been handed over. Nobody may use it yet.') : tx('It was taken down on {d}.', { d: fmtDay(x.gone_on) });
    return (
      <SidePanel wide title={x.title} sub={<><span className="code">{x.number}</span> · {projects.of(x.project_id)?.name}</>} close={url({})} actions={can && x.status !== 'gone' && <Link href={url({ id: x.id, edit: '1' })} scroll={false} className="btn-ghost">{tx('Edit')}</Link>}>
        <div className="space-y-5">
          <div className={`flex items-start gap-3 rounded-xl px-4 py-3 ${good ? 'bg-ok text-canvas' : bad ? 'bg-danger text-canvas' : 'border border-border'}`}><Icon size={28} aria-hidden className="mt-0.5 shrink-0" /><div><p className="text-[16px] font-semibold">{TAG_NAME[t]}</p><p className="text-[13px]">{says}</p></div></div>
          {t === 'closed' && c && (wrong(c).length > 0 || c.remark) && <div className="rounded-xl border border-danger/40 px-4 py-3 text-[13px]"><p className="mb-1 text-[12px] font-semibold text-muted">{tx('Not in order')}</p><ul className="list-disc space-y-0.5 ps-4">{wrong(c).map((w) => <li key={w}>{w}</li>)}</ul>{c.remark && <p className="mt-1">{c.remark}</p>}</div>}
          {can && x.status !== 'gone' && (x.status === 'building' && ((x.drawn && !x.drawn_on) || !x.max_kg) ? <p className="rounded-xl border border-border px-4 py-3 text-[13px]">{x.drawn && !x.drawn_on ? tx('Enter the calculation of the engineer before it is handed over.') : tx('Enter how much it carries before it is handed over.')} <Link href={url({ id: x.id, edit: '1' })} scroll={false} className="text-gold hover:underline">{tx('Enter it')}</Link></p>
            : <details open={t !== 'open' || !!sp.tag} className="rounded-xl border border-border p-4"><summary className="cursor-pointer text-[14px] font-semibold">{x.status === 'building' ? tx('Hand it over') : tx('Enter a check')}</summary><div className="mt-3"><CheckForm key={`${x.id}${all.length}`} x={x} me={displayName(profile)} today={today} /></div></details>)}
          <Props rows={[[tx('Kind'), SKIND_NAME[x.kind]], [tx('Place on site'), place ?? false], [tx('Built by'), x.vendor_id ? vendors.name(x.vendor_id) : tx('Our own people')], [tx('Height (m)'), x.height_m ? fmtNum(x.height_m, 1) : false], [tx('Load on one square metre (kg)'), x.max_kg ? fmtNum(x.max_kg) : false], [tx('Check every (days)'), x.every_days], [tx('Calculation'), x.drawn ? [x.drawn_by, x.drawn_on && fmtDay(x.drawn_on)].filter(Boolean).join(' · ') || tx('missing') : false], [tx('Handed over'), x.handed_on ? fmtDay(x.handed_on) : false], [tx('May be taken down since'), x.strike_on ? fmtDay(x.strike_on) : false], [tx('Whom to call'), x.contact ?? false], [tx('Note'), x.note ?? false]]} />
          <div><p className="mb-2 text-[12px] font-semibold text-muted">{tx('Photos and papers')}</p><Files supabase={supabase} type="hse_scaffold" id={x.id} back={url({ id: x.id })} can={can} /></div>
          {all.length > 0 && <div><p className="mb-3 text-[12px] font-semibold text-muted">{tx('Checks')}</p><Timeline items={all.slice(0, 60).map((k) => ({ when: fmtDay(k.on_day), who: k.person, tone: k.ok ? 'ok' as const : 'danger' as const, text: `${CHECK_NAME[k.kind]}: ${k.ok ? tx('in order') : [...wrong(k)].join(', ') || tx('not in order')}${k.remark ? ` · ${k.remark}` : ''}` }))} /></div>}
          <div className="flex flex-wrap items-end gap-3 border-t border-border pt-4 text-[13px]"><a href={`/api/label/iskele/${x.id}`} target="_blank" className="btn-ghost">{tx('Print the tag')}</a><Link href={`/t/${x.token}`} className="btn-ghost">{tx('What the tag says')}</Link>
            {can && x.status !== 'gone' && x.handed_on && (x.kind !== 'shoring' || x.strike_on) && <form action={takenDown} className="flex flex-wrap items-end gap-2"><input type="hidden" name="id" value={x.id} /><span className="w-40"><Field label={tx('Taken down on')}><DateField name="on" max={today} defaultValue={today} /></Field></span><ConfirmButton className="btn-ghost" title={tx('Was it taken down?')} message={tx('Its tag then says that it is gone. The checks stay in the register.')} confirmLabel={tx('Yes, it is gone')}>{tx('Taken down')}</ConfirmButton></form>}</div>
          {can && x.kind === 'shoring' && x.status !== 'gone' && !x.strike_on && x.handed_on && checksFor(x).includes('strike') && <p className="text-[12px] text-muted">{tx('Before it is taken down, enter the check “Before taking down”.')}</p>}
        </div>
      </SidePanel>);
  }
}
