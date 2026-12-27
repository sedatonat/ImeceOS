import { canWrite } from '@/lib/rights';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Pill, SidePanel, StatusTabs, May } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';
import DateField from '@/components/DateField';
import { createShipment } from './actions';
import { SH_STATUS, FLAGS, SH_STEPS } from './meta';
import { fetchAll } from '@/lib/fetch-all';
import { todayIst } from '@/lib/day';
import { findWords } from '@/lib/find-words';

const FILTERS = [['prj', 'job_no'], ['voyage', 'voyage_name'], ['vendor', 'vendor_name'], ['order', 'po_number']] as const;

export default async function Sevkiyat(props: { searchParams: Promise<{ all?: string; po?: string; durum?: string; q?: string; yeni?: string; voyage?: string; vendor?: string; order?: string; prj?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['shipments:create', 'shipments:create']);
  let q = supabase.from('v_shipment_list').select('*').order('created_at', { ascending: false }).limit(300);
  if (searchParams.durum) q = q.eq('status', searchParams.durum);
  q = findWords(q, searchParams.q, ['scn', 'description', 'voyage_name', 'vendor_name', 'po_number', 'po_agreement']);
  for (const [k, col] of FILTERS) if (searchParams[k]) q = q.ilike(col, `%${searchParams[k]}%`);
  const [{ data: list }, { data: pos }, { data: projects }, { data: allSt }, { data: jobs }] = await Promise.all([
    q, supabase.from('po').select('id, number, title').neq('status', 'closed').order('created_at', { ascending: false }), supabase.from('projects').select('id, job_no, name'),
    fetchAll(() => supabase.from('shipments').select('status')),
    supabase.from('job_numbers').select('id, job_no, projects(job_no)').order('job_no'),
  ]);
  const nSt = (k: string) => (allSt ?? []).filter((x: any) => x.status === k).length;
  const href = (p: Record<string, string | undefined>) => { const u = new URLSearchParams(); Object.entries({ durum: searchParams.durum, q: searchParams.q, ...p }).forEach(([a, b]) => b && u.set(a, b)); const t = u.toString(); return `/app/shipments${t ? '?' + t : ''}`; };
  const tone: Record<string, 'gold' | 'info' | 'warn' | 'ok'> = { ready: 'gold', on_way: 'info', at_port: 'warn', at_site: 'ok' };
  return (
    <div>
      <PageHead title={tx('Shipments')} kicker={tx('SCN: project no. + sequence · order → package → voyage → warehouse receipt')}>
        <Link href="/app/shipments/voyages" className="btn-ghost">{tx('Voyages')}</Link>
        <Link href="/app/tracking" className="btn-ghost">{tx('Track on map')}</Link>
        <Link href="/app/shipments/invoices" className="btn-ghost">{tx('Invoice search')}</Link>
        <May write={may('shipments:create')} hide><Link href={href({ yeni: '1' })} scroll={false} className="btn-gold">+ {tx('New shipment')}</Link></May>
      </PageHead>
      <div className="space-y-3 p-4 sm:p-6">
        <StatusTabs cur={searchParams.durum ?? ''} href={(k) => href({ durum: k || undefined })}
          tabs={[{ k: '', l: tx('All'), n: (allSt ?? []).length }, ...Object.entries(SH_STATUS).map(([k, l]) => ({ k, l, n: nSt(k), tone: tone[k] }))]} />
        <form className="flex flex-wrap items-center gap-2">
          {searchParams.durum && <input type="hidden" name="durum" value={searchParams.durum} />}
          <span className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-border bg-canvas px-2.5 sm:max-w-sm"><Search size={15} className="text-muted" /><input name="q" defaultValue={searchParams.q} placeholder={tx('SCN, description, voyage, vendor, order')} className="w-full bg-transparent py-2 text-sm outline-none" /></span>
          {FILTERS.map(([k]) => <input key={k} name={k} defaultValue={searchParams[k]} placeholder={({ prj: tx('Project'), voyage: tx('Voyage'), vendor: tx('Vendor'), order: tx('Order') })[k]} className="input !w-28" />)}
          <button className="btn-ghost !py-2">{tx('Apply')}</button>
          <span className="ms-auto text-[12px] text-muted">{tx('{n} shipments', { n: list?.length ?? 0 })}</span>
        </form>
        <div className="card overflow-hidden"><div className="max-h-[calc(100vh-300px)] overflow-auto">
          <table className="tbl tbl-sticky min-w-full"><thead><tr><th>SCN</th><th>{tx('Item name')}</th><th>{tx('Order · vendor')}</th><th>{tx('PO release')}</th><th>{tx('Creation date')}</th><th>{tx('Status')}</th><th>{tx('Voyage / bill of lading')}</th><th className="text-end">{tx('Gross kg')}</th></tr></thead>
            <tbody>{firstRows(list, searchParams).map((s: any) => (
              <tr key={s.id}>
                <td className="whitespace-nowrap"><Link href={`/app/shipments/${s.id}`} className="code font-medium text-gold hover:underline">{s.scn}</Link></td>
                <td className="max-w-[280px] truncate" title={s.description}>{s.description}</td>
                <td><span className="code block">{s.po_agreement ?? s.po_number ?? '—'}</span><span className="block text-[12px] text-muted">{s.vendor_name ?? '—'}</span></td>
                <td className="code">{s.po_release ?? '—'}</td><td className="whitespace-nowrap">{fmtDate(s.creation_date)}</td>
                <td><div className="flex flex-col gap-1.5"><Pill tone={tone[s.status] ?? 'muted'}>{SH_STATUS[s.status] ?? s.status}</Pill><Route st={s.status} /></div></td>
                <td className="text-[12px]">{s.voyage_name ? <span className="chip">{s.voyage_name}</span> : <span className="text-muted/60">{tx('not on a voyage')}</span>}{s.consignment_number ? <span className="ms-1 text-muted">{s.consignment_number}</span> : ''}</td>
                <td className="num">{s.gross_weight ? fmtNum(s.gross_weight) : '—'}</td></tr>))}</tbody></table><MoreRows of={list?.length ?? 0} limit={300} />
          {!list?.length && <Empty title={searchParams.q || searchParams.durum ? tx('No shipments match the filter') : tx('No shipments yet')} text={tx('A shipment is the part of an order that is packed and sent; it can also be opened from the PO detail.')} action={<Link href={href({ yeni: '1' })} className="btn-gold">+ {tx('New shipment')}</Link>} />}
        </div></div>
      </div>
      {(searchParams.yeni === '1' || searchParams.po) && (
        <SidePanel title={tx('New shipment')} sub={tx('The number (SCN) is assigned as project no. + sequence')} close={href({ yeni: undefined, po: undefined })}>
          <May write={may('shipments:create')} hide><form action={createShipment} className="grid gap-3">
            <Field label={tx('Order')} hint={tx('If selected, vendor and delivery term come from the order')}><select name="po_id" defaultValue={searchParams.po} className="input"><option value="">—</option>{(pos ?? []).map((p) => <option key={p.id} value={p.id}>{p.number} · {p.title}</option>)}</select></Field>
            <Field label={tx('Project')} required><select name="project_id" className="input">{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></Field>
            <div className="grid gap-3 sm:grid-cols-2"><Field label={tx('Job number')}><select name="job_number_id" className="input"><option value="">{tx('Empty: the job number of the project')}</option>{(jobs ?? []).map((j: any) => <option key={j.id} value={j.id}>{j.job_no} ({j.projects?.job_no})</option>)}</select></Field><Field label={tx('Creation date')} required><DateField name="creation_date" required defaultValue={todayIst()} className="input" /></Field></div>
            <Field label={tx('Item name')} required><input name="description" required className="input" /></Field>
            <Field label={tx('Note')}><input name="remarks" className="input" /></Field>
            <div className="grid gap-3 sm:grid-cols-2"><Field label={tx('Sub-vendor')}><input name="sub_supplier" className="input" /></Field><Field label={tx('Delivery term')}><input name="incoterms" placeholder={tx('from the order')} className="input" /></Field></div>
            <div><p className="label">{tx('Transport conditions')}</p><div className="grid grid-cols-2 gap-2 text-[13px]">{FLAGS.map(([k, l]) => <label key={k} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2"><input type="checkbox" name={k} className="h-4 w-4 accent-[#c9a227]" />{l}</label>)}</div></div>
            <div className="sticky bottom-0 -mx-5 flex gap-2 border-t border-border bg-surface px-5 py-3"><button className="btn-gold">{tx('Create shipment')}</button></div>
          </form></May>
        </SidePanel>)}
    </div>
  );
}

function Route({ st }: { st: string }) {
  const at = SH_STEPS.indexOf(st);
  return (
    <span className="flex items-center" title={SH_STEPS.map((k) => SH_STATUS[k]).join(' → ')} aria-label={`${tx('Itinerary')}: ${at + 1}/${SH_STEPS.length}`}>
      {SH_STEPS.map((k, i) => (
        <span key={k} className="flex items-center">
          {i > 0 && <span className={`h-0.5 w-4 ${i <= at ? 'bg-gold' : 'bg-border'}`} />}
          <span className={`h-2 w-2 rounded-full ${i < at ? 'bg-gold' : i === at ? 'bg-gold ring-2 ring-gold/30' : 'border border-border bg-canvas'}`} />
        </span>
      ))}
    </span>
  );
}
