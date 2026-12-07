'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export default function NavLink({ href, exact, children }: { href: string; exact?: boolean; children: React.ReactNode }) {
  const path = usePathname();
  const active = exact ? path === href : path === href || path.startsWith(href + '/');
  return (
    <Link
      href={href}
      className={`mb-0.5 flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13.5px] transition ${
        active ? 'bg-gold text-on-gold [&_span]:border-on-gold/30 [&_span]:text-on-gold' : 'text-ink/90 hover:bg-surface'
      }`}
    >
      {children}
    </Link>
  );
}
