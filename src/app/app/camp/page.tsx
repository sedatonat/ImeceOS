import Link from 'next/link';
import { BedDouble, BedSingle, CalendarClock, CircleAlert } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import { Bar, Empty, Field, Section, SidePanel, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDay } from '@/lib/format';
import { blocks, ROOM_KIND, toCheck, type Fill, type Sleeper } from '@/lib/camp';
import { loadCamps, loadFill, loadFirms, loadRooms, loadSleepers } from '@/lib/camp-server';
import { loadVendors } from '@/lib/completions-server';
import { loadRights } from '@/lib/rights';
import { todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { PageTitle } from '../supply-chain/PageTitle';
import { changeStay, clearBeds, giveBed, placePeople } from './actions';
import { CampPick, Dot, dotOf, Legend, NoCamp, RoomTile, why } from './parts';

type SP = { c?: string; r?: string; b?: string; place?: string; q?: string };

/** Who sleeps where: free beds, beds of people who are gone, and what each firm uses of the beds kept for it. */
export default async function Beds(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const today = todayIst(), [camps, fill, rights, vendors] = await Promise.all([loadCamps(supabase), loadFill(supabase), loadRights(supabase, 'camp'), loadVendors(supabase)]);
  const cur = camps.of(sp.c), sees = rights.has('camp.beds.view'), can = rights.has('camp.beds.change');
  const [rooms, people, look, firms] = await Promise.all([cur ? loadRooms(supabase, cur.id) : [], cur && sees ? loadSleepers(supabase, cur.id) : [], cur || !sees ? [] : loadSleepers(supabase, undefined, true), cur ? loadFirms(supabase, cur.id) : []]);
  const mine = cur ? fill.filter((f) => f.camp_id === cur.id) : fill.filter((f) => camps.live.some((c) => c.id === f.camp_id)), sum = (k: Exclude<keyof Fill, 'camp_id'>) => mine.reduce((a, f) => a + f[k], 0);
  const beds = sum('beds'), used = sum('own') + sum('firms'), booked = sum('booked'), free = Math.max(0, beds - used - booked);
  const check = (p: Sleeper) => toCheck(p, today), list = (cur ? people.filter(check) : look).sort((a, b) => a.since.localeCompare(b.since));
  const url = (o: Partial<SP>) => { const x = new URLSearchParams(Object.entries({ c: cur?.id ?? sp.c, ...o }).filter(([, v]) => v) as [string, string][]); return `/app/camp${x.size ? `?${x}` : ''}`; };
  const inRoom = new Map<string, Sleeper[]>(); for (const p of people) inRoom.set(p.room_id, [...(inRoom.get(p.room_id) ?? []), p]);
  const room = rooms.find((r) => r.id === sp.r), here = room ? inRoom.get(room.id) ?? [] : [], bed = Number(sp.b) || null, campName = (id: string) => camps.list.find((c) => c.id === id)?.name ?? '';
  const [before, found] = await Promise.all([room && sees ? supabase.from('cp_stays').select('id, person, bed, arrived_on, left_on').eq('room_id', room.id).not('left_on', 'is', null).order('left_on', { ascending: false }).limit(5) : { data: [] },
    can && (sp.place === 'own' || (room && bed)) && (sp.q ?? '').trim().length > 1 ? supabase.rpc('cp_find_people', { p_q: sp.q }) : { data: [] }]);
  const hits = (found.data ?? []) as { id: string; reg_no: string; name: string; title: string | null; unit: string | null; bed: string | null }[];
  const perFirm = [...new Set([...firms.map((f) => f.vendor_id), ...people.filter((p) => p.vendor_id).map((p) => p.vendor_id!)])].map((v) => ({ v, kept: firms.find((f) => f.vendor_id === v)?.beds ?? 0, used: people.filter((p) => p.vendor_id === v).length })).sort((a, b) => b.used - a.used);
  const freeBeds = rooms.filter((r) => !r.closed).flatMap((r) => { const taken = new Set((inRoom.get(r.id) ?? []).map((p) => p.bed)); return Array.from({ length: r.beds }, (_, i) => i + 1).filter((b) => !taken.has(b)).map((b) => ({ id: r.id, code: r.code, b })); }).sort((a, b) => a.code.localeCompare(b.code, 'tr', { numeric: true }));
  const FirmSelect = ({ required }: { required?: boolean }) => <select name="vendor_id" required={required} defaultValue="" className="input"><option value="">{tx('Choose the firm')}</option>{perFirm.length > 0 && <optgroup label={tx('Firms in this camp')}>{perFirm.map((f) => <option key={f.v} value={f.v}>{vendors.name(f.v)}</option>)}</optgroup>}<optgroup label={tx('All firms')}>{vendors.list.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</optgroup></select>;
  const Search = ({ keep }: { keep: Partial<SP> }) => <form className="flex gap-2" data-nodraft>{Object.entries({ c: cur?.id, ...keep }).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}<input name="q" defaultValue={sp.q} autoFocus placeholder={tx('Name or personnel number')} aria-label={tx('Name or personnel number')} className="input" /><button className="btn-ghost">{tx('Search')}</button></form>;
  return (
    <div>
      <PageTitle title={tx('Beds')} sub={cur ? `${cur.name} · ${camps.job(cur)}` : tx('Who sleeps where, and which bed somebody should look at')}>
        <CampPick camps={camps} cur={cur?.id} />
        {cur && can && <Link href={url({ place: 'firm' })} scroll={false} className="btn-gold">{tx('Place people')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        {!camps.list.length ? <NoCamp can={rights.has('camp.setup.change')} /> : <>
          <StatGrid>
            <Stat label={tx('Beds in use')} value={tx('{a} of {b}', { a: used, b: beds })} icon={BedDouble} bar={{ v: used, max: beds }} sub={tx('{a} our people, {b} from firms', { a: sum('own'), b: sum('firms') })} />
            <Stat label={tx('Free beds')} value={free} icon={BedSingle} tone={free < beds * 0.03 ? 'warn' : 'ok'} sub={sum('closed') ? tx('{n} more in closed rooms', { n: sum('closed') }) : tx('no room is closed')} />
            <Stat label={tx('Beds to look at')} value={sum('check_n')} icon={CircleAlert} tone={sum('check_n') ? 'danger' : undefined} sub={sum('check_n') ? tx('somebody left or never came') : tx('nothing to do')} href="#check" />
            <Stat label={tx('Kept for people on the way')} value={booked} icon={CalendarClock} sub={booked ? tx('not arrived yet') : tx('nobody is expected')} />
          </StatGrid>

          {!sees ? <div className="card"><Empty title={tx('Names are not shown to you')} text={tx('Who sleeps in which bed is seen with the permission “Camp: see who stays where”. The numbers above are open to everybody.')} /></div> : list.length > 0 && (
            <div id="check" className="scroll-mt-4">
              <form action={clearBeds} className="card" data-nodraft>
                <input type="hidden" name="back" value={url({})} />
                <header className="flex flex-wrap items-center gap-3 border-b border-border/70 px-4 py-3"><div className="min-w-0 flex-1"><h2 className="text-[14px] font-semibold">{tx('Beds to look at')}</h2><p className="text-[12px] text-muted">{tx('These beds look taken, but nobody sleeps there. Untick whoever is still there.')}</p></div>
                  {can && <button className="btn-gold">{tx('Free the ticked beds')}</button>}</header>
                <ul className="divide-y divide-border/60">{list.map((p) => (
                  <li key={p.id}><label className="grid min-h-[48px] cursor-pointer grid-cols-[24px_minmax(0,1fr)] items-center gap-x-3 px-4 py-2 text-[13px] hover:bg-gold/5 lg:grid-cols-[24px_minmax(0,1fr)_minmax(0,1fr)_300px]">
                    {can ? <input type="checkbox" name="id" value={p.id} defaultChecked aria-label={p.person} className="h-4 w-4" /> : <Dot k="check" />}
                    <span className="min-w-0"><span className="block text-[14px] font-medium">{p.person}</span><span className="block text-[12px] text-muted">{p.vendor_id ? vendors.name(p.vendor_id) : [p.title, p.reg_no].filter(Boolean).join(' · ')}</span></span>
                    <span className="col-start-2 text-muted lg:col-start-auto">{!cur && <>{campName(p.camp_id)} · </>}{tx('room {r}, bed {b}', { r: p.room, b: p.bed })}</span>
                    <span className="col-start-2 text-danger lg:col-start-auto">{why(p)}</span></label></li>))}</ul>
              </form>
            </div>)}

          {!cur && (
            <Section title={tx('Camps')} sub={tx('Choose a camp to see its rooms')} pad={false}>
              <ul className="divide-y divide-border/60">{camps.live.map((c) => { const f = fill.find((x) => x.camp_id === c.id), t = f?.beds ?? 0, u = (f?.own ?? 0) + (f?.firms ?? 0); return (
                <li key={c.id}><Link href={`/app/camp?c=${c.id}`} className="grid grid-cols-1 items-center gap-x-5 gap-y-2 px-4 py-3 hover:bg-gold/5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_260px]">
                  <span className="min-w-0"><span className="block text-[14px] font-medium">{c.name}</span><span className="block text-[12px] text-muted">{camps.job(c)}</span></span>
                  <Bar h={10} segments={[{ v: f?.own ?? 0, tone: 'info', label: tx('Our people') }, { v: f?.firms ?? 0, tone: 'gold', label: tx('Firms') }, { v: Math.max(0, t - u), tone: 'muted', label: tx('Free') }]} />
                  <span className="grid grid-cols-[1fr_1fr] gap-3 text-[13px] tabular-nums"><span>{tx('{a} of {b}', { a: u, b: t })}</span><span className={f && t - u - f.booked <= 0 ? 'text-warn' : 'text-muted'}>{tx('{n} free', { n: Math.max(0, t - u - (f?.booked ?? 0)) })}</span></span></Link></li>); })}</ul>
            </Section>)}

          {cur && (rooms.length ? <>
            <Section title={tx('Rooms')} sub={tx('A dot is a bed. Click a room to give or free a bed.')} action={<span className="hidden md:block"><Legend /></span>}>
              <div className="mb-3 md:hidden"><Legend /></div>
              <div className="grid grid-cols-1 gap-x-8 gap-y-6 xl:grid-cols-2">{blocks(rooms, people).map((b) => (
                <div key={b.block}><p className="mb-2 flex items-baseline justify-between text-[13px]"><span className="font-semibold">{tx('Block {b}', { b: b.block })} <span className="font-normal text-muted">{ROOM_KIND[b.floors[0].rooms[0].kind]}</span></span><span className="tabular-nums text-muted">{tx('{n} free', { n: Math.max(0, b.beds - b.taken) })}</span></p>
                  <div className="space-y-2">{b.floors.map((f) => <div key={f.floor} className="grid grid-cols-[repeat(auto-fill,minmax(66px,1fr))] gap-1.5">{f.rooms.map((r) => <RoomTile key={r.id} r={r} people={inRoom.get(r.id) ?? []} check={check} on={room?.id === r.id} href={url({ r: r.id })} />)}</div>)}</div></div>))}</div>
            </Section>
            {perFirm.length > 0 && <Section title={tx('Firms in this camp')} sub={tx('Beds kept for the firm and beds it uses today')} pad={false} action={rights.has('camp.charges.view') && <Link href={`/app/camp/firms?c=${cur.id}`} className="text-[12px] text-gold hover:underline">{tx('What they owe')} →</Link>}>
              <ul className="divide-y divide-border/60">{perFirm.map((f) => <li key={f.v} className="grid grid-cols-1 items-center gap-x-5 gap-y-1.5 px-4 py-2.5 text-[13px] sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_240px]"><span className="font-medium">{vendors.name(f.v)}</span><Bar value={f.used} max={Math.max(f.kept, f.used)} tone={f.used > f.kept ? 'danger' : 'gold'} ticks={false} />
                <span className={f.used > f.kept ? 'text-danger' : 'text-muted'}>{f.used > f.kept ? tx('{a} beds, {n} more than agreed', { a: f.used, n: f.used - f.kept }) : tx('{a} of {b} beds', { a: f.used, b: f.kept })}</span></li>)}</ul></Section>}
          </> : <div className="card"><Empty title={tx('This camp has no rooms yet')} text={tx('Add them floor by floor: block A, floors 1 to 2, twelve rooms of four beds.')} action={rights.has('camp.setup.change') && <Link href={`/app/camp/setup?c=${cur.id}`} className="btn-gold">{tx('Add rooms')}</Link>} /></div>)}
        </>}
      </div>

      {room && cur && (
        <SidePanel title={tx('Room {r}', { r: room.code })} sub={`${cur.name} · ${tx('Block {b}', { b: room.block })} · ${tx('floor {n}', { n: room.floor })} · ${ROOM_KIND[room.kind]}`} close={url({})}>
          <div className="space-y-5">
            {room.closed && <p className="rounded-xl border border-warn/40 bg-warn/10 px-3 py-2 text-[13px]">{tx('Closed: {t}', { t: room.closed })}</p>}
            <ul className="divide-y divide-border/60">{Array.from({ length: Math.max(room.beds, ...here.map((p) => p.bed)) }, (_, i) => i + 1).map((n) => { const p = here.find((x) => x.bed === n); return (
              <li key={n} className="py-3">
                <div className="flex items-start gap-3"><span className="mt-1.5"><Dot k={dotOf(p, check)} /></span>
                  <div className="min-w-0 flex-1"><p className="text-[14px] font-medium">{p ? p.person : <span className="font-normal text-muted">{tx('Bed {n} is free', { n })}</span>}</p>
                    {p && <p className="text-[12px] text-muted">{p.vendor_id ? vendors.name(p.vendor_id) : [p.title, p.reg_no].filter(Boolean).join(' · ')}</p>}
                    {p && <p className={`text-[12px] ${check(p) ? 'text-danger' : 'text-muted'}`}>{why(p)}{p.until_on && p.state !== 'over' && ` · ${tx('until {d}', { d: fmtDay(p.until_on) })}`}</p>}</div>
                  {!p && can && !room.closed && <Link href={url({ r: room.id, b: String(n) })} scroll={false} className="btn-ghost">{tx('Give this bed')}</Link>}
                  {p && can && p.state === 'booked' && <form action={changeStay}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="what" value="arrive" /><input type="hidden" name="back" value={url({ r: room.id })} /><button className="btn-gold">{tx('Has arrived')}</button></form>}</div>
                {p && can && <details className="mt-1 ps-6" open={check(p)}><summary className="cursor-pointer text-[12px] text-muted hover:text-ink">{tx('Free the bed or move')}</summary>
                  <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {p.state === 'booked' ? <form action={changeStay} className="sm:col-span-2"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="what" value="cancel" /><input type="hidden" name="back" value={url({ r: room.id })} /><ConfirmButton className="btn-ghost" title={tx('Delete the booking?')} message={tx('The bed becomes free. {n} has not slept here, so nothing is lost.', { n: p.person })} confirmLabel={tx('Delete')}>{tx('Will not come')}</ConfirmButton></form>
                      : <form action={changeStay} className="space-y-2"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="what" value="leave" /><input type="hidden" name="back" value={url({ r: room.id })} /><Field label={tx('Moved out on')}><DateField name="on" defaultValue={p.state === 'gone' ? p.since : today} /></Field><button className="btn-ghost w-full">{tx('Free the bed')}</button></form>}
                    <form action={changeStay} className="space-y-2"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="what" value="move" /><input type="hidden" name="back" value={url({ r: room.id })} /><Field label={tx('Another bed')}><select name="to" defaultValue="" className="input"><option value="">—</option>{freeBeds.slice(0, 200).map((f) => <option key={`${f.id}:${f.b}`} value={`${f.id}:${f.b}`}>{tx('room {r}, bed {b}', { r: f.code, b: f.b })}</option>)}</select></Field><button className="btn-ghost w-full">{tx('Move')}</button></form>
                  </div></details>}
                {!p && can && bed === n && !room.closed && (
                  <div className="mt-3 space-y-4 rounded-xl border border-border p-3">
                    <div><p className="mb-2 text-[12px] font-semibold text-muted">{tx('One of our own people')}</p><Search keep={{ r: room.id, b: String(n) }} />
                      {sp.q && <ul className="mt-2 divide-y divide-border/60">{hits.map((h) => <li key={h.id} className="flex min-h-[44px] items-center justify-between gap-3 text-[13px]"><span className="min-w-0">{h.name}<span className="block text-[12px] text-muted">{[h.title, h.reg_no].filter(Boolean).join(' · ')}</span></span>{h.bed ? <span className="text-[12px] text-muted">{tx('sleeps in {b}', { b: h.bed })}</span> : <form action={giveBed}><input type="hidden" name="camp_id" value={cur.id} /><input type="hidden" name="room_id" value={room.id} /><input type="hidden" name="bed" value={n} /><input type="hidden" name="employee_id" value={h.id} /><input type="hidden" name="arrived" value="on" /><input type="hidden" name="back" value={url({ r: room.id })} /><button className="btn-ghost">{tx('Give the bed')}</button></form>}</li>)}{!hits.length && <li className="py-2 text-[13px] text-muted">{tx('Nobody found')}</li>}</ul>}</div>
                    <form action={giveBed} className="grid grid-cols-1 gap-3 border-t border-border/60 pt-3 sm:grid-cols-2"><p className="text-[12px] font-semibold text-muted sm:col-span-2">{tx('Somebody from a firm')}</p><input type="hidden" name="camp_id" value={cur.id} /><input type="hidden" name="room_id" value={room.id} /><input type="hidden" name="bed" value={n} /><input type="hidden" name="back" value={url({ r: room.id })} />
                      <Field label={tx('Name')} required><input name="person" required maxLength={120} className="input" /></Field><Field label={tx('Firm')} required><FirmSelect required /></Field>
                      <Field label={tx('First night')}><DateField name="from_on" defaultValue={today} /></Field><Field label={tx('Until')} hint={tx('For guests; leave it empty otherwise')}><DateField name="until_on" /></Field>
                      <label className="flex min-h-[44px] items-center gap-2 text-[13px]"><input type="checkbox" name="arrived" defaultChecked className="h-4 w-4" />{tx('Is here already')}</label><button className="btn-gold">{tx('Give the bed')}</button></form>
                  </div>)}
              </li>); })}</ul>
            {(before.data ?? []).length > 0 && <div><p className="mb-2 text-[12px] font-semibold text-muted">{tx('Slept here before')}</p><ul className="space-y-1 text-[13px]">{(before.data as { id: string; person: string; arrived_on: string; left_on: string }[]).map((b) => <li key={b.id} className="flex justify-between gap-3"><span>{b.person}</span><span className="tabular-nums text-muted">{fmtDay(b.arrived_on)} – {fmtDay(b.left_on)}</span></li>)}</ul></div>}
          </div>
        </SidePanel>)}

      {sp.place && !cur && can && <SidePanel title={tx('In which camp?')} close={url({})}><ul className="divide-y divide-border/60">{camps.live.map((c) => <li key={c.id}><Link href={`/app/camp?${new URLSearchParams({ c: c.id, place: sp.place!, ...(sp.q ? { q: sp.q } : {}) })}`} className="flex min-h-[48px] items-center justify-between gap-3 text-[14px] hover:text-gold"><span>{c.name}<span className="block text-[12px] text-muted">{camps.job(c)}</span></span><span aria-hidden>→</span></Link></li>)}</ul></SidePanel>}

      {sp.place && cur && can && (
        <SidePanel title={tx('Place people')} sub={tx('{c}: {n} free beds. The program chooses the rooms and keeps a crew together.', { c: cur.name, n: freeBeds.length })} close={url({})}>
          <nav className="mb-4 grid grid-cols-2 gap-2">{([['firm', tx('Crew of a firm')], ['own', tx('Our own people')]] as const).map(([k, l]) => <Link key={k} href={url({ place: k })} scroll={false} aria-current={sp.place === k ? 'page' : undefined} className={`rounded-lg border px-3 py-2.5 text-center text-[13px] ${sp.place === k ? 'border-gold bg-gold/10 font-semibold' : 'border-border text-muted hover:text-ink'}`}>{l}</Link>)}</nav>
          {sp.place === 'own' && <div className="mb-4"><Search keep={{ place: 'own' }} /></div>}
          <form action={placePeople} className="grid grid-cols-1 gap-3 sm:grid-cols-2"><input type="hidden" name="camp_id" value={cur.id} />
            {sp.place === 'own' ? <div className="sm:col-span-2">{!sp.q ? <p className="text-[13px] text-muted">{tx('Search first, then tick the people who need a bed.')}</p> : hits.length ? <ul className="divide-y divide-border/60">{hits.map((h) => <li key={h.id}><label className="flex min-h-[44px] items-center gap-3 text-[13px]"><input type="checkbox" name="employee" value={h.id} disabled={!!h.bed} className="h-4 w-4" /><span className="min-w-0 flex-1">{h.name}<span className="block text-[12px] text-muted">{[h.title, h.unit, h.reg_no].filter(Boolean).join(' · ')}</span></span>{h.bed && <span className="text-[12px] text-muted">{tx('sleeps in {b}', { b: h.bed })}</span>}</label></li>)}</ul> : <p className="text-[13px] text-muted">{tx('Nobody found')}</p>}</div>
              : <><Field label={tx('Firm')} wide required><FirmSelect required /></Field><Field label={tx('Names, one per line')} wide required hint={tx('You can paste the column from Excel.')}><textarea name="names" rows={7} required className="input" /></Field></>}
            <Field label={tx('First night')}><DateField name="from_on" defaultValue={today} /></Field>
            <Field label={tx('Rooms')}><select name="kind" defaultValue="worker" className="input">{Object.entries(ROOM_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label={tx('Only in block')}><select name="block" defaultValue="" className="input"><option value="">{tx('Any block')}</option>{[...new Set(rooms.map((r) => r.block))].sort().map((b) => <option key={b}>{b}</option>)}</select></Field>
            <label className="flex min-h-[44px] items-center gap-2 self-end text-[13px]"><input type="checkbox" name="arrived" defaultChecked className="h-4 w-4" />{tx('They are here already')}</label>
            {(sp.place !== 'own' || hits.some((h) => !h.bed)) && <button className="btn-gold sm:col-span-2">{tx('Give them beds')}</button>}
          </form>
        </SidePanel>)}
    </div>
  );
}
