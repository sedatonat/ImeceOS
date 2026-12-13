import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AlertTriangle, CalendarClock, FilePlus2, KeyRound, PackageCheck, Route, ShieldAlert, ShieldCheck, ShoppingCart, TrendingUp } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Section, Stat, StatGrid, StatusPill } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';
import { actualProject, cpm, isLate, plannedProject } from '@/lib/schedule';

/** Proje kartı: satın alma özeti + program ilerlemesi, kritik yolda geciken, açık NCR, açık izin, LTIFR. */
export default async function ProjectCard({ params }: { params: { id: string } }) {
  const { supabase } = await requireActive();
  const { data: p } = await supabase.from('projects').select('*').eq('id', params.id).maybeSingle();
  if (!p) notFound();
  const today = new Date().toISOString().slice(0, 10), nowIso = new Date().toISOString();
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
  const [{ data: acts }, { data: links }] = sch
    ? await Promise.all([supabase.from('pl_activities').select('id, code, start_date, finish_date, duration, weight, progress, bl_start, bl_finish').eq('schedule_id', sch.id).limit(3000), supabase.from('pl_links').select('pred_id, succ_id, link_type, lag_days').eq('schedule_id', sch.id).limit(10000)])
    : [{ data: [] as any[] }, { data: [] as any[] }];
  const A = acts ?? [];
  const P = A.map((a) => ({ id: a.id, weight: a.weight, start: a.start_date, finish: a.finish_date, bl_start: a.bl_start, bl_finish: a.bl_finish, progress: a.progress }));
  let critical = new Set<string>(), finish: string | null = null;
  try { const r = cpm(A.map((a) => ({ id: a.id, code: a.code, start: a.start_date, finish: a.finish_date, duration: a.duration })), (links ?? []).map((l) => ({ pred: l.pred_id, succ: l.succ_id, type: l.link_type, lag: l.lag_days }))); critical = new Set(r.critical); finish = A.length ? r.finish : null; } catch { /* döngü: program ekranı uyarır */ }
  const late = A.filter((a) => isLate({ start: a.start_date, finish: a.finish_date, progress: a.progress }, today));
  const lateCrit = late.filter((a) => critical.has(a.id)).length;
  const actual = actualProject(P), planned = plannedProject(P, today);

  const openMr = (mrs ?? []).filter((m) => ['draft', 'waiting'].includes(m.status)).length, waitMr = (mrs ?? []).filter((m) => m.status === 'waiting').length;
  const livePo = (pos ?? []).filter((x) => !['closed', 'cancelled', 'void'].includes(x.status)).length;
  const atSite = (shs ?? []).filter((x) => x.status === 'at_site').length;
  const openNcr = (ncrs ?? []).filter((n) => !['closed', 'void'].includes(n.status));
  const lateNcr = openNcr.filter((n) => n.due_date && n.due_date < today).length;
  const effDue = (ncrs ?? []).filter((n) => n.status === 'closed' && !n.effectiveness_result && n.effectiveness_due && n.effectiveness_due <= today).length;
  const pmLate = (pmts ?? []).filter((x) => x.status === 'open' && x.valid_to && x.valid_to < nowIso).length;
  const R = (rates ?? [])[0] ?? {};

  return (
    <div>
      <PageHead title={`${p.job_no} · ${p.name}`} kicker="Proje kartı" back={{ href: '/app/projects', label: 'Projeler' }} status={<StatusPill s={p.is_active ? 'active' : 'closed'} label={p.is_active ? 'Aktif' : 'Kapalı'} />}
        meta={<><span>{p.country ?? ''}</span><span>Açılış {fmtDate(p.created_at)}</span>{sch && <span>Program: {sch.name}{sch.baseline_no ? ` · BL${sch.baseline_no}` : ''}</span>}</>}>
        <Link href={`/app/planning?p=${p.id}`} className="btn-gold">İş programı</Link>
      </PageHead>
      <div className="space-y-5 p-4 sm:p-6">
        <Section title="Satın alma" sub="Talep, sipariş ve sevkiyat" pad={true}>
          <StatGrid cols={4}>
            <Stat label="Açık talep (MR)" value={openMr} icon={FilePlus2} sub={`${waitMr} onay bekliyor`} tone={waitMr ? 'warn' : undefined} href="/app/requisitions" />
            <Stat label="Süren sipariş (PO)" value={livePo} icon={ShoppingCart} sub={`toplam ${(pos ?? []).length}`} href="/app/orders" />
            <Stat label="Sahaya ulaşan sevkiyat" value={`${atSite}/${(shs ?? []).length}`} icon={PackageCheck} ring={(shs ?? []).length ? (atSite / (shs ?? []).length) * 100 : undefined} href="/app/shipments" />
          </StatGrid>
        </Section>
        <Section title="Program ve saha" sub={sch ? `${A.length} aktivite · ağırlıklı ilerleme · ${finish ? `program bitişi ${fmtDate(finish)}` : 'tarih yok'}` : 'Bu projede iş programı yok'}>
          <StatGrid cols={4}>
            <Stat label="Program ilerlemesi" value={sch ? `%${fmtNum(actual, 1)}` : '—'} icon={TrendingUp} ring={sch ? actual : undefined} tone={sch && actual + 0.05 < planned ? 'warn' : 'gold'} sub={sch ? `planlanan %${fmtNum(planned, 1)} · fark ${fmtNum(actual - planned, 1)} puan` : 'programı açın ya da içe aktarın'} href={`/app/planning?p=${p.id}&sekme=ilerleme`} />
            <Stat label="Kritik yolda geciken" value={sch ? lateCrit : '—'} icon={Route} tone={lateCrit ? 'danger' : 'ok'} sub={sch ? `toplam geciken aktivite ${late.length}` : undefined} href={`/app/planning?p=${p.id}&f=late`} />
            <Stat label="Açık NCR" value={openNcr.length} icon={ShieldAlert} tone={openNcr.some((n) => n.severity === 'critical') ? 'danger' : lateNcr ? 'warn' : undefined} sub={`${lateNcr} termini geçmiş${effDue ? ` · ${effDue} etkinlik kontrolü bekliyor` : ''}`} href="/app/site/ncr" />
            <Stat label="Açık çalışma izni" value={(pmts ?? []).length} icon={KeyRound} tone={pmLate ? 'danger' : undefined} sub={pmLate ? `${pmLate} süresi geçmiş` : 'süresi geçen yok'} href={`/app/site/permits?p=${p.id}&s=open`} />
            <Stat label="LTIFR" value={R.ltifr === null || R.ltifr === undefined ? '—' : fmtNum(R.ltifr, 2)} icon={ShieldCheck} tone={Number(R.lti) ? 'danger' : 'ok'} sub={`TRIR ${R.trir == null ? '—' : fmtNum(R.trir, 2)} · ${fmtNum(R.man_hours ?? 0, 0)} adam-saat`} href="/app/mod/hse" />
            <Stat label="Kayıp günlü kaza" value={R.lti ?? 0} icon={AlertTriangle} tone={Number(R.lti) ? 'danger' : 'ok'} sub={`kayıp gün ${R.lost_days ?? 0}`} href="/app/site/isg?t=lti" />
            <Stat label="Planlanan (bugün)" value={sch ? `%${fmtNum(planned, 1)}` : '—'} icon={CalendarClock} sub={sch?.baseline_no ? 'baz plana göre' : 'güncel tarihlere göre'} />
          </StatGrid>
        </Section>
      </div>
    </div>
  );
}
