import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Wallet, ShoppingCart, ShieldAlert, ClipboardCheck } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Stat, StatGrid, Section, Pill, Bar, Empty, More } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { boardAccess } from '@/lib/board-access';
import { portfolioData, money, LEVEL } from '@/lib/portfolio';
import { fmtDateS } from '@/lib/format';

/** Proje müdürü panosu (2. seviye): tek projenin bütçesi, departman durumu, yaklaşan teslimatlar, karar bekleyenler. */
export default async function ProjePanosu({ params }: { params: { id: string } }) {
  const { supabase, user, profile } = await requireActive();
  const access = await boardAccess(supabase, user.id, profile.role === 'admin');
  if (!access.project(params.id)) redirect('/app');
  const d = await portfolioData(supabase);
  const p = d.rows.find((r) => r.id === params.id);
  if (!p) notFound();
  const today = new Date().toISOString().slice(0, 10);
  const [bl, po, rfq, shp, inv] = await Promise.all([
    supabase.from('budget_lines').select('wps_code, original_amount, approved_changes, currency').eq('project_id', p.id),
    supabase.from('po').select('id, number, title, delivery_date, vendors(name)').eq('project_id', p.id).eq('status', 'approved').not('delivery_date', 'is', null).order('delivery_date').limit(8),
    supabase.from('rfq').select('id', { count: 'exact', head: true }).eq('project_id', p.id).eq('status', 'open'),
    supabase.from('shipments').select('status').eq('project_id', p.id),
    supabase.from('invoices').select('status').eq('project_id', p.id).in('status', ['received', 'matched', 'exception']),
  ]);
  const byWps = new Map<string, number>();
  for (const b of (bl.data ?? []) as any[]) {
    if ((b.currency ?? '—') !== d.cur) continue;
    byWps.set(b.wps_code, (byWps.get(b.wps_code) ?? 0) + (Number(b.original_amount) || 0) + (Number(b.approved_changes) || 0));
  }
  const wps = [...byWps.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const maxWps = wps[0]?.[1] ?? 0;
  const ships = (shp.data ?? []) as { status: string }[];
  const onWay = ships.filter((s) => s.status === 'on_way' || s.status === 'at_port').length;
  const invWait = (inv.data ?? []) as { status: string }[];
  const invEx = invWait.filter((i) => i.status === 'exception').length;
  const waiting = d.waiting.filter((w) => w.project === p.job_no);
  const depts = [
    { name: 'Satın alma', href: `/app/management/${p.id}/purchasing`, main: `${p.mrOpen} açık MR`, sub: `${rfq.count ?? 0} açık teklif talebi · ${p.poWait} PO onayda`, tone: p.poWait ? 'warn' : 'ok' },
    { name: 'Lojistik', href: '/app/mod/logistics', main: `${onWay} sevkiyat yolda`, sub: `${ships.length} sevkiyat kaydı`, tone: 'ok' },
    { name: 'Maliyet', href: '/app/cost', main: p.usedPct != null ? `Bütçenin %${p.usedPct}'i` : 'Bütçe girilmemiş', sub: `${invWait.length} fatura işlem bekliyor${invEx ? ` · ${invEx} uyumsuz` : ''}`, tone: (p.usedPct ?? 0) > 100 || invEx ? 'danger' : (p.usedPct ?? 0) > 90 ? 'warn' : 'ok' },
    { name: 'Kalite', href: '/app/site/ncr', main: `${p.ncrOpen} açık NCR`, sub: p.ncrLate ? `${p.ncrLate} termini geçmiş` : 'Termini geçen yok', tone: p.ncrLate ? 'danger' : 'ok' },
  ] as const;
  return (
    <div>
      <PageHead title={p.name} kicker={`Proje müdürü · ${p.job_no}`} sub="Projenin bütçesi, departmanların durumu ve karar bekleyenler.">
        {access.top && <Link href="/app/management" className="btn-ghost">← Tüm projeler</Link>}
        <Link href="/app?modul=1" className="btn-ghost">Modüller</Link>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat icon={Wallet} label="Bütçe kullanımı" value={p.usedPct != null ? `%${p.usedPct}` : '—'} sub={p.budget ? `${money(p.spent, d.cur)} / ${money(p.budget, d.cur)}` : 'Bütçe satırı girilmemiş'} bar={p.usedPct != null ? { v: Math.min(p.usedPct, 100), max: 100 } : undefined} tone={LEVEL[p.level].tone} />
          <Stat icon={ShoppingCart} label="Açık MR" value={p.mrOpen} sub="Taslak ve onaydaki talepler" href={`/app/management/${p.id}/purchasing`} />
          <Stat icon={ClipboardCheck} label="Onay bekleyen" value={p.poWait + p.hkWait} sub={`${p.poWait} sipariş · ${p.hkWait} hakediş`} tone={p.poWait + p.hkWait ? 'warn' : undefined} />
          <Stat icon={ShieldAlert} label="Açık NCR" value={p.ncrOpen} sub={p.ncrLate ? `${p.ncrLate} termini geçmiş` : 'Termini geçen yok'} tone={p.ncrLate ? 'danger' : undefined} href="/app/site/ncr" />
        </StatGrid>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {depts.map((x) => (
            <Link key={x.name} href={x.href} className="card block p-4 transition hover:-translate-y-0.5 hover:border-layer/60">
              <div className="flex items-center justify-between gap-2"><h2 className="text-[13px] font-semibold">{x.name}</h2><Pill tone={x.tone}>{x.tone === 'ok' ? 'Yolunda' : x.tone === 'warn' ? 'İzle' : 'Dikkat'}</Pill></div>
              <p className="mt-2 text-[18px] font-semibold tabular-nums">{x.main}</p>
              <p className="mt-1 truncate text-[12px] text-muted">{x.sub}</p>
            </Link>))}
        </div>
        <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
          <Section title="Yaklaşan teslimatlar" sub="Onaylı siparişler, teslim tarihine göre" pad={false} action={<More href="/app/expediting/calendar">Takvim</More>}>
            {(po.data ?? []).length === 0 ? <Empty compact title="Teslim tarihi girilmiş sipariş yok" text="Sipariş kartında teslim tarihi girildiğinde burada görünür." /> : (
              <ul className="divide-y divide-border/70">{(po.data as any[]).map((o) => (
                <li key={o.id}><Link href={`/app/orders/${o.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-surface-2/60">
                  <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{o.title}</span><span className="block truncate text-[12px] text-muted">{o.number}{o.vendors?.name ? ` · ${o.vendors.name}` : ''}</span></span>
                  {o.delivery_date < today && <Pill tone="danger">Gecikmiş</Pill>}
                  <span className="shrink-0 text-[12px] text-muted">{fmtDateS(o.delivery_date)}</span>
                </Link></li>))}</ul>)}
          </Section>
          <Section title="Karar bekleyenler" sub={`${waiting.length} kayıt`} pad={false}>
            {waiting.length === 0 ? <Empty compact title="Bekleyen karar yok" text="Bu projede onay bekleyen MR, PO ve hakediş yok." /> : (
              <ul className="divide-y divide-border/70">{waiting.slice(0, 8).map((w) => (
                <li key={w.key}><Link href={w.href} className="flex items-center gap-3 px-4 py-2.5 hover:bg-surface-2/60">
                  <span className="rounded border border-border px-1.5 font-mono text-[10px] text-muted">{w.kind}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{w.label}</span><span className="block truncate text-[12px] text-muted">{w.sub}</span></span>
                  <span className="shrink-0 text-[11px] text-muted">{w.when ? fmtDateS(w.when) : ''}</span>
                </Link></li>))}</ul>)}
          </Section>
        </div>
        <Section title="Bütçe dağılımı" sub="WPS koduna göre en büyük kalemler" action={<More href="/app/cost/budget">Bütçe</More>}>
          {wps.length === 0 ? <Empty compact title="Bütçe satırı yok" text="Maliyet › Bütçe bölümünden girilir." /> : (
            <ul className="space-y-2.5">{wps.map(([code, amount]) => (
              <li key={code} className="grid grid-cols-[110px_1fr_110px] items-center gap-3">
                <span className="truncate font-mono text-[12px] text-muted">{code}</span>
                <Bar value={amount} max={maxWps} />
                <span className="num text-end text-[12px]">{money(amount, d.cur)}</span>
              </li>))}</ul>)}
        </Section>
      </div>
    </div>
  );
}
