import { tx, L, uiLocale } from '@/lib/tx';
import Link from 'next/link';
import { ArrowLeftRight, Boxes, Building2, ClipboardCheck, Gauge, PackageCheck, PackageMinus, Shapes, Undo2, UserRoundCheck, AlertTriangle, ArrowRight } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtDate, ago } from '@/lib/format';
import { Bar, Empty, More, Pill, QuickAction, Section, Stat, StatGrid, Timeline, toneOf } from '@/components/ui';
import { DOC } from './meta';

const DOC_ICON: Record<string, any> = { receipt: PackageCheck, withdrawal: PackageMinus, debit: UserRoundCheck, return: Undo2, transfer: ArrowLeftRight, vendor_return: Undo2 };
const KIND: Record<string, string> = L({ closed: 'Closed warehouse', open: 'Open yard', container: 'Container', central: 'Central warehouse' });

/** WMS home (U-10, U-14): quick document, warehouse cards, recent movements, 3D entry. */
export default async function Ambar() {
  const { supabase } = await requireActive();
  const [{ data: whs }, { data: bal }, { data: docs }, { count: uosdOpen }, { count: waiting }, { count: mins }] = await Promise.all([
    supabase.from('warehouses').select('id, code, name, kind').order('code'),
    supabase.from('stock_balance').select('warehouse_id, qty'),
    supabase.from('stock_docs').select('id, number, doc_type, doc_date, status, created_at, warehouses!stock_docs_warehouse_id_fkey(code)').order('created_at', { ascending: false }).limit(10),
    supabase.from('uosd').select('id', { count: 'exact', head: true }).eq('status', 'open'),
    supabase.from('stock_docs').select('id', { count: 'exact', head: true }).eq('status', 'waiting'),
    supabase.from('min_stock').select('id', { count: 'exact', head: true }),
  ]);
  const lines = (w: string) => (bal ?? []).filter((b: any) => b.warehouse_id === w && Number(b.qty) > 0).length;
  const max = Math.max(1, ...(whs ?? []).map((w) => lines(w.id)));
  const totalLines = (bal ?? []).filter((b: any) => Number(b.qty) > 0).length;

  return (
    <div>
      <PageHead title={tx('Warehouse')} kicker={tx('WMS · stock, documents, layout')}>
        {/* Sub-pages are in the side menu; only the two most frequent actions in the header (U-06) */}
        <Link href="/app/warehouse/envanter" className="btn-ghost">{tx('Inventory')}</Link>
        <Link href="/app/warehouse/new?tur=receipt" className="btn-gold">+ {tx('Goods receipt')}</Link>
      </PageHead>

      <div className="space-y-5 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Warehouse')} value={whs?.length ?? 0} sub={tx('Main, site and annex buildings')} icon={Building2} href="/app/warehouse/depolar" />
          <Stat label={tx('Items in stock')} value={totalLines.toLocaleString(uiLocale())} sub={tx('Warehouse × item lines')} icon={Boxes} href="/app/warehouse/envanter" />
          <Stat label={tx('Documents awaiting approval')} value={waiting ?? 0} sub={tx('MRR and transfer approval')} icon={ClipboardCheck} tone={waiting ? 'warn' : undefined} href="/app/warehouse/belgeler" />
          <Stat label={tx('Open UOS&D')} value={uosdOpen ?? 0} sub={tx('{n} minimum stock rules', { n: mins ?? 0 })} icon={AlertTriangle} tone={uosdOpen ? 'danger' : 'ok'} href="/app/warehouse/uosd" />
        </StatGrid>

        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 space-y-5">
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{tx('New stock document')}</p>
              <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
                {Object.entries(DOC).map(([k, v]) => (
                  <QuickAction key={k} href={k === 'transfer' ? '/app/warehouse/transfer' : `/app/warehouse/new?tur=${k}`} icon={DOC_ICON[k] ?? Boxes} label={v.label} sub={`${v.prefix} · ${v.desc}`}
                    tone={v.sign > 0 ? 'ok' : k === 'vendor_return' ? 'danger' : 'gold'} />))}
              </div>
            </div>

            <Section title={tx('Warehouse list')} sub={tx('Occupancy by number of items in stock')} action={<More href="/app/warehouse/depolar">{tx('Locations')}</More>}>
              {whs?.length ? (
                <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
                  {whs.map((w) => (
                    <Link key={w.id} href={`/app/warehouse/depolar#${w.code}`} className="rounded-xl border border-border p-3.5 transition hover:border-layer/60 hover:bg-surface-2/40">
                      <div className="flex items-center gap-2"><span className="code text-gold">{w.code}</span><span className="flex-1" /><Pill tone={w.kind === 'central' ? 'gold' : w.kind === 'open' ? 'info' : 'muted'}>{KIND[w.kind] ?? w.kind}</Pill></div>
                      <p className="mt-1 truncate text-[14px] font-medium">{w.name}</p>
                      {/* Dominant pattern on Pinterest WMS boards: shelf-slot grid coloured by occupancy (see KURUL-48 evidence table) */}
                      <div className="mt-3 flex items-center gap-3">
                        <div className="grid flex-1 grid-cols-10 gap-1" aria-label={tx('{n} items in stock', { n: lines(w.id) })}>
                          {Array.from({ length: 20 }, (_, i) => <span key={i} className={`h-2.5 rounded-[3px] ${i < Math.round((lines(w.id) / max) * 20) ? 'bg-gold' : 'bg-surface-2'}`} />)}
                        </div>
                        <span className="w-12 text-end text-[12px] tabular-nums text-muted">{lines(w.id)}</span>
                      </div>
                    </Link>))}
                </div>
              ) : <Empty title={tx('No warehouse defined')} text={tx('First define a warehouse and location structure (SITE-WH-ZN-AA-RR-LL-BB).')} action={<Link href="/app/warehouse/depolar" className="btn-gold">{tx('Define warehouse')}</Link>} />}
            </Section>
          </div>

          <div className="space-y-5">
            <Link href="/app/warehouse/3d" className="group relative block overflow-hidden rounded-2xl border border-border bg-gradient-to-br from-gold/25 via-surface to-accent/20 p-5 transition hover:border-layer/60">
              <Shapes size={88} className="absolute -end-3 -top-3 text-gold/20 transition group-hover:rotate-6" />
              <p className="kicker">{tx('Layout')}</p>
              <p className="mt-1 text-[18px] font-semibold">{tx('3D warehouse · map · designer')}</p>
              <p className="mt-1 max-w-[240px] text-[12px] text-muted">{tx('See warehouses on the map, walk the aisles, click a location code to open its stock.')}</p>
              <span className="mt-4 inline-flex items-center gap-1 text-[13px] font-medium text-gold">{tx('View record')} <ArrowRight size={14} /></span>
            </Link>
            <Section title={tx('Recent movements')} action={<More href="/app/warehouse/belgeler" />}>
              <Timeline empty={tx('No documents yet.')} items={(docs ?? []).map((d: any) => ({
                tone: toneOf(d.status) === 'muted' ? (DOC[d.doc_type]?.sign > 0 ? 'ok' : 'gold') : toneOf(d.status),
                text: <Link href={`/app/warehouse/${d.id}`} className="hover:text-gold"><span className="code text-gold">{d.number}</span> · {DOC[d.doc_type]?.label ?? d.doc_type}{d.warehouses?.code ? ` · ${d.warehouses.code}` : ''}</Link>,
                when: <span title={fmtDate(d.doc_date)}>{ago(d.created_at)}</span>,
              }))} />
            </Section>
            <Link href="/app/warehouse/minimum" className="flex items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-3 text-[13px] hover:border-layer/60"><Gauge size={18} className="text-gold" /><span className="flex-1">{tx('Minimum stock and order suggestions')}</span><ArrowRight size={14} className="text-muted" /></Link>
          </div>
        </div>
      </div>
    </div>
  );
}
