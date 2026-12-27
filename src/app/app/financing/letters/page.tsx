import Link from 'next/link';
import { ScrollText } from 'lucide-react';
import { Bar, Empty, Pill, Section, SidePanel, Stat, StatGrid, StatusTabs, type Tone } from '@/components/ui';
import { addDays } from '@/lib/claims';
import { todayIst } from '@/lib/day';
import { loadProjects } from '@/lib/design-server';
import { LETTER_STEP, letterStep, type Letter, type LetterStep } from '@/lib/financing';
import { loadBanks, loadDraws, loadLetters } from '@/lib/financing-server';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { NoSight, short, sums, Until } from '../parts';
import LetterForm, { type OrderPick } from './LetterForm';
import LetterPanel, { type Order } from './LetterPanel';

type SP = { all?: string; id?: string; do?: string; draw?: string; new?: string; po?: string; s?: string };
const STEP_TONE: Record<LetterStep, Tone> = { ask: 'info', ship: 'gold', late: 'danger', present: 'warn', pay: 'gold', close: 'muted', done: 'ok' };

const PICK = 'id, number, title, currency, project_id, vendor_id, vendors(name)';
/** The newest orders to choose from, and always the one that is meant: an older order may not fall out of the list, or saving would lose it. */
async function pickOrders(s: Parameters<typeof loadBanks>[0], own: string | null): Promise<OrderPick[]> {
  const [list, one, lines] = await Promise.all([s.from('po').select(PICK).in('status', ['approved', 'waiting', 'draft']).not('po_type', 'eq', 'SC').order('created_at', { ascending: false }).order('id').limit(400), own ? s.from('po').select(PICK).eq('id', own) : null, own ? s.from('po_lines').select('qty, unit_price').eq('po_id', own) : null]);
  const rows = (list.data ?? []) as unknown as OrderPick[], total = (lines?.data ?? []).reduce((a, l) => a + Number(l.qty) * Number(l.unit_price), 0), mine = ((one?.data ?? []) as unknown as OrderPick[]).map((o) => ({ ...o, total }));
  return [...mine, ...rows.filter((r) => r.id !== own)];
}

/** Letters of credit: until when the goods have to leave, the documents have to reach the bank, and the bank takes the money. */
export default async function Letters(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), rights = await loadRights(supabase, 'financing');
  if (!rights.has('financing.records.view')) return <div><PageTitle title={tx('Letters of credit')} /><div className="p-4 sm:p-6"><NoSight /></div></div>;
  const today = todayIst(), can = rights.has('financing.letters.change'), done = sp.s === 'done';
  const [banks, all, draws, projects] = await Promise.all([loadBanks(supabase), loadLetters(supabase), loadDraws(supabase), loadProjects(supabase)]);
  const pos = all.map((c) => c.po_id).filter(Boolean) as string[], [orders, vendors, picks] = await Promise.all([
    pos.length ? supabase.from('po').select('id, number, title, delivery_date').in('id', pos).then((r) => (r.data ?? []) as Order[]) : [],
    supabase.from('vendors').select('id, name').in('id', [...new Set(all.map((c) => c.vendor_id).filter(Boolean) as string[]), '00000000-0000-0000-0000-000000000000']).then((r) => (r.data ?? []) as { id: string; name: string }[]),
    can && (sp.new || sp.do === 'edit') ? pickOrders(supabase, sp.po ?? all.find((c) => c.id === sp.id)?.po_id ?? null) : []]);
  const order = new Map(orders.map((o) => [o.id, o])), who = new Map(vendors.map((v) => [v.id, v.name])), step = (c: Letter) => letterStep(c, draws, today), live = all.filter((c) => c.status === 'asked' || c.status === 'open'), over = all.filter((c) => c.status === 'closed' || c.status === 'cancelled');
  const list = (done ? over : live).map((c) => ({ c, st: step(c) })).sort((a, b) => done ? (b.c.opened_on ?? '').localeCompare(a.c.opened_on ?? '') : (a.st.on ?? '9').localeCompare(b.st.on ?? '9')), open = live.filter((c) => c.status === 'open');
  const ships = live.map(step).filter((s) => (s.step === 'ship' || s.step === 'late' || s.step === 'present') && s.on && s.on <= addDays(today, 30)), unpaid = draws.filter((d) => !d.paid_on).map((d) => ({ d, c: all.find((c) => c.id === d.letter_id)! }));
  const url = (o: Partial<SP>) => { const x = new URLSearchParams(Object.entries({ s: done ? 'done' : undefined, ...o }).filter(([, v]) => v) as [string, string][]); return `/app/financing/letters${x.size ? `?${x}` : ''}`; }, chosen = all.find((c) => c.id === sp.id) ?? null, from = picks.find((p) => p.id === sp.po);
  return (
    <div>
      <PageTitle title={tx('Letters of credit')} sub={tx('Until when the goods have to leave, the documents have to reach the bank, and the money goes out')}>{can && banks.live.length > 0 && <Link href={url({ new: '1' })} scroll={false} className="btn-gold">{tx('Enter a letter of credit')}</Link>}</PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid cols={3}>
          <Stat label={tx('Open')} value={open.length ? sums(open.map((c) => [c.currency, step(c).left])) : 0} sub={tx('{n} letters of credit, what is not used yet', { n: open.length })} />
          <Stat label={tx('Shipment or documents in 30 days')} value={ships.length} tone={ships.some((s) => s.step === 'late') ? 'danger' : ships.length ? 'warn' : 'ok'} sub={ships.some((s) => s.step === 'late') ? tx('one of them has passed') : tx('a day that passes costs an extension')} />
          <Stat label={tx('Money the bank will take')} value={unpaid.length ? sums(unpaid.map(({ d, c }) => [c.currency, d.amount])) : 0} sub={unpaid.length ? tx('{n} sets of documents', { n: unpaid.length }) : tx('no documents are waiting')} />
        </StatGrid>
        <StatusTabs cur={done ? 'done' : 'open'} href={(k) => (k === 'done' ? '/app/financing/letters?s=done' : '/app/financing/letters')} tabs={[{ k: 'open', l: tx('Open'), n: live.length, tone: 'ok' }, { k: 'done', l: tx('Closed'), n: over.length }]} />
        <Section pad={false}>
          {list.length ? <div className="overflow-x-auto"><table className="tbl w-full sm:min-w-[980px]">
            <thead><tr><th>{tx('Letter of credit')}</th><th className="hidden sm:table-cell">{tx('Supplier')}</th><th className="hidden sm:table-cell">{tx('Order')}</th><th className="w-[250px] hidden sm:table-cell">{tx('Used')}</th><th>{tx('What comes next')}</th><th className="hidden sm:table-cell">{tx('Until')}</th></tr></thead>
            <tbody>{firstRows(list, sp).map(({ c, st }) => { const o = order.get(c.po_id ?? ''); return (
              <tr key={c.id} className={chosen?.id === c.id ? 'bg-gold/10' : ''}>
                <td><Link href={url({ id: c.id })} scroll={false} className="font-medium hover:text-gold">{c.number ?? tx('without a number yet')}</Link><span className="block text-[12px] text-muted">{banks.of(c.bank_id)?.name}</span><span className="block text-[12px] sm:hidden">{who.get(c.vendor_id ?? '')} · {short(c.amount, c.currency)}</span></td>
                <td className="hidden sm:table-cell">{who.get(c.vendor_id ?? '') ?? '—'}<span className="block max-w-[260px] truncate text-[12px] text-muted">{c.goods}</span></td>
                <td className="hidden sm:table-cell">{o ? <Link href={`/app/orders/${o.id}`} className="code text-gold hover:underline">{o.number}</Link> : '—'}<span className="block text-[12px] text-muted">{projects.of(c.project_id)?.name}</span></td>
                <td className="hidden sm:table-cell"><span className="mb-1 flex justify-between gap-2 whitespace-nowrap text-[12px]"><span className="tabular-nums">{short(c.amount - st.left, c.currency)}</span><span className="text-muted">{tx('of {a}', { a: short(c.amount, c.currency) })}</span></span><Bar h={6} value={c.amount - st.left} max={c.amount} tone="ok" /></td>
                <td><Pill tone={c.status === 'cancelled' ? 'muted' : STEP_TONE[st.step]}>{c.status === 'cancelled' ? tx('Cancelled') : LETTER_STEP[st.step]}</Pill>{!done && <span className="mt-1 block sm:hidden"><Until on={st.on} today={today} soon={21} /></span>}</td>
                <td className="hidden sm:table-cell">{done ? '—' : <Until on={st.on} today={today} soon={21} />}</td>
              </tr>); })}</tbody></table><MoreRows of={list.length} /></div>
            : <Empty icon={ScrollText} title={done ? tx('No closed letter of credit') : tx('No open letter of credit')} text={done ? undefined : tx('For goods from abroad the bank pays the supplier against documents. The days on it are strict: one day late and the bank refuses.')} action={!done && can && banks.live.length > 0 && <Link href={url({ new: '1' })} scroll={false} className="btn-ghost">{tx('Enter a letter of credit')}</Link>} />}
        </Section>
      </div>
      {sp.new && can && <SidePanel wide title={tx('Enter a letter of credit')} sub={tx('The supplier and the project come from the order')} close={url({})}><LetterForm banks={banks.live} projects={projects.live} orders={picks} po={from} today={today} /></SidePanel>}
      {chosen && !sp.new && <LetterPanel s={supabase} c={chosen} st={step(chosen)} draws={draws.filter((d) => d.letter_id === chosen.id)} bank={banks.of(chosen.bank_id)?.name ?? ''} banks={banks.live} vendor={who.get(chosen.vendor_id ?? '') ?? null} order={order.get(chosen.po_id ?? '') ?? null} orders={picks} projects={projects} rights={rights} today={today} doing={sp.do} draw={sp.draw} close={url({})} at={(k, d) => url({ id: chosen.id, do: k, draw: d })} />}
    </div>);
}
