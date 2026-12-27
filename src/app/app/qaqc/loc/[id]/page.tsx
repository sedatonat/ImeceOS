import { tx } from '@/lib/tx';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronRight, ListChecks, ScanSearch, ShieldAlert } from 'lucide-react';
import { requireActive } from '@/lib/session';
import { Pill, Section } from '@/components/ui';
import { INSP_STATUS, KIND, PUNCH_OPEN, PUNCH_STATUS, QC, RESULT, dayOf, hm, isHold } from '@/lib/qaqc';
import { sevCls, sevLabel, stageLabel } from '@/lib/ncr';
import { Cat, Empty, NotInstalled, Point, lookups } from '../../ui';
import { fmtDay } from '@/lib/format';

export const dynamic = 'force-dynamic';

/** Room / floor quality view (Dalux QR): inspections, ITP progress, punch and NCR for this location on one screen; requests and punch are opened from here. */
export default async function LocQuality(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const { supabase } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const me = L.loc[params.id];
  if (!me) notFound();
  const kids = L.locations.filter((l: any) => l.parent_id === me.id || L.loc[l.parent_id]?.parent_id === me.id).map((l: any) => l.id);
  const ids = [me.id, ...kids];
  const chain: any[] = []; for (let c: any = me; c && chain.length < 6; c = L.loc[c.parent_id]) chain.unshift(c);
  const [{ data: ins }, { data: pun }, { data: ncr }, { data: itps }] = await Promise.all([
    supabase.from('qc_inspections').select('id, number, kind, title, status, result, attempt, planned_at, activity_id, location_id').in('location_id', ids).order('planned_at', { ascending: false }),
    supabase.from('qc_punch').select('id, number, title, category, status, due_date, vendor_id').in('location_id', ids).order('created_at', { ascending: false }),
    supabase.from('ncr').select('id, number, title, severity, status').in('location_id', ids).not('status', 'in', '(closed,void)'),
    supabase.from('qc_itps').select('id, number, title, status').eq('project_id', me.project_id).eq('is_template', false).in('status', ['APPROVED', 'APPROVED_NOTES']),
  ]);
  const { data: acts } = (itps ?? []).length ? await supabase.from('qc_itp_activities').select('*').in('itp_id', (itps ?? []).map((i: any) => i.id)).order('seq') : { data: [] as any[] };
  const I = ins ?? [], openP = (pun ?? []).filter((p: any) => PUNCH_OPEN.includes(p.status));
  const passed = (aid: string) => I.find((i: any) => i.activity_id === aid && i.location_id === me.id && ['A', 'B'].includes(i.result));
  const pending = (aid: string) => I.find((i: any) => i.activity_id === aid && i.location_id === me.id && !i.result && i.status !== 'CANCELLED');
  // next activity: the first not-passed activity in each ITP
  const nextUp = (itps ?? []).map((p: any) => ({ p, a: (acts ?? []).filter((a: any) => a.itp_id === p.id && a.phase !== 'BEFORE').find((a: any) => !passed(a.id)) })).filter((x) => x.a);

  return (
    <div className="min-w-0">
      <div className="antet bg-canvas border-b border-border px-4 py-4 sm:px-6">
        <p className="kicker">{tx('QA / QC · location ·')}{' '}{L.pj[me.project_id]?.job_no}</p>
        <h1 className="tracking-[-0.01em] mt-1 text-[22px] font-semibold">{chain.map((c) => c.name).join(' › ')}</h1>
        <p className="code mt-1 text-muted">{me.code}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href={`${QC}/inspections/new?loc=${me.id}&p=${me.project_id}`} className="btn-gold"><ScanSearch size={16} />{tx('Request inspection')}</Link>
          <Link href={`${QC}/punch?new=1&loc=${me.id}`} className="btn-ghost"><ListChecks size={16} />{tx('Add punch')}</Link>
          <Link href={`/app/site/ncr/loc/${me.qr_token}`} className="btn-ghost"><ShieldAlert size={16} />NCR</Link>
        </div>
      </div>
      <div className="grid gap-4 p-4 sm:p-6 xl:grid-cols-2">
        <Section title={tx('Next ITP step')} sub={tx('The first activity not yet passed at this location')}>
          {nextUp.length ? <ul className="space-y-2">{nextUp.map(({ p, a }: any) => { const pe = pending(a.id); return (
            <li key={p.id} className="flex items-center gap-3 rounded-xl border border-border p-3">
              {isHold(a) ? <Point v="H" /> : <Point v="W" />}
              <div className="min-w-0 flex-1"><p className="truncate text-[14px] font-medium">{Number(a.seq)} · {a.activity}</p><p className="text-[11px] text-muted">{p.number} · {p.title}</p></div>
              {pe ? <Link href={`${QC}/inspections/${pe.number}`} className="text-[12px] text-warn">{pe.number} · {INSP_STATUS[pe.status]?.l}</Link>
                : <Link href={`${QC}/inspections/new?activity=${a.id}&kind=${a.form_type}&loc=${me.id}&p=${me.project_id}`} className="btn-ghost !py-1 text-[12px]">{tx('Raise request')}</Link>}
            </li>); })}</ul> : <Empty t={tx('All steps of the approved ITPs have passed, or there is no ITP')} />}
        </Section>
        <Section title={tx('Open punch · {v0}', { v0: openP.length })} action={<Link href={`${QC}/punch?loc=${me.id}`} className="text-[12px] text-gold">{tx('All →')}</Link>} pad={false}>
          {openP.length ? <ul className="divide-y divide-border/60">{openP.slice(0, 10).map((p: any) => (
            <li key={p.id}><Link href={`${QC}/punch?id=${p.number}`} className="flex items-center gap-3 px-4 py-2 text-[13px] hover:text-gold"><Cat c={p.category} /><span className="min-w-0 flex-1 truncate">{p.title}</span><span className="text-[11px] text-muted">{L.vn[p.vendor_id] ?? ''}</span><Pill tone={PUNCH_STATUS[p.status]?.tone}>{PUNCH_STATUS[p.status]?.l}</Pill></Link></li>))}</ul> : <div className="p-4"><Empty t={tx('No open punch')} /></div>}
        </Section>
        <Section title={tx('Inspections')} pad={false}>
          {I.length ? <ul className="divide-y divide-border/60">{I.slice(0, 15).map((i: any) => (
            <li key={i.id}><Link href={`${QC}/inspections/${i.number}`} className="flex items-center gap-3 px-4 py-2 text-[13px] hover:text-gold"><span className="chip">{KIND[i.kind]?.short}</span><span className="min-w-0 flex-1 truncate">{i.title}</span><span className="text-[11px] text-muted">{fmtDay(i.planned_at)} {hm(i.planned_at)}</span>
              {i.result ? <Pill tone={RESULT[i.result].tone}>{i.result}</Pill> : <Pill tone={INSP_STATUS[i.status]?.tone}>{INSP_STATUS[i.status]?.l}</Pill>}<ChevronRight size={14} className="text-muted" /></Link></li>))}</ul> : <div className="p-4"><Empty t={tx('No inspections at this location')} /></div>}
        </Section>
        <Section title={tx('Open NCR · {v0}', { v0: (ncr ?? []).length })} pad={false}>
          {(ncr ?? []).length ? <ul className="divide-y divide-border/60">{(ncr ?? []).map((n: any) => (
            <li key={n.id}><Link href={`/app/site/ncr/${n.id}`} className="flex items-center gap-3 px-4 py-2 text-[13px] hover:text-gold"><span className={`pill ${sevCls(n.severity)}`}>{sevLabel(n.severity)}</span><span className="min-w-0 flex-1 truncate"><b>{n.number}</b> · {n.title}</span><span className="text-[11px] text-muted">{stageLabel(n.status)}</span></Link></li>))}</ul> : <div className="p-4"><Empty t={tx('No open NCR')} /></div>}
        </Section>
      </div>
    </div>
  );
}
