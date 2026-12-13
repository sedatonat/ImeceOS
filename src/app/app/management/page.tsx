import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Building2, Wallet, ShieldAlert, FolderKanban } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Stat, StatGrid, Section, Pill, Bar, Empty, More } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { loadEff } from '@/lib/perms';
import { portfolioData, money, LEVEL } from '@/lib/portfolio';
import { fmtDateS } from '@/lib/format';
import Lobby from '@/components/Lobby';

/**
 * Top Management · Projeler: girişte ilk ekran (Top Management rolü). Tüm projelerin durumu, bütçe, karar bekleyenler.
 * Proje satırına tıklayınca proje panosuna, oradan departman panosuna inilir.
 */
export default async function Yonetim() {
  const { supabase, user, profile } = await requireActive();
  const eff = await loadEff(supabase, user.id, profile.role);
  if (!eff.admin && !eff.roles.includes('top_management') && !eff.roles.includes('general_manager')) redirect('/app');
  const d = await portfolioData(supabase);
  const used = d.sum.budget > 0 ? Math.round((d.sum.spent / d.sum.budget) * 100) : null;
  return (
    <div>
      <PageHead title="Projeler" kicker="Top Management" sub="Tüm projelerin durumu, bütçesi ve karar bekleyenler.">
        <Link href="/app?modul=1" className="btn-ghost">Modüller</Link>
        <Link href="/app/projects" className="btn-ghost">Proje listesi</Link>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat icon={FolderKanban} label="Aktif proje" value={d.sum.active} sub={d.sum.risky + d.sum.critical ? `${d.sum.risky} riskli · ${d.sum.critical} kritik` : 'Hepsi sağlıklı'} tone={d.sum.critical ? 'danger' : d.sum.risky ? 'warn' : 'ok'} />
          <Stat icon={Wallet} label="Toplam bütçe" value={d.sum.budget ? money(d.sum.budget, d.cur) : '—'} sub={d.sum.budget ? 'Onaylı değişiklikler dahil' : 'Bütçe satırı girilmemiş'} />
          <Stat icon={Building2} label="Gerçekleşen maliyet" value={d.sum.budget ? money(d.sum.spent, d.cur) : '—'} sub={used != null ? `Bütçenin %${used}'i` : 'Fatura verisi yok'} href="/app/cost/invoices" bar={used != null ? { v: Math.min(used, 100), max: 100 } : undefined} tone={used != null && used > 100 ? 'danger' : used != null && used > 90 ? 'warn' : undefined} />
          <Stat icon={ShieldAlert} label="Açık NCR" value={d.sum.ncrOpen} sub={d.sum.ncrLate ? `${d.sum.ncrLate} termini geçmiş` : 'Termini geçen yok'} tone={d.sum.ncrLate ? 'danger' : undefined} href="/app/site/ncr" />
        </StatGrid>
        {d.rows.length > 1 && (
          <nav aria-label="Proje seç" className="flex gap-2 overflow-x-auto pb-1">
            <span className="chip shrink-0 !border-gold/60 !text-ink">Tüm projeler</span>
            {d.rows.filter((p) => p.active).map((p) => <Link key={p.id} href={`/app/management/${p.id}`} className="chip shrink-0 hover:border-gold">{p.job_no} · {p.name}</Link>)}
          </nav>)}
        <Lobby />
        <div className="grid gap-4 xl:grid-cols-[1.8fr_1fr]">
          <Section title="Projeler" sub="Proje adına tıklayınca proje panosu açılır" pad={false} action={<More href="/app/projects">Ana veri</More>}>
            {d.rows.length === 0 ? <Empty title="Henüz proje yok" text="Ana veri › Projeler bölümünden proje ekleyin." /> : (
              <div className="overflow-x-auto"><table className="tbl">
                <thead><tr><th>Proje</th><th className="min-w-[150px]">Bütçe kullanımı</th><th>Açık MR</th><th>Onay bekleyen</th><th>NCR</th><th>Durum</th></tr></thead>
                <tbody>{d.rows.map((p) => (
                  <tr key={p.id} className={p.active ? '' : 'opacity-60'}>
                    <td><Link href={`/app/management/${p.id}`} className="hover:underline"><span className="font-mono text-[11px] text-muted">{p.job_no}</span><div className="font-medium">{p.name}</div></Link></td>
                    <td>{p.usedPct != null ? <div><Bar value={Math.min(p.usedPct, 100)} max={100} tone={p.usedPct > 100 ? 'danger' : p.usedPct > 90 ? 'warn' : 'gold'} /><p className="mt-1 text-[11px] text-muted">%{p.usedPct} · {money(p.spent, d.cur)} / {money(p.budget, d.cur)}</p></div> : <span className="text-muted">Bütçe yok</span>}</td>
                    <td className="num">{p.mrOpen || '—'}</td>
                    <td className="num">{p.poWait + p.hkWait || '—'}</td>
                    <td className="num">{p.ncrOpen ? <span className={p.ncrLate ? 'text-danger' : ''}>{p.ncrOpen}{p.ncrLate ? ` (${p.ncrLate} geciken)` : ''}</span> : '—'}</td>
                    <td>{p.active ? <Pill tone={LEVEL[p.level].tone}>{LEVEL[p.level].label}</Pill> : <Pill tone="muted">Pasif</Pill>}</td>
                  </tr>))}</tbody>
              </table></div>)}
          </Section>
          <Section title="Karar bekleyenler" sub={`${d.waiting.length} kayıt`} pad={false} action={<More href="/app/alerts">Uyarı merkezi</More>}>
            {d.waiting.length === 0 ? <Empty compact title="Bekleyen karar yok" text="Onay zincirinde bekleyen MR, PO ve hakediş yok." /> : (
              <ul className="divide-y divide-border/70">{d.waiting.slice(0, 8).map((w) => (
                <li key={w.key}><Link href={w.href} className="flex items-center gap-3 px-4 py-2.5 hover:bg-surface-2/60">
                  <span className="rounded border border-border px-1.5 font-mono text-[10px] text-muted">{w.kind}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{w.label}</span><span className="block truncate text-[12px] text-muted">{w.project}{w.sub ? ` · ${w.sub}` : ''}</span></span>
                  <span className="shrink-0 text-[11px] text-muted">{w.when ? fmtDateS(w.when) : ''}</span>
                </Link></li>))}</ul>)}
          </Section>
        </div>
      </div>
    </div>
  );
}
