import Link from 'next/link';
import { Search } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Empty, FilterChips, Section, StatusPill, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';
import { EXC_TYPES, excOverdue } from '@/lib/lg-exceptions';
import ExceptionForm from './ExceptionForm';
import { lessonDraftHref } from '@/lib/lessons';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import { todayIst } from '@/lib/day';

/** Shipment exception log: delays, damage, short/over, wrong item, customs hold, documents, per shipment or order. */
export default async function ShipmentExceptions(props: { searchParams: Promise<{ all?: string; t?: string; q?: string; tur?: string; id?: string; shipment?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const [{ data: rows }, { data: can }, { data: ships }, { data: pos }, { data: people }] = await Promise.all([
    supabase.from('lg_shipment_exceptions').select('*, shipments(scn, description), po(number), projects(job_no)').order('created_at', { ascending: false }).limit(2000),
    supabase.rpc('has_perm', { p_org: org, p_key: 'logistics.shipment_exceptions.change' }),
    supabase.from('shipments').select('id, scn, description').order('created_at', { ascending: false }).limit(500),
    supabase.from('po').select('id, number').order('created_at', { ascending: false }).limit(500),
    supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active').order('first_name'),
  ]);
  const today = todayIst();
  const all = (rows ?? []) as any[];
  const t = searchParams.t ?? 'open', q = (searchParams.q ?? '').toLowerCase(), tur = searchParams.tur;
  const TYPE = Object.fromEntries(EXC_TYPES);
  const shown = all.filter((r) => (t === 'all' || (t === 'overdue' ? excOverdue(r, today) : r.status === t)) && (!tur || r.exc_type === tur)
    && (!q || [r.title, r.cause, r.action, r.shipments?.scn, r.po?.number, r.projects?.job_no].some((x) => String(x ?? '').toLowerCase().includes(q))));
  const href = (p: Record<string, string | undefined>) => '?' + new URLSearchParams(Object.entries({ t, q: searchParams.q, tur, ...p }).filter(([, v]) => v) as [string, string][]);
  const ppl = (people ?? []).map((p) => ({ id: p.id, label: [p.first_name, p.last_name].filter(Boolean).join(' ') || p.email }));
  const nm = (id?: string | null) => ppl.find((p) => p.id === id)?.label ?? '—';
  const sel = all.find((r) => r.id === searchParams.id);
  const f = sel ?? (searchParams.shipment ? { shipment_id: searchParams.shipment } : {});
  const cost = shown.filter((r) => r.cost_impact).reduce((m, r) => m.set(r.currency || '—', (m.get(r.currency || '—') ?? 0) + Number(r.cost_impact)), new Map<string, number>());
  return (
    <div>
      <PageHead title={tx('Shipment exceptions')} back={{ href: '/app/shipments', label: tx('Shipments') }} kicker={tx('Type · cause · owner · action · due date · cost impact')} />
      <div className="space-y-4 p-4 sm:p-6">
        <StatusTabs cur={t} href={(k) => href({ t: k })} tabs={[{ k: 'open', l: tx('Open'), n: all.filter((r) => r.status === 'open').length }, { k: 'overdue', l: tx('Overdue'), n: all.filter((r) => excOverdue(r, today)).length, tone: 'danger' }, { k: 'closed', l: tx('Closed'), n: all.filter((r) => r.status === 'closed').length }, { k: 'all', l: tx('Everything'), n: all.length }]} />
        <form className="flex flex-wrap items-center gap-2"><input type="hidden" name="t" value={t} />
          <span className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-border bg-canvas px-2.5 sm:max-w-sm"><Search size={15} className="text-muted" /><input name="q" defaultValue={searchParams.q} placeholder={tx('Search: title, cause, SCN, PO, project')} className="w-full bg-transparent py-2 text-sm outline-none" /></span>
          <select name="tur" defaultValue={tur ?? ''} className="input !w-52"><option value="">{tx('All types')}</option>{EXC_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <button className="btn-ghost !py-2">{tx('Show')}</button>
          {cost.size > 0 && <span className="ms-auto text-[12px] text-muted">{tx('Cost impact')}: {[...cost].map(([c, v]) => `${fmtNum(v, 0)} ${c}`).join(' · ')}</span>}
        </form>
        <FilterChips chips={[...(tur ? [{ label: TYPE[tur], href: href({ tur: undefined }) }] : []), ...(q ? [{ label: `“${searchParams.q}”`, href: href({ q: undefined }) }] : [])]} clear={href({ tur: undefined, q: undefined })} />
        <div className="card overflow-x-auto">
          <table className="tbl min-w-full">
            <thead><tr><th>{tx('Exception')}</th><th>{tx('Shipment · order')}</th><th>{tx('Cause')}</th><th>{tx('Owner')}</th><th>{tx('Action')}</th><th>{tx('Due date')}</th><th className="text-end">{tx('Cost impact')}</th><th>{tx('Status')}</th></tr></thead>
            <tbody>{firstRows(shown, searchParams).map((r) => (
              <tr key={r.id}>
                <td><Link href={href({ id: r.id })} className="text-gold hover:underline">{r.title}</Link><span className="block text-[11px] text-muted">{TYPE[r.exc_type] ?? r.exc_type}{r.projects?.job_no ? ` · ${r.projects.job_no}` : ''}</span></td>
                <td className="text-[12px]">{r.shipment_id ? <Link href={`/app/shipments/${r.shipment_id}?sekme=sapma`} className="code text-gold">{r.shipments?.scn}</Link> : '—'}{r.po_id && <Link href={`/app/orders/${r.po_id}`} className="block code text-gold">{r.po?.number}</Link>}</td>
                <td className="max-w-[220px] text-[12px]">{r.cause ?? '—'}</td>
                <td className="text-[12px]">{nm(r.owner)}</td>
                <td className="max-w-[220px] text-[12px]">{r.action ?? '—'}</td>
                <td className={excOverdue(r, today) ? 'font-semibold text-danger' : ''}>{fmtDate(r.due_date)}</td>
                <td className="num text-[12px]">{r.cost_impact ? `${fmtNum(r.cost_impact, 0)} ${r.currency ?? ''}` : '—'}</td>
                <td><StatusPill s={r.status === 'open' ? 'open' : 'closed'} label={r.status === 'open' ? tx('Open') : tx('Closed')} />{r.closed_at && <span className="block text-[11px] text-muted">{fmtDate(r.closed_at)}</span>}{r.status !== 'open' && <Link href={lessonDraftHref({ source: 'exception', source_ref: [r.shipments?.scn, r.po?.number].filter(Boolean).join(' · ') || r.title, title: r.title, project_id: r.project_id, area: 'lojistik', what_happened: r.cause, action: r.action })} className="block text-[11px] text-gold hover:underline">{tx('Save as lesson')}</Link>}</td>
              </tr>))}</tbody>
          </table><MoreRows of={shown.length} />
          {!shown.length && <Empty title={tx('No shipment exceptions')} />}
        </div>
        {can && (
          <Section title={sel ? tx('Edit exception') : tx('New exception')}>
            <ExceptionForm f={f} people={ppl} shipments={(ships ?? []).map((s) => ({ id: s.id, label: `${s.scn ?? ''} · ${s.description}` }))} pos={(pos ?? []).map((p) => ({ id: p.id, label: p.number }))} />
          </Section>)}
      </div>
    </div>
  );
}
