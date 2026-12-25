import { MoreFields } from '@/components/ui';
import { tx } from '@/lib/tx';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { GROUPS, OWNERSHIP, rateLabel, rates } from '@/lib/equipment';
import { Field, Head, NotInstalled, lookups } from '../../ui';
import { createAsset } from '../../actions';

export const dynamic = 'force-dynamic';

export default async function NewAsset({ searchParams: sp }: { searchParams: { err?: string } }) {
  const { supabase } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  return (
    <div className="min-w-0">
      <Head kicker={tx('fleet')} title={tx('New equipment')} sub={tx('If the code is left empty it is assigned by class (EQ-EXC-0006). Internal rent and maintenance interval come from the class and can be changed on the card. Opening rented equipment from the External rental screen also links the contract.')}>
        <Link href="/app/equipment/rentals" className="btn-ghost">{tx('External rental')}</Link>
      </Head>
      <form action={createAsset} className="grid max-w-5xl gap-4 p-6 lg:grid-cols-2">
        <section className="card space-y-3 p-4">
          <p className="font-semibold">{tx('Identity')}</p>
          <Field l={tx('Class')}><select name="class_code" required className="input">{Object.entries(GROUPS).map(([g, gl]) => <optgroup key={g} label={gl}>{L.classes.filter((c: any) => c.grp === g).map((c: any) => <option key={c.code} value={c.code}>{c.code} · {c.name} — {rateLabel(rates({}, c))}</option>)}</optgroup>)}</select></Field>
          <div className="grid grid-cols-2 gap-2"><Field l={tx('Code (empty: automatic)')}><input name="code" className="input" placeholder="EQ-EXC-0006" /></Field><Field l={tx('Ownership')}><select name="ownership" className="input">{Object.entries(OWNERSHIP).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field></div>
          <Field l={tx('Item name')}><input name="name" required className="input" placeholder={tx('Crawler excavator 30 t')} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field l={tx('Make')}><input name="make" className="input" /></Field><Field l="Model"><input name="model" className="input" /></Field>
            <Field l={tx('Year')}><input name="year" inputMode="numeric" className="input" /></Field><Field l={tx('Capacity')}><input name="capacity" className="input" placeholder={tx('30 t · 1.6 m³')} /></Field>
            <Field l={tx('Serial / chassis no.')}><input name="serial_no" className="input" /></Field><Field l={tx('Licence plate')}><input name="plate" className="input" /></Field>
          </div>
          <Field l={tx('Owner (rented / subcontractor)')}><select name="vendor_id" className="input"><option value="">— {tx('owned')} —</option>{L.vendors.map((v: any) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
        </section>
        <section className="card space-y-3 p-4">
          <p className="font-semibold">{tx('Meter · finance · tracking')}</p>
          <div className="grid grid-cols-2 gap-2">
            <Field l={tx('Hour meter')}><input name="hour_meter" inputMode="decimal" className="input" /></Field>
            <Field l={tx('Yard')}><input name="yard" className="input" defaultValue={tx('Tuzla central yard')} /></Field>
            <MoreFields what={[tx('Odometer (km)'), tx('Purchase date'), tx('Purchase price'), tx('Currency'), tx('Telematics no. (OEM)'), tx('Tracker (TRK-…)')].join(', ')}>
              <Field l={tx('Odometer (km)')}><input name="odometer" inputMode="decimal" className="input" /></Field>
              <Field l={tx('Purchase date')}><DateField name="purchase_date" className="input" /></Field>
              <Field l={tx('Purchase price')}><input name="purchase_cost" inputMode="decimal" className="input" /></Field>
              <Field l={tx('Currency')}><select name="currency" className="input" defaultValue="EUR">{['EUR', 'USD', 'TRY'].map((c) => <option key={c}>{c}</option>)}</select></Field>
              <Field l={tx('Telematics no. (OEM)')}><input name="telematics_id" className="input" /></Field>
              <Field l={tx('Tracker (TRK-…)')}><input name="tracker_code" className="input" /></Field>
            </MoreFields>
          </div>
          <Field l={tx('Note')}><textarea name="note" rows={3} className="input" /></Field>
          <button className="btn-gold w-full">{tx('Create equipment')}</button>
        </section>
      </form>
    </div>
  );
}
