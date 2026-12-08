'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export default function OrgTabs({ name, users, events, work }: { name: string; users: boolean; events: boolean; work: boolean }) {
  const path = usePathname();
  const tabs = [['/kurulus', 'Genel'], ['/kurulus/birimler', 'Birimler'], ['/kurulus/moduller', 'Modüller'],
    ...(users ? [['/kurulus/uyeler', 'Üyeler']] : []), ['/kurulus/profiller', 'Yetki profilleri'], ...(work ? [['/kurulus/isler', 'İş takibi']] : []), ...(events ? [['/kurulus/gecmis', 'Geçmiş']] : [])];
  return (
    <div className="flex items-center gap-1 overflow-x-auto border-b border-border px-4 sm:px-6">
      <Link href="/app" className="me-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border text-muted hover:text-ink" title="Modül seçimine dön">‹</Link>
      <span className="me-3 max-w-[220px] shrink-0 truncate text-[14px] font-semibold">{name}</span>
      {tabs.map(([h, l]) => {
        const on = h === '/kurulus' ? path === h : path.startsWith(h);
        return <Link key={h} href={h} className={`-mb-px shrink-0 border-b-2 px-3 py-2.5 text-[13px] transition ${on ? 'border-gold font-semibold text-ink' : 'border-transparent text-muted hover:text-ink'}`}>{l}</Link>;
      })}
    </div>
  );
}
