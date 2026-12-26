import Link from 'next/link';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import DeleteButton from '@/components/DeleteButton';
import { Field, Props, SidePanel } from '@/components/ui';
import type { loadProjects } from '@/lib/design-server';
import { fmtDay, fmtNum } from '@/lib/format';
import { aheadOf, kmText, PROMISE_NAME, type Front, type Parcel, type Vow, type Way } from '@/lib/land';
import { numberInput } from '@/lib/number';
import { tx } from '@/lib/tx';
import { closeFront, dropFront, reportFront, saveFront } from './actions';
import type { SP } from './page';
import { NeedPill, wayText } from './parts';
import { only } from '@/lib/only';

type Projects = Awaited<ReturnType<typeof loadProjects>>;

/** One crew on its way: how far it gets, which parcels it needs, and what was promised on the next stretch. */
export function CrewPanel({ f, w, parcels, off, vows, can, today, back, close, edit, parcelHref, projects }: { f: Front; w: Way; parcels: Parcel[]; off: Set<string>; vows: Vow[]; can: boolean; today: string; back: string; close: string; edit: string; parcelHref: (id: string) => string; projects: Projects }) {
  const ahead = aheadOf(f, w, parcels, off, today), respect = ahead.map((p) => ({ p, vs: vows.filter((v) => v.parcel_id === p.id && !v.done_on && v.kind !== 'pay') })).filter((x) => x.vs.length);
  return (
    <SidePanel wide title={f.name} sub={`${projects.of(f.project_id)?.name ?? ''} · ${kmText(f.km_from)} → ${kmText(f.km_to)}`} close={close} actions={can && <Link href={edit} scroll={false} className="btn-ghost">{tx('Edit')}</Link>}>
      <div className="space-y-5">
        <p className={`text-[14px] ${w.stop && !f.closed_on ? 'font-medium text-danger' : ''}`}>{wayText(f, w, today)}</p>
        {can && !f.closed_on && <form action={reportFront} className="grid grid-cols-1 items-end gap-3 rounded-xl border border-border p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"><input type="hidden" name="id" value={f.id} /><input type="hidden" name="back" value={back} /><p className="text-[12px] text-muted sm:col-span-3">{w.told ? tx('last told on {d}: {km}', { d: fmtDay(w.told), km: kmText(f.at_km!) }) : tx('nobody has told yet')}</p><Field label={tx('Where does it stand?')}><input name="at_km" required defaultValue={kmText(w.here)} className="input tabular-nums" /></Field><Field label={tx('In the evening of')}><DateField name="at_on" max={today} defaultValue={today} required /></Field><button className="btn-gold">{tx('Save')}</button></form>}
        {!f.closed_on && respect.length > 0 && <div className="rounded-xl border border-gold/50 bg-gold/10 px-4 py-3"><p className="mb-1 text-[13px] font-semibold">{tx('To respect on the way of the next two weeks')}</p><ul className="space-y-1 text-[13px]">{respect.flatMap(({ p, vs }) => vs.map((v) => <li key={v.id}><Link href={parcelHref(p.id)} scroll={false} className="hover:text-gold"><b>{p.name}</b> · {PROMISE_NAME[v.kind]}: {v.what}</Link></li>))}</ul></div>}
        {!f.closed_on && <div><p className="mb-1 text-[12px] font-semibold text-muted">{tx('Parcels ahead that are not free')}</p>{w.needs.length ? <ul className="divide-y divide-border/60">{w.needs.slice(0, 15).map((n) => <li key={n.parcel.id}><Link href={parcelHref(n.parcel.id)} scroll={false} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-2 text-[13px] hover:text-gold sm:grid-cols-[minmax(0,1fr)_160px_140px]"><span className="min-w-0"><span className="block font-medium">{n.parcel.name}</span><span className="block text-[12px] text-muted">{kmText(n.km)}{n.parcel.place ? ` · ${n.parcel.place}` : ''}</span></span><span className="col-span-2 row-start-2 text-[12px] text-muted sm:col-span-1 sm:row-start-auto">{tx('needed on {d}', { d: fmtDay(n.on) })}</span><span className="text-end"><NeedPill n={n} p={n.parcel} today={today} /></span></Link></li>)}</ul> : <p className="text-[13px] text-muted">{w.gap ? tx('Every parcel in the list is free.') : tx('Every parcel up to the end is free.')}</p>}{w.needs.length > 15 && <p className="mt-1 text-[12px] text-muted">{tx('and {n} more parcels', { n: w.needs.length - 15 })}</p>}</div>}
        <Props rows={[[tx('Metres in a day'), fmtNum(f.per_day, 0)], [tx('First day'), fmtDay(f.begins_on)], [tx('At this pace it ends on'), f.closed_on ? false : fmtDay(w.ends)], [tx('Finished on'), f.closed_on ? fmtDay(f.closed_on) : false], [tx('Note'), f.note ?? false]]} />
        {can && <div className="flex flex-wrap gap-2 border-t border-border pt-4"><form action={closeFront}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="back" value={back} />{f.closed_on ? <button className="btn-ghost">{tx('Open again')}</button> : <><input type="hidden" name="on" value={today} /><ConfirmButton className="btn-ghost" title={tx('Has this crew finished here?')} message={tx('It then no longer counts for the days on which land is needed.')} confirmLabel={tx('Yes, it has finished')}>{tx('It has finished')}</ConfirmButton></>}</form>
          <form action={dropFront}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="back" value={close} /><DeleteButton what={f.name} className="btn-ghost text-danger">{tx('Delete')}</DeleteButton></form></div>}
      </div>
    </SidePanel>);
}

export function CrewForm({ x, projects, sp, close }: { x?: Front; projects: Projects; sp: SP; close: string }) {
  return (
    <SidePanel wide title={x ? tx('Edit the crew') : tx('Add a crew')} sub={x?.name ?? tx('A crew that moves along the route, and how fast')} close={close}>
      <form action={saveFront} className="grid grid-cols-1 gap-3 sm:grid-cols-2"><input type="hidden" name="p" value={sp.p ?? ''} />
        {x ? <input type="hidden" name="id" value={x.id} /> : <Field label={tx('Project')} required wide><select name="project_id" required defaultValue={sp.p ?? only(projects.live)} className="input"><option value="">—</option>{projects.live.map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></Field>}
        <Field label={tx('Crew')} required wide><input name="name" required maxLength={120} defaultValue={x?.name} placeholder={tx('Earthworks, crew 1')} className="input" /></Field>
        <Field label={tx('From kilometre')} required><input name="km_from" required defaultValue={x ? kmText(x.km_from) : ''} placeholder="24+000" className="input tabular-nums" /></Field><Field label={tx('To kilometre')} required hint={tx('It may also run backwards')}><input name="km_to" required defaultValue={x ? kmText(x.km_to) : ''} placeholder="31+500" className="input tabular-nums" /></Field>
        <Field label={tx('First day')} required><DateField name="begins_on" required defaultValue={x?.begins_on ?? ''} /></Field><Field label={tx('Metres in a day')} required hint={tx('Saturday counts, Sunday and public holidays do not')}><input name="per_day" required inputMode="decimal" defaultValue={numberInput(x?.per_day)} className="input tabular-nums" /></Field>
        <Field label={tx('Note')} wide><textarea name="note" rows={2} maxLength={1000} defaultValue={x?.note ?? ''} className="input" /></Field><button className="btn-gold sm:col-span-2">{tx('Save')}</button></form>
    </SidePanel>);
}
