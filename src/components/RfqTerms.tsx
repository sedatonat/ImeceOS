import { Select } from './ui';
import DateField from '@/components/DateField';
import CodePicker from '@/components/CodePicker';
import { displayName } from '@/lib/session';
import { INCOTERM_CODES } from '@/lib/incoterms';
import { TIME_ZONES, utcToZoned } from '@/lib/tz';
import type { ProcLookups } from '@/lib/lookups';
import { tx, sys } from '@/lib/tx';

/** Company, job, closing times, contacts, delivery, instructions and payment terms of an RFQ. */
export default function RfqTerms({ lk, divisions, commodities, r, locked = false }: { lk: ProcLookups; divisions: { code: string; name: string }[]; commodities: { code: string; name: string }[]; r?: any; locked?: boolean }) {
  const zone = r?.time_zone ?? 'Europe/Istanbul';
  const box = 'grid gap-3 sm:col-span-full sm:grid-cols-3';
  const L = ({ t, children, wide }: { t: string; children: React.ReactNode; wide?: boolean }) => <label className={`text-[11px] text-muted ${wide ? 'sm:col-span-full' : ''}`}>{t}{children}</label>;
  const person = (name: string, value?: string | null) => <select name={name} defaultValue={value ?? ''} className="input"><option value="">—</option>{lk.people.map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}</select>;
  return (
    <>
      <div className={box}>
        {L({ t: tx('Purchasing company'), children: <Select name="company_id" defaultValue={r?.company_id ?? ''} className="input"><option value="">—</option>{lk.companies.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select> })}
        {L({ t: tx('Job number'), children: <Select name="job_number_id" defaultValue={r?.job_number_id ?? ''} className="input"><option value="">—</option>{lk.jobs.map((j: any) => <option key={j.id} value={j.id}>{j.alias ? `${j.job_no} · ${j.alias}` : j.job_no}</option>)}</Select> })}
        {L({ t: tx('Division (Div)'), children: <Select name="division" defaultValue={r?.division ?? ''} className="input"><option value="">—</option>{divisions.map((d) => <option key={d.code} value={d.code}>{d.code} · {sys(d.name)}</option>)}</Select> })}
        {L({ t: tx('Commodity'), children: <CodePicker name="commodity" defaultValue={r?.commodity} codes={commodities.map((c) => ({ code: c.code, name: sys(c.name) }))} /> })}
        {L({ t: tx('Originator'), children: person('originator', r?.originator) })}
        {L({ t: tx('Contact to'), children: person('contact_to', r?.contact_to) })}
        {L({ t: tx('Contact CC'), wide: true, children: <><input type="hidden" name="contact_cc_on" value="1" /><Select name="contact_cc" multiple size={4} defaultValue={r?.contact_cc ?? []} className="input">{lk.people.map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}</Select></> })}
      </div>
      <p className="kicker sm:col-span-full">{tx('Closing')}</p>
      <div className={box}>
        {L({ t: tx('Time zone'), children: <select name="time_zone" defaultValue={zone} disabled={locked} className="input">{TIME_ZONES().map((z) => <option key={z}>{z}</option>)}</select> })}
        {L({ t: tx('Q&A closure date and time'), children: <input type="datetime-local" name="qa_close_at" defaultValue={utcToZoned(r?.qa_close_at, zone) || (r?.qa_deadline ? `${r.qa_deadline}T23:59` : '')} disabled={locked} className="input" /> })}
        {L({ t: tx('Commercial bid closure date and time'), children: <input type="datetime-local" name="bid_close_at" defaultValue={utcToZoned(r?.bid_close_at, zone) || (r?.due_date ? `${r.due_date}T23:59` : '')} disabled={locked} className="input" /> })}
        <label className="flex items-center gap-2 text-[13px] sm:col-span-full"><input type="hidden" name="sealed_bid_on" value="1" /><input type="checkbox" name="sealed_bid" defaultChecked={!!r?.sealed_bid} />{tx('Sealed bid: prices are hidden from everyone until the bid closure')}</label>
      </div>
      <p className="kicker sm:col-span-full">{tx('Delivery')}</p>
      <div className={box}>
        {L({ t: tx('Incoterms'), children: <Select name="incoterm_code" defaultValue={r?.incoterm_code ?? ''} className="input"><option value="">—</option>{INCOTERM_CODES.map((c) => <option key={c}>{c}</option>)}</Select> })}
        {L({ t: tx('Country'), children: <><input name="country" list="rfq-country" defaultValue={r?.country ?? ''} autoComplete="off" className="input" /><datalist id="rfq-country">{lk.countries.map((c) => <option key={c} value={c} />)}</datalist></> })}
        {L({ t: tx('City'), children: <><input name="city" list="rfq-city" defaultValue={r?.city ?? ''} autoComplete="off" className="input" /><datalist id="rfq-city">{lk.cities.map((c) => <option key={c} value={c} />)}</datalist></> })}
        {L({ t: tx('Delivery address'), wide: true, children: <textarea name="delivery_address" rows={2} defaultValue={r?.delivery_address ?? ''} className="input" /> })}
        {L({ t: tx('Latest delivery date'), children: <DateField name="latest_delivery_date" defaultValue={r?.latest_delivery_date ?? ''} className="input" /> })}
        <label className="flex items-center gap-2 text-[13px]"><input type="hidden" name="allow_partial_delivery_on" value="1" /><input type="checkbox" name="allow_partial_delivery" defaultChecked={!!r?.allow_partial_delivery} />{tx('Allow partial delivery')}</label>
      </div>
      <label className="text-[11px] text-muted sm:col-span-full">{tx('Instructions to bidders')}<textarea name="instructions" rows={5} defaultValue={r?.instructions ?? ''} className="input" /></label>
      <p className="kicker sm:col-span-full">{tx('Payment')}</p>
      <div className={box}>
        {L({ t: tx('Payment terms'), children: <input name="payment_terms" defaultValue={r?.payment_terms ?? ''} className="input" /> })}
        {L({ t: tx('Pricing type'), children: <><input name="pricing_type" list="rfq-pricing" defaultValue={r?.pricing_type ?? 'Firm & Fixed'} autoComplete="off" className="input" /><datalist id="rfq-pricing"><option value="Firm & Fixed" /></datalist></> })}
        {L({ t: tx('Price validity'), children: <DateField name="price_validity" defaultValue={r?.price_validity ?? ''} className="input" /> })}
        {L({ t: tx('Currency'), children: <Select name="currency" defaultValue={r?.currency ?? ''} className="input"><option value="">—</option>{lk.currencies.map((c) => <option key={c}>{c}</option>)}</Select> })}
        {L({ t: tx('Bonds, guarantees and warranties'), wide: true, children: <textarea name="bonds_warranties" rows={2} defaultValue={r?.bonds_warranties ?? ''} className="input" /> })}
      </div>
    </>
  );
}
