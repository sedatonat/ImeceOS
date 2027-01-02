import { canWrite } from '@/lib/rights';
import { Suspense } from 'react';
import DateField from '@/components/DateField';
import { formStamp, STAMP } from '@/lib/stale';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import Tabs from '@/components/Tabs';
import DocExtras, { docTabs } from '@/components/DocExtras';
import Status from '@/components/Status';
import { ApprovalTrail, Bar, DetailLayout, Details, Facts, Field, MoreFields, Pill, Props, Select, Stepper, type Step, May } from '@/components/ui';
import { loadRights } from '@/lib/rights';
import { requireActive, displayName } from '@/lib/session';
import { amountInput, fmtDate, fmtDateTime, fmtNum, fmtMoney, pctText } from '@/lib/format';
import { planName } from '@/lib/pay-plan';
import { istDay } from '@/lib/day';
import { roleLabel } from '@/lib/approval';
import DecisionFacts from '@/components/DecisionFacts';
import QuoteRuleHint from './QuoteRuleHint';
import { PO_TYPE, MAT_TYPE, BIDDING, SOLE_REASONS } from '@/lib/grids';
import { addPoLine, removePoLine, addPayment, removePayment, setPoStatus, issuePo, decidePo, revokePo, updatePoHeader, savePackItem, splitPackItem, updatePoLine } from '../actions';
import LineFields from '@/components/LineFields';
import { PO_LINE_EXTRA, PO_FOLLOW_UP } from '@/lib/line-fields';
import { procLookups } from '@/lib/lookups';
import Reminders from '@/components/Reminders';
import LessonsPanel from '@/components/LessonsPanel';
import ConfirmButton from '@/components/ConfirmButton';
import { withOk } from '@/lib/fail';
import { tx, L } from '@/lib/tx';
import { payWay } from '@/lib/pay-way';
import IncotermStrip from '@/components/IncotermStrip';
import { INCOTERM_CODES } from '@/lib/incoterms';
import { savePoAck } from '../ack-actions';
import Contract from './Contract';
import CreditLetter from './CreditLetter';
import Overage from './Overage';

// Order actions live in orders/actions.ts; wrapped here for the shared success banner (src/lib/fail.ts · withOk).
const PO_ST: Record<string, string> = L({ draft: 'The order was moved to draft for editing.', closed: 'Order closed.', waiting: 'Order sent for approval.', approved: 'Order approved.' });
const DEC: Record<string, string> = L({ approved: 'Your approval was saved.', declined: 'Order rejected; returned to the preparer.', suspended: 'Order put on hold.' });
async function statusOk(f: FormData) { 'use server'; await withOk(() => setPoStatus(f), PO_ST[String(f.get('status'))] ?? tx('Status changed.')); }
async function decideOk(f: FormData) { 'use server'; await withOk(() => decidePo(f), DEC[String(f.get('decision'))] ?? tx('Decision saved.')); }
const PRINTS: [string, string][] = L([['standard', 'Standard'], ['service', 'Service order'], ['subcontract', 'Subcontract'], ['en', 'In English']]);
async function headerOk(f: FormData) { 'use server'; await withOk(() => updatePoHeader(f), tx('Order details saved.')); }
async function payOk(f: FormData) { 'use server'; await withOk(() => addPayment(f), tx('Added to the payment plan.')); }
async function unpayOk(f: FormData) { 'use server'; await withOk(() => removePayment(f), tx('Payment line deleted.')); }
async function addLineOk(f: FormData) { 'use server'; await withOk(() => addPoLine(f), tx('Item added.')); }
async function delLineOk(f: FormData) { 'use server'; await withOk(() => removePoLine(f), tx('Item removed.')); }

const DOT: Record<string, string> = { approved: 'bg-ok', declined: 'bg-danger', suspended: 'bg-danger' };

export default async function PoDetail(props: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user } = await requireActive();
  const may = await canWrite(supabase, ['po_pack_items']);
  const { data: po } = await supabase.from('po').select('*, vendors(name), projects(job_no, name)').eq('id', params.id).maybeSingle();
  if (!po) notFound();
  const tab = searchParams.sekme ?? 'ana';
  const lk = await procLookups(supabase);
  const [{ data: lines }, { data: plan }, { data: steps }, { data: people }, { data: vendors }, { data: blios }, { data: packs }, { data: blanket }] = await Promise.all([
    supabase.from('po_lines_r').select('*, mr_lines(mr_id, mr(number))').eq('po_id', po.id).order('item_no'),
    supabase.from('po_payment_plan').select('*').eq('po_id', po.id).order('due_date'),
    supabase.from('po_approvals').select('*').eq('po_id', po.id).order('step'),
    supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active'),
    supabase.from('vendors').select('id, name').neq('status', 'candidate').eq('status', 'active').order('name'),
    supabase.from('budget_items').select('code, name').order('code'),
    tab === 'paket' ? supabase.from('po_pack_items').select('*').eq('po_id', po.id).order('item_no') : Promise.resolve({ data: null }),
    po.blanket_id ? supabase.from('po').select('id, number').eq('id', po.blanket_id).single() : Promise.resolve({ data: null }),
  ]);
  // What comes next on an approved order: the goods, then the invoice of what is here.
  const goods = po.status === 'approved' && po.po_type === 'PO' && !po.is_blanket;
  const [{ data: rcv }, stock, books, { data: billed }] = await Promise.all([
    supabase.from('v_po_lines').select('qty, received_qty').eq('po_id', po.id).eq('deleted', false),
    goods ? loadRights(supabase, 'warehouse') : null, goods ? loadRights(supabase, 'maliyet') : null,
    goods ? supabase.from('v_match').select('received_qty, invoiced_qty').eq('po_id', po.id) : { data: null },
  ]);
  const who = (id?: string | null) => { const p = (people ?? []).find((x) => x.id === id); return p ? displayName(p) : '—'; };
  const live = (lines ?? []).filter((l) => !l.deleted);
  const { data: won } = po.rfq_id && po.bidding_type === 'e_auction' ? await supabase.rpc('rfq_auction_won', { p_rfq: po.rfq_id }) : { data: null }, auctionNo = [...new Set(((won ?? []) as { vendor_id: string; number: string }[]).filter((w) => w.vendor_id === po.vendor_id).map((w) => w.number))].join(', ');
  const net = live.reduce((s, l) => s + Number(l.qty) * Number(l.unit_price), 0);
  const gross = live.reduce((s, l) => s + Number(l.qty) * Number(l.unit_price) * (1 + Number(l.vat_pct) / 100), 0);
  const planned = (plan ?? []).reduce((s, p) => s + Number(p.amount), 0);
  const editable = po.status === 'draft';
  const next = (steps ?? []).find((s) => s.decision === 'waiting' || s.decision === 'suspended');
  const lastDone = [...(steps ?? [])].reverse().find((s) => s.decision !== 'waiting');
  const S = ({ s, label, cls = 'btn-ghost' }: { s: string; label: string; cls?: string }) => (
    <form action={statusOk}><input type="hidden" name="id" value={po.id} /><input type="hidden" name="status" value={s} /><button className={cls}>{label}</button></form>
  );
  // Life cycle (U-09): draft → approval → approved → delivery → closed
  const qAll = (rcv ?? []).reduce((a, l: any) => a + Number(l.qty ?? 0), 0), qIn = (rcv ?? []).reduce((a, l: any) => a + Math.min(Number(l.received_qty ?? 0), Number(l.qty ?? 0)), 0);
  const inPct = qAll ? Math.round((qIn / qAll) * 100) : 0;
  const nOk = (steps ?? []).filter((x) => x.decision === 'approved').length, nSt = (steps ?? []).length;
  const st = po.status as string;
  const life: Step[] = [
    { label: tx('Draft'), sub: fmtDate(po.created_at), state: st === 'draft' ? 'current' : 'done' },
    { label: tx('Approval'), sub: nSt ? tx('{nOk}/{nSt} approvals', { nOk, nSt }) : undefined, state: st === 'declined' ? 'bad' : st === 'waiting' ? 'current' : st === 'draft' ? 'todo' : 'done' },
    { label: tx('Approved · with vendor'), sub: next ? tx('next: {a}', { a: roleLabel(next.role_name) }) : undefined, state: ['approved', 'closed'].includes(st) ? (inPct > 0 || st === 'closed' ? 'done' : 'current') : 'todo' },
    { label: tx('Warehouse receipt'), sub: qAll ? tx('{pct}% delivered', { pct: inPct }) : undefined, state: inPct >= 100 ? 'done' : inPct > 0 ? 'current' : 'todo' },
    { label: tx('Closed'), state: st === 'closed' ? 'done' : 'todo' },
  ];
  return (
    <div>
      <PageHead title={po.title} back={{ href: '/app/orders', label: tx('Orders') }} status={<Status s={po.status} mark />}
        cells={[[tx('Order'), <span key="n" className="code">{po.number}</span>], [tx('Project'), (po as any).projects?.job_no], [tx('Vendor'), po.vendors?.name ?? '—'], ['Rev', po.rev], ['Net', <span key="t" className="num">{fmtMoney(net)} {po.currency ?? ''}</span>]]}
        meta={<><span className="code text-ink">{tx('{number} · Rev {rev}', { number: po.number, rev: po.rev })}</span><span>{lk.poTypes.find(([k]) => k === po.po_type)?.[1] ?? po.po_type}</span><span className="font-medium text-ink">{po.vendors?.name ?? tx('No vendor selected')}</span><span>{(po as any).projects?.job_no}</span><span className="tabular-nums">Net {fmtMoney(net)} {po.currency ?? ''}</span></>}>
        {editable && <form action={issuePo}><input type="hidden" name="id" value={po.id} /><button className="btn-gold">{tx('Send for approval')}</button></form>}
        {po.status === 'waiting' && <S s="draft" label={tx('Recall for editing')} />}
        {po.status === 'approved' && <Link href={`/app/orders/${po.id}?sekme=revizyon`} className="btn-ghost">{tx('Revise')}</Link>}
        {books?.has('maliyet.invoices.create') && (billed ?? []).some((x) => Number(x.received_qty) > Number(x.invoiced_qty)) && <Link href={`/app/cost/invoices?po=${po.id}`} className={qIn < qAll && stock?.has('warehouse.stock_docs.create') ? 'btn-ghost' : 'btn-gold'}>{tx('Enter the invoice')}</Link>}
        {stock?.has('warehouse.stock_docs.create') && qIn < qAll && <Link href={`/app/orders/${po.id}/arrived`} className="btn-gold">{tx('Goods arrived')}</Link>}
        <a href={`/api/print/po/${po.id}`} target="_blank" className="btn-ghost">{tx('Print')}</a>
        <a href={`/api/lines/po/${po.id}`} className="btn-ghost">⤓ Excel</a>
        {po.status !== 'closed' && <form action={statusOk}><input type="hidden" name="id" value={po.id} /><input type="hidden" name="status" value="closed" /><ConfirmButton title={tx('Close the order?')} message={tx('No goods receipt, invoice or revision can be made on a closed order. Closing cannot be undone.')} confirmLabel={tx('Close order')}>{tx('Close order')}</ConfirmButton></form>}
      </PageHead>
      {po.blanket_id && blanket && <p className="mx-4 mt-4 rounded-lg border border-gold/40 sm:mx-6 bg-gold/10 px-3 py-2 text-sm">{tx('This is a release order ·')}{' '}<Link href={`/app/orders/${blanket.id}`} className="text-gold underline">{tx('View blanket order: {number}', { number: blanket.number })}</Link></p>}
      <div className="border-b border-border px-4 py-4 sm:px-6"><Stepper steps={life} /></div>
      <Tabs base={`/app/orders/${po.id}`} {...docTabs('po', po, tab)} cur={tab} />

      {tab === 'odul' && <AwardHint id={po.id} />}
      {tab === 'paket' && (
        <section className="card m-4 overflow-x-auto p-4 sm:m-6">
          <p className="kicker">{tx('Packing list (PO package items)')}</p>
          <p className="mt-1 text-[12px] text-muted">{tx('Opened automatically for each PO item; these go into shipment packages. The weight factor is used to spread trip and shipment cost across items. Split: write piece quantities like "10; 15".')}</p>
          <table className="tbl mt-2"><thead><tr><th>#</th><th>{tx('Item description')}</th><th className="text-end">{tx('Qty')}</th><th className="text-end">{tx('Weight factor')}</th><th className="text-end">{tx('Net kg')}</th><th className="text-end">{tx('Gross kg')}</th><th>{tx('Note')}</th><th /><th>{tx('Split')}</th></tr></thead>
            <tbody>{(packs ?? []).map((k: any) => (
              <tr key={k.id}>
                <td className="font-mono">{fmtNum(k.item_no, 0)}</td>
                <td><input form={'pk' + k.id} name="description" defaultValue={k.description} className="input !py-1" /></td>
                <td className="text-end">{fmtNum(k.qty, 3)} {k.unit}</td>
                <td className="text-end"><input inputMode="decimal" form={'pk' + k.id} name="weight_coef" defaultValue={amountInput(k.weight_coef, 6)} className="input !w-20 !py-1" /></td>
                <td className="text-end"><input inputMode="decimal" form={'pk' + k.id} name="net_weight" defaultValue={amountInput(k.net_weight, 6)} className="input !w-20 !py-1" /></td>
                <td className="text-end"><input inputMode="decimal" form={'pk' + k.id} name="gross_weight" defaultValue={amountInput(k.gross_weight, 6)} className="input !w-20 !py-1" /></td>
                <td><input form={'pk' + k.id} name="notes" defaultValue={k.notes ?? ''} className="input !py-1" /></td>
                <td><May write={may('po_pack_items')}><form id={'pk' + k.id} action={savePackItem}><input type="hidden" name="id" value={k.id} /><input type="hidden" name="po_id" value={po.id} /><button className="text-[12px] text-gold">{tx('Save')}</button></form></May></td>
                <td><May write={may('po_pack_items')}><form action={splitPackItem} className="flex gap-1"><input type="hidden" name="id" value={k.id} /><input type="hidden" name="po_id" value={po.id} /><input name="parts" placeholder="10; 15" className="input !w-20 !py-1" /><button className="text-[12px] text-gold">{tx('Split')}</button></form></May></td>
              </tr>))}</tbody></table>
        </section>
      )}
      {tab === 'takip' && <DocExtras supabase={supabase} t="po" doc={po} tab="takip" sp={searchParams} />}
      {tab === 'sozlesme' && <Contract supabase={supabase} po={po} org={po.org_id} />}
      {!['ana', 'odul', 'paket', 'takip', 'sozlesme'].includes(tab) && <DocExtras supabase={supabase} t="po" doc={po} tab={tab} sp={searchParams} />}

      {tab === 'ana' && (
      <DetailLayout
        main={<>
        <Overage supabase={supabase} po={po} who={who} />
        <section className="card p-4">
          <div className="flex items-center gap-2"><p className="flex-1 text-[14px] font-semibold">{tx('Items')}{' '}<span className="ms-1 text-[12px] font-normal text-muted">{live.length}</span></p>{editable && <Link href={`?sekme=odul`} className="btn-gold !py-1">{po.blanket_id ? tx('+ Item from blanket') : tx('+ Item from MR (award)')}</Link>}</div>
          <div className="-mx-4 mt-2 overflow-x-auto"><table className="tbl min-w-full">
            <thead><tr><th>#</th><th>{tx('Item description')}</th><th className="text-end">{tx('Qty')}</th><th className="text-end">{tx('Unit price')}</th><th className="text-end">{tx('VAT')}</th><th className="text-end">{tx('Amount')}</th><th>ROS</th>{editable && <th />}</tr></thead>
            <tbody>{(lines ?? []).map((l: any) => (
              <tr key={l.id} className={l.deleted ? 'text-muted line-through' : ''}>
                <td className="font-mono">{fmtNum(l.item_no, 0)}</td><td className="min-w-[220px]">{l.description}<span className="block text-[11px] text-muted">{[l.tag_no, l.stock_code, l.stock_code_2, l.third_party_code, MAT_TYPE.find(([k]) => k === l.material_type)?.[1], l.manufacturer, l.brand, l.model, l.supplier_part_no, l.notes, (l.cost_code || l.wps_code) && `${tx('Cost / WPS')} ${l.cost_code ?? '—'} / ${l.wps_code ?? '—'}`, l.current_eta && `ETA ${fmtDate(l.current_eta)}`].filter(Boolean).join(' · ')}</span>
                  {l.mr_lines?.mr?.number && <Link href={`/app/requisitions/${l.mr_lines.mr_id}`} className="font-mono text-[11px] text-gold hover:underline">{l.mr_lines.mr.number}</Link>}
                  {!l.deleted && <details className="mt-1"><summary className="cursor-pointer text-[11px] text-gold">{tx('Edit line fields')}</summary>
                    <form action={updatePoLine} className="mt-2 grid gap-2 sm:grid-cols-2"><input type="hidden" name="id" value={l.id} /><input type="hidden" name="po_id" value={po.id} />
                      {editable && <LineFields fields={PO_LINE_EXTRA} lk={lk} row={l} id={'pl' + l.id} />}
                      <LineFields fields={PO_FOLLOW_UP} lk={lk} row={l} id={'pf' + l.id} />
                      <button className="btn-ghost !py-1 sm:col-span-2">{tx('Save')}</button></form></details>}
                </td>
                <td className="num">{fmtNum(l.qty, 3)} <span className="text-muted">{l.unit}</span></td><td className="num">{fmtMoney(l.unit_price, 4)}</td><td className="num">{pctText(fmtNum(l.vat_pct))}</td>
                <td className="num font-medium">{fmtMoney(Number(l.qty) * Number(l.unit_price))}</td><td>{fmtDate(l.ros_date)}</td>
                {editable && <td>{!l.deleted && <form action={delLineOk}><input type="hidden" name="id" value={l.id} /><input type="hidden" name="po_id" value={po.id} /><ConfirmButton className="text-[12px] text-danger" title={tx('Remove item {a}?', { a: fmtNum(l.item_no, 0) })} message={<>{tx('“{description}” is removed from the order; it stays struck through in history.', { description: l.description })}</>} confirmLabel={tx('Remove item')}>{tx('Remove')}</ConfirmButton></form>}</td>}
              </tr>))}
              {!live.length && <tr><td colSpan={8} className="py-10 text-center text-muted">{tx('No items yet. {a}', { a: editable ? tx('Add by awarding MR items or releasing from a blanket.') : '' })}</td></tr>}</tbody>
          </table></div>
          <div className="mt-3 flex flex-wrap justify-end gap-x-6 gap-y-1 text-[13px]"><span className="text-muted">Net <b className="text-ink tabular-nums">{fmtMoney(net)}</b></span><span className="text-muted">{tx('incl. VAT')}{' '}<b className="text-ink tabular-nums">{fmtMoney(gross)}</b> {po.currency}</span></div>
          {editable && !po.blanket_id && (
            <details className="mt-3"><summary className="cursor-pointer text-[12px] text-muted">{tx('Add a free item without MR (exceptional only)')}</summary>
              <form action={addLineOk} data-reset className="mt-2 grid gap-2 sm:grid-cols-8"><input type="hidden" name="po_id" value={po.id} />
                <input name="description" required placeholder={tx('Item description')} className="input sm:col-span-3" /><input name="stock_code" placeholder={tx('Stock code (unit comes from it)')} className="input font-mono" /><input name="qty" required placeholder={tx('Qty')} className="input" /><input name="unit" defaultValue="EA" className="input" /><input name="unit_price" placeholder={tx('Price')} className="input" /><input name="vat_pct" defaultValue="20" className="input" /><button className="btn-ghost">+</button></form></details>
          )}
        </section>
        <Details title={tx('Order details')} sub={editable ? tx('Editable in draft') : tx('Revise to make changes')} open={editable}>
        {editable ? (
        <form action={headerOk} className="grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="id" value={po.id} />
          <input type="hidden" name="_stamp" value={await formStamp(supabase, 'po', po.id, STAMP.po)} />
          <Field label={tx('Title')} wide><input name="title" defaultValue={po.title} className="input" /></Field>
          <Field label={tx('Vendor')}><Select name="vendor_id" defaultValue={po.vendor_id ?? ''} now={po.vendors?.name} className="input"><option value="">{tx('Select vendor')}</option>{(vendors ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select></Field>
          <Field label={tx('Order currency')}><Select name="currency" defaultValue={po.currency} className="input">{lk.currencies.map((c) => <option key={c}>{c}</option>)}</Select></Field>
          <Field label={tx('Delivery date')}><DateField name="delivery_date" defaultValue={po.delivery_date ?? ''} className="input" /></Field>
          <Field label={tx('Delivery location')}><input name="delivery_place" defaultValue={po.delivery_place ?? ''} className="input" /></Field>
          <Field label={tx('Description / special terms')} wide><textarea name="remarks" defaultValue={po.remarks ?? ''} rows={2} className="input" /></Field>
          <MoreFields what={tx('budget item, procurement method and its reason, advance, retention, delivery terms, address, printout')}>
            <Field label="B.L.I.O"><Select name="budget_item" defaultValue={po.budget_item ?? ''} className="input"><option value="">—</option>{(blios ?? []).map((b) => <option key={b.code} value={b.code}>{b.code} · {b.name}</option>)}</Select></Field>
            <Field label={tx('Procurement method')}><Select name="bidding_type" defaultValue={po.bidding_type ?? ''} className="input"><option value="">—</option>{BIDDING.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label={tx('Single source / site initiative justification')} wide><input name="sole_reason" list="sole-reasons" defaultValue={po.sole_reason ?? ''} className="input" /><datalist id="sole-reasons">{SOLE_REASONS.map((r) => <option key={r} value={r} />)}</datalist></Field>
            <Field label={tx('Advance %')}><input name="advance_pct" defaultValue={amountInput(po.advance_pct, 6)} inputMode="decimal" className="input" /></Field>
            <Field label={tx('Retention deduction %')}><input name="retention_pct" defaultValue={amountInput(po.retention_pct, 6)} inputMode="decimal" className="input" /></Field>
            <Field label={tx('Delivery terms (Incoterms)')}><Select name="incoterm_code" defaultValue={po.incoterm_code ?? ''} className="input"><option value="">{po.incoterms ?? '—'}</option>{INCOTERM_CODES.map((c) => <option key={c} value={c}>{c}</option>)}</Select></Field>
            <Field label={tx('Named place')}><input name="incoterm_place" defaultValue={po.incoterm_place ?? ''} className="input" /><input type="hidden" name="incoterms" value={po.incoterms ?? ''} /></Field>
            <Field label={tx('Country')}><input name="country" list="dl-country" defaultValue={po.country ?? ''} className="input" /><datalist id="dl-country">{lk.countries.map((c) => <option key={c} value={c} />)}</datalist></Field>
            <Field label={tx('City')}><input name="city" list="dl-city" defaultValue={po.city ?? ''} className="input" /><datalist id="dl-city">{lk.cities.map((c) => <option key={c} value={c} />)}</datalist></Field>
            <Field label={tx('Delivery address')} wide><textarea name="delivery_address" defaultValue={po.delivery_address ?? ''} rows={2} className="input" /></Field>
            <Field label={tx('Company')}><Select name="company_id" defaultValue={po.company_id ?? ''} className="input"><option value="">—</option>{lk.companies.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
            <Field label={tx('Originator')}><Select name="originator" defaultValue={po.originator ?? po.created_by ?? ''} className="input">{lk.people.map((x) => <option key={x.id} value={x.id}>{displayName(x)}</option>)}</Select></Field>
            <Field label={tx('PO opening date')}><DateField name="opening_date" defaultValue={po.opening_date ?? istDay(po.created_at)} className="input" /></Field>
            <Field label={tx('Print layout')}><select name="print_template" defaultValue={po.print_template ?? 'standard'} className="input">{PRINTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          </MoreFields>
          <div className="flex justify-end sm:col-span-full"><button className="btn-gold">{tx('Save PO')}</button></div>
        </form>
        ) : <Facts rows={[
          [tx('Description / special terms'), po.remarks], [tx('Delivery location'), po.delivery_place], [tx('Delivery address'), [po.delivery_address, po.city, po.country].filter(Boolean).join(' · ')], [tx('Delivery date'), po.delivery_date && fmtDate(po.delivery_date)],
          [tx('Delivery terms (Incoterms)'), [po.incoterm_code ?? po.incoterms, po.incoterm_place].filter(Boolean).join(' · ')], ['B.L.I.O', po.budget_item && [po.budget_item, (blios ?? []).find((b) => b.code === po.budget_item)?.name].filter(Boolean).join(' · ')],
          [tx('Single source / site initiative justification'), po.sole_reason], [tx('Advance %'), Number(po.advance_pct) ? fmtNum(po.advance_pct) : ''], [tx('Retention deduction %'), Number(po.retention_pct) ? fmtNum(po.retention_pct) : ''],
          [tx('Company'), lk.companies.find((c: any) => c.id === po.company_id)?.name], [tx('Originator'), who(po.originator ?? po.created_by)], [tx('PO opening date'), fmtDate(po.opening_date ?? istDay(po.created_at))], [tx('Print layout'), PRINTS.find(([k]) => k === (po.print_template ?? 'standard'))?.[1]],
        ]} />}
        {po.incoterm_code && <div className="mt-3"><IncotermStrip code={po.incoterm_code} place={po.incoterm_place} /></div>}
        </Details>
        </>}
        rail={<>
        <Props title={tx('Summary')} rows={[
          [tx('Vendor'), po.vendors?.name ? <Link key="v" href={`/app/vendors/${po.vendor_id}`} className="text-gold hover:underline">{po.vendors.name}</Link> : <span className="text-warn">{tx('Not selected')}</span>],
          [tx('Project'), (po as any).projects ? `${(po as any).projects.job_no} · ${(po as any).projects.name}` : '—'],
          [tx('Item type'), PO_TYPE.find(([k]) => k === po.po_type)?.[1] ?? po.po_type],
          [tx('Structure'), po.is_blanket ? tx('Blanket order') : po.blanket_id ? tx('Release order') : tx('Standard')],
          [tx('Procurement method'), BIDDING.find(([k]) => k === po.bidding_type)?.[1] ?? '—'],
          ...(auctionNo ? [[tx('E-auction no.'), <Link key="a" href={`/app/rfq/${po.rfq_id}?sekme=ihale`} className="code text-gold hover:underline">{auctionNo}</Link>] as [string, React.ReactNode]] : []),
          ['Net', <span key="n" className="tabular-nums">{fmtMoney(net)} {po.currency}</span>],
          [tx('Incl. VAT'), <span key="g" className="font-semibold tabular-nums">{fmtMoney(gross)} {po.currency}</span>],
          [tx('Delivery'), [po.delivery_place, fmtDate(po.delivery_date)].filter((x) => x && x !== '—').join(' · ') || '—'],
          [tx('Warehouse receipt'), qAll ? <span key="r" className="flex items-center gap-2"><Bar value={inPct} tone={inPct >= 100 ? 'ok' : 'gold'} /><span className="text-[12px] tabular-nums">{pctText(inPct)}</span></span> : '—'],
          [tx('Prepared by'), who(po.originator ?? po.created_by)],
        ]} />
        {['approved', 'closed'].includes(po.status) && (
          <section className="card p-4">
            <div className="flex items-center justify-between"><p className="text-[14px] font-semibold">{tx('Vendor acknowledgement')}</p>{po.vendor_ack_at ? <Pill tone="ok">{fmtDate(po.vendor_ack_at)}</Pill> : <Pill tone="warn">{tx('Unacknowledged order')}</Pill>}</div>
            <form action={savePoAck} className="mt-2 grid gap-2"><input type="hidden" name="id" value={po.id} />
              <DateField name="vendor_ack_at" defaultValue={po.vendor_ack_at ?? ''} className="input" />
              <input name="vendor_ack_ref" defaultValue={po.vendor_ack_ref ?? ''} placeholder={tx('Vendor reference (e-mail, order confirmation no.)')} className="input" />
              <button className="btn-ghost">{tx('Save')}</button></form>
          </section>
        )}
        <section className="card p-4">
          <div className="flex items-center justify-between"><p className="text-[14px] font-semibold">{tx('Approval chain')}</p>{nSt > 0 && <span className="text-[12px] text-muted">{nOk}/{nSt}</span>}</div>
          {(po.status === 'waiting' || po.status === 'draft') && !!lines?.length && <Suspense fallback={null}><DecisionFacts kind="po" id={po.id} /></Suspense>}
          {(po.status === 'waiting' || po.status === 'draft') && <QuoteRuleHint supabase={supabase} po={po} />}
          {!(steps ?? []).length && <p className="mt-2 text-sm text-muted">{tx('Not sent for approval. It needs at least one item with a price; who approves depends on the amount.')}</p>}
          {!!(steps ?? []).length && <ApprovalTrail steps={(steps ?? []).map((s) => ({ id: s.id, role: roleLabel(s.role_name), state: s.decision === 'approved' ? 'ok' : ['declined', 'suspended'].includes(s.decision) ? 'bad' : s.id === next?.id ? 'cur' : 'todo', who: s.approver ? `${who(s.approver)} · ${fmtDateTime(s.decided_at)}` : undefined, note: s.remarks }))} />}
          {po.status === 'waiting' && next && (
            <form action={decideOk} className="mt-4 space-y-2 rounded-xl border border-warn/40 bg-warn/5 p-3"><p className="text-[12px] font-medium">{tx('Decide · {a}', { a: next ? roleLabel(next.role_name) : "" })}</p><input type="hidden" name="po_id" value={po.id} /><input name="remarks" placeholder={tx('Note (required to reject/hold)')} className="input" />
              <div className="flex gap-2"><button name="decision" value="approved" className="btn-gold">{tx('Approve')}</button><ConfirmButton name="decision" value="declined" title={tx('Reject the order?')} message={tx('The order returns to the preparer with your note. Nothing happens if the note is empty.')} confirmLabel={tx('Reject')}>{tx('Reject')}</ConfirmButton><button name="decision" value="suspended" className="btn-ghost">{tx('Hold')}</button></div></form>
          )}
          {lastDone && lastDone.approver === user.id && lastDone.step > 0 && <form action={revokePo} className="mt-2"><input type="hidden" name="po_id" value={po.id} /><button className="text-[12px] text-muted hover:text-gold">{tx('Withdraw my approval')}</button></form>}
        </section>
        <section className="card p-4">
          <div className="flex items-center justify-between"><p className="text-[14px] font-semibold">{tx('Payment plan')}</p>{(plan?.length || !editable) && <Pill tone={Math.abs(gross - planned) > 0.01 ? 'warn' : 'ok'}>{Math.abs(gross - planned) > 0.01 ? tx('{amount} short', { amount: fmtMoney(gross - planned) }) : tx('Equal to total incl. VAT')}</Pill>}</div>
          {plan?.length || !editable ? <div className="mt-2"><Bar value={planned} max={Math.max(gross, planned, 1)} tone={Math.abs(gross - planned) > 0.01 ? 'warn' : 'ok'} /></div>
            : <p className="mt-1 text-[12px] text-muted">{tx('Left empty, the whole amount is written in one line when the order is sent.')}</p>}
          <ul className="mt-2 divide-y divide-border/60 text-sm">{(plan ?? []).map((p) => <li key={p.id} className="flex items-center gap-2 py-1.5"><span className="flex-1">{planName(p.description)}<span className="block text-[11px] text-muted">{[p.pay_type && payWay(p.pay_type), p.due_date && fmtDate(p.due_date)].filter(Boolean).join(' · ')}</span></span><span>{fmtMoney(p.amount)}</span>{editable && <form action={unpayOk}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="po_id" value={po.id} /><ConfirmButton className="rounded px-1 text-[12px] text-danger" title={tx('Delete the payment line?')} message={<>{tx('“{description}” · {a} is removed from the payment plan.', { description: p.description, a: fmtMoney(p.amount) })}</>} confirmLabel={tx('Delete')}><span aria-hidden>×</span><span className="sr-only">{tx('Delete payment line')}</span></ConfirmButton></form>}</li>)}</ul>
          {editable && (
            <form action={payOk} data-reset className="mt-2 grid gap-2"><input type="hidden" name="po_id" value={po.id} />
              {/* Default: if the plan is empty a single "Full payment" line, otherwise "Balance"; amount is what remains (total incl. VAT − plan). */}
              <input name="description" required defaultValue={gross - planned > 0.01 ? (planned > 0 ? tx('Balance') : tx('Full payment')) : ''} placeholder={tx('e.g. 30% advance')} aria-label={tx('Payment description')} className="input" />
              <div className="grid grid-cols-2 gap-2"><select name="pay_type" aria-label={tx('Payment method')} className="input"><option>{tx('Bank transfer')}</option><option>{tx('Letter of credit')}</option><option>{tx('Cash against documents')}</option><option>{tx('Cheque')}</option><option>{tx('Progress payment')}</option></select><input name="amount" required inputMode="decimal" defaultValue={gross - planned > 0.01 ? amountInput(gross - planned) : ''} placeholder={tx('Remaining {a}', { a: fmtMoney(gross - planned) })} aria-label={tx('Amount')} className="input" /></div>
              <DateField name="due_date" className="input" /><button className="btn-ghost">{tx('+ Payment')}</button></form>
          )}
          {!po.is_blanket && po.po_type !== 'SC' && <CreditLetter supabase={supabase} po={po} asked={(plan ?? []).some((p) => /letter of credit|akreditif/i.test(p.pay_type ?? ''))} />}
        </section>
        <LessonsPanel kind="po" id={po.id} />
        <Reminders type="po" id={po.id} />
        </>}
      />
)}
    </div>
  );
}

function AwardHint({ id }: { id: string }) {
  return <div className="p-4 sm:p-6"><Link href={`/app/orders/${id}/award`} className="btn-gold">{tx('Open item selection screen →')}</Link></div>;
}
