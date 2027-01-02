import { amountInput } from '@/lib/format';
import { canWrite } from '@/lib/rights';
import { tx, sys } from '@/lib/tx';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { BASIS, CERT, DOC_TYPE, GROUPS, rateLabel, rates } from '@/lib/equipment';
import { Field, Head, NotInstalled, lookups } from '../ui';
import { Select, May } from '@/components/ui';
import { saveClass, saveSettings } from '../actions';
import { numberInput } from '@/lib/number';

export const dynamic = 'force-dynamic';

/** Department settings: per class internal rent, maintenance interval, statutory check interval, mandatory documents and daily checklist. */
export default async function Settings(props: { searchParams: Promise<{ c?: string; ok?: string; err?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['@equipment']);
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const [st, tm] = await Promise.all([supabase.from('eq_settings').select('*'), supabase.from('teams').select('code, name, scope').eq('department', 'EQUIPMENT').order('code')]);
  const S = Object.fromEntries((st.data ?? []).map((x: any) => [x.key, x.value]));
  const c = L.cls[sp.c ?? ''] ?? L.classes[0];
  return (
    <div className="min-w-0">
      <Head kicker={tx('settings')} title={tx('Plant & Equipment settings')} sub={tx('A rate change applies only to new assignments: an open assignment keeps the rate at the time of assignment (no surprises for the project budget).')} />
      <div className="grid grid-cols-1 gap-6 p-4 sm:p-6 xl:grid-cols-[300px_minmax(0,1fr)_320px]">
        <nav className="card h-fit p-2">{Object.entries(GROUPS).map(([g, gl]) => (
          <div key={g} className="mb-2"><p className="kicker px-2 py-1">{gl}</p>{L.classes.filter((x: any) => x.grp === g).map((x: any) => (
            <Link key={x.code} href={`?c=${x.code}`} className={`flex justify-between rounded-lg px-2 py-1.5 text-[13px] ${x.code === c?.code ? 'bg-surface-2 font-semibold' : 'hover:bg-surface-2'}`}><span>{x.code} · {x.name}</span><span className="text-[11px] text-muted">{rateLabel(rates({}, x))}</span></Link>))}</div>))}</nav>
        {c && (
          <May write={may('@equipment')}><form action={saveClass.bind(null, c.code)} className="card space-y-3 p-4">
            <p className="font-semibold">{c.code} · {c.name}</p>
            <div className="grid gap-2 md:grid-cols-3">
              <Field l={tx('Name')} className="md:col-span-2"><input name="name" defaultValue={c.name} className="input" /></Field>
              <Field l={tx('Rent basis')}><Select name="charge_basis" defaultValue={c.charge_basis} className="input">{['HOUR', 'DAY', 'MONTH'].map((k) => <option key={k} value={k}>{BASIS[k]}</option>)}</Select></Field>
              <Field l={tx('Hourly')}><input inputMode="decimal" name="rate_hour" defaultValue={amountInput(c.rate_hour, 6)} className="input" /></Field><Field l={tx('Standby / h')}><input inputMode="decimal" name="rate_standby_hour" defaultValue={amountInput(c.rate_standby_hour, 6)} className="input" /></Field><Field l={tx('Shift hours (utilisation)')}><input inputMode="decimal" name="shift_hours" defaultValue={amountInput(c.shift_hours, 6)} className="input" /></Field>
              <Field l={tx('Daily')}><input inputMode="decimal" name="rate_day" defaultValue={amountInput(c.rate_day, 6)} className="input" /></Field><Field l={tx('Monthly')}><input inputMode="decimal" name="rate_month" defaultValue={amountInput(c.rate_month, 6)} className="input" /></Field><Field l={tx('Currency')}><input disabled value={c.currency} className="input" /></Field>
              <Field l={tx('PM interval (hours)')}><input inputMode="decimal" name="pm_hours" defaultValue={amountInput(c.pm_hours, 6)} className="input" /></Field><Field l={tx('PM interval (days)')}><input inputMode="numeric" name="pm_days" defaultValue={numberInput(c.pm_days)} className="input" /></Field><Field l={tx('Statutory periodic check (months)')}><input inputMode="numeric" name="periodic_months" defaultValue={numberInput(c.periodic_months)} className="input" /></Field>
            </div>
            <Field l={tx('Operator certificate required')}><Select name="operator_cert" defaultValue={c.operator_cert ?? ''} className="input"><option value="">{tx('Not needed')}</option>{Object.entries(CERT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <div><span className="label">{tx('Mandatory documents (lock if missing / expired)')}</span><div className="grid gap-1 sm:grid-cols-2">{Object.entries(DOC_TYPE).filter(([k]) => !['OPERATOR_CERT', 'OTHER', 'MANUAL', 'WARRANTY'].includes(k)).map(([k, l]) => (
              <label key={k} className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="required_docs" value={k} defaultChecked={(c.required_docs ?? []).includes(k)} /> {l}</label>))}</div></div>
            <Field l={tx('Daily checklist (one item per line)')}><textarea name="checklist" rows={7} defaultValue={c.checklist.join('\n')} className="input" /></Field>
            <p className="text-[11px] text-muted">{tx("Statutory inspection intervals and scope must be verified with your company's HSE unit against Annex III of the Turkish regulation on health and safety in the use of work equipment and the relevant standard; the values here are defaults.")}</p>
            <button className="btn-gold">{tx('Save class')}</button>
          </form></May>
        )}
        <div className="space-y-4">
          <May write={may('@equipment')}><form action={saveSettings} className="card space-y-2 p-4">
            <p className="font-semibold">{tx('General')}</p>
            <div className="grid grid-cols-2 gap-2"><Field l={tx('Fuel price / lt')}><input inputMode="decimal" name="fuel_amount" defaultValue={amountInput(S.fuel_price?.amount, 6)} className="input" /></Field><Field l={tx('Ccy.')}><input name="fuel_currency" defaultValue={S.fuel_price?.currency ?? 'EUR'} className="input" /></Field></div>
            <Field l={tx('Document warning window (days)')}><input inputMode="numeric" name="expiry_warn_days" defaultValue={numberInput(S.expiry_warn_days ?? 30)} className="input" /></Field>
            <div className="grid grid-cols-2 gap-2"><Field l={tx('Idle: last N days')}><input inputMode="numeric" name="idle_days" defaultValue={numberInput(S.idle_rule?.days ?? 7)} className="input" /></Field><Field l={tx('below avg. h / day')}><input inputMode="decimal" name="idle_avg" defaultValue={amountInput(S.idle_rule?.avg_hours ?? 2, 6)} className="input" /></Field></div>
            <button className="btn-gold w-full">{tx('Save')}</button>
          </form></May>
          <section className="card space-y-2 p-4 text-[13px]">
            <p className="font-semibold">{tx('Department teams')}</p>
            <p className="text-muted">{tx('Write access to fleet, rates, maintenance, documents and internal charges belongs to members of these teams and admins (O-01: head office + project team). Other users do requisitions, usage, inspections, breakdown reports and tool custody.')}</p>
            <ul>{(tm.data ?? []).map((x: any) => <li key={x.code}>· <b>{x.code}</b> {x.name} <span className="text-muted">({x.scope === 'central' ? tx('head office') : tx('project')})</span></li>)}</ul>
            <Link href="/app/teams" className="text-gold">{tx('Edit team members')} →</Link>
          </section>
        </div>
      </div>
    </div>
  );
}
