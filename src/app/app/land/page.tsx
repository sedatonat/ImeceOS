import Link from 'next/link';
import { CalendarClock, Handshake, MapPinned, Route as RouteIcon } from 'lucide-react';
import { Empty, Pill, Section, Stat, StatGrid, StatusTabs } from '@/components/ui';
import { addDays, dayDiff } from '@/lib/claims';
import { todayIst } from '@/lib/day';
import { loadProjects } from '@/lib/design-server';
import { fmtDay, fmtNum } from '@/lib/format';
import { byNeed, endsSoon, HOW_NAME, kmText, lengthOf, needOf, STATE_NAME, STATE_TONE, USE_NAME, vowState, wayOf, type Parcel } from '@/lib/land';
import { loadFronts, loadOwners, loadParcels, loadVows } from '@/lib/land-server';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { loadHolidays } from '@/lib/supply-gaps-server';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import { ProjectPick } from '../contracts/parts';
import { PageTitle } from '../supply-chain/PageTitle';
import { CrewForm, CrewPanel } from './CrewPanel';
import { ParcelForm, ParcelPanel, PasteForm } from './ParcelPanel';
import { Legend, NeedPill, Route, span } from './parts';

export type SP = { all?: string; p?: string; t?: string; id?: string; crew?: string; new?: string; edit?: string; paste?: string };

/** Which part of the route may be entered, on what day the crew reaches the first closed parcel, and what the land office has to get next. */
export default async function Land(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), today = todayIst(), [rights, projects, parcels, fronts, off] = await Promise.all([loadRights(supabase, 'land'), loadProjects(supabase), loadParcels(supabase, sp.p), loadFronts(supabase, sp.p), loadHolidays(supabase, addDays(today, -200), addDays(today, 900))]);
  const can = rights.has('land.parcels.change'), sees = rights.has('land.records.view'), [owners, vows] = await Promise.all([sees ? loadOwners(supabase) : new Map(), loadVows(supabase, sp.p)]);
  const url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries({ p: sp.p, t: sp.t, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/land${q ? `?${q}` : ''}`; };
  const crews = fronts.filter((f) => !f.closed_on).map((f) => ({ f, w: wayOf(f, parcels, off, today) })), need = needOf(crews), length = parcels.length ? [...new Set(parcels.map((p) => p.project_id))].map((id) => lengthOf(parcels.filter((p) => p.project_id === id))).reduce((a, l) => ({ all: a.all + l.all, free: a.free + l.free }), { all: 0, free: 0 }) : { all: 0, free: 0 };
  const closed = parcels.filter((p) => p.state !== 'free' && p.state !== 'back').sort(byNeed(need)), stops = crews.filter((c) => c.w.stop).sort((a, b) => a.w.stop!.on.localeCompare(b.w.stop!.on)), first = stops[0], next = closed.filter((p) => need.has(p.id) && need.get(p.id)!.on <= addDays(today, 60)), free = parcels.filter((p) => p.state === 'free').sort((a, b) => (a.km_from ?? 1e6) - (b.km_from ?? 1e6) || a.name.localeCompare(b.name, 'tr', { numeric: true }));
  const ends = parcels.filter((p) => endsSoon(p, today)).sort((a, b) => a.until_on!.localeCompare(b.until_on!)), late = vows.filter((v) => vowState(v, today) === 'late'), soon = vows.filter((v) => vowState(v, today) === 'soon'), all = [...parcels].sort((a, b) => a.project_id.localeCompare(b.project_id) || (a.km_from ?? 1e6) - (b.km_from ?? 1e6) || a.name.localeCompare(b.name, 'tr', { numeric: true }));
  const TABS: { k: string; l: string; xs: Parcel[]; tone?: 'danger' | 'warn' }[] = [{ k: 'next', l: tx('Needed within 60 days'), xs: next, tone: next.some((p) => need.get(p.id)!.stop) ? 'danger' : undefined }, { k: 'closed', l: tx('Not free'), xs: closed }, { k: 'free', l: tx('Free to enter'), xs: free }, { k: 'ends', l: tx('Has to go back soon'), xs: ends, tone: ends.length ? 'warn' : undefined }, { k: 'all', l: tx('All'), xs: all }];
  const tab = TABS.find((t) => t.k === sp.t) ?? (next.length ? TABS[0] : TABS[1]), cur = projects.of(sp.p), sites = [...new Set([...parcels, ...fronts].map((x) => x.project_id))], shown = projects.list.filter((p) => sites.includes(p.id)), job = (id: string) => projects.of(id)?.job_no ?? '';
  const sel = parcels.find((p) => p.id === sp.id) ?? (sp.id && sp.p ? (await loadParcels(supabase)).find((p) => p.id === sp.id) : undefined), crew = fronts.find((f) => f.id === sp.crew);
  return (
    <div>
      <PageTitle title={tx('Where may the crew work?')} sub={tx('The land along the route, and the day on which each crew reaches the first parcel that is not free')}>
        {(shown.length > 1 || sp.p) && <ProjectPick list={projects.list.filter((p) => sites.includes(p.id) || p.id === sp.p)} cur={sp.p} />}
        {can && <><Link href={url({ new: 'crew' })} scroll={false} className="btn-ghost">{tx('Add a crew')}</Link><Link href={url({ paste: '1' })} scroll={false} className="btn-ghost">{tx('Paste a parcel list')}</Link><Link href={url({ new: 'parcel' })} scroll={false} className="btn-gold">{tx('Add a parcel')}</Link></>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        {!parcels.length && !fronts.length ? <div className="card"><Empty icon={MapPinned} title={tx('No parcel in the list yet')} text={tx('Paste the parcel list from Excel and enter the crews that move along the route: the page then says on what day which parcel is needed.')} action={can && <Link href={url({ paste: '1' })} scroll={false} className="btn-gold">{tx('Paste a parcel list')}</Link>} /></div> : <>
          <StatGrid>
            <Stat label={tx('Free to enter')} value={length.all ? tx('{n} km', { n: fmtNum(length.free, 1) }) : free.length} icon={RouteIcon} tone="ok" bar={length.all ? { v: length.free, max: length.all } : { v: free.length, max: Math.max(1, parcels.length) }} sub={length.all ? tx('of {n} km of the route', { n: fmtNum(length.all, 1) }) : tx('of {n} parcels', { n: parcels.length })} />
            <Stat label={first?.w.stands ? tx('Stands still since') : tx('The first crew stops on')} value={first ? fmtDay(first.w.stop!.on) : '—'} icon={CalendarClock} tone={!first ? 'ok' : first.w.stands || dayDiff(today, first.w.stop!.on) <= 21 ? 'danger' : 'warn'} href={first ? url({ crew: first.f.id }) : undefined} sub={first ? `${first.f.name} · ${kmText(first.w.stop!.km)}` : crews.some((c) => c.w.gap) ? tx('the parcel list has a gap on the way of a crew') : crews.length ? tx('no crew is stopped by land') : tx('no crew is entered yet')} />
            <Stat label={tx('Needed within 60 days')} value={next.length} icon={MapPinned} tone={next.length ? 'warn' : 'ok'} href={next.length ? url({ t: 'next' }) : undefined} sub={next.length ? tx('{n} of them will not be free in time', { n: next.filter((p) => need.get(p.id)!.stop).length }) : tx('parcels that are not free yet')} />
            <Stat label={tx('Promises that are late')} value={late.length} icon={Handshake} tone={late.length ? 'danger' : 'ok'} href="/app/land/promises" sub={soon.length ? tx('{n} more within two weeks', { n: soon.length }) : tx('given to owners and neighbours')} />
          </StatGrid>
          {shown.map((p) => { const mine = parcels.filter((x) => x.project_id === p.id), my = crews.filter((c) => c.f.project_id === p.id), way = mine.some((x) => x.km_from !== null) || my.length > 0; return way && (
            <Section key={p.id} title={shown.length > 1 ? `${p.job_no} · ${p.name}` : tx('The route')} sub={tx('Green: the crew may enter. The short red mark is where the crew is stopped.')}>
              <div className="space-y-4"><Route parcels={mine} crews={my} today={today} sel={sel?.id ?? crew?.id} parcelHref={(id) => url({ id })} crewHref={(id) => url({ crew: id })} /><Legend parcels={mine.filter((x) => x.km_from !== null)} /></div>
            </Section>); })}
          <section className="card overflow-hidden">
            <StatusTabs tabs={TABS.map((t) => ({ k: t.k, l: t.l, n: t.xs.length, tone: t.xs.length ? t.tone : undefined }))} cur={tab.k} href={(k) => url({ t: k })} />
            {tab.xs.length ? <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Parcel')}</th><th className="hidden sm:table-cell">{tx('Kilometre')}</th><th className="hidden text-end lg:table-cell">{tx('Area (m²)')}</th><th className="hidden md:table-cell">{tx('How we get it')}</th><th className="hidden sm:table-cell">{tx('State')}</th><th className="hidden md:table-cell">{tx('Needed on')}</th><th className="hidden sm:table-cell">{tab.k === 'ends' ? tx('Back by') : tab.k === 'free' ? tx('Open to the crew since') : tx('Expected on')}</th><th className="text-end">{tx('In time?')}</th></tr></thead>
              <tbody>{firstRows(tab.xs, sp).map((x) => { const n = need.get(x.id), who = owners.get(x.id) as { name: string }[] | undefined, day = tab.k === 'ends' ? x.until_on : x.state === 'free' ? x.free_on : x.expected_on; return (
                <tr key={x.id} className={`group ${sel?.id === x.id ? 'bg-gold/10' : ''}`}>
                  <td><Link href={url({ id: x.id })} scroll={false} className="block"><span className="block font-medium group-hover:text-gold">{x.name}</span><span className="block text-[12px] text-muted">{[shown.length > 1 && !sp.p ? job(x.project_id) : null, x.place, who?.length ? who.length > 1 ? tx('{a} and {n} more', { a: who[0].name, n: who.length - 1 }) : who[0].name : null].filter(Boolean).join(' · ') || USE_NAME[x.used_as]}</span><span className="mt-1 block text-[12px] text-muted sm:hidden">{[span(x), STATE_NAME[x.state], n && x.state !== 'free' ? tx('needed on {d}', { d: fmtDay(n.on) }) : null].filter(Boolean).join(' · ')}</span></Link></td>
                  <td className="hidden whitespace-nowrap tabular-nums sm:table-cell">{span(x) ?? <span className="text-muted">{tx('beside the route')}</span>}</td><td className="hidden text-end tabular-nums lg:table-cell">{x.area_m2 ? fmtNum(x.area_m2, 0) : '—'}</td><td className="hidden md:table-cell">{HOW_NAME[x.how]}</td><td className="hidden sm:table-cell"><Pill tone={STATE_TONE[x.state]}>{STATE_NAME[x.state]}</Pill></td>
                  <td className="hidden md:table-cell">{n && x.state !== 'free' ? <><span className="block whitespace-nowrap">{fmtDay(n.on)}</span><span className="block text-[12px] text-muted">{n.front.name}</span></> : <span className="text-muted">—</span>}</td><td className="hidden whitespace-nowrap sm:table-cell">{day ? <span className={x.state !== 'free' && day < today ? 'text-danger' : ''}>{fmtDay(day)}</span> : <span className="text-muted">—</span>}</td><td className="text-end"><NeedPill n={n} p={x} today={today} /></td></tr>); })}</tbody></table><MoreRows of={tab.xs.length} /></div>
              : <Empty compact title={tab.k === 'next' ? tx('No crew needs a closed parcel within 60 days') : tx('Nothing here')} />}
          </section>
        </>}
      </div>
      {can && sp.paste ? <PasteForm projects={projects} project={sp.p} close={url({})} /> : can && sp.new === 'parcel' ? <ParcelForm projects={projects} sp={sp} sees={sees} close={url({})} /> : can && sp.new === 'crew' ? <CrewForm projects={projects} sp={sp} close={url({})} />
        : sel ? (sp.edit && can ? <ParcelForm x={sel} projects={projects} sp={sp} sees={sees} close={url({ id: sel.id })} /> : <ParcelPanel x={sel} need={need.get(sel.id)} can={can} sees={sees} vowRight={rights.has('land.promises.change')} today={today} back={url({ id: sel.id })} close={url({})} edit={url({ id: sel.id, edit: '1' })} projects={projects} supabase={supabase} />)
        : crew ? (sp.edit && can ? <CrewForm x={crew} projects={projects} sp={sp} close={url({ crew: crew.id })} /> : <CrewPanel f={crew} w={wayOf(crew, parcels, off, today)} parcels={parcels} off={off} vows={vows} can={can} today={today} back={url({ crew: crew.id })} close={url({})} edit={url({ crew: crew.id, edit: '1' })} parcelHref={(id) => url({ id })} projects={projects} />) : null}
    </div>);
}
