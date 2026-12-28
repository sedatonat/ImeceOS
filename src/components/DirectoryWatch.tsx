'use client';
import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';

const KEY = 'imeceos.directory', LIST = '/app/vendors';
const read = (): { at: number; mark: string | null } => { try { return { at: 0, mark: null, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return { at: 0, mark: null }; } };
const keep = (v: { at: number; mark: string | null }) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private window */ } };

/** Brings firms added on TradeArtery into the vendor list without a button: asked every minute on the vendor list, every five minutes elsewhere. */
export default function DirectoryWatch() {
  const path = usePathname(), router = useRouter();
  useEffect(() => {
    let alive = true;
    const look = async () => {
      const was = read();
      if (document.visibilityState !== 'visible' || Date.now() - was.at < (path === LIST ? 55_000 : 300_000)) return;
      keep({ ...was, at: Date.now() }); // other tabs wait
      const r = await fetch('/api/vendors/mirror', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mark: was.mark }) }).catch(() => null);
      if (r?.status !== 200) return;
      const a = await r.json().catch(() => null);
      if (!a) return;
      keep({ at: Date.now(), mark: a.mark });
      if (a.changed && alive && path === LIST) router.refresh();
    };
    void look();
    const t = setInterval(look, 60_000);
    return () => { alive = false; clearInterval(t); };
  }, [path, router]);
  return null;
}
