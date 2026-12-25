'use client';
import { useState } from 'react';
import AmountInput from '@/components/AmountInput';
import DateField from '@/components/DateField';
import { Field, Pill } from '@/components/ui';
import { addDays } from '@/lib/claims';
import { fmtNum, fmtMoney } from '@/lib/format';
import { against, netOf, type Incoming, type InOrder } from '@/lib/incoming';
import { tx } from '@/lib/tx';
import { takeInvoice } from './actions';
import { numberInput } from '@/lib/number';

type Named = { id: string; name: string };

/** The invoice next to the order: what came to site, what was invoiced before, and what this one asks. */
export default function TakeForm({ i, projects, vendors, sites }: { i: Incoming; projects: Named[]; vendors: Named[]; sites: Record<string, string> }) {
  const best = i.orders[0], [po, setPo] = useState(best ? best.id : ''), [vendor, setVendor] = useState(i.vendor_id ?? '');
  const [net, setNet] = useState<number | null>(i.net ?? netOf(i)), [vat, setVat] = useState<number | null>(i.vat ?? Math.round(((i.payable ?? 0) - (i.net ?? netOf(i))) * 100) / 100), order = i.orders.find((o) => o.id === po), a = order ? against(net ?? 0, order) : null, off = Math.round(((net ?? 0) + (vat ?? 0) - (i.payable ?? 0)) * 100) / 100;
  const money = (v: number) => `${fmtMoney(v)} ${i.currency}`;
  const Order = ({ o }: { o: InOrder }) => (
    <label className={`flex cursor-pointer items-start gap-2.5 px-3 py-2.5 text-[13px] ${po === o.id ? 'bg-gold/10' : ''}`}><input type="radio" name="po" value={o.id} checked={po === o.id} onChange={() => setPo(o.id)} className="mt-0.5" />
      <span className="min-w-0 flex-1"><b className="block truncate font-medium">{o.number}{o.named && <span className="ms-2 font-normal text-ok">{tx('named on the invoice')}</span>}</b><span className="block truncate text-[12px] text-muted">{[o.title, o.project ? sites[o.project] : null].filter(Boolean).join(' · ')}</span></span>
      <span className="shrink-0 text-end text-[12px] tabular-nums text-muted">{tx('came, not invoiced')}<b className="block text-[13px] font-medium text-ink">{fmtNum(Math.max(o.received - o.invoiced, 0), 0)}</b></span></label>);
  return (
    <form action={takeInvoice} className="space-y-3"><input type="hidden" name="id" value={i.id} />
      {i.orders.length > 0 && <fieldset><legend className="label">{tx('Which order is it for?')}</legend><div className="divide-y divide-border/60 overflow-hidden rounded-lg border border-border">{i.orders.map((o) => <Order key={o.id} o={o} />)}
        <label className={`flex cursor-pointer items-center gap-2.5 px-3 py-2.5 text-[13px] ${po ? '' : 'bg-gold/10'}`}><input type="radio" name="po" value="" checked={!po} onChange={() => setPo('')} />{tx('None of them, without an order')}</label></div></fieldset>}
      {order && a && <div className={`rounded-lg border px-3 py-2.5 text-[13px] ${a.verdict === 'match' ? 'border-ok/40 bg-ok/10' : a.verdict === 'under' ? 'border-gold/40 bg-gold/10' : 'border-danger/40 bg-danger/10'}`}>
        <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 tabular-nums"><dt>{tx('Came to site')}</dt><dd className="text-end">{money(order.received)}</dd><dt>{tx('Invoiced before')}</dt><dd className="text-end">− {money(order.invoiced)}</dd><dt>{tx('This invoice, without VAT')}</dt><dd className="text-end">− {money(net ?? 0)}</dd></dl>
        <p className="mt-1.5 border-t border-border/60 pt-1.5 font-medium">{a.verdict === 'match' ? tx('It is for what came.') : a.verdict === 'under' ? tx('{a} less than what came: another invoice will follow.', { a: money(-a.diff) }) : tx('{a} more than what came to site. Ask the warehouse, or object.', { a: money(a.diff) })}</p></div>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {!po && <><Field label={tx('Supplier')} required hint={i.vendor_id ? undefined : tx('Its tax number is kept on the supplier card, so the next one is recognised')}><select name="vendor" required value={vendor} onChange={(e) => setVendor(e.target.value)} className="input"><option value="" disabled>{tx('Choose')}</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
          <Field label={tx('Project')}><select name="project" defaultValue="" className="input"><option value="">{tx('No project')}</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field></>}
        <Field label={tx('Amount without VAT')} required><AmountInput value={net} onChange={setNet} required className="text-end" /></Field><Field label={tx('VAT')} required><AmountInput value={vat} onChange={setVat} required className="text-end" /></Field>
        <Field label={tx('Due date')}><DateField name="due" defaultValue={addDays(i.issue_date, 30)} /></Field><Field label={tx('Note')}><input name="note" maxLength={500} className="input" /></Field>
      </div>
      {Math.abs(off) > 0.05 && <p className="text-[13px] text-danger">{tx('Together they make {a}; the invoice says {b}.', { a: money((net ?? 0) + (vat ?? 0)), b: money(i.payable ?? 0) })}</p>}
      {i.twin && <Pill tone="danger">{tx('Same number is already recorded')}</Pill>}
      <input type="hidden" name="net" value={numberInput(net)} /><input type="hidden" name="vat" value={numberInput(vat)} />
      <button className="btn-gold w-full" disabled={!!i.twin || net === null || vat === null}>{tx('It is right, record the invoice')}</button>
    </form>
  );
}
