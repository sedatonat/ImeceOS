import { canWrite } from '@/lib/rights';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx, uiLocale, sys } from '@/lib/tx';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { Pill, Props, SidePanel, StatusTabs, MoreFields, Select, May } from '@/components/ui';
import { DISC, PUNCH_CAT, PUNCH_NEXT, PUNCH_OPEN, PUNCH_STATUS, QC, ballInCourt, discLabel, today } from '@/lib/qaqc';
import { Cat, Chips, Empty, F, Head, LocSelect, NotInstalled, PersonSelect, VendorSelect, lookups, systemScope } from '../ui';
import { createPunch, deductPunch, movePunch, ncrFromPunch } from '../actions';
import { fmtDay, fmtDateTimeS } from '@/lib/format';
import { numberInput } from '@/lib/number';

export const dynamic = 'force-dynamic';

/** Punch / snag list. Procore Punch List flow: opener → company (work pending) → ready for check → approver (close / do not accept), dispute. Categories A/B/C block the handover certificate. */
export default async function Punch(props: { searchParams: Promise<{ all?: string; s?: string; c?: string; v?: string; loc?: string; sys?: string; mine?: string; id?: string; new?: string; ok?: string; err?: string }> }) {
  const sp = await props.searchParams;
  const { supabase, user } = await requireActive();
  const may = await canWrite(supabase, ['@quality', 'qc_punch', 'qc_punch:create']);
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const [{ data }, { data: rc }] = await Promise.all([
    supabase.from('qc_punch').select('*').order('created_at', { ascending: false }).limit(2000),
    supabase.from('qc_root_causes').select('code, category, name').eq('is_active', true).order('sort'),
  ]);
  const scope = sp.sys ? systemScope(L, sp.sys) : null, all = (data ?? []).filter((p: any) => !scope || scope.has(p)), t = today();
  const mineF = (p: any) => (['OPEN', 'NOT_ACCEPTED'].includes(p.status) && p.assignee_id === user.id) || (p.status === 'READY' && [p.approver_id, p.manager_id].includes(user.id)) || (p.status === 'DISPUTED' && p.manager_id === user.id) || (p.status === 'DRAFT' && p.created_by === user.id);
  const tab = sp.s ?? 'open';
  const tf: Record<string, (p: any) => boolean> = { open: (p) => PUNCH_OPEN.includes(p.status), OPEN: (p) => ['OPEN', 'NOT_ACCEPTED'].includes(p.status), READY: (p) => p.status === 'READY', DISPUTED: (p) => p.status === 'DISPUTED', late: (p) => PUNCH_OPEN.includes(p.status) && p.due_date && p.due_date < t, CLOSED: (p) => p.status === 'CLOSED', all: () => true };
  let rows = all.filter(tf[tab] ?? tf.open);
  if (sp.mine) rows = rows.filter(mineF);
  if (sp.c) rows = rows.filter((p: any) => p.category === sp.c);
  if (sp.v) rows = rows.filter((p: any) => p.vendor_id === sp.v);
  if (sp.loc) rows = rows.filter((p: any) => p.location_id === sp.loc || L.loc[p.location_id]?.parent_id === sp.loc);
  const keep = (o: Record<string, string | undefined>) => `${QC}/punch?${new URLSearchParams(Object.entries({ s: tab, c: sp.c, v: sp.v, loc: sp.loc, sys: sp.sys, mine: sp.mine, ...o }).filter(([, v]) => v) as [string, string][])}`;
  const cur = all.find((p: any) => p.number === sp.id);
  const [{ data: pos }, { data: hks }] = cur?.backcharge || cur?.deduct ? await Promise.all([
    supabase.from('po').select('id, number, title, vendor_id').eq('project_id', cur.project_id).order('number'),
    supabase.from('hakedis').select('id, po_id, period_no, status, other_deductions').in('status', ['draft', 'waiting']).order('period_no'),
  ]) : [{ data: [] as any[] }, { data: [] as any[] }];
  const myPos = (pos ?? []).filter((o: any) => !cur?.vendor_id || o.vendor_id === cur.vendor_id);
  const openAll = all.filter((p: any) => PUNCH_OPEN.includes(p.status));
  // company × category summary
  const byVendor = Object.entries(openAll.reduce((m: Record<string, any>, p: any) => { const k = p.vendor_id ?? ''; m[k] ??= { A: 0, B: 0, C: 0, late: 0 }; m[k][p.category]++; if (p.due_date && p.due_date < t) m[k].late++; return m; }, {})).sort((a: any, b: any) => b[1].A - a[1].A || b[1].B - a[1].B);

  return (
    <div className="min-w-0">
      <Head kicker={tx('punch · snag')} title={tx('Punch list')}
        sub={tx('List of deficiencies / defects before handover. A: must be closed before mechanical completion or handover · B: before commissioning / provisional acceptance · C: cosmetic, can be closed after handover. Whoever has the ball (company, approver, punch manager) sees it in the list under their name. Nonconforming inspection items land here automatically.')}>
        <Link href={keep({ mine: sp.mine ? undefined : '1' })} className="btn-ghost">{sp.mine ? tx('All records') : tx('My ball')}</Link>
        <May write={may('qc_punch:create')} hide><Link href={keep({ new: '1' })} className="btn-gold">{tx('Add punch')}</Link></May>
      </Head>
      <div className="space-y-4 p-4 sm:p-6">
        <div className="grid gap-3 sm:grid-cols-3">
          {(['A', 'B', 'C'] as const).map((c) => { const n = openAll.filter((p: any) => p.category === c).length; return (
            <Link key={c} href={keep({ c: sp.c === c ? undefined : c })} className={`card flex items-center gap-3 p-4 transition hover:border-layer/60 ${sp.c === c ? 'border-gold/60' : ''}`}>
              <span className={`flex h-10 w-10 items-center justify-center rounded-xl border text-[18px] font-bold ${PUNCH_CAT[c].c}`}>{c}</span>
              <span className="min-w-0 flex-1"><span className="block text-[22px] font-semibold tabular-nums">{n}</span><span className="block truncate text-[11px] text-muted">{PUNCH_CAT[c].desc}</span></span></Link>); })}
        </div>
        <StatusTabs tabs={[['open', tx('Open')], ['OPEN', tx('Work pending')], ['READY', tx('Awaiting check')], ['DISPUTED', tx('Disputed')], ['late', tx('Running late')], ['CLOSED', tx('Closed')], ['all', tx('All')]].map(([k, l]) => ({ k, l, n: all.filter(tf[k]).length, tone: k === 'late' || k === 'DISPUTED' ? 'danger' as const : undefined }))} cur={tab} href={(k) => keep({ s: k })} />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
          <div>
            {scope && <p className="mb-3 text-[13px] text-muted">{tx('Only {s}', { s: scope.name ?? '' })} · <Link href={keep({ sys: undefined })} scroll={false} className="text-gold hover:underline">{tx('Show all systems')}</Link></p>}
            <form className="mb-3 flex flex-wrap gap-2"><input type="hidden" name="s" value={tab} />{sp.sys && <input type="hidden" name="sys" value={sp.sys} />}
              <select name="v" defaultValue={sp.v ?? ''} className="input !w-auto"><option value="">{tx('All companies')}</option>{L.vendors.map((v: any) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
              <div className="w-64"><LocSelect locations={L.locations} projects={L.projects} name="loc" value={sp.loc} /></div><button className="btn-ghost">{tx('Apply filter')}</button></form>
            {rows.length ? (
              <div className="card overflow-x-auto">
                <table className="tbl min-w-[760px]"><thead><tr><th className="w-10">{tx('Cat.')}</th><th>{tx('No.')}</th><th>{tx('Title')}</th><th>{tx('Site location')}</th><th>{tx('Company')}</th><th>{tx('Ball in court')}</th><th>{tx('Target date')}</th><th>{tx('Status')}</th></tr></thead>
                  <tbody>{firstRows(rows, sp).map((p: any) => (
                    <tr key={p.id}>
                      <td><Cat c={p.category} /></td>
                      <td><Link href={keep({ id: p.number })} scroll={false} className="code hover:text-gold">{p.number}</Link></td>
                      <td className="max-w-[300px]"><Link href={keep({ id: p.number })} scroll={false} className="hover:text-gold">{p.title}</Link><span className="block text-[11px] text-muted">{discLabel(p.discipline)}{p.backcharge ? ' · back-charge' : ''}{p.ncr_id ? ' · NCR' : ''}</span></td>
                      <td className="text-[12px]">{L.loc[p.location_id]?.code ?? p.location_text ?? '—'}</td>
                      <td className="max-w-[150px] truncate text-[12px]">{L.vn[p.vendor_id] ?? '—'}</td>
                      <td className="text-[12px]">{ballInCourt(p)}</td>
                      <td className={`whitespace-nowrap text-[12px] tabular-nums ${PUNCH_OPEN.includes(p.status) && p.due_date && p.due_date < t ? 'text-danger' : ''}`}>{fmtDay(p.due_date)}</td>
                      <td><Pill tone={PUNCH_STATUS[p.status]?.tone}>{PUNCH_STATUS[p.status]?.l}</Pill></td>
                    </tr>))}</tbody></table><MoreRows of={rows.length} />
              </div>) : <Empty t={tx('No punch matches this filter')} />}
          </div>
          <aside className="card self-start p-4">
            <p className="font-semibold">{tx('Open punch by company')}</p>
            <div className="overflow-x-auto"><table className="tbl mt-2"><thead><tr><th>{tx('Company')}</th><th className="num text-danger">A</th><th className="num text-warn">B</th><th className="num">C</th><th className="num">{tx('Running late')}</th></tr></thead>
              <tbody>{byVendor.map(([v, n]: any) => <tr key={v}><td className="max-w-[120px] truncate text-[12px]"><Link href={keep({ v: v || undefined })} className="hover:text-gold">{L.vn[v] ?? tx('Unassigned')}</Link></td><td className="num">{n.A}</td><td className="num">{n.B}</td><td className="num">{n.C}</td><td className={`num ${n.late ? 'text-danger' : ''}`}>{n.late}</td></tr>)}</tbody></table></div>
          </aside>
        </div>
      </div>

      {sp.new && (
        <SidePanel title={tx('Add punch')} sub={tx('Opening by scanning the QR in the room is faster; location and subsystem come automatically.')} close={keep({ new: undefined })}>
          <May write={may('qc_punch:create')} hide><form action={createPunch} className="space-y-3">
            <input type="hidden" name="back" value={keep({ new: undefined })} />
            <F l={tx('Title')}><input name="title" required className="input" placeholder={tx('Door frame not plumb')} /></F>
            <F l={tx('Details')}><textarea name="description" rows={3} className="input" /></F>
            <div className="grid grid-cols-3 gap-2">{(['A', 'B', 'C'] as const).map((c) => (
              <label key={c} className="cursor-pointer"><input type="radio" name="category" value={c} defaultChecked={c === 'B'} className="peer sr-only" />
                <span className={`block rounded-xl border p-2 text-center text-[12px] peer-checked:bg-surface-2 peer-checked:ring-1 peer-checked:ring-gold ${PUNCH_CAT[c].c}`}><b className="text-[16px]">{c}</b><span className="block text-[10px] text-muted">{PUNCH_CAT[c].desc.split(' (')[0].split(';')[0]}</span></span></label>))}</div>
            <F l={tx('Site location')}><LocSelect locations={L.locations} projects={L.projects} value={sp.loc} /></F>
            <div className="grid grid-cols-2 gap-2">
              <F l={tx('Project (no location)')}><select name="project_id" className="input">{L.projects.map((p: any) => <option key={p.id} value={p.id}>{p.job_no}</option>)}</select></F>
              <F l={tx('Company to fix')}><VendorSelect vendors={L.vendors} /></F>
              <F l={tx('Person to fix')}><PersonSelect people={L.people} name="assignee_id" /></F>
              <F l={tx('Target date')}><DateField name="due_date" className="input" /></F>
              <MoreFields what={[tx('Discipline'), tx('Approver (closes)'), tx('Root cause'), tx('Estimated cost')].join(', ')}>
                <F l={tx('Discipline')}><select name="discipline" className="input"><option value="">—</option>{DISC.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></F>
                <F l={tx('Approver (closes)')}><PersonSelect people={L.people} name="approver_id" value={user.id} /></F>
                <F l={tx('Root cause')}><select name="root_cause" className="input"><option value="">—</option>{(rc ?? []).map((r: any) => <option key={r.code} value={r.code}>{r.code} · {sys(r.name)}</option>)}</select></F>
                <F l={tx('Estimated cost')}><input name="cost_est" inputMode="decimal" className="input" /></F>
              </MoreFields>
            </div>
            <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="backcharge" className="h-4 w-4" />{' '}{tx('Charge to company (back-charge)')}</label>
            <p className="text-[11px] text-muted">{tx('If the due date is empty, the number of days set per category applies.')}</p>
            <div className="flex gap-2"><button name="go" value="draft" className="btn-ghost">{tx('Draft')}</button><button name="go" value="open" className="btn-gold flex-1">{tx('Send to company')}</button></div>
          </form></May>
        </SidePanel>)}

      {cur && (
        <SidePanel title={<span className="flex items-center gap-2"><Cat c={cur.category} /><span className="code">{cur.number}</span> {cur.title}</span>} sub={tx('Ball: {who} · {status}', { who: ballInCourt(cur), status: PUNCH_STATUS[cur.status]?.l })} close={keep({ id: undefined })}>
          <div className="space-y-4">
            {cur.description && <p className="whitespace-pre-wrap text-[14px]">{cur.description}</p>}
            {cur.response && <p className="rounded-lg border border-border bg-surface-2 px-3 py-2 text-[13px]"><span className="label">{tx('Company response')}</span>{cur.response}</p>}
            <div className="flex flex-wrap gap-2">{(PUNCH_NEXT[cur.status] ?? []).map(([to, l, c]) => (
              <May key={to} write={may('qc_punch')}><form key={to} action={movePunch.bind(null, cur.number)} className="contents"><input type="hidden" name="to" value={to} /><input type="hidden" name="back" value={keep({ id: cur.number })} /><button className={c}>{l}</button></form></May>))}</div>
            {['OPEN', 'NOT_ACCEPTED', 'READY', 'DISPUTED'].includes(cur.status) && (
              <May write={may('qc_punch')}><form action={movePunch.bind(null, cur.number)} className="space-y-2"><input type="hidden" name="back" value={keep({ id: cur.number })} />
                <F l={tx('Note / response')}><textarea name="response" rows={2} className="input" placeholder={tx('What was done, why it is disputed…')} /></F>
                <div className="grid grid-cols-2 gap-2">
                  <F l={tx('Category')}><Select name="category" defaultValue={cur.category} className="input">{['A', 'B', 'C'].map((c) => <option key={c}>{c}</option>)}</Select></F>
                  <F l={tx('Target date')}><DateField name="due_date" defaultValue={cur.due_date ?? ''} className="input" /></F>
                  <F l={tx('Company')}><VendorSelect vendors={L.vendors} value={cur.vendor_id} /></F>
                  <F l={tx('Person')}><PersonSelect people={L.people} name="assignee_id" value={cur.assignee_id} /></F>
                </div>
                <button className="btn-ghost">{tx('Save')}</button>
              </form></May>)}
            <Props rows={[
              [tx('Site location'), L.loc[cur.location_id] ? <Link href={`${QC}/loc/${cur.location_id}`} className="text-gold">{L.loc[cur.location_id].code} · {L.loc[cur.location_id].name}</Link> : cur.location_text],
              [tx('Subsystem'), L.sys[cur.system_id]?.code], [tx('Company'), L.vn[cur.vendor_id]], [tx('Fixer'), L.who[cur.assignee_id]], [tx('Punch manager'), L.who[cur.manager_id]], [tx('Approver'), L.who[cur.approver_id]],
              [tx('Target date'), cur.due_date && fmtDay(cur.due_date)], [tx('Root cause'), (rc ?? []).find((r: any) => r.code === cur.root_cause)?.name], [tx('Cost'), cur.cost_est ? `${Number(cur.cost_est).toLocaleString(uiLocale())} ${cur.currency}${cur.backcharge ? ' · back-charge' : ''}` : null],
              [tx('Source'), cur.inspection_id ? tx('Inspection checklist') : tx('Work site')], [tx('Opened by'), L.who[cur.created_by]], [tx('Ready for check'), cur.ready_at && fmtDateTimeS(cur.ready_at)], [tx('Closed on'), cur.closed_at ? `${fmtDay(cur.closed_at)} · ${L.who[cur.closed_by] ?? ''}` : null],
            ]} />
            <May write={may('qc_punch')}><form action={movePunch.bind(null, cur.number)} className="card space-y-2 p-3"><input type="hidden" name="back" value={keep({ id: cur.number })} /><input type="hidden" name="deduct_form" value="1" />
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{tx('Back-charge · progress payment deduction')}</p>
              <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="backcharge" defaultChecked={cur.backcharge} className="h-4 w-4" />{' '}{tx('Charge to company (back-charge)')}</label>
              <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="deduct" defaultChecked={cur.deduct} className="h-4 w-4" />{' '}{tx('Deduct from progress payment')}</label>
              <div className="grid grid-cols-2 gap-2">
                <F l={tx('Estimated cost')}><input name="cost_est" defaultValue={numberInput(cur.cost_est)} inputMode="decimal" className="input" /></F>
                <F l={tx('Deduction amount')}><input name="deduct_amount" defaultValue={numberInput(cur.deduct_amount)} inputMode="decimal" placeholder={tx('cost if empty')} className="input" /></F>
                <F l={tx('Subcontract (PO)')} className="col-span-2"><Select name="po_id" defaultValue={cur.po_id ?? ''} className="input"><option value="">—</option>{(myPos.length ? myPos : pos ?? []).map((o: any) => <option key={o.id} value={o.id}>{o.number} · {o.title}</option>)}</Select></F>
              </div>
              <button className="btn-ghost" disabled={!!cur.hakedis_id}>{tx('Save')}</button>
            </form></May>
            {cur.deduct && cur.backcharge && (cur.hakedis_id ? (
              <May write={may('@quality')}><form action={deductPunch.bind(null, cur.number)} className="flex items-center gap-2 rounded-lg border border-ok/50 bg-ok/10 px-3 py-2 text-[13px]"><input type="hidden" name="undo" value="1" />
                <span className="flex-1">{tx('Deducted from progress payment:')}{' '}{Number(cur.deduct_amount).toLocaleString(uiLocale())} {cur.currency} · {fmtDay(cur.deducted_at)}</span>
                <Link href={`/app/cost/progress-payments/${cur.hakedis_id}`} className="text-[12px] text-gold">{tx('Progress payment →')}</Link><button className="text-[12px] text-muted hover:text-danger">{tx('Undo')}</button></form></May>
            ) : (
              <May write={may('@quality')}><form action={deductPunch.bind(null, cur.number)} className="flex flex-wrap items-end gap-2">
                <F l={tx('Progress payment to deduct from')} className="min-w-[220px] flex-1"><select name="hakedis_id" required className="input"><option value="">—</option>{(hks ?? []).filter((h: any) => !cur.po_id || h.po_id === cur.po_id).map((h: any) => <option key={h.id} value={h.id}>{(pos ?? []).find((o: any) => o.id === h.po_id)?.number ?? 'PO'} · {h.period_no}{tx('. progress payment ·')}{' '}{h.status === 'draft' ? tx('in draft') : tx('awaiting approval')}</option>)}</select></F>
                <button className="btn-gold">{tx('Add deduction to progress payment')}</button>
                <p className="w-full text-[11px] text-muted">{tx('The amount is added to the “other deductions” line of the progress payment and the punch no is written in the note; a punch is deducted once. It is not added to an approved progress payment.')}</p>
              </form></May>))}
            {cur.ncr_id ? <Link href={`/app/site/ncr/${cur.ncr_id}`} className="btn-ghost w-full">{tx('Open linked NCR')}</Link>
              : <May write={may('qc_punch')}><form action={ncrFromPunch.bind(null, cur.number)}><button className="btn-ghost w-full">{tx('Recurring / serious: escalate to NCR')}</button></form></May>}
          </div>
        </SidePanel>)}
    </div>
  );
}
