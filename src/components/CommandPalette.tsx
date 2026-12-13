'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Search, CornerDownLeft } from 'lucide-react';
import type { SApp, SGroup } from './Sidebar';
import { tx } from '@/lib/tx';

/**
 * Find pages and records from anywhere (⌘K / Ctrl+K). Searches the menu pages of all modules in one list;
 * if the text looks like a record number (MR, PO, NCR) matching records are fetched from the server too:
 * type "MR-00042" and press Enter → the requisition page. Accessibility: combobox input, listbox/option results.
 */
export const openPalette = () => window.dispatchEvent(new Event('open-palette'));

type Row = { href: string; label: string; app: string; group?: string };
type Rec = { href: string; kind: string; number: string; title?: string | null; status?: string | null };
const low = (s: string) => s.toLocaleLowerCase('tr-TR');
/** Looks like a number: contains a digit or starts with an MR/PO/NCR/SR/SC prefix. */
const looksLikeNo = (q: string) => /\d/.test(q) || /^(mr|po|ncr|sr|sc|so|eq)\b/i.test(q.trim());

export default function CommandPalette({ menus, apps }: { menus: Record<string, SGroup[]>; apps: SApp[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const [recs, setRecs] = useState<Rec[]>([]);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const uid = useId();

  const rows = useMemo(() => {
    const out: Row[] = []; const seen = new Set<string>();
    apps.forEach((a) => {
      if (!seen.has(a.home)) { seen.add(a.home); out.push({ href: a.home, label: tx('{name} home', { name: a.name }), app: a.name }); }
      (menus[a.key] ?? []).forEach((g) => g.items.forEach((it) => { if (seen.has(it.href)) return; seen.add(it.href); out.push({ href: it.href, label: it.label, app: a.name, group: g.title }); }));
    });
    return out;
  }, [menus, apps]);

  const pages = useMemo(() => {
    const t = low(q.trim()).split(/\s+/).filter(Boolean);
    if (!t.length) return rows.slice(0, 40);
    return rows.filter((r) => { const h = low(`${r.label} ${r.app} ${r.group ?? ''}`); return t.every((w) => h.includes(w)); }).slice(0, 60);
  }, [q, rows]);

  // Record number search (short delay; no request on every keystroke).
  useEffect(() => {
    const s = q.trim();
    if (!open || s.length < 2 || !looksLikeNo(s)) { setRecs([]); setBusy(false); return; }
    setBusy(true);
    const ctl = new AbortController();
    const t = window.setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(s)}`, { signal: ctl.signal })
        .then((r) => (r.ok ? r.json() : { rows: [] }))
        .then((d) => setRecs(d.rows ?? []))
        .catch(() => {})
        .finally(() => setBusy(false));
    }, 200);
    return () => { ctl.abort(); window.clearTimeout(t); };
  }, [q, open]);

  // Records first (someone typing a number wants the record), then pages.
  const hits = useMemo(() => [
    ...recs.map((r) => ({ href: r.href, label: `${r.number}${r.title ? ` · ${r.title}` : ''}`, app: tx('Matching records'), group: r.kind } as Row)),
    ...pages,
  ], [recs, pages]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((o) => !o); } };
    const onOpen = () => setOpen(true);
    window.addEventListener('keydown', onKey); window.addEventListener('open-palette', onOpen);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('open-palette', onOpen); };
  }, []);
  useEffect(() => { if (open) { setQ(''); setSel(0); setRecs([]); setTimeout(() => input.current?.focus(), 20); } }, [open]);
  useEffect(() => setSel(0), [q, recs.length]);
  useEffect(() => { list.current?.querySelector(`[data-i="${sel}"]`)?.scrollIntoView({ block: 'nearest' }); }, [sel]);

  if (!open) return null;
  const go = (r?: Row) => { if (!r) return; setOpen(false); router.push(r.href); };
  const optId = (i: number) => `${uid}-o${i}`;
  let prev = '';
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/40 p-4 pt-[12vh]" onPointerDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
      <div role="dialog" aria-modal="true" aria-label={tx('Find a page or record')} className="w-full max-w-xl overflow-hidden rounded-xl border border-border bg-surface shadow-2xl">
        <div className="flex items-center gap-2 border-b border-border px-4">
          <Search size={17} aria-hidden className="text-muted" />
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx('Page or record no — e.g. goods receipt, MR-0042, NCR-2026')}
            role="combobox" aria-expanded="true" aria-controls={`${uid}-list`} aria-autocomplete="list" aria-activedescendant={hits[sel] ? optId(sel) : undefined} aria-label={tx('Find a page or record number')}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(hits.length - 1, s + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
              else if (e.key === 'Enter') { e.preventDefault(); go(hits[sel]); }
              else if (e.key === 'Escape') setOpen(false);
            }}
            className="w-full bg-transparent py-3.5 text-[15px] outline-none" />
          <kbd className="rounded border border-border px-1.5 font-mono text-[11px] text-muted">Esc</kbd>
        </div>
        <div ref={list} id={`${uid}-list`} role="listbox" aria-label={tx('Results')} className="max-h-[55vh] overflow-y-auto py-1">
          {hits.map((r, i) => {
            const head = r.app !== prev ? r.app : null; prev = r.app;
            return (
              <div key={r.href + i} role="presentation">
                {head && <p role="presentation" className="px-4 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{head}</p>}
                <div id={optId(i)} role="option" aria-selected={i === sel} data-i={i} onMouseMove={() => setSel(i)} onClick={() => go(r)}
                  className={`flex w-full cursor-pointer items-center gap-3 px-4 py-2 text-start text-[14px] ${i === sel ? 'bg-gold/10 text-ink' : 'text-ink/90'}`}>
                  <span className="min-w-0 flex-1 truncate">{r.label}{r.group && <span className="ms-2 text-[12px] text-muted">{r.group}</span>}</span>
                  {i === sel && <CornerDownLeft size={14} aria-hidden className="text-muted" />}
                </div>
              </div>);
          })}
          {busy && <p className="px-4 py-2 text-[12px] text-muted" role="status">{tx('Searching records…')}</p>}
          {!hits.length && !busy && <p className="px-4 py-6 text-center text-[13px] text-muted" role="status">{tx('No page or record matches “{q}”', { q })}</p>}
        </div>
        <p className="flex gap-4 border-t border-border px-4 py-2 text-[11px] text-muted"><span>{tx('↑↓ select')}</span><span>{tx('Enter open')}</span><span className="ms-auto">{tx('⌘K / Ctrl+K from anywhere')}</span></p>
      </div>
    </div>
  );
}
