'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** Admin bölümleri: kullanıcı kartından açılır, üstte sekme olarak durur. */
export default function AdminTabs({ pending }: { pending?: number | null }) {
  const path = usePathname();
  const tabs: [string, string, number | null | undefined][] = [['/admin', 'Genel bakış', null], ['/admin/onaylar', 'Kayıt onayları', pending ?? 0], ['/admin/kullanicilar', 'Kullanıcılar', null], ['/admin/roller', 'Rol atamaları', null], ['/admin/yetki', 'Yetkiler', null], ['/admin/bildirimler', 'Bildirim kuralları', null], ['/admin/denetim', 'Denetim izi', null], ['/admin/kvkk', 'KVKK', null], ['/admin/ayarlar', 'Ayarlar', null], ['/kurulus', 'Kuruluş', null]];
  return (
    <div className="flex items-center gap-1 overflow-x-auto border-b border-border px-4 sm:px-6">
      <Link href="/app" className="me-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border text-muted hover:text-ink" title="Modül seçimine dön">‹</Link>
      <span className="me-3 shrink-0 text-[14px] font-semibold">Admin</span>
      {tabs.map(([h, l, n]) => {
        const a = h === '/admin' ? path === h : path.startsWith(h);
        return <Link key={h} href={h} className={`-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-[13px] transition ${a ? 'border-gold font-semibold text-ink' : 'border-transparent text-muted hover:text-ink'}`}>{l}{n !== null && n !== undefined && n > 0 ? <span className="rounded-full bg-gold px-1.5 text-[11px] text-on-gold">{n}</span> : null}</Link>;
      })}
    </div>
  );
}
