'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const T: [string, string][] = [['/admin/permissions', 'Roller'], ['/admin/permissions/fields', 'Alan kataloğu'], ['/admin/permissions/compare', 'Rol karşılaştır'], ['/admin/permissions/effective', 'Etkin yetki'], ['/admin/permissions/exceptions', 'Kullanıcı istisnaları']];
export default function YetkiNav() {
  const p = usePathname();
  const on = (h: string) => (h === '/admin/permissions' ? p === h || (/^\/admin\/yetki\/[^/]+/.test(p) && !T.slice(1).some(([x]) => p.startsWith(x)) && !p.startsWith('/admin/permissions/field')) : p.startsWith(h));
  return (
    <div className="flex gap-4 overflow-x-auto border-b border-border bg-canvas px-4 text-[13px] sm:px-6">
      <span className="kicker shrink-0 self-center">Yetki</span>
      {T.map(([h, l]) => <Link key={h} href={h} className={`shrink-0 whitespace-nowrap border-b-2 py-2.5 ${on(h) ? 'border-layer font-semibold text-ink' : 'border-transparent text-muted hover:text-ink'}`}>{l}</Link>)}
    </div>
  );
}
