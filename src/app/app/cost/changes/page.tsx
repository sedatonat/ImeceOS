import { canWrite } from '@/lib/rights';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Empty, FilterChips, Pill, Section, StatusPill, StatusTabs, May } from '@/components/ui';
import { noticeState } from '@/lib/schedule';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { CE_TYPE_TR, COST_TYPES, loadProjects, ORIGIN_TR, SCOPE_TR, STATUS_TR } from '@/lib/finance';
import { Help, N0, Nz, ProjectBar } from '../nav';
import { createChangeEvent } from '../fin-actions';
import { tx } from '@/lib/tx';
import { todayIst } from '@/lib/day';

/** Change events (Procore Change Events): every event affecting scope in one record; the client (PCO) and subcontractor (CCO) sides are generated from here. */
export default async function Degisiklik(props: { searchParams: Promise<{ p?: string; durum?: string; yeni?: string; q?: string; bild?: string; ref?: string; title?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['fin_change_events', 'fin_change_events']);
  const { projects, pid } = await loadProjects(supabase, searchParams.p);
  const [{ data: evs }, { data: wps }, { data: pos }] = await Promise.all([
    supabase.from('fin_change_events').select('*, fin_change_event_lines(rom_cost, rom_revenue), fin_prime_cos(id, status, fin_prime_co_lines(revenue_amount, cost_amount)), fin_commitment_cos(id, status, fin_commitment_co_lines(amount))').eq('project_id', pid).order('created_at', { ascending: false }),
    supabase.from('wps_nodes').select('code, name').order('code'),
    supabase.from('po').select('id, number, title, status').eq('project_id', pid).in('status', ['approved', 'closed']).order('number'),
  ]);
  const durum = searchParams.durum ?? 'open';
  const qq = (searchParams.q ?? '').toLocaleLowerCase('tr-TR');
  // Notice period (FIDIC 20.2.1): default 28 days from awareness. Upcoming (7 days) and overdue are red.
  const today = todayIst();
  const ns = (e: any) => noticeState(e.aware_date, e.notice_days, e.notice_date, today);
  const urgent = (e: any) => e.status === 'open' && ['late', 'soon'].includes(ns(e).state);
  const list = (evs ?? []).filter((e) => (durum === 'all' || e.status === durum) && (!qq || `${e.number} ${e.title} ${e.origin_ref ?? ''}`.toLocaleLowerCase('tr-TR').includes(qq)) && (!searchParams.bild || urgent(e)));
  const nUrgent = (evs ?? []).filter(urgent).length;
  const base = `/app/cost/changes?p=${pid}&durum=${durum}${searchParams.q ? `&q=${encodeURIComponent(searchParams.q)}` : ''}`;
  const NoticeCell = ({ e }: { e: any }) => {
    const n = ns(e);
    if (n.state === 'none') return <span className="text-[12px] text-muted">—</span>;
    if (n.state === 'given') return <Pill tone="ok" dot={false}>{tx('notified')} {fmtDate(e.notice_date)}</Pill>;
    if (n.state === 'given_late') return <Pill tone="warn" dot={false}>{tx('notified late {notice_date}', { notice_date: fmtDate(e.notice_date) })}</Pill>;
    if (n.state === 'late') return <Pill tone="danger">{tx('{a} days overdue · {due}', { a: -n.left!, due: fmtDate(n.due) })}</Pill>;
    return <span className={n.state === 'soon' ? 'text-[12px] font-semibold text-danger' : 'text-[12px] text-muted'}>{tx('{due} · {left} days', { due: fmtDate(n.due), left: n.left })}</span>;
  };
  const cnt = (s: string) => (evs ?? []).filter((e) => e.status === s).length;
  const sum = (xs: any[], k: string) => xs.reduce((a, x) => a + Number(x[k] ?? 0), 0);
  const apprRev = (e: any) => (e.fin_prime_cos ?? []).filter((c: any) => c.status === 'approved').reduce((a: number, c: any) => a + sum(c.fin_prime_co_lines ?? [], 'revenue_amount'), 0);
  const apprCost = (e: any) => (e.fin_commitment_cos ?? []).filter((c: any) => c.status === 'approved').reduce((a: number, c: any) => a + sum(c.fin_commitment_co_lines ?? [], 'amount'), 0);
  return (
    <div>
      <PageHead title={tx('Change management')} kicker={tx('Change event (CE) → client change (PCO) · subcontractor change (CCO) · budget change (BCH)')}>
        <Link href="/app/cost/changes/unbilled" className="btn-ghost">{tx('Changes nobody has billed')}</Link>
        <Link href="/app/cost/changes/negotiations" className="btn-ghost">{tx('Change negotiations')}</Link>
        <May write={may('fin_change_events')} hide><a href={`/app/cost/changes?p=${pid}&yeni=1`} className="btn-gold">{tx('New event')}</a></May>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <ProjectBar projects={projects} pid={pid} keep={{ durum }}><input name="q" defaultValue={searchParams.q ?? ''} placeholder={tx('Search: no., title, reference')} className="input !w-60" /></ProjectBar>
        {searchParams.yeni && (
          <Section title={tx('New change event')} sub={tx('Source (RFI, site instruction, NCR…), scope and rough estimate (ROM). Lines can also be added later.')}>
            <datalist id="wps">{(wps ?? []).map((w) => <option key={w.code} value={w.code}>{w.name}</option>)}</datalist>
            <May write={may('fin_change_events')} hide><form action={createChangeEvent} className="space-y-3">
              <input type="hidden" name="project_id" value={pid} />
              <div className="grid gap-2 sm:grid-cols-6">
                <input name="title" required defaultValue={searchParams.title} placeholder={tx('Title *')} className="input sm:col-span-3" />
                <select name="origin" defaultValue={searchParams.ref ? 'DESIGN' : undefined} className="input">{Object.entries(ORIGIN_TR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                <input name="origin_ref" defaultValue={searchParams.ref} placeholder={tx('Reference (ANA-RFI-000012)')} className="input" />
                <select name="scope" defaultValue="tbd" className="input">{Object.entries(SCOPE_TR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                <select name="ce_type" className="input sm:col-span-2">{Object.entries(CE_TYPE_TR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                <input name="description" placeholder={tx('Description')} className="input sm:col-span-4" />
              </div>
              <div className="grid gap-1.5">
                <div className="hidden grid-cols-[120px_100px_2fr_1.4fr_1fr_1fr] gap-1.5 text-[10px] uppercase tracking-[0.1em] text-muted sm:grid"><span>WPS</span><span>{tx('Type')}</span><span>{tx('Description')}</span><span>{tx('Contract / order')}</span><span className="text-end">{tx('ROM cost')}</span><span className="text-end">{tx('ROM revenue')}</span></div>
                {Array.from({ length: 4 }).map((_, i) => <div key={i} className="grid grid-cols-2 gap-1.5 sm:grid-cols-[120px_100px_2fr_1.4fr_1fr_1fr]">
                  <input name={`wps_code_${i}`} list="wps" placeholder="WPS" className="input !py-1.5 font-mono text-[12px]" />
                  <select name={`cost_type_${i}`} className="input !py-1.5"><option value="">{tx('Type')}</option>{COST_TYPES.map(([c]) => <option key={c} value={c}>{c}</option>)}</select>
                  <input name={`description_${i}`} placeholder={tx('Description')} className="input !py-1.5" />
                  <select name={`po_id_${i}`} className="input !py-1.5"><option value="">{tx('— no contract —')}</option>{(pos ?? []).map((p) => <option key={p.id} value={p.id}>{p.number} · {p.title}</option>)}</select>
                  <input name={`rom_cost_${i}`} placeholder="0" className="input !py-1.5 text-end" /><input name={`rom_revenue_${i}`} placeholder="0" className="input !py-1.5 text-end" />
                </div>)}
              </div>
              <div className="flex gap-2"><button className="btn-gold">{tx('Open event')}</button><a href={`/app/cost/changes?p=${pid}`} className="btn-ghost">{tx('Cancel')}</a></div>
            </form></May>
          </Section>)}
        {nUrgent > 0 && !searchParams.bild && <a href={`${base}&bild=1`} className="inline-flex items-center gap-1.5 rounded-lg border border-danger/50 px-3 py-1 text-[12px] text-danger hover:bg-danger/10">{tx('Notice period due / passed · {nUrgent}', { nUrgent })}</a>}
        <FilterChips chips={searchParams.bild ? [{ label: tx('Only notice period due / passed'), href: base }] : []} />
        <StatusTabs cur={durum} href={(k) => `/app/cost/changes?p=${pid}&durum=${k}`} tabs={[{ k: 'open', l: tx('Open'), n: cnt('open'), tone: 'gold' }, { k: 'closed', l: tx('Closed'), n: cnt('closed'), tone: 'ok' }, { k: 'void', l: tx('Cancelled'), n: cnt('void') }, { k: 'all', l: tx('All'), n: evs?.length }]} />
        <div className="card overflow-x-auto">
          <table className="tbl tbl-sticky min-w-full">
            <thead><tr><th>{tx('No.')}</th><th>{tx('Title')}</th><th>{tx('Source')}</th><th>{tx('Scope')}</th><th>{tx('Kind')}</th><th className="text-end">{tx('ROM cost')}</th><th className="text-end">{tx('ROM revenue')}</th><th className="text-end">{tx('Approved PCO')}</th><th className="text-end">{tx('Approved CCO')}</th><th className="text-end">{tx('Estimated margin')}</th><th>{tx('Latest notice')}</th><th className="text-end">{tx('Ext. (days)')}</th><th>{tx('Status')}</th><th>{tx('Opened')}</th></tr></thead>
            <tbody>{list.map((e) => { const rc = sum(e.fin_change_event_lines ?? [], 'rom_cost'), rr = sum(e.fin_change_event_lines ?? [], 'rom_revenue'); return (
              <tr key={e.id} className={urgent(e) ? '[&>td:first-child]:border-s-2 [&>td:first-child]:border-s-danger' : ''}>
                <td><Link href={`/app/cost/changes/${e.id}`} className="code text-gold hover:underline">{e.number}</Link></td>
                <td><Link href={`/app/cost/changes/${e.id}`} className="hover:text-gold">{e.title}</Link>{e.origin_ref && <span className="ms-1 chip">{e.origin_ref}</span>}</td>
                <td className="text-[12px]">{ORIGIN_TR[e.origin]}</td>
                <td><StatusPill s={e.scope === 'out' ? 'open' : e.scope === 'in' ? 'draft' : 'pending'} label={SCOPE_TR[e.scope]} /></td>
                <td className="text-[12px] text-muted">{CE_TYPE_TR[e.ce_type]}</td>
                <td className="text-end tabular-nums">{Nz(rc)}</td><td className="text-end tabular-nums">{Nz(rr)}</td>
                <td className="text-end tabular-nums">{Nz(apprRev(e))}</td><td className="text-end tabular-nums">{Nz(apprCost(e))}</td>
                <td className={`text-end tabular-nums ${rr - rc < 0 ? 'text-danger' : ''}`}>{e.scope === 'out' ? N0(rr - rc) : '—'}</td>
                <td className="whitespace-nowrap">{e.status === 'open' || e.notice_date ? <NoticeCell e={e} /> : <span className="text-[12px] text-muted">—</span>}</td>
                <td className="text-end tabular-nums">{e.eot_days ? `${e.eot_days}${e.eot_granted_days != null ? ` / ${e.eot_granted_days}` : ''}` : '—'}</td>
                <td><StatusPill s={e.status} label={STATUS_TR[e.status]} /></td><td className="text-[12px] text-muted">{fmtDate(e.created_at)}</td>
              </tr>); })}</tbody>
          </table>
          {!list.length && <Empty title={tx('No change events')} text={tx('Anything that may affect scope, cost or time (RFI answer, site instruction, design revision, NCR) is opened here.')} action={<a href={`/app/cost/changes?p=${pid}&yeni=1`} className="btn-gold">{tx('Open an event')}</a>} />}
        </div>
        <Help>
          <p>{tx('Procore flow:')} <b>{tx('an event')}</b> {tx('is opened first with a rough estimate (ROM).')} <b>{tx('Out of scope')}</b> {tx('then for the client a')} <b>PCO</b> {tx('(revenue + budget) is prepared; when the client approves, the revised budget and contract grow and the revenue line is added to the progress payment schedule (SOV). The impact on subcontractor/vendor is')} <b>CCO</b> {tx('written to the commitment with it.')} <b>{tx('In scope')}</b> {tx('events do not go to the client; their cost is covered from contingency with a')} <b>BCH</b> {tx('.')}</p>
          <p>{tx('A pending PCO appears in the report column "pending budget change", a pending CCO in "pending cost change"; so EAC also includes changes not yet signed.')}</p>
        </Help>
      </div>
    </div>
  );
}
