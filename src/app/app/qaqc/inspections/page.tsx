import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx, L } from '@/lib/tx';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { Pill, StatusTabs } from '@/components/ui';
import { INSP_STATUS, KIND, QC, RESULT, dayOf, discLabel, hm, today } from '@/lib/qaqc';
import { Chips, Empty, Head, NotInstalled, lookups, systemScope } from '../ui';
import { fmtDay } from '@/lib/format';
import { findWords } from '@/lib/find-words';

export const dynamic = 'force-dynamic';

const TABS: [string, string][] = L([['mine', 'Awaiting my signature'], ['open', 'Waiting'], ['hold', 'Awaiting override approval'], ['wet', 'Awaiting wet signature'], ['today', 'Today'], ['late', 'Past due'], ['rejected', 'Rejected (C)'], ['draft', 'Draft'], ['done', 'Completed'], ['all', 'All']]);

/** Inspection request register (WIR / MIR / test / surveillance). Procore Inspections + Gulf WIR/MIR register. */
export default async function Inspections(props: { searchParams: Promise<{ all?: string; tab?: string; k?: string; p?: string; v?: string; q?: string; sys?: string; ok?: string; err?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  let q = supabase.from('qc_inspections').select('id, number, kind, title, discipline, status, result, attempt, planned_at, vendor_id, system_id, parent_id, location_id, location_text, project_id, short_notice, items_failed, ncr_id, hold_override, required_parties, witness_parties').order('planned_at', { ascending: false }).limit(800);
  if (sp.k) q = q.eq('kind', sp.k);
  if (sp.p) q = q.eq('project_id', sp.p);
  if (sp.v) q = q.eq('vendor_id', sp.v);
  q = findWords(q, sp.q, ['number', 'title']);
  // One system: only what still keeps its certificate from being signed (no result, or rejected without a good re-inspection).
  const scope = sp.sys ? systemScope(L, sp.sys) : null;
  if (scope) q = q.eq('project_id', L.sys[sp.sys!]?.project_id ?? '00000000-0000-0000-0000-000000000000').or('result.is.null,result.eq.C,status.eq.AWAIT_WET').not('status', 'in', '(CANCELLED,DRAFT)');
  const { data } = await q;
  const rows = (data ?? []).filter((i: any) => !scope || scope.has(i)), t = today();
  const [{ data: party }, { data: sg }] = await Promise.all([supabase.rpc('qc_party'), supabase.from('qc_signoffs').select('inspection_id, party').in('inspection_id', rows.filter((r: any) => ['SUBMITTED', 'SCHEDULED', 'INSPECTED'].includes(r.status) && !r.result).map((r: any) => r.id))]);
  const signed = new Set((sg ?? []).filter((x: any) => x.party === party).map((x: any) => x.inspection_id));
  const f: Record<string, (i: any) => boolean> = {
    mine: (i) => ['SUBMITTED', 'SCHEDULED', 'INSPECTED'].includes(i.status) && !i.result && !signed.has(i.id) && [...(i.required_parties ?? []), ...(i.witness_parties ?? [])].includes(party),
    hold: (i) => i.status === 'HOLD_REQUEST',
    wet: (i) => i.status === 'AWAIT_WET',
    open: (i) => ['SUBMITTED', 'SCHEDULED'].includes(i.status), today: (i) => ['SUBMITTED', 'SCHEDULED'].includes(i.status) && dayOf(i.planned_at) === t,
    late: (i) => ['SUBMITTED', 'SCHEDULED'].includes(i.status) && !!i.planned_at && dayOf(i.planned_at) < t, rejected: (i) => i.result === 'C' && i.status === 'INSPECTED',
    draft: (i) => i.status === 'DRAFT', done: (i) => !!i.result, all: () => true,
  };
  const tab = scope ? 'all' : sp.tab && f[sp.tab] ? sp.tab : rows.some(f.mine) ? 'mine' : 'open';
  const list = rows.filter(f[tab]).sort((a: any, b: any) => (['mine', 'open', 'today', 'late'].includes(tab) ? String(a.planned_at).localeCompare(String(b.planned_at)) : 0));
  const keep = (o: Record<string, string | undefined>) => `${QC}/inspections?${new URLSearchParams(Object.entries({ tab, k: sp.k, p: sp.p, v: sp.v, q: sp.q, sys: sp.sys, ...o }).filter(([, v]) => v) as [string, string][])}`;
  return (
    <div className="min-w-0">
      <Head kicker={tx('inspection requests')} title={tx('Inspection requests')}
        sub={tx('WIR: inspection of completed work · MIR: acceptance of material arriving on site · Test: witnessed test · Surveillance. If the request is linked to an ITP activity, the hold point (H) rule applies; the result is entered with consultant code A / B / C. After rejection (C) a re-inspection is opened from the same record; the first-time pass rate is calculated from this.')}>
        <a href={`/api/qaqc/export?kind=inspections`} className="btn-ghost">CSV</a>
        <Link href={`${QC}/inspections/new`} className="btn-gold">{tx('New request')}</Link>
      </Head>
      <div className="space-y-4 p-4 sm:p-6">
        {scope ? <p className="text-[13px] text-muted">{tx('What still stands before the signature')}: {scope.name} · <Link href={keep({ sys: undefined, tab: undefined })} className="text-gold hover:underline">{tx('Show all systems')}</Link></p> :
        <StatusTabs tabs={TABS.map(([k, l]) => ({ k, l, n: rows.filter(f[k]).length, tone: k === 'late' || k === 'rejected' || k === 'hold' ? 'danger' : k === 'mine' ? 'gold' : k === 'wet' ? 'warn' : undefined }))} cur={tab} href={(k) => keep({ tab: k })} />}
        <div className="flex flex-wrap items-center gap-3">
          <Chips items={[['', tx('All types')], ...Object.entries(KIND).map(([k, v]) => [k, v.short] as [string, string])]} cur={sp.k ?? ''} href={(k) => keep({ k: k || undefined })} />
          <form className="ms-auto flex flex-wrap gap-2"><input type="hidden" name="tab" value={tab} />{sp.k && <input type="hidden" name="k" value={sp.k} />}
            <select name="v" defaultValue={sp.v ?? ''} className="input !w-auto"><option value="">{tx('All companies')}</option>{L.vendors.map((v: any) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
            <input name="q" defaultValue={sp.q ?? ''} placeholder={tx('No or title')} className="input !w-48" /><button className="btn-ghost">{tx('Search')}</button></form>
        </div>
        {list.length ? (
          <>
            <div className="card hidden overflow-x-auto md:block">
              <table className="tbl tbl-sticky min-w-[980px]">
                <thead><tr><th>{tx('No.')}</th><th>{tx('Type / kind')}</th><th>{tx('Activity / work')}</th><th>{tx('Site location')}</th><th>{tx('Company')}</th><th>{tx('Scheduled for')}</th><th>{tx('Status')}</th><th>{tx('Result')}</th></tr></thead>
                <tbody>{firstRows(list, sp).map((i: any) => (
                  <tr key={i.id}>
                    <td><Link href={`${QC}/inspections/${i.number}`} className="code hover:text-gold">{i.number}</Link></td>
                    <td><span className="chip">{KIND[i.kind]?.short}</span></td>
                    <td className="max-w-[340px]"><Link href={`${QC}/inspections/${i.number}`} className="line-clamp-2 hover:text-gold">{i.title}</Link>
                      <span className="text-[11px] text-muted">{discLabel(i.discipline)}{i.attempt > 1 ? ' · ' + tx('Inspection #{n}', { n: i.attempt }) : ''}{i.hold_override ? tx(' · H overridden') : ''}</span></td>
                    <td className="text-[12px]">{L.loc[i.location_id]?.code ?? i.location_text ?? '—'}</td>
                    <td className="max-w-[160px] truncate text-[12px]">{L.vn[i.vendor_id] ?? '—'}</td>
                    <td className={`whitespace-nowrap text-[12px] ${['SUBMITTED', 'SCHEDULED'].includes(i.status) && dayOf(i.planned_at) < t ? 'text-danger' : ''}`}>{i.planned_at ? `${fmtDay(i.planned_at)} ${hm(i.planned_at)}` : '—'}{i.short_notice && <span title={tx('Shorter than the notice period')} className="ms-1 text-warn">⚑</span>}</td>
                    <td><Pill tone={INSP_STATUS[i.status]?.tone}>{INSP_STATUS[i.status]?.l}</Pill></td>
                    <td>{i.result ? <Pill tone={RESULT[i.result].tone}>{RESULT[i.result].l}</Pill> : <span className="text-muted">—</span>}{i.ncr_id && <Link href={`/app/site/ncr/${i.ncr_id}`} className="ms-1 text-[11px] text-danger">NCR</Link>}</td>
                  </tr>))}</tbody>
              </table>
            </div>
            <div className="space-y-2 md:hidden">{firstRows(list, sp).map((i: any) => (
              <Link key={i.id} href={`${QC}/inspections/${i.number}`} className="card block p-3">
                <div className="flex items-center justify-between gap-2"><span className="code">{i.number}</span>{i.result ? <Pill tone={RESULT[i.result].tone}>{RESULT[i.result].l}</Pill> : <Pill tone={INSP_STATUS[i.status]?.tone}>{INSP_STATUS[i.status]?.l}</Pill>}</div>
                <p className="mt-1 text-[14px]">{i.title}</p>
                <p className="mt-1 text-[12px] text-muted">{L.loc[i.location_id]?.code ?? i.location_text ?? ''} · {i.planned_at ? `${fmtDay(i.planned_at)} ${hm(i.planned_at)}` : ''}</p>
              </Link>))}</div>
            <MoreRows of={list.length} />
          </>
        ) : <Empty t={tx('No records in this tab')} text={tx('Open a new inspection request or switch to another tab.')} action={<Link href={`${QC}/inspections/new`} className="btn-gold">{tx('New request')}</Link>} />}
      </div>
    </div>
  );
}
