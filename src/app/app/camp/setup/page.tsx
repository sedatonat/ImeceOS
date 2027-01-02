import { amountInput } from '@/lib/format';
import Link from 'next/link';
import ConfirmButton from '@/components/ConfirmButton';
import { Empty, Field, Section, Select, SidePanel } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { blocks, MEAL_NAME, MEALS, ROOM_KIND, type Camp, type Firm } from '@/lib/camp';
import { loadCamps, loadFirms, loadPrices, loadRooms } from '@/lib/camp-server';
import { loadPeople } from '@/lib/claims-server';
import { loadVendors } from '@/lib/completions-server';
import { numberInput } from '@/lib/number';
import { loadRights } from '@/lib/rights';
import { tx } from '@/lib/tx';
import { PeopleSelect, ProjectSelect } from '../../contracts/parts';
import { PageTitle } from '../../supply-chain/PageTitle';
import { addRooms, saveCamp, saveFirm, savePrices, saveRoom } from '../actions';
import { CampPick, NoCamp } from '../parts';

type SP = { c?: string; new?: string; r?: string };
type Named = { id: string; name: string };

/** Everything that is entered once: the camp, its rooms, the prices and what was agreed with each firm. */
export default async function CampSetup(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const [camps, rights, vendors, people] = await Promise.all([loadCamps(supabase), loadRights(supabase, 'camp'), loadVendors(supabase), loadPeople(supabase)]);
  const can = rights.has('camp.setup.change'), cur = camps.of(sp.c) ?? camps.live[0], [rooms, firms, prices] = cur ? await Promise.all([loadRooms(supabase, cur.id), loadFirms(supabase, cur.id), loadPrices(supabase, cur.id)]) : [[], [], []];
  const url = (o: Partial<SP>) => `/app/camp/setup?${new URLSearchParams(Object.entries({ c: cur?.id, ...o }).filter(([, v]) => v) as [string, string][])}`, room = rooms.find((r) => r.id === sp.r), price = (item: string) => prices.find((p) => p.item === item);
  const itemName = (i: 'bed' | (typeof MEALS)[number]) => (i === 'bed' ? tx('A night in a bed') : MEAL_NAME[i]), kinds = Object.entries(ROOM_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>);
  const campForm = (c?: Camp) => (
    <form action={saveCamp} className="grid grid-cols-1 gap-3 sm:grid-cols-2">{c && <input type="hidden" name="id" value={c.id} />}
      <Field label={tx('Name of the camp')} required><input name="name" required maxLength={80} defaultValue={c?.name} className="input" /></Field>
      <Field label={tx('Project')} required><ProjectSelect list={camps.projects.live} value={c?.project_id} required /></Field>
      <Field label={tx('Where it is')}><input name="place" maxLength={160} defaultValue={c?.place ?? ''} className="input" /></Field>
      <Field label={tx('Camp manager')} hint={tx('Hears about beds nobody uses')}><PeopleSelect name="manager_id" list={people.list} value={c?.manager_id} /></Field>
      <Field label={tx('Caterer')}><Select name="caterer_id" defaultValue={c?.caterer_id ?? ''} className="input"><option value="">—</option>{vendors.list.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select></Field>
      <Field label={tx('The caterer is paid for')}><select name="pay_by" defaultValue={c?.pay_by ?? 'eaten'} className="input"><option value="eaten">{tx('what is eaten')}</option><option value="ordered">{tx('what we order')}</option></select></Field>
      <Field label={tx('Currency')}><Select name="currency" defaultValue={c?.currency ?? 'TRY'} className="input">{['TRY', 'EUR', 'USD'].map((x) => <option key={x}>{x}</option>)}</Select></Field>
      {c && <label className="flex min-h-[44px] items-center gap-2 self-end text-[13px]"><input type="checkbox" name="closed" defaultChecked={!c.is_active} className="h-4 w-4" />{tx('The camp is closed')}</label>}
      <button className="btn-gold sm:col-span-2">{tx('Save')}</button></form>);
  return (
    <div>
      <PageTitle title={tx('Camp set-up')} sub={tx('Entered once: rooms, prices, and what was agreed with the firms')}><CampPick camps={camps} cur={cur?.id} one />{can && camps.list.length > 0 && <Link href={url({ new: '1' })} scroll={false} className="btn-ghost">{tx('New camp')}</Link>}</PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        {!cur ? <NoCamp can={can} /> : !can ? <div className="card"><Empty title={tx('This page is for the camp manager')} text={tx('It needs the permission “Camp: camps, rooms and prices”.')} /></div> : <>
          <Section title={cur.name} sub={camps.job(cur)}>{campForm(cur)}</Section>
          <Section title={tx('Rooms')} sub={rooms.length ? tx('{n} rooms, {b} beds', { n: rooms.length, b: rooms.reduce((a, r) => a + r.beds, 0) }) : tx('No room yet')}>
            <form action={addRooms} className="grid grid-cols-2 items-end gap-3 md:grid-cols-4 xl:grid-cols-7"><input type="hidden" name="camp_id" value={cur.id} />
              <Field label={tx('Building block')} required><input name="block" required maxLength={20} placeholder="A" className="input" /></Field><Field label={tx('From floor')} required><input name="floor_from" required inputMode="numeric" defaultValue={1} className="input" /></Field><Field label={tx('To floor')}><input name="floor_to" inputMode="numeric" defaultValue={2} className="input" /></Field>
              <Field label={tx('Rooms on a floor')} required><input name="rooms" required inputMode="numeric" defaultValue={10} className="input" /></Field><Field label={tx('Beds in a room')} required><input name="beds" required inputMode="numeric" defaultValue={4} className="input" /></Field>
              <Field label={tx('For whom')}><select name="kind" className="input">{kinds}</select></Field><button className="btn-ghost">{tx('Add rooms')}</button></form>
            {rooms.length > 0 && <div className="mt-4 space-y-3 border-t border-border/60 pt-4">{blocks(rooms, []).map((b) => <div key={b.block}><p className="mb-1.5 text-[12px] font-semibold text-muted">{tx('Block {b}', { b: b.block })} · {tx('{n} beds', { n: b.beds })}</p><div className="flex flex-wrap gap-1.5">{b.floors.flatMap((f) => f.rooms).map((r) => <Link key={r.id} href={url({ r: r.id })} scroll={false} title={r.closed ?? undefined} className={`rounded-lg border px-2 py-1 text-[12px] tabular-nums hover:border-gold ${r.closed ? 'border-dashed border-border text-muted line-through' : 'border-border'}`}>{r.code} · {r.beds}</Link>)}</div></div>)}</div>}
          </Section>
          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
            <Section title={tx('Prices')} sub={tx('What it costs us, and what a firm pays, in {c}', { c: cur.currency })}>
              <form action={savePrices}><input type="hidden" name="camp_id" value={cur.id} />
                <div className="overflow-x-auto"><table className="tbl"><thead><tr><th /><th className="!text-end">{tx('Costs us')}</th><th className="!text-end">{tx('The firm pays')}</th></tr></thead><tbody>{(['bed', ...MEALS] as const).map((i) => <tr key={i}><td className="font-medium">{itemName(i)}</td>{(['cost', 'charge'] as const).map((k) => <td key={k}><input name={`${k}_${i}`} inputMode="decimal" defaultValue={amountInput(price(i)?.[k], 6)} aria-label={`${itemName(i)} · ${k === 'cost' ? tx('Costs us') : tx('The firm pays')}`} className="input ms-auto !w-28 text-end tabular-nums" /></td>)}</tr>)}</tbody></table></div>
                <button className="btn-ghost mt-3 w-full">{tx('Save the prices')}</button></form>
            </Section>
            <Section title={tx('Agreed with the firms')} sub={tx('Without a line here a firm pays for the beds and meals it uses')}>
              <ul className="divide-y divide-border/60">{firms.map((f) => <li key={f.vendor_id} className="py-2 first:pt-0"><details><summary className="flex min-h-[36px] cursor-pointer flex-wrap items-center justify-between gap-x-3 text-[13px]"><span className="text-[14px] font-medium">{vendors.name(f.vendor_id)}</span><span className="text-muted">{[tx('{n} beds', { n: f.beds }), f.pays_beds ? tx('pays beds') : null, f.pays_empty ? tx('also empty ones') : null, f.pays_meals ? tx('pays meals') : null].filter(Boolean).join(' · ')}</span></summary><FirmForm camp={cur.id} f={f} /></details></li>)}</ul>
              <details className="mt-3 border-t border-border/60 pt-3" open={!firms.length}><summary className="cursor-pointer text-[13px] text-gold">{tx('Add a firm')}</summary><FirmForm camp={cur.id} vendors={vendors.list.filter((v) => !firms.some((f) => f.vendor_id === v.id))} /></details>
            </Section>
          </div>
        </>}
      </div>
      {sp.new && can && <SidePanel title={tx('New camp')} close={url({})}>{campForm()}</SidePanel>}
      {room && can && <SidePanel title={tx('Room {r}', { r: room.code })} close={url({})}>
        <form action={saveRoom} className="grid grid-cols-1 gap-3 sm:grid-cols-2"><input type="hidden" name="id" value={room.id} /><input type="hidden" name="back" value={url({})} />
          <Field label={tx('Beds in a room')} required><input name="beds" required inputMode="numeric" defaultValue={numberInput(room.beds)} className="input" /></Field><Field label={tx('For whom')}><Select name="kind" defaultValue={room.kind} className="input">{kinds}</Select></Field>
          <Field label={tx('Closed because')} hint={tx('While something is written here nobody can be put into this room.')} wide><input name="closed" maxLength={200} defaultValue={room.closed ?? ''} placeholder={tx('Water leak, waiting for repair')} className="input" /></Field>
          <button className="btn-gold sm:col-span-2">{tx('Save')}</button></form>
        <form action={saveRoom} className="mt-3"><input type="hidden" name="id" value={room.id} /><input type="hidden" name="what" value="delete" /><input type="hidden" name="back" value={url({})} /><ConfirmButton className="btn-ghost" title={tx('Delete the room?')} message={tx('Only a room where nobody has ever slept can be deleted. Close it otherwise.')} confirmLabel={tx('Delete')}>{tx('Delete the room')}</ConfirmButton></form>
      </SidePanel>}
    </div>
  );
}

function FirmForm({ camp, f, vendors }: { camp: string; f?: Firm; vendors?: Named[] }) {
  const box = (name: string, label: string, on: boolean) => <label className="flex min-h-[40px] items-center gap-2 text-[13px]"><input type="checkbox" name={name} defaultChecked={on} className="h-4 w-4" />{label}</label>;
  return (
    <div className="mt-3"><form action={saveFirm} className="grid grid-cols-1 gap-x-3 gap-y-2 sm:grid-cols-2"><input type="hidden" name="camp_id" value={camp} />
      {f ? <input type="hidden" name="vendor_id" value={f.vendor_id} /> : <Field label={tx('Firm')} required><select name="vendor_id" required defaultValue="" className="input"><option value="">—</option>{vendors?.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>}
      <Field label={tx('Beds kept for the firm')}><input name="beds" inputMode="numeric" defaultValue={numberInput(f?.beds ?? 0)} className="input" /></Field>
      {box('pays_beds', tx('Pays for beds'), f?.pays_beds ?? true)}{box('pays_empty', tx('Pays for kept beds that stay empty'), f?.pays_empty ?? false)}{box('pays_meals', tx('Pays for meals'), f?.pays_meals ?? true)}
      <button className="btn-ghost sm:col-span-2">{tx('Save')}</button></form>
      {f && <form action={saveFirm} className="mt-2"><input type="hidden" name="camp_id" value={camp} /><input type="hidden" name="vendor_id" value={f.vendor_id} /><input type="hidden" name="what" value="delete" /><ConfirmButton className="text-[12px] text-danger hover:underline" title={tx('Remove the agreement?')} message={tx('The firm then pays for the beds and meals it uses. People and past charges stay.')} confirmLabel={tx('Remove')}>{tx('Remove the agreement')}</ConfirmButton></form>}</div>);
}
