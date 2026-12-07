'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, CornerDownLeft } from 'lucide-react';
import type { SApp, SGroup } from './Sidebar';

/**
 * Her yerden sayfa bulma (⌘K / Ctrl+K). Bütün modüllerin menü sayfalarını tek listede arar:
 * "Araç takip nerede?" sorusunun cevabı, hangi modülde olduğunu bilmeden yazıp Enter.
 * Pinterest kanıtı: komut paleti ekranları — ortada arama kutusu, modüle göre gruplu sonuç, sağda kısayol.
 */
export const openPalette = () => window.dispatchEvent(new Event('open-palette'));

type Row = { href: string; label: string; app: string; group?: string };
const low = (s: string) => s.toLocaleLowerCase('tr-TR');

export default function CommandPalette({ menus, apps }: { menus: Record<string, SGroup[]>; apps: SApp[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  const rows = useMemo(() => {
    const out: Row[] = []; const seen = new Set<string>();
    apps.forEach((a) => {
      if (!seen.has(a.home)) { seen.add(a.home); out.push({ href: a.home, label: `${a.name} ana sayfa`, app: a.name }); }
      (menus[a.key] ?? []).forEach((g) => g.items.forEach((it) => { if (seen.has(it.href)) return; seen.add(it.href); out.push({ href: it.href, label: it.label, app: a.name, group: g.title }); }));
    });
    return out;
  }, [menus, apps]);

  const hits = useMemo(() => {
    const t = low(q.trim()).split(/\s+/).filter(Boolean);
    if (!t.length) return rows.slice(0, 40);
    return rows.filter((r) => { const h = low(`${r.label} ${r.app} ${r.group ?? ''}`); return t.every((w) => h.includes(w)); }).slice(0, 60);
  }, [q, rows]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((o) => !o); } };
    const onOpen = () => setOpen(true);
    window.addEventListener('keydown', onKey); window.addEventListener('open-palette', onOpen);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('open-palette', onOpen); };
  }, []);
  useEffect(() => { if (open) { setQ(''); setSel(0); setTimeout(() => input.current?.focus(), 20); } }, [open]);
  useEffect(() => setSel(0), [q]);
  useEffect(() => { list.current?.querySelector(`[data-i="${sel}"]`)?.scrollIntoView({ block: 'nearest' }); }, [sel]);

  if (!open) return null;
  const go = (r?: Row) => { if (!r) return; setOpen(false); router.push(r.href); };
  let prev = '';
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/40 p-4 pt-[12vh]" onPointerDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
      <div role="dialog" aria-label="Sayfa ara" className="w-full max-w-xl overflow-hidden rounded-xl border border-border bg-surface shadow-2xl">
        <div className="flex items-center gap-2 border-b border-border px-4">
          <Search size={17} className="text-muted" />
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Sayfa ara — ör. araç takip, mal kabul, NCR"
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(hits.length - 1, s + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
              else if (e.key === 'Enter') { e.preventDefault(); go(hits[sel]); }
              else if (e.key === 'Escape') setOpen(false);
            }}
            className="w-full bg-transparent py-3.5 text-[15px] outline-none" />
          <kbd className="rounded border border-border px-1.5 font-mono text-[11px] text-muted">Esc</kbd>
        </div>
        <div ref={list} className="max-h-[55vh] overflow-y-auto py-1">
          {hits.map((r, i) => {
            const head = r.app !== prev ? r.app : null; prev = r.app;
            return (
              <div key={r.href}>
                {head && <p className="px-4 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{head}</p>}
                <button data-i={i} onMouseMove={() => setSel(i)} onClick={() => go(r)}
                  className={`flex w-full items-center gap-3 px-4 py-2 text-start text-[14px] ${i === sel ? 'bg-gold/10 text-ink' : 'text-ink/90'}`}>
                  <span className="min-w-0 flex-1 truncate">{r.label}{r.group && <span className="ms-2 text-[12px] text-muted">{r.group}</span>}</span>
                  {i === sel && <CornerDownLeft size={14} className="text-muted" />}
                </button>
              </div>);
          })}
          {!hits.length && <p className="px-4 py-6 text-center text-[13px] text-muted">“{q}” ile eşleşen sayfa yok</p>}
        </div>
        <p className="flex gap-4 border-t border-border px-4 py-2 text-[11px] text-muted"><span>↑↓ seç</span><span>Enter aç</span><span className="ms-auto">⌘K / Ctrl+K her yerden</span></p>
      </div>
    </div>
  );
}
