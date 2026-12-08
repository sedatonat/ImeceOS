import DateField from '@/components/DateField';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { GROUPS, OWNERSHIP, rateLabel, rates } from '@/lib/equipment';
import { Field, Flash, Head, NotInstalled, lookups } from '../../ui';
import { createAsset } from '../../actions';

export const dynamic = 'force-dynamic';

export default async function NewAsset({ searchParams: sp }: { searchParams: { err?: string } }) {
  const { supabase } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  return (
    <div className="min-w-0">
      <Head kicker="filo" title="Yeni ekipman" sub="Kod boş bırakılırsa sınıfa göre verilir (EQ-EXC-0006). İç kira ve bakım aralığı sınıftan gelir, kartta değiştirilebilir. Kiralık ekipmanı Dış kiralama ekranından açmak sözleşmeyi de bağlar.">
        <Link href="/app/equipment/rentals" className="btn-ghost">Dış kiralama</Link>
      </Head>
      <Flash sp={sp} />
      <form action={createAsset} className="grid max-w-5xl gap-4 p-6 lg:grid-cols-2">
        <section className="card space-y-3 p-4">
          <p className="font-semibold">Kimlik</p>
          <Field l="Sınıf"><select name="class_code" required className="input">{Object.entries(GROUPS).map(([g, gl]) => <optgroup key={g} label={gl}>{L.classes.filter((c: any) => c.grp === g).map((c: any) => <option key={c.code} value={c.code}>{c.code} · {c.name} — {rateLabel(rates({}, c))}</option>)}</optgroup>)}</select></Field>
          <div className="grid grid-cols-2 gap-2"><Field l="Kod (boş: otomatik)"><input name="code" className="input" placeholder="EQ-EXC-0006" /></Field><Field l="Mülkiyet"><select name="ownership" className="input">{Object.entries(OWNERSHIP).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field></div>
          <Field l="Tanım"><input name="name" required className="input" placeholder="Paletli ekskavatör 30 t" /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field l="Marka"><input name="make" className="input" /></Field><Field l="Model"><input name="model" className="input" /></Field>
            <Field l="Yıl"><input name="year" inputMode="numeric" className="input" /></Field><Field l="Kapasite"><input name="capacity" className="input" placeholder="30 t · 1,6 m³" /></Field>
            <Field l="Seri / şasi no"><input name="serial_no" className="input" /></Field><Field l="Plaka"><input name="plate" className="input" /></Field>
          </div>
          <Field l="Sahibi (kiralık / taşeron)"><select name="vendor_id" className="input"><option value="">— özmal —</option>{L.vendors.map((v: any) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
        </section>
        <section className="card space-y-3 p-4">
          <p className="font-semibold">Sayaç · finans · takip</p>
          <div className="grid grid-cols-2 gap-2">
            <Field l="Çalışma saati sayacı"><input name="hour_meter" inputMode="decimal" className="input" /></Field><Field l="Kilometre"><input name="odometer" inputMode="decimal" className="input" /></Field>
            <Field l="Alım tarihi"><DateField name="purchase_date" className="input" /></Field><Field l="Alım bedeli"><input name="purchase_cost" inputMode="decimal" className="input" /></Field>
            <Field l="Para birimi"><select name="currency" className="input" defaultValue="EUR">{['EUR', 'USD', 'TRY'].map((c) => <option key={c}>{c}</option>)}</select></Field><Field l="Yard"><input name="yard" className="input" defaultValue="Tuzla merkez yard" /></Field>
            <Field l="Telematik no (OEM)"><input name="telematics_id" className="input" /></Field><Field l="Takip cihazı (TRK-…)"><input name="tracker_code" className="input" /></Field>
          </div>
          <Field l="Not"><textarea name="note" rows={3} className="input" /></Field>
          <button className="btn-gold w-full">Ekipmanı aç</button>
        </section>
      </form>
    </div>
  );
}
