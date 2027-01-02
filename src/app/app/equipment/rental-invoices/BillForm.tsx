'use client';
import { amountInput } from '@/lib/format';
import { useState } from 'react';
import AmountInput from '@/components/AmountInput';
import DateField from '@/components/DateField';
import { Field } from '@/components/ui';
import { money } from '@/lib/accounting';
import { tooMuch, type Bill } from '@/lib/rental-bills';
import { tx } from '@/lib/tx';
import { saveBill } from './actions';

export type Machine = { rental: string; vendor: string; site: string; name: string; how: string; count: number; currency: string };
type Entry = { amount: number | null; accepted: number | null; reason: string };
const EMPTY: Entry = { amount: null, accepted: null, reason: '' };

/** The invoice as it stands on paper: one amount for each machine. What is above our own count shows at once. */
export default function BillForm({ period, today, firms, machines, bill, firm }: { period: string; today: string; firms: { id: string; name: string }[]; machines: Machine[]; bill?: Bill; firm?: string }) {
  const [vendor, setVendor] = useState(bill?.vendor_id ?? firm ?? ''), [site, setSite] = useState('');
  const [rows, setRows] = useState<Record<string, Entry>>(() => Object.fromEntries((bill?.lines ?? []).map((l) => [l.rental_id, { amount: l.amount, accepted: l.accepted || null, reason: l.reason ?? '' }])));
  const mine = machines.filter((m) => m.vendor === vendor), sites = [...new Set(mine.map((m) => m.site))].sort(), shown = mine.filter((m) => !site || m.site === site || rows[m.rental]?.amount);
  const put = (id: string, e: Partial<Entry>) => setRows((r) => ({ ...r, [id]: { ...EMPTY, ...r[id], ...e } }));
  const used = shown.filter((m) => rows[m.rental]?.amount), cur = used[0]?.currency ?? mine[0]?.currency ?? '', total = used.reduce((a, m) => a + rows[m.rental].amount!, 0);
  const over = used.reduce((a, m) => a + tooMuch(rows[m.rental].amount!, m.count, rows[m.rental].accepted ?? 0), 0);
  return (
    <form action={saveBill} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {bill && <input type="hidden" name="id" value={bill.id} />}<input type="hidden" name="period" value={period} /><input type="hidden" name="vendor_id" value={vendor} />
      <input type="hidden" name="lines" value={JSON.stringify(used.map((m) => { const r = rows[m.rental]; return { rental: m.rental, amount: r.amount, accepted: tooMuch(r.amount!, m.count) ? r.accepted ?? 0 : 0, reason: r.accepted ? r.reason : null }; }))} />
      {!bill && <Field label={tx('Rental company')} required><select required value={vendor} onChange={(e) => { setVendor(e.target.value); setSite(''); setRows({}); }} className="input"><option value="" disabled>{tx('Choose')}</option>{firms.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>}
      <Field label={tx('Invoice no.')} required><input name="invoice_no" required maxLength={60} defaultValue={bill?.invoice_no ?? ''} className="input" /></Field>
      <Field label={tx('Invoice date')} required><DateField name="invoice_date" required max={today} defaultValue={bill?.invoice_date ?? ''} /></Field>
      <Field label={tx('Arrived on')} required hint={tx('The days to object run from this day')}><DateField name="received_on" required max={today} defaultValue={bill?.received_on ?? today} /></Field>
      <Field label={tx('Due date')}><DateField name="due_date" defaultValue={bill?.due_date ?? ''} /></Field>
      <Field label={tx('VAT %')}><input name="vat_pct" inputMode="decimal" defaultValue={amountInput(bill?.vat_pct ?? 20, 6)} className="input" /></Field>
      {vendor && <fieldset className="sm:col-span-2">
        <div className="mb-1.5 flex flex-wrap items-end justify-between gap-2"><legend className="label">{tx('Amounts on the invoice, without VAT')} *</legend>
          {sites.length > 1 && <select value={site} onChange={(e) => setSite(e.target.value)} aria-label={tx('Construction site')} className="input !w-auto"><option value="">{tx('All sites')}</option>{sites.map((s) => <option key={s}>{s}</option>)}</select>}</div>
        {!shown.length ? <p className="text-[13px] text-muted">{tx('This firm had no machine on hire in this month.')}</p> : <ul className="divide-y divide-border/60 rounded-lg border border-border">{shown.map((m) => { const r = rows[m.rental] ?? EMPTY, d = r.amount ? tooMuch(r.amount, m.count) : 0; return (
          <li key={m.rental} className="grid grid-cols-[minmax(0,1fr)_140px] items-center gap-x-3 gap-y-1.5 px-3 py-2 text-[13px]">
            <span className="min-w-0"><b className="block truncate font-medium">{m.name}</b><span className="block text-[12px] text-muted sm:truncate" title={m.how}>{site ? '' : `${m.site} · `}{tx('our count {a}', { a: `${money(m.count)} ${m.currency}` })}</span></span>
            <AmountInput value={r.amount} onChange={(v) => put(m.rental, { amount: v })} aria-label={m.name} className="text-end" />
            {d > 0 && <div className="col-span-2 flex flex-wrap items-center gap-2 text-[12px]"><span className="font-medium text-danger">{tx('{a} more than our count', { a: `${money(d)} ${m.currency}` })}</span>
              {r.accepted === null ? <button type="button" className="text-gold hover:underline" onClick={() => put(m.rental, { accepted: d })}>{tx('It is right, I know why')}</button>
                : <><AmountInput value={r.accepted} onChange={(v) => put(m.rental, { accepted: v })} aria-label={tx('Accepted part')} className="!w-28 text-end" /><input required value={r.reason} onChange={(e) => put(m.rental, { reason: e.target.value })} maxLength={300} placeholder={tx('Why, e.g. transport to the site')} className="input min-w-[180px] flex-1" /></>}</div>}
          </li>); })}</ul>}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[13px]">
          <button type="button" className="text-gold hover:underline" onClick={() => setRows((x) => ({ ...x, ...Object.fromEntries(shown.filter((m) => !x[m.rental]?.amount && m.count > 0).map((m) => [m.rental, { ...EMPTY, amount: m.count }])) }))}>{tx('Fill the empty ones with our count')}</button>
          <span className="tabular-nums">{tx('Total')} <b>{money(total)} {cur}</b>{over > 0 && <span className="text-danger"> · {tx('{a} above our count', { a: `${money(over)} ${cur}` })}</span>}</span></div>
      </fieldset>}
      <Field label={tx('Note')} wide><input name="note" maxLength={500} defaultValue={bill?.note ?? ''} className="input" /></Field>
      <button className="btn-gold sm:col-span-2" disabled={!used.length}>{tx('Save')}</button>
    </form>
  );
}
