import Link from 'next/link';
import { Construction, Hourglass, Package, Weight } from 'lucide-react';
import DateField from '@/components/DateField';
import DeleteButton from '@/components/DeleteButton';
import { Empty, Field, Pill, Props, Select, SidePanel, Stat, StatGrid } from '@/components/ui';
import { addDays, dayDiff } from '@/lib/claims';
import { todayIst } from '@/lib/day';
import { loadProjects } from '@/lib/design-server';
import { craneDays, fixText, missing, verdict, VERDICT_NAME, WAIT_NAME, waitOf, type Stage, type Wait, type Zone, type ZoneSum } from '@/lib/fabrication';
import { loadCranes, loadLots, loadZones, loadZoneSums } from '@/lib/fabrication-server';
import { fetchAll } from '@/lib/fetch-all';
import { fmtDay, fmtNum } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { tx } from '@/lib/tx';
import { ProjectPick } from '../../contracts/parts';
import { money, Until } from '../../financing/parts';
import { PageTitle } from '../../supply-chain/PageTitle';
import { dropZone, saveZone } from '../actions';
import { kilos, NoSight, VERDICT_TONE, WAIT_BG, zoneSays } from '../parts';
import { only } from '@/lib/only';

type SP = { p?: string; id?: string; edit?: string; new?: string; done?: string };
type Bit = { id: string; zone_id: string; lot_id: string; mark: string; name: string | null; seq: number | null; stage: Stage; fix: string | null };
const SHOWN = 240;

/** Erection zones in the order of their crane: which pieces lie on site, in the order they are set, and the first one that is missing. */
export default async function Zones(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), rights = await loadRights(supabase, 'fabrication');
  if (!rights.has('fabrication.records.view')) return <div><PageTitle title={tx('Can the crane come?')} /><div className="p-4 sm:p-6"><NoSight /></div></div>;
  const today = todayIst(), can = rights.has('fabrication.plan.change'), [zones, sums, lots, projects, cranes, bits] = await Promise.all([loadZones(supabase), loadZoneSums(supabase), loadLots(supabase), loadProjects(supabase), loadCranes(supabase),
    fetchAll<Bit>(() => { const q = supabase.from('fb_pieces').select('id, zone_id, lot_id, mark, name, seq, stage, fix').not('zone_id', 'is', null); return sp.p ? q.eq('project_id', sp.p) : q; })]);
  const coat = new Map(lots.map((l) => [l.id, l.has_coat])), crane = new Map(cranes.map((c) => [c.id, c])), by = new Map<string, Bit[]>(); for (const b of bits.data) by.set(b.zone_id, [...(by.get(b.zone_id) ?? []), b]);
  const inOrder = (z: string) => (by.get(z) ?? []).sort((a, b) => (a.seq ?? 1e9) - (b.seq ?? 1e9) || a.mark.localeCompare(b.mark) || a.id.localeCompare(b.id));
  const here = zones.filter((z) => !sp.p || z.project_id === sp.p).map((z) => { const s = sums.get(z.id), v = verdict(s); return { z, s, v, days: craneDays(v === 'part' ? s!.row_n : s ? s.total - s.set_n : 0, z.per_day) }; }), live = here.filter((x) => x.v !== 'done').sort((a, b) => (a.z.crane_on ?? '9').localeCompare(b.z.crane_on ?? '9') || a.z.name.localeCompare(b.z.name, 'tr')), done = here.filter((x) => x.v === 'done');
  const soon = live.filter((x) => x.z.crane_on && x.z.crane_on <= addDays(today, 14)), bad = soon.filter((x) => x.v === 'wait' || x.v === 'part'), used = [...new Set(zones.map((z) => z.project_id))], lie = here.reduce((a, x) => ({ n: a.n + (x.s?.here_n ?? 0), kg: a.kg + (x.s?.here_kg ?? 0) }), { n: 0, kg: 0 }), set = here.reduce((a, x) => ({ n: a.n + (x.s?.set_n ?? 0), all: a.all + (x.s?.total ?? 0), kg: a.kg + (x.s?.set_kg ?? 0) }), { n: 0, all: 0, kg: 0 });
  const url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries({ p: sp.p, done: sp.done, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/fabrication/zones${q ? `?${q}` : ''}`; };
  const waitBit = (b: Bit): Wait => waitOf(b.stage, coat.get(b.lot_id) ?? true);
  const Strip = ({ z, s }: { z: Zone; s?: ZoneSum }) => { const list = inOrder(z.id); return list.length ? <div className="flex flex-wrap gap-[3px]" role="img" aria-label={tx('{n} pieces in the order of erection', { n: list.length })}>{list.slice(0, SHOWN).map((b) => { const w = waitBit(b); return <span key={b.id} title={`${b.mark} · ${b.fix ? tx('Needs correction') : WAIT_NAME[w]}`} className={`h-[16px] w-[11px] rounded-sm ${b.fix ? 'bg-danger' : WAIT_BG[w] || 'track'} ${s?.gap_id === b.id ? 'outline outline-2 outline-offset-1 outline-danger' : ''}`} />; })}{list.length > SHOWN && <span className="text-[12px] text-muted">+{list.length - SHOWN}</span>}</div> : null; };
  const Counts = ({ s }: { s: ZoneSum }) => <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">{([['set', tx('Erected'), s.set_n], ['site', tx('On site'), s.here_n], ['road', tx('On the road'), s.road_n], ['ready', tx('In the yard of the shop'), s.ready_n], ['making', tx('In the shop'), s.shop_n]] as [Wait, string, number][]).filter(([, , n]) => n).map(([w, l, n]) => <li key={w} className="inline-flex items-center gap-1.5"><span aria-hidden className={`h-[10px] w-[10px] rounded-sm ${WAIT_BG[w]}`} />{l} <b className="tabular-nums text-ink">{n}</b></li>)}{s.fix_n > 0 && <li className="inline-flex items-center gap-1.5"><span aria-hidden className="h-[10px] w-[10px] rounded-sm bg-danger" />{tx('Need a correction')} <b className="tabular-nums text-danger">{s.fix_n}</b></li>}</ul>;
  const Warn = ({ x }: { x: (typeof here)[0] }) => { const { z, s, v } = x, c = z.crane_id ? crane.get(z.crane_id) : null, short = s && z.crane_on && s.owed_on && s.owed_on > z.crane_on ? dayDiff(z.crane_on, s.owed_on) : 0; if (!s || v === 'done') return null; return <>{short > 0 && <p className="text-[13px] text-danger">{tx('The last piece leaves the shop on {d}, {n} days after the crane comes.', { d: fmtDay(s.owed_on), n: short })}</p>}{(v === 'wait' || v === 'part') && z.crane_on && c?.rate_day ? <p className="text-[12px] text-muted">{tx('A day on which {c} waits costs {a}.', { c: c.code, a: money(c.rate_day, c.currency ?? 'EUR') })}</p> : null}</>; };
  const chosen = here.find((x) => x.z.id === sp.id) ?? null, Card = ({ x }: { x: (typeof here)[0] }) => { const { z, s, v, days } = x, c = z.crane_id ? crane.get(z.crane_id) : null; return (
    <section className="card space-y-3 p-4"><div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1"><Link href={url({ id: z.id })} scroll={false} className="min-w-0 hover:text-gold"><span className="block text-[15px] font-semibold">{z.name}</span><span className="block text-[12px] text-muted">{[!sp.p && projects.of(z.project_id)?.name, c && `${c.code} ${c.name}`].filter(Boolean).join(' · ')}</span></Link><Pill tone={VERDICT_TONE[v]}>{VERDICT_NAME[v]}</Pill></div>
      <p className="text-[14px]">{zoneSays(s, days)}</p><Strip z={z} s={s} />{s && <Counts s={s} />}
      <div className="space-y-1 border-t border-border/60 pt-2"><p className="flex flex-wrap items-center gap-2 text-[13px]"><span className="text-muted">{tx('Crane')}</span>{z.crane_on ? <Until on={z.crane_on} today={today} soon={10} /> : <span className="text-muted">{tx('no day yet')}</span>}</p><Warn x={x} /></div></section>); };
  return (
    <div>
      <PageTitle title={tx('Can the crane come?')} sub={tx('The pieces of every zone in the order they are set: green stands, dark lies on site, orange is still at the shop')}>
        {used.length > 1 && <ProjectPick list={projects.list.filter((p) => used.includes(p.id))} cur={sp.p} />}
        {can && <Link href={url({ new: '1' })} scroll={false} className="btn-gold">{tx('Add a zone')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        {!zones.length ? <div className="card"><Empty icon={Construction} title={tx('No erection zone yet')} text={tx('A zone is what one crane sets in one go. It opens by itself when a parts list names it, or here by hand.')} action={can && <Link href={url({ new: '1' })} scroll={false} className="btn-gold">{tx('Add a zone')}</Link>} /></div> : <>
          <StatGrid>
            <Stat label={tx('Cranes in the next 14 days')} value={soon.length} icon={Construction} sub={soon.length ? tx('the first on {d}', { d: fmtDay(soon[0].z.crane_on) }) : tx('none is called')} />
            <Stat label={tx('Of these would wait')} value={bad.length} icon={Hourglass} tone={bad.length ? 'danger' : 'ok'} sub={bad.length ? tx('{n} pieces are missing', { n: bad.reduce((a, x) => a + missing(x.s!), 0) }) : tx('their pieces lie on site')} />
            <Stat label={tx('Lies on site')} value={fmtNum(lie.n, 0)} icon={Package} sub={tx('{w} waiting for a crane', { w: kilos(lie.kg) })} />
            <Stat label={tx('Erected')} value={fmtNum(set.n, 0)} icon={Weight} tone="ok" bar={{ v: set.n, max: Math.max(1, set.all) }} sub={tx('of {n} pieces, {w}', { n: fmtNum(set.all, 0), w: kilos(set.kg) })} />
          </StatGrid>
          {live.length ? <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">{live.map((x) => <Card key={x.z.id} x={x} />)}</div> : <div className="card"><Empty compact title={tx('Every zone is erected')} /></div>}
          {done.length > 0 && <section className="card px-4 py-3 text-[13px]"><p className="mb-1 text-[12px] font-semibold text-muted">{tx('Erected zones')}</p><ul className="divide-y divide-border/60">{done.map(({ z, s }) => <li key={z.id}><Link href={url({ id: z.id })} scroll={false} className="flex flex-wrap justify-between gap-x-4 py-2 hover:text-gold"><span className="font-medium">{z.name}</span><span className="text-muted">{[!sp.p && projects.of(z.project_id)?.name, tx('{n} pieces, {w}', { n: s!.total, w: kilos(s!.kg) }), s!.last_set && tx('finished on {d}', { d: fmtDay(s!.last_set) })].filter(Boolean).join(' · ')}</span></Link></li>)}</ul></section>}
        </>}
      </div>
      {(chosen || (sp.new && can)) && <ZonePanel />}
    </div>);

  async function ZonePanel() {
    const z = chosen?.z ?? null, edit = !z || (!!sp.edit && can), project = z?.project_id ?? sp.p;
    if (edit) {
      const [{ data: acts }, { data: places }] = project ? await Promise.all([supabase.from('pl_activities').select('id, code, name, start_date, pl_schedules!inner(project_id)').eq('pl_schedules.project_id', project).lt('progress', 100).order('start_date').order('id').limit(400), supabase.from('site_locations').select('id, code, name').eq('project_id', project).order('code').limit(500)]) : [{ data: null }, { data: null }];
      const near = [...cranes].sort((a, b) => Number(b.project_id === project) - Number(a.project_id === project) || a.code.localeCompare(b.code));
      return (
        <SidePanel wide title={z ? tx('Edit the zone') : tx('Add a zone')} sub={z?.name ?? tx('What one crane sets in one go')} close={z ? url({ id: z.id }) : url({})}>
          <form action={saveZone} className="grid grid-cols-1 gap-3 sm:grid-cols-2">{z ? <input type="hidden" name="id" value={z.id} /> : <Field label={tx('Project')} required wide><select name="project_id" required defaultValue={sp.p ?? only(projects.live)} className="input"><option value="">—</option>{projects.live.map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></Field>}
            <Field label={tx('Name of the zone')} required wide hint={tx('As the parts list names it')}><input name="name" required maxLength={120} defaultValue={z?.name} placeholder={tx('Span P3 to P4')} className="input" /></Field>
            <Field label={tx('Day of the crane')}><DateField name="crane_on" defaultValue={z?.crane_on ?? ''} /></Field><Field label={tx('Pieces it sets in a day')}><input name="per_day" inputMode="decimal" defaultValue={numberInput(z?.per_day)} className="input tabular-nums" /></Field>
            <Field label={tx('Crane')} hint={tx('Its day rate is the cost of a day of waiting')} wide><Select name="crane_id" defaultValue={z?.crane_id ?? ''} className="input"><option value="">—</option>{near.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}{c.project_id === project ? ` · ${tx('in this project')}` : ''}</option>)}</Select></Field>
            {acts ? <Field label={tx('Work in the schedule')}><Select name="activity_id" defaultValue={z?.activity_id ?? ''} className="input"><option value="">—</option>{acts.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name} · {fmtDay(a.start_date)}</option>)}</Select></Field> : null}
            {places?.length ? <Field label={tx('Place on site')}><Select name="location_id" defaultValue={z?.location_id ?? ''} className="input"><option value="">—</option>{places.map((l) => <option key={l.id} value={l.id}>{l.code} · {l.name}</option>)}</Select></Field> : null}
            <Field label={tx('Note')} wide><textarea name="note" rows={2} maxLength={1000} defaultValue={z?.note ?? ''} className="input" /></Field><button className="btn-gold sm:col-span-2">{tx('Save')}</button></form>
          {z && <form action={dropZone} className="mt-4 border-t border-border pt-4"><input type="hidden" name="id" value={z.id} /><DeleteButton what={z.name} className="text-[13px] text-danger" message={tx('Its pieces stay in their shop jobs, without a zone.')}>{tx('Delete the zone')}</DeleteButton></form>}
        </SidePanel>);
    }
    const { s, v, days } = chosen!, list = inOrder(z!.id), act = z!.activity_id ? (await supabase.from('pl_activities').select('code, name, start_date').eq('id', z!.activity_id).maybeSingle()).data : null, c = z!.crane_id ? crane.get(z!.crane_id) : null;
    return (
      <SidePanel wide title={z!.name} sub={projects.of(z!.project_id)?.name} close={url({})} actions={can && <Link href={url({ id: z!.id, edit: '1' })} scroll={false} className="btn-ghost">{tx('Edit')}</Link>}>
        <div className="space-y-5"><div className="space-y-2"><Pill tone={VERDICT_TONE[v]}>{VERDICT_NAME[v]}</Pill><p className="text-[14px]">{zoneSays(s, days)}</p><Warn x={chosen!} /></div>
          <Strip z={z!} s={s} />{s && <Counts s={s} />}
          <Props rows={[[tx('Day of the crane'), z!.crane_on ? <Until key="d" on={z!.crane_on} today={today} soon={10} /> : tx('no day yet')], [tx('Crane'), c ? `${c.code} · ${c.name}` : false], [tx('Pieces it sets in a day'), z!.per_day ? fmtNum(z!.per_day, 1) : false], [tx('Work in the schedule'), act ? `${act.code} · ${act.name} · ${fmtDay(act.start_date)}` : false], [tx('Weight'), s?.kg ? kilos(s.kg) : false], [tx('Note'), z!.note ?? false]]} />
          {s && s.here_n > 0 && <Link href={`/app/fabrication/pieces?p=${z!.project_id}&zone=${z!.id}&at=site`} className="btn-gold">{tx('Enter what was erected')}</Link>}
          {list.length > 0 && <div><p className="mb-1 text-[12px] font-semibold text-muted">{tx('In the order of erection')}</p><ul className="divide-y divide-border/60">{list.slice(0, 400).map((b) => { const w = waitBit(b); return <li key={b.id} className={`grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3 py-2 text-[13px] ${s?.gap_id === b.id ? 'bg-danger/5' : ''}`}><span className="tabular-nums text-muted">{b.seq ?? '—'}</span><Link href={`/app/fabrication/pieces?id=${b.id}`} className="min-w-0 hover:text-gold"><span className="font-medium">{b.mark}</span>{b.name && <span className="text-muted"> · {b.name}</span>}{b.fix && <span className="block text-[12px] text-danger">{fixText(b.fix)}</span>}</Link><Pill tone={b.fix ? 'danger' : w === 'set' ? 'ok' : w === 'site' ? 'info' : 'muted'}>{b.fix ? tx('Correction') : WAIT_NAME[w]}</Pill></li>; })}</ul></div>}
        </div>
      </SidePanel>);
  }
}
