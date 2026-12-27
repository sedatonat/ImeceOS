import { tx } from '@/lib/tx';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AlertTriangle, CloudSun, FilePlus2, HardHat, KeyRound, PackageCheck, Route, ShieldAlert, ShieldCheck, ShoppingCart, Wallet } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Section, Stat, StatGrid, StatusPill } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtDay, fmtNum } from '@/lib/format';
import { NOT_IN_YET, orderValue, progressOf } from '@/lib/project-360';
import { fetchAll } from '@/lib/fetch-all';
import { badWeather } from '@/lib/site-centre';
import { todayIst } from '@/lib/day';
import { ProjectJump } from '../ProjectJump';
import { ViewTabs, money, pct, points } from '../parts';
import { addDays, cpm, isLate } from '@/lib/schedule';

/** Project 360: progress against the plan, what needs a look today, value, people, last lost time incident and weather; below it the project card: procurement summary + schedule progress, overdue on critical path, open NCRs, open permits, LTIFR. */
export default async function ProjectCard(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const { supabase } = await requireActive();
  const { data: p } = await supabase.from('projects').select('*').eq('id', params.id).maybeSingle();
  if (!p) notFound();
  const today = todayIst(), nowIso = new Date().toISOString();
  const [{ data: mrs }, { data: pos }, { data: shs }, { data: schs }, { data: ncrs }, { data: pmts }, { data: rates }] = await Promise.all([
    supabase.from('mr').select('status').eq('project_id', p.id).limit(10000),
    supabase.from('po').select('status').eq('project_id', p.id).limit(10000),
    supabase.from('shipments').select('status').eq('project_id', p.id).limit(10000),
    supabase.from('pl_schedules').select('id, name, baseline_no').eq('project_id', p.id).order('created_at').limit(1),
    supabase.from('ncr').select('severity, status, due_date, effectiveness_due, effectiveness_result').eq('project_id', p.id).limit(10000),
    supabase.from('work_permits').select('status, valid_to').eq('project_id', p.id).in('status', ['open', 'suspended']),
    supabase.rpc('hse_rates', { p_project: p.id }),
  ]);
  const sch = (schs ?? [])[0];
  const { data: sees } = await supabase.rpc('can_see_price');
  const [pos360, punch, material, sheets, lti, report, others, tenderNotes, risks, steps] = await Promise.all([
    sees === true ? fetchAll(() => supabase.from('v_po').select('id, status, currency, net_total, is_blanket').eq('job_no', p.job_no).in('status', ['approved', 'closed'])) : Promise.resolve({ data: [] as any[], error: null }),
    supabase.from('qc_punch').select('id', { count: 'exact', head: true }).eq('project_id', p.id).not('status', 'in', '(CLOSED,VOID)'),
    supabase.from('v_mr_line_status').select('ros_date').eq('project_id', p.id).in('stage', NOT_IN_YET).lte('ros_date', addDays(today, 42)).limit(5000),
    supabase.from('timesheets').select('work_date, headcount').eq('project_id', p.id).gte('work_date', addDays(today, -6)).lte('work_date', today).limit(1000),
    supabase.from('hse_events').select('event_date').eq('project_id', p.id).eq('event_type', 'lti').order('event_date', { ascending: false }).limit(1),
    supabase.from('daily_reports').select('report_date, weather, temp_min, temp_max').eq('project_id', p.id).neq('status', 'draft').lte('report_date', today).order('report_date', { ascending: false }).limit(1),
    supabase.from('projects').select('id, name').or(`is_active.eq.true,id.eq.${p.id}`).order('job_no'),
    supabase.from('td_notes').select('id', { count: 'exact', head: true }).eq('project_id', p.id).is('seen_on', null),
    supabase.from('rk_risks').select('id', { count: 'exact', head: true }).eq('project_id', p.id).eq('status', 'open').lt('review_on', today),
    supabase.from('pc_steps').select('id', { count: 'exact', head: true }).eq('project_id', p.id).eq('status', 'open').lt('due_on', today),
  ]);
  for (const r of [pos360, punch, material, sheets, lti, report, others]) if (r.error) throw new Error(r.error.message);
  const [{ data: acts }, { data: links }] = sch
    ? await Promise.all([supabase.from('pl_activities').select('id, code, start_date, finish_date, duration, weight, progress, bl_start, bl_finish').eq('schedule_id', sch.id).limit(3000), supabase.from('pl_links').select('pred_id, succ_id, link_type, lag_days').eq('schedule_id', sch.id).limit(10000)])
    : [{ data: [] as any[] }, { data: [] as any[] }];
  const A = acts ?? [];
  let critical = new Set<string>();
  try { const r = cpm(A.map((a) => ({ id: a.id, code: a.code, start: a.start_date, finish: a.finish_date, duration: a.duration })), (links ?? []).map((l) => ({ pred: l.pred_id, succ: l.succ_id, type: l.link_type, lag: l.lag_days }))); critical = new Set(r.critical); } catch { /* loop: the schedule screen warns */ }
  const late = A.filter((a) => isLate({ start: a.start_date, finish: a.finish_date, progress: a.progress }, today));
  const lateCrit = late.filter((a) => critical.has(a.id)).length;

  const openMr = (mrs ?? []).filter((m) => ['draft', 'waiting'].includes(m.status)).length, waitMr = (mrs ?? []).filter((m) => m.status === 'waiting').length;
  const livePo = (pos ?? []).filter((x) => !['closed', 'cancelled', 'void'].includes(x.status)).length;
  const atSite = (shs ?? []).filter((x) => x.status === 'at_site').length;
  const openNcr = (ncrs ?? []).filter((n) => !['closed', 'void'].includes(n.status));
  const lateNcr = openNcr.filter((n) => n.due_date && n.due_date < today).length;
  const effDue = (ncrs ?? []).filter((n) => n.status === 'closed' && !n.effectiveness_result && n.effectiveness_due && n.effectiveness_due <= today).length;
  const pmLate = (pmts ?? []).filter((x) => x.status === 'open' && x.valid_to && x.valid_to < nowIso).length;
  const R = (rates ?? [])[0] ?? {};
  const G = progressOf(A as any[], today), value = money(orderValue(pos360.data ?? []));
  const day = (sheets.data ?? []).reduce((m, s) => (s.work_date > m ? s.work_date : m), ''), people = (sheets.data ?? []).filter((s) => s.work_date === day).reduce((a, s) => a + Number(s.headcount), 0);
  const M = material.data ?? [], overdueMat = M.filter((m) => m.ros_date < today).length, dueMat = M.length - overdueMat;
  const W = report.data?.[0], lastLti = lti.data?.[0]?.event_date as string | undefined;
  const look = [
    { n: G?.late ?? 0, text: tx('{n} activities are past their finish date', { n: G?.late ?? 0 }), where: tx('Site'), href: `/app/planning/lookahead?p=${p.id}` },
    { n: overdueMat, text: tx('{n} material lines should have been on site already', { n: overdueMat }), where: tx('Procurement'), href: `/app/requisitions/status?p=${p.job_no}` },
    { n: dueMat, text: tx('{n} material lines are due on site within 6 weeks', { n: dueMat }), where: tx('Procurement'), href: `/app/requisitions/status?p=${p.job_no}` },
    { n: pmLate, text: tx('{n} expired work permits are still open', { n: pmLate }), where: tx('HSE'), href: `/app/site/permits?p=${p.id}&s=open` },
    { n: openNcr.length, text: tx('{n} NCRs are open', { n: openNcr.length }), where: tx('Quality'), href: `/app/site/ncr?p=${p.id}` },
    { n: punch.count ?? 0, text: tx('{n} punch items are open', { n: punch.count ?? 0 }), where: tx('Quality'), href: '/app/qaqc/punch' },
    { n: tenderNotes.count ?? 0, text: tx('{n} points from the tender have not been read', { n: tenderNotes.count ?? 0 }), where: tx('Tender'), href: `/app/tender/handover/${p.id}` },
    { n: risks.count ?? 0, text: tx('{n} risks have waited too long for a look', { n: risks.count ?? 0 }), where: tx('Project risks'), href: `/app/reports/risks?p=${p.id}&v=look` },
    { n: steps.count ?? 0, text: tx('{n} steps of the closing are late', { n: steps.count ?? 0 }), where: tx('Closing a project'), href: `/app/projects/closing?p=${p.id}` },
  ].filter((x) => x.n);

  return (
    <div>
      <PageHead title={`${p.job_no} · ${p.name}`} kicker={tx('Project card')} back={{ href: '/app/projects', label: tx('Projects') }} status={<StatusPill s={p.is_active ? 'active' : 'closed'} label={p.is_active ? tx('Active') : tx('Closed')} />}
        meta={<><span>{p.country ?? ''}</span><span>{tx('Opened')} {fmtDate(p.created_at)}</span>{sch && <span>{tx('Linked schedule')}: {sch.name}{sch.baseline_no ? ` · BL${sch.baseline_no}` : ''}</span>}</>}>
        <ProjectJump id={p.id} label={tx('Project')} projects={others.data ?? []} />
        <ViewTabs one={p.id} all={false} />
        <Link href={`/app/planning?p=${p.id}`} className="btn-ghost">{tx('Work schedule')}</Link>
        <Link href={`/app/reports/changes?p=${p.id}`} className="btn-ghost">{tx('What changed?')}</Link>
        {(p.closing_since || !p.is_active) && <Link href={`/app/projects/closing?p=${p.id}`} className="btn-ghost">{tx('Closing a project')}</Link>}
      </PageHead>
      <div className="space-y-5 p-4 sm:p-6">
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <section className="card ink p-5">
            <h2 className="text-[13px] text-muted">{tx('Progress against the plan')}</h2>
            {!G ? <p className="mt-2 text-[15px]">{tx('No work schedule loaded')}</p> : (
              <>
                <p className={`mt-1 text-[44px] font-semibold leading-tight tracking-tight tabular-nums ${G.diff < 0 ? 'text-danger' : 'text-ok'}`}>{tx('{n} points', { n: points(G.diff) })}</p>
                <p className="text-[13px] text-muted">{tx('Actual {a}, should be {p} today', { a: pct(G.actual), p: pct(G.planned) })}</p>
                <div className="track relative mt-5 h-5 overflow-hidden rounded-full" aria-hidden><span className="absolute inset-y-0 start-0 bg-muted/45" style={{ width: `${G.planned}%` }} /><span className="absolute inset-y-0 start-0 bg-gold" style={{ width: `${G.actual}%` }} /></div>
                <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-muted"><span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-gold" />{tx('Actual')}</span><span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-muted/60" />{tx('Planned')}</span>{G.finish && <span className="sm:ms-auto">{tx('Schedule ends {d}', { d: fmtDay(G.finish) })}</span>}</p>
              </>)}
          </section>
          <Section title={tx('Needs a look today')} pad={false}>
            {!look.length ? <p className="p-4 text-[13px] text-muted">{tx('Nothing is late or open on this project.')}</p> : <ul className="divide-y divide-border/70">{look.map((x) => (
              <li key={x.text}><Link href={x.href} className="flex min-h-[44px] items-center gap-3 px-4 py-2.5 hover:bg-gold/5"><span className="min-w-0 flex-1 text-[13px] font-medium">{x.text}</span><span className="text-[12px] text-muted">{x.where}</span></Link></li>))}</ul>}
          </Section>
        </div>
        <StatGrid cols={4}>
          {sees === true && <Stat label={tx('Value of placed orders')} value={value[0] ?? '—'} icon={Wallet} sub={value.length > 1 ? value.slice(1).join(', ') : tx('without drafts and cancelled orders')} href="/app/orders" />}
          <Stat label={tx('People on site')} value={day ? fmtNum(people, 0) : '—'} icon={HardHat} sub={day ? fmtDate(day) : tx('No timesheet in the last 7 days')} href="/app/site/puantaj" />
          <Stat label={tx('Last lost time incident')} value={lastLti ? fmtDay(lastLti) : tx('None')} icon={AlertTriangle} sub={lastLti ? tx('{n} days ago', { n: Math.round((Date.parse(today) - Date.parse(lastLti)) / 864e5) }) : tx('from HSE records')} href="/app/site/isg?t=lti" />
          <Stat label={tx('Weather')} value={W && W.temp_min !== null && W.temp_max !== null ? `${fmtNum(W.temp_min, 0)} / ${fmtNum(W.temp_max, 0)}°` : '—'} icon={CloudSun} tone={W && badWeather(W) ? 'warn' : undefined} sub={W ? [W.weather, fmtDay(W.report_date)].filter(Boolean).join(', ') : tx('No report yet')} href="/app/site/daily" />
        </StatGrid>
        <Section title={tx('Procurement')} sub={tx('Requisition, order and shipment')} pad={true}>
          <StatGrid cols={4}>
            <Stat label={tx('Open requisitions (MR)')} value={openMr} icon={FilePlus2} sub={tx('{n} awaiting approval', { n: waitMr })} tone={waitMr ? 'warn' : undefined} href="/app/requisitions" />
            <Stat label={tx('Orders in progress (PO)')} value={livePo} icon={ShoppingCart} sub={tx('total {n}', { n: (pos ?? []).length })} href="/app/orders" />
            <Stat label={tx('Shipments at site')} value={`${atSite}/${(shs ?? []).length}`} icon={PackageCheck} ring={(shs ?? []).length ? (atSite / (shs ?? []).length) * 100 : undefined} href="/app/shipments" />
          </StatGrid>
        </Section>
        <Section title={tx('Schedule and site')} sub={sch ? tx('{n} activities', { n: A.length }) : tx('This project has no work schedule')}>
          <StatGrid cols={4}>
            <Stat label={tx('Overdue on critical path')} value={sch ? lateCrit : '—'} icon={Route} tone={lateCrit ? 'danger' : 'ok'} sub={sch ? tx('late starts included, {n} in total', { n: late.length }) : undefined} href={`/app/planning?p=${p.id}&f=late`} />
            <Stat label={tx('Open NCRs')} value={openNcr.length} icon={ShieldAlert} tone={openNcr.some((n) => n.severity === 'critical') ? 'danger' : lateNcr ? 'warn' : undefined} sub={tx('{n} past due', { n: lateNcr }) + (effDue ? ` · ${tx('{n} awaiting effectiveness check', { n: effDue })}` : '')} href="/app/site/ncr" />
            <Stat label={tx('Open work permits')} value={(pmts ?? []).length} icon={KeyRound} tone={pmLate ? 'danger' : undefined} sub={pmLate ? tx('{n} expired', { n: pmLate }) : tx('none expired')} href={`/app/site/permits?p=${p.id}&s=open`} />
            <Stat label="LTIFR" value={R.ltifr === null || R.ltifr === undefined ? '—' : fmtNum(R.ltifr, 2)} icon={ShieldCheck} tone={Number(R.lti) ? 'danger' : 'ok'} sub={`TRIR ${R.trir == null ? '—' : fmtNum(R.trir, 2)} · ${fmtNum(R.man_hours ?? 0, 0)} ${tx('man-hours')}`} href="/app/mod/hse" />
            <Stat label={tx('Lost time incidents')} value={R.lti ?? 0} icon={AlertTriangle} tone={Number(R.lti) ? 'danger' : 'ok'} sub={tx('lost days {n}', { n: R.lost_days ?? 0 })} href="/app/site/isg?t=lti" />
          </StatGrid>
        </Section>
      </div>
    </div>
  );
}
