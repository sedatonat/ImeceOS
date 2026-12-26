import Link from 'next/link';
import type { SupabaseClient } from '@supabase/supabase-js';
import DateField from '@/components/DateField';
import DeleteButton from '@/components/DeleteButton';
import Files from '@/components/Files';
import { Field, Pill, Props, SidePanel, Timeline, MoreFields, Select } from '@/components/ui';
import { loadPeople } from '@/lib/claims-server';
import type { loadProjects } from '@/lib/design-server';
import { fmtDay, fmtMoney, fmtNum } from '@/lib/format';
import { HOW_NAME, HOWS, kmText, MOOD_NAME, PROMISE_NAME, SIDE_NAME, SIDES, STATE_NAME, STATE_TONE, STATES, TALK_NAME, USE_NAME, USES, vowState, type Mood, type Need, type Front, type Parcel, type TalkKind, type Vow } from '@/lib/land';
import { loadOwners, loadTalks } from '@/lib/land-server';
import { numberInput } from '@/lib/number';
import { tx } from '@/lib/tx';
import { dropOwner, dropParcel, pasteParcels, saveOwner, saveParcel, saveTalk } from './actions';
import type { SP } from './page';
import { span } from './parts';
import { VowPill } from './promises/parts';
import { only } from '@/lib/only';

type Projects = Awaited<ReturnType<typeof loadProjects>>;

/** One parcel: when it is needed, who owns it, what was said, what was promised. */
export async function ParcelPanel({ x, need, can, sees, vowRight, today, back, close, edit, projects, supabase }: { x: Parcel; need?: Need & { front: Front }; can: boolean; sees: boolean; vowRight: boolean; today: string; back: string; close: string; edit: string; projects: Projects; supabase: SupabaseClient }) {
  const [owners, talks, { data: vows }, people] = await Promise.all([sees ? loadOwners(supabase, x.id).then((m) => m.get(x.id) ?? []) : [], sees ? loadTalks(supabase, x.id) : [], supabase.from('la_promises').select('id, kind, what, amount, currency, due_on, done_on').eq('parcel_id', x.id).order('done_on', { nullsFirst: true }).order('due_on').order('id').limit(100), loadPeople(supabase)]);
  const open = x.state !== 'free' && x.state !== 'back', unsigned = owners.filter((o) => !o.signed_on), next = talks.find((t) => t.next_on && t.next_on >= today)?.next_on;
  const says = !open ? (x.state === 'free' ? tx('The crew may enter since {d}.', { d: fmtDay(x.free_on) }) + (x.until_on ? ` ${tx('It has to go back by {d}.', { d: fmtDay(x.until_on) })}` : '') : tx('It was given back.'))
    : !need ? tx('No crew is on its way to this parcel.') : need.stop ? (need.on <= today ? tx('The crew “{c}” stands in front of it since {d}.', { c: need.front.name, d: fmtDay(need.on) }) : need.days ? tx('The crew “{c}” gets here on {d}. The land is expected on {e}: the crew would stand still for {n} working days.', { c: need.front.name, d: fmtDay(need.on), e: fmtDay(x.expected_on), n: need.days }) : tx('The crew “{c}” gets here on {d}, and no day is known for the land.', { c: need.front.name, d: fmtDay(need.on) }))
    : tx('The crew “{c}” gets here on {d}. The land is expected before that, on {e}.', { c: need.front.name, d: fmtDay(need.on), e: fmtDay(x.expected_on) });
  return (
    <SidePanel wide title={x.name} sub={[projects.of(x.project_id)?.name, x.place, span(x)].filter(Boolean).join(' · ')} close={close} actions={can && <Link href={edit} scroll={false} className="btn-ghost">{tx('Edit')}</Link>}>
      <div className="space-y-5">
        <div className="space-y-2"><div className="flex flex-wrap items-center gap-2"><Pill tone={STATE_TONE[x.state]}>{STATE_NAME[x.state]}</Pill>{next && <span className="text-[13px] text-muted">{tx('next talk on {d}', { d: fmtDay(next) })}</span>}</div><p className={`text-[14px] ${open && need?.stop ? 'font-medium text-danger' : ''}`}>{says}</p></div>
        {can && <details open={open} className="rounded-xl border border-border p-4"><summary className="cursor-pointer text-[14px] font-semibold">{tx('Enter a talk or a new state')}</summary>
          <form action={saveTalk} data-reset className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3"><input type="hidden" name="id" value={x.id} /><input type="hidden" name="back" value={back} />
            <Field label={tx('Day')}><DateField name="on" max={today} defaultValue={today} /></Field><Field label={tx('Kind of talk')}><select name="kind" defaultValue="visit" className="input">{(Object.keys(TALK_NAME) as TalkKind[]).map((k) => <option key={k} value={k}>{TALK_NAME[k]}</option>)}</select></Field><Field label={tx('How did it go?')}><select name="mood" defaultValue="good" className="input">{(Object.keys(MOOD_NAME) as Mood[]).map((k) => <option key={k} value={k}>{MOOD_NAME[k]}</option>)}</select></Field>
            <Field label={tx('What was said')} required wide><textarea name="note" rows={2} required maxLength={1000} className="input" /></Field>
            <Field label={tx('The parcel is now')}><select name="state" defaultValue="" className="input"><option value="">{tx('as before: {s}', { s: STATE_NAME[x.state] })}</option>{STATES.filter((s) => s !== x.state).map((s) => <option key={s} value={s}>{STATE_NAME[s]}</option>)}</select></Field>
            <Field label={tx('The crew may enter on')} hint={tx('Expected day')}><DateField name="expected_on" defaultValue={x.expected_on ?? ''} /></Field><Field label={tx('Next talk on')}><DateField name="next_on" /></Field>
            {unsigned.length > 0 && <fieldset className="space-y-1 text-[13px] sm:col-span-3"><legend className="mb-1 text-[12px] text-muted">{tx('Who signed on this day?')}</legend>{unsigned.map((o) => <label key={o.id} className="flex items-center gap-2"><input type="checkbox" name="signed" value={o.id} />{o.name}{o.share ? <span className="text-muted">{o.share}</span> : null}</label>)}</fieldset>}
            <button className="btn-gold sm:col-span-3">{tx('Save')}</button></form></details>}
        {(vows?.length || vowRight) ? <div><p className="mb-1 text-[12px] font-semibold text-muted">{tx('What was promised here')}</p>{vows?.length ? <ul className="divide-y divide-border/60">{(vows as Vow[]).map((v) => <li key={v.id}><Link href={`/app/land/promises?p=${x.project_id}&id=${v.id}`} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-[13px] hover:text-gold"><span className="min-w-0"><span className="block font-medium">{v.what}</span><span className="block text-[12px] text-muted">{PROMISE_NAME[v.kind]}{v.amount ? ` · ${fmtMoney(v.amount)} ${v.currency}` : ''}{v.due_on ? ` · ${fmtDay(v.due_on)}` : ''}</span></span><VowPill s={vowState(v, today)} v={v} today={today} /></Link></li>)}</ul> : <p className="text-[13px] text-muted">{tx('Nothing is entered.')}</p>}
          {vowRight && <Link href={`/app/land/promises?p=${x.project_id}&new=1&parcel=${x.id}`} className="mt-2 inline-block text-[13px] text-gold hover:underline">{tx('Enter a promise')}</Link>}</div> : null}
        {sees && <div><p className="mb-1 text-[12px] font-semibold text-muted">{tx('Owners')}</p>
          {owners.length > 0 && <ul className="divide-y divide-border/60">{owners.map((o) => <li key={o.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 text-[13px]"><span className="min-w-0"><span className="block font-medium">{o.name}{o.share ? <span className="font-normal text-muted"> · {o.share}</span> : null}</span>{o.phone && <a href={`tel:${o.phone.replace(/[^\d+]/g, '')}`} className="text-[12px] text-gold hover:underline">{o.phone}</a>}</span><span className="flex items-center gap-3">{o.signed_on ? <Pill tone="ok">{tx('signed on {d}', { d: fmtDay(o.signed_on) })}</Pill> : <Pill>{tx('not signed')}</Pill>}{can && <form action={dropOwner}><input type="hidden" name="id" value={o.id} /><input type="hidden" name="back" value={back} /><DeleteButton what={o.name} className="text-[12px] text-danger">{tx('Delete')}</DeleteButton></form>}</span></li>)}</ul>}
          {can && <details className="mt-2" open={!owners.length}><summary className="cursor-pointer text-[13px] text-gold">{tx('Add an owner')}</summary><form action={saveOwner} data-reset className="mt-2 grid grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_90px_auto]"><input type="hidden" name="parcel_id" value={x.id} /><input type="hidden" name="back" value={back} /><Field label={tx('Name')} required><input name="name" required maxLength={160} className="input" /></Field><Field label={tx('Phone')}><input name="phone" type="tel" maxLength={40} className="input" /></Field><Field label={tx('Share')}><input name="share" maxLength={20} placeholder="1/2" className="input" /></Field><button className="btn-ghost">{tx('Add')}</button></form></details>}</div>}
        <Props rows={[[tx('Kilometre'), span(x) ? `${span(x)} · ${SIDE_NAME[x.side]}` : tx('beside the route')], [tx('Area (m²)'), x.area_m2 ? fmtNum(x.area_m2, 0) : false], [tx('Used as'), USE_NAME[x.used_as]], [tx('How we get it'), HOW_NAME[x.how]], [tx('Expected on'), open && x.expected_on ? fmtDay(x.expected_on) : false], [tx('Open to the crew since'), x.free_on ? fmtDay(x.free_on) : false], [tx('Back by'), x.until_on ? fmtDay(x.until_on) : false], [tx('Note'), x.note ?? false]]} />
        {sees && <div><p className="mb-2 text-[12px] font-semibold text-muted">{tx('Title deed, agreement, photos')}</p><Files supabase={supabase} type="la_parcel" id={x.id} back={back} can={can} /></div>}
        {talks.length > 0 && <div><p className="mb-3 text-[12px] font-semibold text-muted">{tx('Talks')}</p><Timeline items={talks.map((t) => ({ when: fmtDay(t.on_day), who: people.name(t.by_user), tone: t.mood === 'hard' ? 'danger' as const : t.mood === 'good' ? 'ok' as const : 'muted' as const, text: `${TALK_NAME[t.kind]}: ${t.note}${t.state ? ` → ${STATE_NAME[t.state]}` : ''}` }))} /></div>}
      </div>
    </SidePanel>);
}

export function ParcelForm({ x, projects, sp, sees, close }: { x?: Parcel; projects: Projects; sp: SP; sees: boolean; close: string }) {
  return (
    <SidePanel wide title={x ? tx('Edit the parcel') : tx('Add a parcel')} sub={x?.name ?? tx('Also a yard, a spoil area or an access road beside the route')} close={close}>
      <form action={saveParcel} className="grid grid-cols-1 gap-3 sm:grid-cols-2"><input type="hidden" name="p" value={sp.p ?? ''} />
        {x ? <input type="hidden" name="id" value={x.id} /> : <Field label={tx('Project')} required wide><select name="project_id" required defaultValue={sp.p ?? only(projects.live)} className="input"><option value="">—</option>{projects.live.map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></Field>}
        <Field label={tx('Block / parcel')} required><input name="name" required maxLength={60} defaultValue={x?.name} placeholder="112/7" className="input" /></Field><Field label={tx('Village or district')}><input name="place" maxLength={120} defaultValue={x?.place ?? ''} className="input" /></Field>
        <Field label={tx('From kilometre')} hint={tx('Empty: it lies beside the route')}><input name="km_from" defaultValue={x?.km_from === null || !x ? '' : kmText(x.km_from)} placeholder="24+350" className="input tabular-nums" /></Field><Field label={tx('To kilometre')}><input name="km_to" defaultValue={x?.km_to === null || !x ? '' : kmText(x.km_to)} placeholder="24+780" className="input tabular-nums" /></Field>
        <Field label={tx('Area (m²)')}><input name="area_m2" inputMode="decimal" defaultValue={numberInput(x?.area_m2)} className="input tabular-nums" /></Field>
        <Field label={tx('How we get it')}><select name="how" defaultValue={x?.how ?? 'buy'} className="input">{HOWS.map((k) => <option key={k} value={k}>{HOW_NAME[k]}</option>)}</select></Field>
        {!x && <Field label={tx('The crew may enter on')} hint={tx('Expected day')}><DateField name="expected_on" /></Field>}
        {!x && sees && <><Field label={tx('Land owner')}><input name="owner" maxLength={160} className="input" /></Field><Field label={tx('Phone')}><input name="phone" type="tel" maxLength={40} className="input" /></Field></>}
        <MoreFields what={[tx('Side'), tx('Used as'), tx('Has to go back by'), tx('Note')].join(', ')}>
          <Field label={tx('Side')}><select name="side" defaultValue={x?.side ?? 'both'} className="input">{SIDES.map((k) => <option key={k} value={k}>{SIDE_NAME[k]}</option>)}</select></Field>
          <Field label={tx('Used as')}><select name="used_as" defaultValue={x?.used_as ?? 'field'} className="input">{USES.map((k) => <option key={k} value={k}>{USE_NAME[k]}</option>)}</select></Field>
          <Field label={tx('Has to go back by')} hint={tx('Rented land only')}><DateField name="until_on" defaultValue={x?.until_on ?? ''} /></Field>
          <Field label={tx('Note')} hint={tx('Everybody in the company can read this note.')} wide><textarea name="note" rows={2} maxLength={1000} defaultValue={x?.note ?? ''} className="input" /></Field>
        </MoreFields>
        <button className="btn-gold sm:col-span-2">{tx('Save')}</button></form>
      {x && <form action={dropParcel} className="mt-4 border-t border-border pt-4"><input type="hidden" name="id" value={x.id} /><input type="hidden" name="back" value={close.replace(/[?&]id=[^&]*/, '')} /><DeleteButton what={x.name} whole className="text-[13px] text-danger">{tx('Delete')}</DeleteButton></form>}
    </SidePanel>);
}

export function PasteForm({ projects, project, close }: { projects: Projects; project?: string; close: string }) {
  return (
    <SidePanel wide title={tx('Paste a parcel list')} sub={tx('As the land register or the expropriation plan gives it')} close={close}>
      <form action={pasteParcels} className="space-y-4">
        <Field label={tx('Project')} required><Select name="project_id" required defaultValue={project ?? only(projects.live)} className="input"><option value="">—</option>{projects.live.map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</Select></Field>
        <Field label={tx('Copy the list from Excel and paste it here')} hint={tx('Columns that are understood: block, parcel, village, from km, to km, side, area, use, how, owner, phone, share, expected, note. Without a title row they are read in this order: parcel, village, from km, to km, area, owner, phone, expected.')}><textarea name="text" rows={14} required className="input font-mono text-[12px]" placeholder={tx('Block\tParcel\tVillage\tFrom km\tTo km\tArea\tOwner\tExpected\n112\t7\tYeşilova\t24+350\t24+780\t18600\tHasan Örnek\t15.01.2027')} /></Field>
        <ul className="list-disc space-y-1 ps-5 text-[12px] text-muted"><li>{tx('The same parcel on several rows: one parcel with several owners.')}</li><li>{tx('A parcel that is already in the list is brought up to date; empty cells change nothing.')}</li><li>{tx('Its state is not changed. That is done with a talk, so that everybody can see why.')}</li></ul>
        <button className="btn-gold w-full">{tx('Add')}</button></form>
    </SidePanel>);
}
