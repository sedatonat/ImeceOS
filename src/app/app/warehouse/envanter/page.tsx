import { canWrite } from '@/lib/rights';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Bar, Empty, Field, MoreFields, Pill, Section, Stat, StatGrid, May } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtNum } from '@/lib/format';
import { createInventoryItem } from '../actions';
import { AbcBadge } from '@/components/AbcBadge';
import { findWords } from '@/lib/find-words';

export default async function Envanter(props: { searchParams: Promise<{ all?: string; q?: string; stok?: string; v?: string; new?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['inventory_items:create']);
  let q = supabase.from('inventory_summary').select('*').order('inv_no', { ascending: false }).limit(300);
  q = findWords(q, searchParams.q, ['description'], (w) => (/^\d{1,9}$/.test(w) ? `inv_no.eq.${w}` : undefined));
  if (searchParams.stok === '1') q = q.gt('in_stock', 0);
  const [{ data: inv }, { data: projects }, { data: sums }] = await Promise.all([q, supabase.from('projects').select('id, job_no'), supabase.from('v_inventory_totals').select('*').maybeSingle()]);
  // Summary cards above the table (8/23 of Pinterest inventory screens): total · in warehouse · used up · not arrived.
  const nAll = Number(sums?.items ?? 0), nIn = Number(sums?.in_stock ?? 0), nOut = Number(sums?.used_up ?? 0), nNo = Number(sums?.not_arrived ?? 0);
  // ABC class per material (stock code or description), from annual consumption value.
  const ids = (inv ?? []).map((i: any) => i.id), poIds = Array.from(new Set((inv ?? []).map((i: any) => i.po_id).filter(Boolean)));
  const [{ data: pos }, { data: keys }, { data: abc }] = await Promise.all([poIds.length ? supabase.from('po').select('id, number').in('id', poIds) : Promise.resolve({ data: [] as any[] }), ids.length ? supabase.from('v_wh_item_lines').select('id, item_key').in('id', ids) : Promise.resolve({ data: [] as any[] }), supabase.from('v_wh_abc').select('item_key, abc_class').neq('abc_class', 'C')]);
  const abcOf = (id: string) => { const k = (keys ?? []).find((x: any) => x.id === id)?.item_key; return k ? (abc ?? []).find((a: any) => a.item_key === k)?.abc_class ?? 'C' : null; };
  const poNo = (id?: string) => (pos ?? []).find((p) => p.id === id)?.number;
  // Board 44 leftover: card view. Default: table on desktop, cards on phone (U-13); the switch forces either.
  const v = searchParams.v;
  const href = (nv: string) => `/app/warehouse/envanter?${new URLSearchParams({ ...(searchParams.q ? { q: searchParams.q } : {}), ...(searchParams.stok ? { stok: searchParams.stok } : {}), v: nv })}`;
  const tableCls = v === 'kart' ? 'hidden' : v === 'tablo' ? '' : 'hidden sm:block', cardsCls = v === 'kart' ? '' : v === 'tablo' ? 'hidden' : 'sm:hidden';
  const flow = (i: any) => [{ v: Number(i.in_stock) || 0, tone: 'ok' as const, label: tx('In stock (warehouse)') }, { v: Number(i.withdrawn) || 0, tone: 'gold' as const, label: tx('Issued out') }, { v: Number(i.debited) || 0, tone: 'info' as const, label: tx('Custody') }, { v: Math.max(0, Number(i.qty) - Number(i.received || 0)), tone: 'muted' as const, label: tx('Not arrived') }];
  const state = (i: any): [string, 'ok' | 'warn' | 'muted'] => Number(i.in_stock) > 0 ? [tx('In stock (warehouse)'), 'ok'] : Number(i.received || 0) > 0 ? [tx('Used up'), 'warn'] : [tx('Not arrived'), 'muted'];
  return (
    <div>
      <PageHead title={tx('Inventory')} kicker={tx('Created automatically from order lines · can be split · can be opened without an order')}><Link href="/app/warehouse/reserves" className="btn-ghost">{tx('Search reserve')}</Link><Link href="/app/warehouse/belgeler" className="btn-ghost">{tx('Supporting documents')}</Link><Link href="/app/warehouse/new?tur=receipt" className="btn-gold">+ {tx('Goods receipt')}</Link>{searchParams.new !== '1' && <Link href="/app/warehouse/envanter?new=1" className="btn-gold">{tx('Item without order')}</Link>}</PageHead>
      <div className="px-4 pt-4 sm:px-6 sm:pt-6"><StatGrid>
        <Stat label={tx('Total items')} value={fmtNum(nAll, 0)} href="/app/warehouse/envanter" />
        <Stat label={tx('In stock (warehouse)')} value={fmtNum(nIn, 0)} tone="ok" href="/app/warehouse/envanter?stok=1" bar={{ v: nIn, max: Math.max(1, nAll), tone: 'ok' }} />
        <Stat label={tx('Used up')} value={fmtNum(nOut, 0)} tone={nOut ? 'warn' : undefined} sub={tx('came in, all issued')} />
        <Stat label={tx('Not yet arrived')} value={fmtNum(nNo, 0)} sub={tx('ordered, not received')} />
      </StatGrid></div>
      <div className="space-y-4 p-4 sm:p-6">
        {searchParams.new === '1' && (
          <Section title={tx('Item without order')} sub={tx('Client-supplied, returns, old stock')} action={<Link href="/app/warehouse/envanter" className="text-[12px] text-muted hover:text-ink">{tx('Close')}</Link>}>
            <May write={may('inventory_items:create')} hide><form action={createInventoryItem} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
              <Field label={tx('Item name')} required wide><input name="description" required className="input" /></Field>
              <Field label={tx('Qty.')} required><input name="qty" required inputMode="decimal" className="input text-end" /></Field>
              <Field label={tx('Unit')}><input name="unit" defaultValue="EA" className="input" /></Field>
              <MoreFields what={[tx('Project'), tx('Material code'), tx('Unit price'), tx('Note')].join(', ')}>
                <Field label={tx('Project')}><select name="project_id" className="input"><option value="">—</option>{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no}</option>)}</select></Field>
                <Field label={tx('Material code')}><input name="item_code" className="input" /></Field>
                <Field label={tx('Unit price')}><input name="unit_price" inputMode="decimal" className="input text-end" /></Field>
                <Field label={tx('Currency')}><input name="currency" defaultValue="TRY" className="input" /></Field>
                <Field label={tx('Note')} wide><input name="notes" className="input" /></Field>
              </MoreFields>
              <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4"><button className="btn-gold">{tx('Add')}</button><Link href="/app/warehouse/reserves/new" className="text-[13px] text-gold hover:underline">{tx('With all its details, or many at once from Excel')}</Link></div>
            </form></May>
          </Section>)}
        <section className="card overflow-x-auto p-4">
          <form className="flex flex-wrap items-center gap-2"><span className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-border bg-canvas px-2.5 sm:max-w-sm"><Search size={15} className="text-muted" /><input name="q" defaultValue={searchParams.q} placeholder={tx('Number or description')} className="w-full bg-transparent py-2 text-sm outline-none" /></span><label className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-[13px]"><input type="checkbox" name="stok" value="1" defaultChecked={searchParams.stok === '1'} className="h-4 w-4 accent-[#c9a227]" /> {tx('In stock only')}</label><button className="btn-ghost !py-2">{tx('Apply')}</button></form>
          <div className="mt-3 flex items-center justify-end gap-2"><span className="text-[12px] text-muted">{tx('Display')}</span><div className="seg"><a href={href('tablo')} className={v === 'tablo' ? 'on' : ''}>{tx('Table')}</a><a href={href('kart')} className={v === 'kart' ? 'on' : ''}>{tx('Cards')}</a></div></div>
          <div className={`mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3 ${cardsCls}`}>
            {firstRows(inv, searchParams).map((i: any) => { const [sl, st] = state(i); return (
              <Link key={i.id} href={`/app/warehouse/envanter/${i.id}`} className="flex flex-col gap-2 rounded-xl border border-border bg-canvas p-3 transition hover:border-layer/60">
                <div className="flex items-center justify-between gap-2"><span className="code text-gold">{i.inv_no}</span><Pill tone={st}>{sl}</Pill></div>
                <p className="line-clamp-2 min-h-[2.5em] text-[13px]"><AbcBadge cls={abcOf(i.id)} /> {i.description}</p>
                <div className="flex items-baseline gap-1.5"><span className={`num text-[22px] font-semibold ${st === 'ok' ? 'text-ok' : 'text-muted'}`}>{fmtNum(i.in_stock, 3)}</span><span className="text-[12px] text-muted">/ {fmtNum(i.qty, 3)} {i.unit}</span></div>
                <Bar h={5} segments={flow(i)} />
                <p className="flex justify-between text-[11px] text-muted"><span className="num">↓ {fmtNum(i.received, 3)} · ↑ {fmtNum(i.withdrawn, 3)} · ⇄ {fmtNum(i.debited, 3)}</span><span className="code">{i.po_id ? poNo(i.po_id) : tx('No order')}</span></p>
              </Link>); })}
          </div>
          <div className={`-mx-4 mt-3 overflow-x-auto ${tableCls}`}><table className="tbl min-w-full"><thead><tr><th>{tx('No.')}</th><th>{tx('Order')}</th><th>{tx('Description')}</th><th className="text-end">{tx('Item')}</th><th>{tx('Flow (in · out · custody)')}</th><th className="text-end">{tx('In stock (warehouse)')}</th></tr></thead>
            <tbody>{firstRows(inv, searchParams).map((i: any) => (
              <tr key={i.id}>
                <td><Link href={`/app/warehouse/envanter/${i.id}`} className="font-mono text-gold">{i.inv_no}</Link></td>
                <td>{i.po_id ? <Link href={`/app/orders/${i.po_id}?sekme=envanter`} className="font-mono text-[12px] text-gold">{poNo(i.po_id)}</Link> : <span className="text-muted">—</span>}</td>
                <td><AbcBadge cls={abcOf(i.id)} /> {i.description}</td>
                <td className="num">{fmtNum(i.qty, 3)} <span className="text-muted">{i.unit}</span></td>
                <td className="min-w-[180px]"><Bar h={5} segments={flow(i)} /><span className="mt-1 block text-[11px] text-muted tabular-nums">↓ {fmtNum(i.received, 3)} · ↑ {fmtNum(i.withdrawn, 3)} · ⇄ {fmtNum(i.debited, 3)}</span></td>
                <td className={`num font-semibold ${Number(i.in_stock) > 0 ? 'text-ok' : 'text-muted'}`}>{fmtNum(i.in_stock, 3)}</td>
              </tr>))}</tbody></table></div>
          <MoreRows of={inv?.length ?? 0} limit={300} />
          {!inv?.length && <Empty title={tx('No inventory items')} text={tx('Created automatically when an order line is added; add an item without an order with the button above.')} />}
        </section>
      </div>
    </div>
  );
}
