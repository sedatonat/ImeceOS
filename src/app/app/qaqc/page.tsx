import Link from 'next/link';
import { ClipboardCheck, FlaskConical, Gauge, ListChecks, QrCode, ScanSearch, ShieldAlert, Wrench } from 'lucide-react';
import { requireActive } from '@/lib/session';
import { ActionRow, Pill, QuickAction, Ring, Section, Stat, StatGrid } from '@/components/ui';
import { INSP_STATUS, KIND, PUNCH_OPEN, QC, RESULT, addDays, dayOf, discLabel, ftr, hm, pct, today } from '@/lib/qaqc';
import { Empty, Head, NotInstalled, lookups } from './ui';

export const dynamic = 'force-dynamic';

/** Kalite özeti: "beni ne bekliyor" + ilk seferde geçme oranı + firma / disiplin karnesi + 7 günlük muayene takvimi. */
export default async function QaqcHome() {
  const { supabase, user } = await requireActive();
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

  // firma karnesi (90 gün)
  const vendors = Object.entries(I.reduce((m: Record<string, any[]>, i: any) => { if (i.vendor_id) (m[i.vendor_id] ??= []).push(i); return m; }, {}))
    .map(([v, rows]) => ({ v, f: ftr(rows as any[]), punch: P.filter((p: any) => p.vendor_id === v).length }))
    .sort((a, b) => (a.f.rate ?? 101) - (b.f.rate ?? 101));
  const discs = Object.entries(I.reduce((m: Record<string, any[]>, i: any) => { (m[i.discipline ?? 'GEN'] ??= []).push(i); return m; }, {})).map(([d, rows]) => ({ d, f: ftr(rows as any[]) }));
  // 7 günlük takvim
  const days = Array.from({ length: 7 }, (_, k) => addDays(t, k));
  const cal7 = days.map((d) => ({ d, rows: waiting.filter((i: any) => dayOf(i.planned_at) === d) }));
  // 12 haftalık FTR eğrisi
  const weeks = Array.from({ length: 12 }, (_, k) => addDays(t, -7 * (11 - k)));
  const spark = weeks.map((w) => ftr(I.filter((i: any) => i.created_at >= w && i.created_at < addDays(w, 7))).rate ?? 0);

  const Row = ({ href, left, right, tone }: { href: string; left: React.ReactNode; right: React.ReactNode; tone?: string }) => (
    <li><Link href={href} className="flex items-center justify-between gap-2 py-1.5 hover:text-gold"><span className="min-w-0 truncate">{left}</span><span className={`shrink-0 text-[12px] ${tone ?? 'text-muted'}`}>{right}</span></Link></li>
  );
  return (
    <div className="min-w-0">
      <Head kicker="Kalite departmanı" title="Kalite özeti"
        sub="ITP (muayene ve test planı) → muayene talebi (WIR / MIR / test) → sonuç A / B / C → punch ve NCR → teslim sertifikası. Bekleme noktası (H) geçilmeden sonraki faaliyetin muayenesi istenemez; kalibrasyonu geçmiş cihazla test girilemez; açık A punch varken teslim sertifikası imzalanamaz.">
        {party === 'QC' && <Link href={`${QC}/invites`} className="btn-ghost">Davetler</Link>}
        <Link href={`${QC}/punch?new=1`} className="btn-ghost">Punch aç</Link>
        <Link href={`${QC}/inspections/new`} className="btn-gold">Muayene talebi</Link>
      </Head>
      {!dept.data && <p className="mx-4 mt-4 rounded-lg border border-border bg-surface-2 px-3 py-2 text-[12px] text-muted sm:mx-6">Proje kullanıcısı görünümü: muayene talebi açabilir, kontrol listesi doldurabilir, punch ve test girebilirsiniz. ITP onayı, şablonlar, ölçüm cihazları, denetimler ve sertifika imzası Kalite ekibine (QC-…) açıktır.</p>}
      <div className="space-y-5 p-4 sm:p-6">
        <StatGrid cols={6}>
          <Stat label="Bugünkü muayeneler" value={todayIns.length} sub={`${waiting.length} bekleyen · ${overdueIns.length} tarihi geçmiş`} icon={ScanSearch} tone={overdueIns.length ? 'danger' : 'gold'} href={`${QC}/inspections?tab=today`} />
          <Stat label="İlk seferde geçme · 30 gün" value={F.rate === null ? '—' : `%${F.rate}`} sub={`${F.pass}/${F.n} · 90 gün %${F90.rate ?? '—'}`} icon={ClipboardCheck} tone={(F.rate ?? 100) < 80 ? 'warn' : 'ok'} spark={spark} />
          <Stat label="Açık punch" value={P.length} sub={`${P.filter((p: any) => p.category === 'A').length} A · ${punchLate.length} gecikmiş`} icon={ListChecks} tone={P.some((p: any) => p.category === 'A') ? 'danger' : 'warn'} href={`${QC}/punch`} />
          <Stat label="Açık NCR" value={N.length} sub={`${N.filter((n: any) => n.severity === 'critical').length} kritik · ${N.filter((n: any) => n.severity === 'major').length} majör · ${ncrLate.length} gecikmiş`} icon={ShieldAlert} tone={ncrLate.length ? 'danger' : 'warn'} href="/app/site/ncr" />
          <Stat label="Test" value={testsDue.length} sub={`2 gün içinde · ${testsFail.length} başarısız`} icon={FlaskConical} tone={testsFail.length ? 'danger' : 'gold'} href={`${QC}/tests`} />
          <Stat label="Kalibrasyon" value={(cal.data ?? []).filter((x: any) => x.cal_state !== 'EXPIRING').length} sub={`kilitli · ${(cal.data ?? []).filter((x: any) => x.cal_state === 'EXPIRING').length} bitiyor`} icon={Gauge} tone={(cal.data ?? []).some((x: any) => x.cal_state !== 'EXPIRING') ? 'danger' : 'ok'} href={`${QC}/instruments`} />
        </StatGrid>

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <QuickAction href={`${QC}/inspections/new?kind=WIR`} icon={ScanSearch} label="İş muayenesi (WIR)" sub="ITP faaliyetinden" />
          <QuickAction href={`${QC}/inspections/new?kind=MIR`} icon={ClipboardCheck} label="Malzeme kabul (MIR)" sub="Sipariş kalemine bağlı" tone="info" />
          <QuickAction href="/app/site/ncr/scan" icon={QrCode} label="QR okut" sub="Mahaldeki tüm kalite kayıtları" tone="ok" />
          <QuickAction href={`${QC}/tests?new=1`} icon={FlaskConical} label="Numune / test" sub="Küp seti 7 + 28 gün" tone="warn" />
        </div>

        <div className="grid gap-4 xl:grid-cols-[1fr_1.3fr]">
          <Section title="Sizi bekleyenler" sub="Kalite sürecinde sırası gelen işler">
            <div className="-mx-3 -my-1">
              {toSign.length > 0 && <ActionRow href={`${QC}/inspections?tab=mine`} title="İmzanızı bekleyen muayene" n={toSign.length} tone="danger" sub={`tarafınız: ${party}`} />}
              {!!mgr && holdReq.length > 0 && <ActionRow href={`${QC}/inspections?tab=hold`} title="Bekleme noktası aşım onayı (Kalite müdürü)" n={holdReq.length} tone="danger" />}
              {['QC', 'CONSULTANT', 'CLIENT', 'THIRD'].includes(party) && awaitWet.length > 0 && <ActionRow href={`${QC}/inspections?tab=wet`} title="Islak imzalı form bekleyen muayeneler" n={awaitWet.length} tone="warn" />}
              {['CONSULTANT', 'CLIENT'].includes(party) && (itp.data ?? []).filter((x: any) => x.status === 'SUBMITTED').length > 0 && <ActionRow href={`${QC}/itp`} title="Onayınızı bekleyen ITP" n={(itp.data ?? []).filter((x: any) => x.status === 'SUBMITTED').length} tone="danger" />}
              {['CONSULTANT', 'CLIENT'].includes(party) && (certs ?? []).length > 0 && <ActionRow href={`${QC}/completions`} title="İmzanızı bekleyen teslim sertifikası" n={(certs ?? []).length} tone="danger" />}
              {todayIns.length > 0 && <ActionRow href={`${QC}/inspections?tab=today`} title="Bugün yapılacak muayeneler" n={todayIns.length} tone="gold" sub={todayIns.slice(0, 3).map((i: any) => i.number).join(' · ')} />}
              {overdueIns.length > 0 && <ActionRow href={`${QC}/inspections?tab=late`} title="Tarihi geçmiş, sonuçlanmamış muayene" n={overdueIns.length} tone="danger" />}
              {rejected.length > 0 && <ActionRow href={`${QC}/inspections?tab=rejected`} title="Reddedildi · yeniden muayene bekliyor (C)" n={rejected.length} tone="danger" />}
              {myPunch.length > 0 && <ActionRow href={`${QC}/punch?mine=1`} title="Top sizde · punch" n={myPunch.length} tone="warn" sub="düzeltme, kontrol ya da itiraz kararı" />}
              {P.filter((p: any) => p.status === 'READY').length > 0 && <ActionRow href={`${QC}/punch?s=READY`} title="Kontrol bekleyen punch (düzeltildi)" n={P.filter((p: any) => p.status === 'READY').length} tone="warn" />}
              {testsDue.length > 0 && <ActionRow href={`${QC}/tests?tab=due`} title="Sonucu gelecek test (küp 7/28, basınç)" n={testsDue.length} tone="gold" />}
              {testsFail.filter((x: any) => true).length > 0 && <ActionRow href={`${QC}/tests?tab=fail`} title="Başarısız test" n={testsFail.length} tone="danger" />}
              {(cal.data ?? []).length > 0 && <ActionRow href={`${QC}/instruments`} title="Kalibrasyonu biten / geçen cihaz" n={(cal.data ?? []).length} tone="danger" />}
              {(itp.data ?? []).length > 0 && <ActionRow href={`${QC}/itp`} title="Onay bekleyen / taslak ITP" n={(itp.data ?? []).length} tone="warn" sub="onaysız ITP üzerinden muayene istenemez" />}
              {(car.data ?? []).length > 0 && <ActionRow href={`${QC}/audits?tab=car`} title="Açık denetim bulgusu (CAR)" n={(car.data ?? []).length} tone="warn" sub={`${(car.data ?? []).filter((f: any) => f.due_date && f.due_date < t).length} gecikmiş`} />}
              {!toSign.length && !todayIns.length && !overdueIns.length && !rejected.length && !myPunch.length && !testsDue.length && <p className="px-3 py-4 text-[13px] text-ok">Sırası gelen iş yok.</p>}
            </div>
          </Section>

          <Section title="Muayene takvimi · 7 gün" sub="Müşavire bildirilen saatler" action={<Link href={`${QC}/inspections`} className="text-[12px] text-gold">Tümü →</Link>}>
            <div className="grid grid-cols-7 gap-1.5">
              {cal7.map(({ d, rows }) => (
                <div key={d} className={`min-h-[120px] rounded-xl border p-1.5 ${d === t ? 'border-gold/60 bg-gold/5' : 'border-border'}`}>
                  <p className="text-center text-[11px] text-muted">{new Date(d + 'T12:00:00Z').toLocaleDateString('tr-TR', { weekday: 'short', day: 'numeric' })}</p>
                  <div className="mt-1 space-y-1">{rows.slice(0, 5).map((i: any) => (
                    <Link key={i.id} href={`${QC}/inspections/${i.number}`} title={i.title} className={`block truncate rounded-md border px-1 py-0.5 text-[10px] ${i.kind === 'MIR' ? 'border-accent/40 text-accent' : i.attempt > 1 ? 'border-danger/40 text-danger' : 'border-gold/40 text-gold'}`}>
                      {hm(i.planned_at)} {KIND[i.kind]?.short}</Link>))}
                    {rows.length > 5 && <p className="text-center text-[10px] text-muted">+{rows.length - 5}</p>}</div>
                </div>))}
            </div>
            <p className="mt-2 text-[11px] text-muted">Kırmızı: yeniden muayene · mavi: malzeme kabul · bildirim süresinden kısa talepler: %{shortN ?? '—'}</p>
          </Section>
        </div>

        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          <Section title="Firma karnesi · 90 gün" sub="İlk seferde geçme oranı (düşükten yükseğe)" pad={false}>
            {vendors.length ? <table className="tbl"><thead><tr><th>Firma</th><th className="num">1. muayene</th><th className="num">FTR</th><th className="num">Açık punch</th></tr></thead>
              <tbody>{vendors.map(({ v, f, punch }) => <tr key={v}><td className="max-w-[180px] truncate">{L.vn[v] ?? '—'}</td><td className="num">{f.n}</td>
                <td className={`num font-semibold ${(f.rate ?? 100) < 80 ? 'text-danger' : (f.rate ?? 100) < 90 ? 'text-warn' : 'text-ok'}`}>{f.rate === null ? '—' : `%${f.rate}`}</td><td className="num">{punch}</td></tr>)}</tbody></table> : <div className="p-4"><Empty t="Henüz muayene yok" /></div>}
          </Section>
          <Section title="Disipline göre" sub="İlk seferde geçme · 90 gün">
            <div className="space-y-3">{discs.map(({ d, f }) => (
              <div key={d} className="flex items-center gap-3 text-[13px]"><Ring value={f.rate ?? 0} size={36} stroke={4} tone={(f.rate ?? 100) < 80 ? 'danger' : (f.rate ?? 100) < 90 ? 'warn' : 'ok'} />
                <span className="flex-1">{discLabel(d)}</span><span className="text-muted">{f.pass}/{f.n}</span></div>))}</div>
          </Section>
          <Section title="Açık NCR · en eski" action={<Link href="/app/site/ncr" className="text-[12px] text-gold">NCR →</Link>}>
            {N.length ? <ul className="divide-y divide-border/60 text-[13px]">{N.sort((a: any, b: any) => a.created_at.localeCompare(b.created_at)).slice(0, 7).map((n: any) => (
              <Row key={n.id} href={`/app/site/ncr/${n.id}`} left={<><span className="code">{n.number}</span> · {n.title}</>} right={n.due_date ?? '—'} tone={n.due_date && n.due_date < t ? 'text-danger' : undefined} />))}</ul> : <Empty t="Açık NCR yok" />}
          </Section>
        </div>

        <Section title="Son sonuçlanan muayeneler" action={<Link href={`${QC}/inspections?tab=done`} className="text-[12px] text-gold">Tümü →</Link>} pad={false}>
          <table className="tbl"><tbody>{I.filter((i: any) => i.result).sort((a: any, b: any) => String(b.planned_at).localeCompare(String(a.planned_at))).slice(0, 8).map((i: any) => (
            <tr key={i.id}><td className="w-28"><Link href={`${QC}/inspections/${i.number}`} className="code hover:text-gold">{i.number}</Link></td><td className="max-w-[420px] truncate">{i.title}</td>
              <td className="text-muted">{L.vn[i.vendor_id] ?? ''}</td><td>{i.attempt > 1 && <Pill tone="info">{i.attempt}. muayene</Pill>}</td>
              <td><Pill tone={RESULT[i.result]?.tone}>{RESULT[i.result]?.l}</Pill></td><td className="text-[12px] text-muted">{dayOf(i.planned_at)}</td></tr>))}</tbody></table>
        </Section>
        <p className="text-[11px] text-muted"><Wrench size={11} className="me-1 inline" />Durumlar: {Object.values(INSP_STATUS).map((s) => s.l).join(' → ')}. Bekleme noktası kuralı veritabanında uygulanır; Kalite gerekçe yazarak aşabilir ve kayıt altına alınır.</p>
      </div>
    </div>
  );
}
