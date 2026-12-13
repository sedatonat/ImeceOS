import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import { requireActive, displayName } from '@/lib/session';
import { dashboardData } from '@/lib/dashboard';

/**
 * Dashboard — Finance ana sayfasının düzeniyle (özet şerit · grup başlıkları · sıkı kartlar · mono tablolar).
 * Kurul Tur 37'de (Komisyon) seçilen 10 kart: 1 Proje özeti · 2 Dikkat · 3 WPS maliyet · 4 Nakit · 5 Hakediş & fatura ·
 * 6 Satın alma hunisi · 7 Takip / ROS · 8 Ambar · 9 Saha bugün · 10 Kalite & İSG.
 */
const GT = 'mt-1 text-[13px] font-semibold uppercase tracking-[0.12em] text-gold';
const zebra = (i: number): CSSProperties | undefined => (i % 2 ? { background: 'rgb(var(--c-ink) / 0.035)' } : undefined);
const M = (v: number) => { const a = Math.abs(v); const s = v < 0 ? '−' : ''; return a >= 1e9 ? `${s}${(a / 1e9).toFixed(2)} Mr` : a >= 1e6 ? `${s}${(a / 1e6).toFixed(1)} Mn` : a >= 1e3 ? `${s}${Math.round(a / 1e3).toLocaleString('tr-TR')} B` : `${s}${Math.round(a).toLocaleString('tr-TR')}`; };
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');

function Card({ n, title, href, stamp, children, className = '' }: { n: number; title: string; href?: string; stamp?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-xl border border-border bg-surface px-3.5 py-3 ${className}`}>
      <header className="mb-2 flex items-baseline justify-between gap-2">
        <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ink/80"><span className="text-gold">{String(n).padStart(2, '0')}</span> · {title}</span>
        <span className="shrink-0 text-[10px] text-muted">{stamp}{href ? <>{stamp ? ' · ' : ''}<Link href={href} className="text-gold hover:underline">Aç →</Link></> : null}</span>
      </header>
      {children}
    </section>
  );
}
const ColHead = ({ l, r }: { l: string; r: string }) => <div className="flex items-baseline justify-between gap-2 pb-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.06em] text-muted"><span>{l}</span><span>{r}</span></div>;
const Dot = ({ c }: { c: 'r' | 'a' | 'b' | 'g' }) => <span className={`h-[7px] w-[7px] shrink-0 rounded-full ${c === 'r' ? 'bg-danger' : c === 'a' ? 'bg-warn' : c === 'b' ? 'bg-gold' : 'bg-ok'}`} />;
const Divider = () => <div className="h-px bg-gradient-to-r from-transparent via-border to-transparent" />;
const Stat = ({ l, v, s, tone = '' }: { l: string; v: string; s?: string; tone?: string }) => (
  <div className="min-w-0 px-3 py-2"><p className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-muted">{l}</p><p className={`mt-0.5 truncate font-mono text-[20px] font-semibold ${tone}`}>{v}</p>{s && <p className="truncate text-[10.5px] text-muted">{s}</p>}</div>
);
function Gauge({ v, label, sub }: { v: number; label: string; sub: string }) {
  const L = Math.PI * 34, f = Math.max(0, Math.min(1, v));
  return (
    <div className="text-center">
      <svg width="96" height="58" viewBox="0 0 86 52" className="mx-auto"><path d="M9 46 A34 34 0 0 1 77 46" fill="none" stroke="rgb(var(--c-surface-2))" strokeWidth="7" strokeLinecap="round" /><path d="M9 46 A34 34 0 0 1 77 46" fill="none" stroke={v > 1 ? 'rgb(var(--c-danger))' : 'rgb(var(--c-gold))'} strokeWidth="7" strokeLinecap="round" strokeDasharray={`${L * f} ${L}`} /><text x="43" y="44" textAnchor="middle" className="fill-ink font-mono" fontSize="14" fontWeight="600">{Math.round(v * 100)}%</text></svg>
      <p className="-mt-1 font-mono text-[9.5px] uppercase tracking-[0.08em] text-muted">{label}</p><p className="text-[10.5px] text-muted">{sub}</p>
    </div>
  );
}

export default async function Dashboard({ searchParams }: { searchParams: { p?: string } }) {
  const { supabase, profile } = await requireActive();
  const { data: projects } = await supabase.from('projects').select('id, job_no, name').eq('is_active', true).order('job_no');
  const prj = projects?.find((p) => p.id === searchParams.p) ?? projects?.[0];
  const stamp = new Date().toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  if (!prj) return <div className="p-4 sm:p-6"><h1 className="tracking-[-0.01em] text-lg font-semibold">Dashboard</h1><p className="mt-2 text-sm text-muted">Henüz proje yok. <Link href="/app/projects" className="text-gold">Proje ekleyin →</Link></p></div>;
  const d = await dashboardData(supabase, prj.id, prj.job_no);
  const { T } = d;
  const varc = T.b - T.eac;
  const cmax = Math.max(1, ...d.cash.map((c) => c.plan + c.due));
  const mhmax = Math.max(1, ...d.mh.map((x) => x.v));
  const wmax = Math.max(1, ...d.wps.map((w) => Math.max(w.b, w.eac)));
  const MON = (m: string) => new Date(m + '-01').toLocaleDateString('tr-TR', { month: 'short' });

  return (
    <div className="flex flex-col gap-3 p-4 md:p-6">
      <div className="flex flex-wrap items-baseline gap-3">
        <h1 className="tracking-[-0.01em] text-lg font-semibold">Dashboard</h1>
        <span className="text-[12px] text-muted">Merhaba {displayName(profile).split(' ')[0]}</span>
        <form className="ms-auto flex items-center gap-2">
          <select name="p" defaultValue={prj.id} className="input !w-auto !py-1 text-[12px]">{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select>
          <button className="btn-ghost !px-3 !py-1 text-[12px]">Göster</button>
        </form>
        <span className="font-mono text-[11px] text-muted">{stamp}</span>
      </div>

      {/* 01 · Proje özeti */}
      <section className="rounded-xl border border-border bg-surface">
        <div className="flex items-baseline justify-between px-3.5 pt-3"><span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ink/80"><span className="text-gold">01</span> · Proje özeti · {prj.job_no}</span><Link href={`/app/cost?p=${prj.id}`} className="text-[10px] text-gold hover:underline">Maliyet raporu →</Link></div>
        <div className="grid grid-cols-2 divide-border sm:grid-cols-3 lg:grid-cols-6 lg:divide-x">
          <Stat l="Bütçe" v={M(T.b)} s="ilk + onaylı değişiklik" />
          <Stat l="Taahhüt" v={M(T.c)} s={`bütçenin ${pct(T.c, T.b)}'i · ${d.poCount} sipariş`} />
          <Stat l="Gerçekleşen" v={M(T.a)} s={`taahhüdün ${pct(T.a, T.c)}'i`} />
          <Stat l="Tamamlanma tahmini" v={M(T.eac)} s="EAC = max(taahhüt, gerçek.) + ETC" />
          <Stat l="Sapma" v={M(varc)} s={varc < 0 ? 'bütçe aşımı bekleniyor' : 'bütçe içinde'} tone={varc < 0 ? 'text-danger' : 'text-ok'} />
          <Stat l="30 gün nakit çıkışı" v={M(d.next30)} s={d.overdue ? `+ ${M(d.overdue)} vadesi geçmiş` : 'vadesi geçen yok'} tone={d.overdue ? 'text-warn' : ''} />
        </div>
        <div className="mx-3.5 mb-3 mt-1 flex h-2 overflow-hidden rounded-full bg-surface-2" title="Gerçekleşen · taahhüt · bütçe">
          <i className="bg-gold" style={{ width: `${Math.min(100, (T.a / Math.max(T.b, T.eac, 1)) * 100)}%` }} />
          <i className="bg-gold/40" style={{ width: `${Math.max(0, Math.min(100, ((T.c - T.a) / Math.max(T.b, T.eac, 1)) * 100))}%` }} />
          {T.eac > T.b && <i className="ms-auto bg-danger/70" style={{ width: `${((T.eac - T.b) / T.eac) * 100}%` }} />}
        </div>
      </section>

      {/* 02 · Dikkat */}
      <section className={`rounded-xl border px-3.5 py-3 ${d.att.some((a) => a.lvl === 'r') ? 'border-danger/40 bg-surface bg-[linear-gradient(180deg,rgb(var(--c-danger)/0.07),transparent_60%)]' : 'border-border bg-surface'}`}>
        <header className="mb-1 flex items-center gap-2"><span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ink/80"><span className="text-gold">02</span> · Bugün dikkat</span>
          <Dot c="r" /><b className="text-[13px]">{d.att.filter((a) => a.lvl === 'r').length} acil</b><Dot c="a" /><b className="text-[13px]">{d.att.filter((a) => a.lvl === 'a').length} bekleyen</b><Dot c="b" /><b className="text-[13px]">{d.att.filter((a) => a.lvl === 'b').length} bilgi</b><Link href="/app/alerts" className="ms-auto text-[10px] text-gold hover:underline">Uyarı merkezi →</Link><Link href={`/app/kpi?p=${prj.id}`} className="text-[10px] text-gold hover:underline">KPI →</Link></header>
        {d.att.length ? <ul className="grid gap-x-6 md:grid-cols-2">{d.att.slice(0, 12).map((a, i) => (
          <li key={i}><Link href={a.href} className="flex items-center gap-2 border-b border-border/60 py-1.5 text-[12.5px] hover:text-gold"><Dot c={a.lvl} /><b className="shrink-0">{a.t}</b><span className="truncate text-muted">· {a.s}</span><span className="ms-auto shrink-0 text-[11px] text-gold">→</span></Link></li>))}</ul>
          : <p className="text-[12px] text-muted">Bekleyen iş yok.</p>}
      </section>

      <div className="flex flex-col gap-2"><Divider /><div className={GT}>Maliyet ve nakit</div>
        <div className="grid gap-3 lg:grid-cols-3">
          {/* 03 · WPS maliyet */}
          <Card n={3} title="WPS · bütçe ↔ tahmin" href={`/app/cost?p=${prj.id}&d=1`}>
            <ColHead l="WPS · ad" r="taahhüt % · sapma" />
            <ul>{d.wps.filter((w) => w.b || w.c).map((w, i) => (
              <li key={w.code} className="relative border-b border-border/60 py-1.5 text-[12px]" style={zebra(i)}>
                <div className="flex items-center gap-1.5"><span className="font-mono text-muted">{w.code}</span><b className="truncate">{w.name}</b><span className="ms-auto shrink-0 font-mono text-muted">{pct(w.c, w.b)}</span><span className={`w-16 shrink-0 text-end font-mono ${w.varc < 0 ? 'text-danger' : 'text-ok'}`}>{M(w.varc)}</span></div>
                <div className="mt-1 h-[3px] rounded bg-surface-2"><i className="block h-full rounded bg-gold" style={{ width: `${(w.c / wmax) * 100}%` }} /></div>
                <i className="absolute bottom-0 start-0 h-px bg-muted/40" style={{ width: `${(w.b / wmax) * 100}%` }} />
              </li>))}</ul>
          </Card>
          {/* 04 · Nakit */}
          <Card n={4} title="Nakit çıkışı · 6 ay" href="/app/cost/cash-flow">
            <div className="flex h-36 items-end gap-2 pt-2">{d.cash.map((c) => (
              <div key={c.m} className="flex flex-1 flex-col items-center gap-1">
                <span className="font-mono text-[9.5px] text-muted">{c.plan + c.due ? M(c.plan + c.due) : ''}</span>
                <div className="flex w-full flex-col justify-end overflow-hidden rounded-t" style={{ height: `${((c.plan + c.due) / cmax) * 100}px` }}><i className="block bg-warn/80" style={{ height: `${c.plan + c.due ? (c.due / (c.plan + c.due)) * 100 : 0}%` }} /><i className="block flex-1 bg-gold" /></div>
                <span className="font-mono text-[10px] uppercase text-muted">{MON(c.m)}</span>
              </div>))}</div>
            <p className="mt-2 flex gap-3 text-[10.5px] text-muted"><span><i className="me-1 inline-block h-2 w-2 rounded-sm bg-gold" />Ödeme planı</span><span><i className="me-1 inline-block h-2 w-2 rounded-sm bg-warn/80" />Fatura vadesi</span>{d.overdue ? <span className="ms-auto text-warn">Geciken: {M(d.overdue)}</span> : null}</p>
          </Card>
          {/* 05 · Hakediş & fatura */}
          <Card n={5} title="Hakediş ve fatura" href="/app/cost/progress-payments">
            <ColHead l="Sözleşme · dönem" r="bu dönem · kümülatif" />
            {d.hkRows.slice(0, 4).map((h, i) => (
              <Link key={h.id} href={`/app/cost/progress-payments/${h.id}`} className="flex items-baseline gap-2 border-t border-border/50 py-1 font-mono text-[12px] hover:text-gold" style={zebra(i)}>
                <span className="min-w-0 truncate"><b>{h.vendor}</b> <span className="text-muted">#{h.no} · {({ draft: 'taslak', waiting: 'onayda', approved: 'onaylı', paid: 'ödendi' } as any)[h.status]}</span></span>
                <span className="ms-auto shrink-0">{M(h.period)}</span><span className="w-14 shrink-0 text-end text-muted">{M(h.cum)}</span></Link>))}
            {!d.hkRows.length && <p className="text-[12px] text-muted">Hakediş yok.</p>}
            <div className="mt-2 flex items-baseline justify-between border-t border-border/50 pt-1.5 text-[11.5px]">
              <Link href="/app/cost/invoices" className="hover:text-gold">Açık fatura · {d.invOpen.length}</Link>
              <span className={d.invExc.length ? 'text-danger' : 'text-muted'}>{d.invExc.length} istisna · 3'lü eşleşme</span>
            </div>
          </Card>
        </div>
      </div>

      <div className="flex flex-col gap-2"><Divider /><div className={GT}>Tedarik zinciri</div>
        <div className="grid gap-3 lg:grid-cols-3">
          {/* 06 · Huni */}
          <Card n={6} title="Satın alma hunisi" href="/app/reports">
            {d.funnel.map((f, i) => { const base = d.funnel[0].n || 1; const w = f.of !== undefined ? (f.of ? f.n / f.of : 0) : f.n / base; return (
              <div key={f.k} className="py-1.5">
                <div className="flex items-baseline justify-between text-[12px]"><span>{f.k}</span><span className="font-mono">{f.n}{f.of !== undefined ? ` / ${f.of}` : ''}</span></div>
                <div className="mt-1 h-2 rounded bg-surface-2"><i className="block h-full rounded bg-gold" style={{ width: `${Math.max(2, w * 100)}%`, opacity: 1 - i * 0.15 }} /></div>
              </div>); })}
            <p className="mt-1 text-[11px] text-muted">Açık RFQ {d.rfqOpen} · alıcısız kalem <span className={d.noBuyer ? 'text-warn' : ''}>{d.noBuyer}</span></p>
          </Card>
          {/* 07 · Takip */}
          <Card n={7} title="Takip · ROS riski" href="/app/expediting" stamp={d.trackLate ? `${d.trackLate} gecikmede` : undefined}>
            <ColHead l="PO · tedarikçi" r="teslim · ROS'a gün" />
            {d.track.slice(0, 6).map((p, i) => (
              <Link key={p.id} href={`/app/orders/${p.id}?sekme=takip`} className="flex items-center gap-2 border-t border-border/50 py-1 font-mono text-[12px] hover:text-gold" style={zebra(i)}>
                <span className="min-w-0 truncate"><b>{p.number?.split('-').slice(-3).join('-')}</b> <span className="font-sans text-muted">{p.vendor}</span></span>
                <span className="ms-auto inline-flex shrink-0 items-center gap-1.5">{Math.round(p.pct * 100)}%<span className="relative inline-block h-1 w-10 rounded bg-surface-2"><i className={`absolute inset-y-0 start-0 rounded ${p.late ? 'bg-danger' : 'bg-ok'}`} style={{ width: `${Math.max(4, p.pct * 100)}%` }} /></span></span>
                <span className={`w-10 shrink-0 text-end ${p.late ? 'text-danger' : p.days !== null && p.days < 7 ? 'text-warn' : 'text-muted'}`}>{p.days === null ? '—' : p.days}</span></Link>))}
            {!d.track.length && <p className="text-[12px] text-muted">Takipte sipariş yok.</p>}
          </Card>
          {/* 08 · Ambar */}
          <Card n={8} title="Ambar" href="/app/warehouse">
            <div className="grid grid-cols-3 divide-x divide-border text-center">
              <div><p className="font-mono text-[18px] font-semibold">{d.stock.items}</p><p className="text-[10px] text-muted">envanter kalemi</p></div>
              <div><p className="font-mono text-[18px] font-semibold">{M(d.stock.received)}</p><p className="text-[10px] text-muted">giren miktar</p></div>
              <div><p className={`font-mono text-[18px] font-semibold ${d.stock.uosd ? 'text-danger' : ''}`}>{d.stock.uosd}</p><p className="text-[10px] text-muted">açık UOS&D</p></div>
            </div>
            <div className="mt-2"><ColHead l="Son ambar belgeleri" r="tarih" />
              {d.stock.recent.map((s: any, i: number) => <Link key={s.id} href={`/app/warehouse/${s.id}`} className="flex justify-between border-t border-border/50 py-1 font-mono text-[12px] hover:text-gold" style={zebra(i)}><span><b>{s.number}</b> <span className="text-muted">{({ receipt: 'giriş', withdrawal: 'çıkış', transfer: 'transfer', return: 'iade', debit: 'zimmet' } as any)[s.doc_type] ?? s.doc_type}</span></span><span className="text-muted">{new Date(s.doc_date).toLocaleDateString('tr-TR')}</span></Link>)}
              {!d.stock.recent.length && <p className="text-[12px] text-muted">Belge yok.</p>}</div>
          </Card>
        </div>
      </div>

      <div className="flex flex-col gap-2"><Divider /><div className={GT}>Saha</div>
        <div className="grid gap-3 lg:grid-cols-2">
          {/* 09 · Saha bugün */}
          <Card n={9} title="Saha · son 14 gün" href="/app/site/daily" stamp={d.daily ? `günlük rapor ${new Date(d.daily.report_date).toLocaleDateString('tr-TR')}` : 'günlük rapor yok'}>
            <div className="flex items-end gap-4">
              <div><p className="font-mono text-[22px] font-semibold">{d.lastDay ? d.lastDay.hc : 0}</p><p className="text-[10px] text-muted">kişi · {d.lastDay ? `${Math.round(d.lastDay.v)} adam-saat` : 'puantaj yok'}</p></div>
              <div className="flex h-16 flex-1 items-end gap-[3px]">{d.mh.map((x) => <i key={x.d} title={`${x.d}: ${Math.round(x.v)} adam-saat`} className={`block flex-1 rounded-t ${x.v ? 'bg-gold/80' : 'bg-surface-2'}`} style={{ height: `${Math.max(4, (x.v / mhmax) * 100)}%` }} />)}</div>
            </div>
            <div className="mt-3 grid grid-cols-4 gap-2 border-t border-border/60 pt-2 text-center text-[11px]">
              <div><p className="font-mono text-[15px] text-ok">{d.eqStat.working}</p><p className="text-muted">ekipman çalışıyor</p></div>
              <div><p className="font-mono text-[15px]">{d.eqStat.idle}</p><p className="text-muted">beklemede</p></div>
              <div><p className={`font-mono text-[15px] ${d.eqStat.down ? 'text-danger' : ''}`}>{d.eqStat.down}</p><p className="text-muted">arıza / servis</p></div>
              <div><p className={`font-mono text-[15px] ${d.daily?.work_stopped_hours ? 'text-warn' : ''}`}>{d.daily ? Number(d.daily.work_stopped_hours) : '—'}</p><p className="text-muted">duruş saati</p></div>
            </div>
          </Card>
          {/* 10 · Kalite & İSG */}
          <Card n={10} title="Kalite · İSG · doküman" href="/app/site/ncr">
            <div className="grid grid-cols-3 gap-2">
              <Gauge v={d.q.safeDays === null ? 1 : Math.min(1, d.q.safeDays / 365)} label="Kazasız gün" sub={d.q.safeDays === null ? 'kayıp günlü kaza yok' : `${d.q.safeDays} gün`} />
              <Gauge v={d.q.docs ? d.q.docIfc / d.q.docs : 0} label="IFC doküman" sub={`${d.q.docIfc} / ${d.q.docs}`} />
              <Gauge v={d.q.ncrOpen.length ? d.q.ncrMajor / d.q.ncrOpen.length : 0} label="Majör NCR payı" sub={`${d.q.ncrOpen.length} açık NCR`} />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-x-4 border-t border-border/60 pt-2 font-mono text-[11.5px]">
              {[['Ramak kala', d.q.nearMiss], ['İlk yardım', d.q.firstAid], ['Kayıp günlü kaza', d.q.lti], ['Kayıp gün', d.q.lostDays], ['Bekleyen muayene', d.q.irPending], ['Açık çalışma izni', d.q.ptwOpen], ['C kodlu doküman', d.q.docC], ['Açık İSG olayı', d.q.hseOpen]].map(([l, v], i) => (
                <div key={l as string} className="flex justify-between py-0.5" style={zebra(Math.floor(i / 2))}><span className="font-sans text-muted">{l}</span><b className={(l === 'Kayıp günlü kaza' || l === 'C kodlu doküman') && Number(v) ? 'text-danger' : ''}>{v}</b></div>))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
