'use client';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { pageTabs } from '@/lib/menu-lines';
import { tx } from '@/lib/tx';
import type { SGroup } from './Sidebar';

/** Pages that share one menu line, as tabs above the page (lib/menu-lines.ts). On a narrow screen the row slides. */
export default function PageTabs({ groups }: { groups: SGroup[] }) {
  const path = usePathname() ?? '', on = useRef<HTMLAnchorElement>(null);
  const tabs = pageTabs(groups, path), here = useSearchParams();
  // The chosen project (an id, never a page number) and its currency go along to the next tab.
  const project = /^[0-9a-f-]{36}$/.test(here.get('p') ?? '') ? new URLSearchParams(['p', 'pb', 'kur'].flatMap((k) => (here.get(k) ? [[k, here.get(k)!]] : []))).toString() : '';
  useEffect(() => { const e = on.current, row = e?.parentElement?.parentElement; if (e && row) row.scrollLeft = e.offsetLeft - 24; }, [path]);
  if (!tabs.length) return null;
  return (
    <nav aria-label={tx('Pages that belong together')} className="relative overflow-x-auto px-4 pt-4 sm:px-6">
      <span className="seg whitespace-nowrap">{tabs.map((t) => {
        const cur = t.href.split('?')[0] === path;
        return <Link key={t.href} ref={cur ? on : undefined} href={project && !t.href.includes('?') ? `${t.href}?${project}` : t.href} aria-current={cur ? 'page' : undefined} className={cur ? 'on' : ''}>{t.tab ?? t.label}</Link>;
      })}</span>
    </nav>
  );
}
