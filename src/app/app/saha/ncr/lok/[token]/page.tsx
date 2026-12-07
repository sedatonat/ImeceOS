import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CheckCircle2, MapPin, ChevronRight } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { NCR_BASE, sevLabel, sevCls, stageLabel } from '@/lib/ncr';
import { locContext } from '@/lib/ncr-server';
import { createNcr, renewQr } from '../../actions';
import { fmtDate } from '@/lib/format';

/** QR'ın açtığı sayfa: lokasyon tanındı → açık NCR'lar, planda işaretle, NCR aç. */
export default async function Lokasyon({ params }: { params: { token: string } }) {
  const { supabase } = await requireActive();
  const { data: l } = await supabase.from('site_locations').select('id').eq('qr_token', params.token).maybeSingle();
  if (!l) notFound();
  const c = (await locContext(supabase, l.id))!;
  const ids = [c.me.id, ...c.kids.map((k) => k.id)];
  const [{ data: open }, { data: proj }] = await Promise.all([
    supabase.from('ncr').select('id, number, title, severity, status, due_date').in('location_id', ids).not('status', 'in', '(closed,void)').order('created_at', { ascending: false }),
    supabase.from('projects').select('job_no, name').eq('id', c.me.project_id).single(),
  ]);
  return (
    <div>
      <PageHead title={c.path} kicker={`${proj?.job_no ?? ''} · ${c.me.code}`}>
        <Link href={`${NCR_BASE}/tara`} className="btn-ghost">Başka QR tara</Link>
      </PageHead>
      <div className="mx-auto max-w-xl space-y-4 p-6">
        <div className="flex items-center gap-3">
          <CheckCircle2 size={28} className="shrink-0 text-ok" />
          <div><p className="kicker">Tanındı · {c.me.code}</p><p className="text-[18px] font-semibold">{c.chain.map((x) => x.name).join(' › ')}</p></div>
        </div>
        {!!open?.length && (
          <section className="card p-4">
            <p className="mb-2 text-[13px] font-semibold text-warn">Bu lokasyonda {open.length} açık NCR</p>
            <ul className="divide-y divide-border">
              {open.map((n) => (
                <li key={n.id}><Link href={`${NCR_BASE}/${n.id}?sekme=genel`} className="flex items-center gap-3 py-2.5 hover:text-gold">
                  <span className={`pill ${sevCls(n.severity)}`}>{sevLabel(n.severity)}</span>
                  <span className="min-w-0 flex-1 truncate text-[14px]"><b>{n.number}</b> · {n.title}</span>
                  <span className="text-[12px] text-muted">{stageLabel(n.status)}</span><ChevronRight size={15} className="text-muted" />
                </Link></li>))}
            </ul>
          </section>)}
        {c.plan ? (
          <Link href={`${NCR_BASE}/plan?loc=${c.me.id}`} className="card flex items-center gap-3 p-4 hover:border-gold/60">
            <MapPin size={22} />
            <span className="flex-1"><span className="block font-semibold">Kat planında yerini işaretle</span><span className="block text-[12px] text-muted">İsteğe bağlı · {c.plan.title} Rev. {c.plan.rev}</span></span>
            <ChevronRight size={16} className="text-muted" />
          </Link>
        ) : <p className="text-[12px] text-muted">Bu lokasyon için kat planı yüklenmemiş. <Link href={`${NCR_BASE}/lokasyonlar?p=${c.me.project_id}`} className="text-gold">Plan yükle →</Link></p>}
        <Link href={`/app/qaqc/loc/${c.me.id}`} className="card flex items-center gap-3 p-4 hover:border-gold/60">
          <CheckCircle2 size={22} />
          <span className="flex-1"><span className="block font-semibold">Bu mahalin kalite durumu</span><span className="block text-[12px] text-muted">Sıradaki ITP adımı, muayeneler, punch · muayene iste / punch aç</span></span>
          <ChevronRight size={16} className="text-muted" />
        </Link>
        <form action={createNcr}>
          <input type="hidden" name="location_id" value={c.me.id} />
          <button className="btn-gold h-14 w-full text-[16px]">Bu lokasyonda NCR aç</button>
        </form>
        <section className="card flex flex-wrap items-center gap-3 p-4 text-[13px]">
          <span className="flex-1"><span className="block font-semibold">Mahal QR kodu</span><span className="block text-muted">{(c.me as any).qr_printed_at ? `Basıldı ${fmtDate((c.me as any).qr_printed_at)} · ${(c.me as any).qr_scans ?? 0} okutma` : 'Henüz basılmadı'}{(c.me as any).qr_rev > 1 ? ` · rev ${(c.me as any).qr_rev}` : ''}</span></span>
          <a href={`/api/etiket/lokasyon/${c.me.id}`} target="_blank" className="btn-ghost h-9 py-1">Etiketi yazdır</a>
          <form action={renewQr}><input type="hidden" name="id" value={c.me.id} /><input type="hidden" name="back" value="lok" /><button className="h-9 px-2 text-[12px] text-muted hover:text-warn">QR’ı yenile</button></form>
        </section>
        {!!c.kids.length && (
          <section>
            <p className="kicker mb-1">Alt lokasyonlar</p>
            <div className="flex flex-wrap gap-1.5">{c.kids.map((k) => <Link key={k.id} href={`${NCR_BASE}/lok/${k.qr_token}`} className="rounded-full border border-border px-3 py-1 text-[13px] hover:border-gold/60">{k.code} · {k.name}</Link>)}</div>
          </section>)}
      </div>
    </div>
  );
}
