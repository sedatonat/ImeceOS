import { canWrite } from '@/lib/rights';
import { May } from '@/components/ui';
import { pctText, fmtDay } from '@/lib/format';
import { tx, uiLocale } from '@/lib/tx';
import Link from 'next/link';
import { ClipboardCheck, FlaskConical, Gauge, ListChecks, QrCode, ScanSearch, ShieldAlert, Wrench } from 'lucide-react';
import { requireActive } from '@/lib/session';
import { ActionRow, Pill, QuickAction, Ring, Section, Stat, StatGrid } from '@/components/ui';
import { INSP_STATUS, KIND, PUNCH_OPEN, QC, RESULT, addDays, dayOf, discLabel, ftr, hm, pct, today } from '@/lib/qaqc';
import { Empty, Head, NotInstalled, lookups } from './ui';

export const dynamic = 'force-dynamic';

/** Quality summary: "what is waiting for me" + first-time pass rate + company / discipline scorecard + 7-day inspection calendar. */
export default async function QaqcHome() {
  const { supabase, user } = await requireActive();
  const may = await canWrite(supabase, ['qc_punch:create', 'qc_tests']);
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const t = today(), from = addDays(t, -90);
  const [ins, pun, ncr, tst, cal, car, itp, dept] = await Promise.all([
    supabase.from('qc_inspections').select('id, number, kind, title, status, result, attempt, planned_at, vendor_id, discipline, short_notice, location_id, created_at, items_failed, required_parties, witness_parties').gte('created_at', from + 'T00:00:00Z').order('planned_at').limit(5000),
    supabase.from('qc_punch').select('id, number, title, category, status, due_date, vendor_id, assignee_id, manager_id, approver_id, created_by').in('status', PUNCH_OPEN),
    supabase.from('ncr').select('id, number, title, severity, status, due_date, created_at').not('status', 'in', '(closed,void)'),
    supabase.from('qc_tests').select('id, number, title, test_type, due_on, result, sample_ref').order('due_on'),
    supabase.from('qc_instrument_status').select('id, code, name, cal_due, cal_state').in('cal_state', ['EXPIRING', 'EXPIRED', 'MISSING']),
    supabase.from('qc_findings').select('id, number, grade, description, due_date, status').neq('status', 'CLOSED'),
    supabase.from('qc_itps').select('id, number, title, status').eq('is_template', false).in('status', ['DRAFT', 'SUBMITTED', 'REJECTED']),
    supabase.rpc('qc_is_dept'),
  ]);
  const [{ data: party }, { data: mgr }, { data: sg }, { data: certs }] = await Promise.all([
    supabase.rpc('qc_party'), supabase.rpc('qc_is_manager'),
    supabase.from('qc_signoffs').select('inspection_id, party'),
    supabase.from('qc_certificates').select('id, status, system_id').eq('status', 'SUBMITTED'),
  ]);
  const signedByMe = new Set((sg ?? []).filter((x: any) => x.party === party).map((x: any) => x.inspection_id));
  const toSign = (ins.data ?? []).filter((i: any) => ['SUBMITTED', 'SCHEDULED', 'INSPECTED'].includes(i.status) && !i.result && !signedByMe.has(i.id) && [...(i.required_parties ?? []), ...(i.witness_parties ?? [])].includes(party));
  const holdReq = (ins.data ?? []).filter((i: any) => i.status === 'HOLD_REQUEST');
  const awaitWet = (ins.data ?? []).filter((i: any) => i.status === 'AWAIT_WET');
  const I = ins.data ?? [], P = pun.data ?? [], N = ncr.data ?? [], Tst = tst.data ?? [];
  const todayIns = I.filter((i: any) => ['SUBMITTED', 'SCHEDULED'].includes(i.status) && dayOf(i.planned_at) === t);
  const waiting = I.filter((i: any) => ['SUBMITTED', 'SCHEDULED'].includes(i.status));
  const overdueIns = waiting.filter((i: any) => i.planned_at && dayOf(i.planned_at) < t);
  const rejected = I.filter((i: any) => i.result === 'C' && i.status === 'INSPECTED');
  const myPunch = P.filter((p: any) => (['OPEN', 'NOT_ACCEPTED'].includes(p.status) && p.assignee_id === user.id) || (p.status === 'READY' && [p.approver_id, p.manager_id].includes(user.id)) || (p.status === 'DISPUTED' && p.manager_id === user.id));
  const punchLate = P.filter((p: any) => p.due_date && p.due_date < t && p.status !== 'READY');
  const ncrLate = N.filter((n: any) => n.due_date && n.due_date < t);
  const testsDue = Tst.filter((x: any) => x.result === 'PENDING' && x.due_on && x.due_on <= addDays(t, 2));
  const testsFail = Tst.filter((x: any) => x.result === 'FAIL');
  const closed30 = I.filter((i: any) => i.result && i.created_at >= addDays(t, -30));
  const F = ftr(closed30), F90 = ftr(I);
  const shortN = I.filter((i: any) => i.status !== 'DRAFT').length ? pct(I.filter((i: any) => i.short_notice).length, I.filter((i: any) => i.status !== 'DRAFT').length) : null;

  // company scorecard (90 days)
  const vendors = Object.entries(I.reduce((m: Record<string, any[]>, i: any) => { if (i.vendor_id) (m[i.vendor_id] ??= []).push(i); return m; }, {}))
    .map(([v, rows]) => ({ v, f: ftr(rows as any[]), punch: P.filter((p: any) => p.vendor_id === v).length }))
    .sort((a, b) => (a.f.rate ?? 101) - (b.f.rate ?? 101));
  const discs = Object.entries(I.reduce((m: Record<string, any[]>, i: any) => { (m[i.discipline ?? 'GEN'] ??= []).push(i); return m; }, {})).map(([d, rows]) => ({ d, f: ftr(rows as any[]) }));
  // 7-day calendar
  const days = Array.from({ length: 7 }, (_, k) => addDays(t, k));
  const cal7 = days.map((d) => ({ d, rows: waiting.filter((i: any) => dayOf(i.planned_at) === d) }));
  // 12-week FTR curve
  const weeks = Array.from({ length: 12 }, (_, k) => addDays(t, -7 * (11 - k)));
  const spark = weeks.map((w) => ftr(I.filter((i: any) => i.created_at >= w && i.created_at < addDays(w, 7))).rate ?? 0);

  const Row = ({ href, left, right, tone }: { href: string; left: React.ReactNode; right: React.ReactNode; tone?: string }) => (
    <li><Link href={href} className="flex items-center justify-between gap-2 py-1.5 hover:text-gold"><span className="min-w-0 truncate">{left}</span><span className={`shrink-0 text-[12px] ${tone ?? 'text-muted'}`}>{right}</span></Link></li>
  );
  return (
    <div className="min-w-0">
      <Head kicker={tx('Quality department')} title={tx('Quality summary')}
        sub={tx('ITP (inspection and test plan) → inspection request (WIR / MIR / test) → result A / B / C → punch and NCR → handover certificate. The next activity cannot be inspected before the hold point (H) is passed; a test cannot be entered with an instrument past calibration; a handover certificate cannot be signed while there is an open A punch.')}>
        {party === 'QC' && <Link href={`${QC}/invites`} className="btn-ghost">{tx('Invitations')}</Link>}
        <May write={may('qc_punch:create')} hide><Link href={`${QC}/punch?new=1`} className="btn-ghost">{tx('Add punch')}</Link></May>
        <Link href={`${QC}/inspections/new`} className="btn-gold">{tx('Inspection request')}</Link>
      </Head>
      {!dept.data && <p className="mx-4 mt-4 rounded-lg border border-border bg-surface-2 px-3 py-2 text-[12px] text-muted sm:mx-6">{tx('Project user view: you can open inspection requests, fill in checklists, and enter punch and tests. ITP approval, templates, measuring instruments, audits and certificate signing are open to the Quality team (QC-…).')}</p>}
      <div className="space-y-5 p-4 sm:p-6">
        <StatGrid cols={6}>
          <Stat label={tx('Today\'s inspections')} value={todayIns.length} sub={tx('{v0} pending · {v1} overdue', { v0: waiting.length, v1: overdueIns.length })} icon={ScanSearch} tone={overdueIns.length ? 'danger' : 'gold'} href={`${QC}/inspections?tab=today`} />
          <Stat label={tx('First-time pass · 30 days')} value={F.rate === null ? '—' : pctText(F.rate)} sub={tx('{v0}/{v1} · 90 days {v2}%', { v0: F.pass, v1: F.n, v2: F90.rate ?? '—' })} icon={ClipboardCheck} tone={(F.rate ?? 100) < 80 ? 'warn' : 'ok'} spark={spark} />
          <Stat label={tx('Open punch')} value={P.length} sub={tx('{v0} A · {v1} overdue', { v0: P.filter((p: any) => p.category === 'A').length, v1: punchLate.length })} icon={ListChecks} tone={P.some((p: any) => p.category === 'A') ? 'danger' : 'warn'} href={`${QC}/punch`} />
          <Stat label={tx('Open NCR')} value={N.length} sub={tx('{v0} critical · {v1} major · {v2} overdue', { v0: N.filter((n: any) => n.severity === 'critical').length, v1: N.filter((n: any) => n.severity === 'major').length, v2: ncrLate.length })} icon={ShieldAlert} tone={ncrLate.length ? 'danger' : 'warn'} href="/app/site/ncr" />
          <Stat label={tx('Test')} value={testsDue.length} sub={tx('within 2 days · {v0} failed', { v0: testsFail.length })} icon={FlaskConical} tone={testsFail.length ? 'danger' : 'gold'} href={`${QC}/tests`} />
          <Stat label={tx('Calibration')} value={(cal.data ?? []).filter((x: any) => x.cal_state !== 'EXPIRING').length} sub={tx('locked · {n} expiring', { n: (cal.data ?? []).filter((x: any) => x.cal_state === 'EXPIRING').length })} icon={Gauge} tone={(cal.data ?? []).some((x: any) => x.cal_state !== 'EXPIRING') ? 'danger' : 'ok'} href={`${QC}/instruments`} />
        </StatGrid>

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <QuickAction href={`${QC}/inspections/new?kind=WIR`} icon={ScanSearch} label={tx('Work inspection (WIR)')} sub={tx('From ITP activity')} />
          <QuickAction href={`${QC}/inspections/new?kind=MIR`} icon={ClipboardCheck} label={tx('Material acceptance (MIR)')} sub={tx('Linked to order line')} tone="info" />
          <QuickAction href="/app/site/ncr/scan" icon={QrCode} label={tx('Scan a QR')} sub={tx('All quality records in the room')} tone="ok" />
          <May write={may('qc_tests')} hide><QuickAction href={`${QC}/tests?new=1`} icon={FlaskConical} label={tx('Sample / test')} sub={tx('Cube set 7 + 28 days')} tone="warn" /></May>
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <Section title={tx('Waiting for you')} sub={tx('Items whose turn has come in the quality process')}>
            <div className="-mx-3 -my-1">
              {toSign.length > 0 && <ActionRow href={`${QC}/inspections?tab=mine`} title={tx('Inspection awaiting your signature')} n={toSign.length} tone="danger" sub={tx('your party: {v0}', { v0: party })} />}
              {!!mgr && holdReq.length > 0 && <ActionRow href={`${QC}/inspections?tab=hold`} title={tx('Hold point override approval (Quality manager)')} n={holdReq.length} tone="danger" />}
              {['QC', 'CONSULTANT', 'CLIENT', 'THIRD'].includes(party) && awaitWet.length > 0 && <ActionRow href={`${QC}/inspections?tab=wet`} title={tx('Inspections awaiting the wet-signed form')} n={awaitWet.length} tone="warn" />}
              {['CONSULTANT', 'CLIENT'].includes(party) && (itp.data ?? []).filter((x: any) => x.status === 'SUBMITTED').length > 0 && <ActionRow href={`${QC}/itp`} title={tx('ITP awaiting your approval')} n={(itp.data ?? []).filter((x: any) => x.status === 'SUBMITTED').length} tone="danger" />}
              {['CONSULTANT', 'CLIENT'].includes(party) && (certs ?? []).length > 0 && <ActionRow href={`${QC}/completions`} title={tx('Handover certificate awaiting your signature')} n={(certs ?? []).length} tone="danger" />}
              {todayIns.length > 0 && <ActionRow href={`${QC}/inspections?tab=today`} title={tx('Inspections to be done today')} n={todayIns.length} tone="gold" sub={todayIns.slice(0, 3).map((i: any) => i.number).join(' · ')} />}
              {overdueIns.length > 0 && <ActionRow href={`${QC}/inspections?tab=late`} title={tx('Overdue inspection without result')} n={overdueIns.length} tone="danger" />}
              {rejected.length > 0 && <ActionRow href={`${QC}/inspections?tab=rejected`} title={tx('Rejected · awaiting re-inspection (C)')} n={rejected.length} tone="danger" />}
              {myPunch.length > 0 && <ActionRow href={`${QC}/punch?mine=1`} title={tx('Ball in your court · punch')} n={myPunch.length} tone="warn" sub={tx('correction, check or dispute decision')} />}
              {P.filter((p: any) => p.status === 'READY').length > 0 && <ActionRow href={`${QC}/punch?s=READY`} title={tx('Punch awaiting check (corrected)')} n={P.filter((p: any) => p.status === 'READY').length} tone="warn" />}
              {testsDue.length > 0 && <ActionRow href={`${QC}/tests?tab=due`} title={tx('Test with result due (cube 7/28, pressure)')} n={testsDue.length} tone="gold" />}
              {testsFail.filter((x: any) => true).length > 0 && <ActionRow href={`${QC}/tests?tab=fail`} title={tx('Failed test')} n={testsFail.length} tone="danger" />}
              {(cal.data ?? []).length > 0 && <ActionRow href={`${QC}/instruments`} title={tx('Instrument with expiring / expired calibration')} n={(cal.data ?? []).length} tone="danger" />}
              {(itp.data ?? []).length > 0 && <ActionRow href={`${QC}/itp`} title={tx('ITP awaiting approval / draft')} n={(itp.data ?? []).length} tone="warn" sub={tx('inspections cannot be requested on an unapproved ITP')} />}
              {(car.data ?? []).length > 0 && <ActionRow href={`${QC}/audits?tab=car`} title={tx('Open audit finding (CAR)')} n={(car.data ?? []).length} tone="warn" sub={tx('{v0} overdue', { v0: (car.data ?? []).filter((f: any) => f.due_date && f.due_date < t).length })} />}
              {!toSign.length && !todayIns.length && !overdueIns.length && !rejected.length && !myPunch.length && !testsDue.length && <p className="px-3 py-4 text-[13px] text-ok">{tx('Nothing is waiting for you.')}</p>}
            </div>
          </Section>

          <Section title={tx('Inspection calendar · 7 days')} sub={tx('Times notified to the consultant')} action={<Link href={`${QC}/inspections`} className="text-[12px] text-gold">{tx('All →')}</Link>}>
            <div className="grid grid-cols-7 gap-1.5">
              {cal7.map(({ d, rows }) => (
                <div key={d} className={`min-h-[120px] rounded-xl border p-1.5 ${d === t ? 'border-gold/60 bg-gold/5' : 'border-border'}`}>
                  <p className="text-center text-[11px] text-muted">{new Date(d + 'T12:00:00Z').toLocaleDateString(uiLocale(), { weekday: 'short', day: 'numeric' })}</p>
                  <div className="mt-1 space-y-1">{rows.slice(0, 5).map((i: any) => (
                    <Link key={i.id} href={`${QC}/inspections/${i.number}`} title={i.title} className={`block truncate rounded-md border px-1 py-0.5 text-[10px] ${i.kind === 'MIR' ? 'border-accent/40 text-accent' : i.attempt > 1 ? 'border-danger/40 text-danger' : 'border-gold/40 text-gold'}`}>
                      {hm(i.planned_at)} {KIND[i.kind]?.short}</Link>))}
                    {rows.length > 5 && <p className="text-center text-[10px] text-muted">+{rows.length - 5}</p>}</div>
                </div>))}
            </div>
            <p className="mt-2 text-[11px] text-muted">{tx('Red: re-inspection · blue: material acceptance · requests shorter than the notice period: %')}{shortN ?? '—'}</p>
          </Section>
        </div>

        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          <Section title={tx('Company scorecard · 90 days')} sub={tx('First-time pass rate (lowest to highest)')} pad={false}>
            {vendors.length ? <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Company')}</th><th className="num">{tx('1st inspection')}</th><th className="num">{tx('FTR')}</th><th className="num">{tx('Open punch')}</th></tr></thead>
              <tbody>{vendors.map(({ v, f, punch }) => <tr key={v}><td className="max-w-[180px] truncate">{L.vn[v] ?? '—'}</td><td className="num">{f.n}</td>
                <td className={`num font-semibold ${(f.rate ?? 100) < 80 ? 'text-danger' : (f.rate ?? 100) < 90 ? 'text-warn' : 'text-ok'}`}>{f.rate === null ? '—' : pctText(f.rate)}</td><td className="num">{punch}</td></tr>)}</tbody></table></div> : <div className="p-4"><Empty t={tx('No inspections yet')} /></div>}
          </Section>
          <Section title={tx('By discipline')} sub={tx('First-time pass · 90 days')}>
            <div className="space-y-3">{discs.map(({ d, f }) => (
              <div key={d} className="flex items-center gap-3 text-[13px]"><Ring value={f.rate ?? 0} size={36} stroke={4} tone={(f.rate ?? 100) < 80 ? 'danger' : (f.rate ?? 100) < 90 ? 'warn' : 'ok'} />
                <span className="flex-1">{discLabel(d)}</span><span className="text-muted">{f.pass}/{f.n}</span></div>))}</div>
          </Section>
          <Section title={tx('Open NCR · oldest')} action={<Link href="/app/site/ncr" className="text-[12px] text-gold">{tx('NCR →')}</Link>}>
            {N.length ? <ul className="divide-y divide-border/60 text-[13px]">{N.sort((a: any, b: any) => a.created_at.localeCompare(b.created_at)).slice(0, 7).map((n: any) => (
              <Row key={n.id} href={`/app/site/ncr/${n.id}`} left={<><span className="code">{n.number}</span> · {n.title}</>} right={fmtDay(n.due_date)} tone={n.due_date && n.due_date < t ? 'text-danger' : undefined} />))}</ul> : <Empty t={tx('No open NCR')} />}
          </Section>
        </div>

        <Section title={tx('Latest completed inspections')} action={<Link href={`${QC}/inspections?tab=done`} className="text-[12px] text-gold">{tx('All →')}</Link>} pad={false}>
          <div className="overflow-x-auto"><table className="tbl"><tbody>{I.filter((i: any) => i.result).sort((a: any, b: any) => String(b.planned_at).localeCompare(String(a.planned_at))).slice(0, 8).map((i: any) => (
            <tr key={i.id}><td className="w-28"><Link href={`${QC}/inspections/${i.number}`} className="code hover:text-gold">{i.number}</Link></td><td className="max-w-[420px] truncate">{i.title}</td>
              <td className="text-muted">{L.vn[i.vendor_id] ?? ''}</td><td>{i.attempt > 1 && <Pill tone="info">{i.attempt}{tx('. inspection')}</Pill>}</td>
              <td><Pill tone={RESULT[i.result]?.tone}>{RESULT[i.result]?.l}</Pill></td><td className="text-[12px] text-muted">{fmtDay(i.planned_at)}</td></tr>))}</tbody></table></div>
        </Section>
        <p className="text-[11px] text-muted"><Wrench size={11} className="me-1 inline" />{tx('Statuses:')}{' '}{Object.values(INSP_STATUS).map((s) => s.l).join(' → ')}{tx('. The hold point rule is enforced in the database; Quality can override it by writing a reason, and this is recorded.')}</p>
      </div>
    </div>
  );
}
