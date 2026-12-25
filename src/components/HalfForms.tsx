'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { sendsAction } from '@/lib/did';
import { keep, offer, onlyInTab, readHalves, without, type Field, type Half } from '@/lib/half-forms';
import { fmtDateTime } from '@/lib/format';
import { tx } from '@/lib/tx';
import { elems, keepable, setValue, sigOf as fullSig } from './FormKeeper';

/*
 * HalfForms: what was typed into a form that was never saved is kept in this browser, and offered again when the person
 * comes back to the same form. Only fields the person touched are kept, never passwords, files or hidden fields.
 * Nothing is filled in without asking: the record may have changed in the meantime. Signing out clears everything.
 * Left out: `data-nodraft`, search forms, and small row forms with fewer than three boxes.
 */
const PRE = 'imece:half:';
const box = (path: string) => (onlyInTab(path) ? sessionStorage : localStorage);
const load = (user: string, path: string) => { try { return readHalves(box(path).getItem(PRE + user), Date.now()); } catch { return []; } };
const store = (user: string, path: string, all: Half[]) => { try { if (all.length) box(path).setItem(PRE + user, JSON.stringify(all)); else box(path).removeItem(PRE + user); } catch { /* no room or no storage: nothing is kept */ } };
export const clearHalves = () => { for (const s of ['localStorage', 'sessionStorage'] as const) try { Object.keys(window[s]).filter((k) => k.startsWith(PRE)).forEach((k) => window[s].removeItem(k)); } catch { /* no storage */ } };

// Without the framework's own hidden fields: their names change with every release of the site.
const sigOf = (f: HTMLFormElement) => fullSig(f).split('|').filter((x) => !x.startsWith('$ACTION')).join('|');
const fits = (f: HTMLFormElement) => !f.hasAttribute('data-nodraft') && sendsAction({ target: f }) && elems(f).filter(keepable).length >= 3;
const titleOf = (f: HTMLFormElement) => (f.closest('[role="dialog"], section, main')?.querySelector('h1, h2, h3')?.textContent ?? document.title).trim().slice(0, 80);

export default function HalfForms({ user }: { user: string }) {
  const path = usePathname(), qs = useSearchParams().toString();
  const [half, setHalf] = useState<Half | null>(null);
  const touched = useRef(new WeakMap<HTMLFormElement, Set<number>>());

  useEffect(() => {
    let form: HTMLFormElement | null = null, timer = 0, sent: Pick<Half, 'path' | 'sig'> | null = null;
    const write = () => {
      window.clearTimeout(timer);
      const f = form; form = null;
      if (!f?.isConnected) return;
      const list = elems(f), fields: Field[] = [];
      touched.current.get(f)?.forEach((i) => { const e = list[i]; if (e && keepable(e)) fields.push([i, e.name, e instanceof HTMLInputElement && (e.type === 'checkbox' || e.type === 'radio') ? (e.checked ? '1' : '') : e.value]); });
      const p = location.pathname;
      if (fields.length) store(user, p, keep(load(user, p), { path: p, sig: sigOf(f), title: titleOf(f), at: Date.now(), fields }));
    };
    const typed = (ev: Event) => {
      const e = ev.target as HTMLInputElement | null, f = e?.form;
      if (!f || !fits(f)) return;
      const i = elems(f).indexOf(e!);
      if (i < 0 || !keepable(e!)) return;
      if (form && form !== f) write();
      if (!touched.current.has(f)) touched.current.set(f, new Set());
      touched.current.get(f)!.add(i);
      form = f; window.clearTimeout(timer); timer = window.setTimeout(write, 500);
    };
    const onSubmit = (ev: Event) => { const f = ev.target; if (f instanceof HTMLFormElement && fits(f)) { write(); sent = { path: location.pathname, sig: sigOf(f) }; setHalf(null); } };
    const onSaved = () => { if (sent) store(user, sent.path, without(load(user, sent.path), sent)); sent = null; };
    document.addEventListener('input', typed); document.addEventListener('change', typed);
    document.addEventListener('submit', onSubmit, true);
    window.addEventListener('form-saved', onSaved); window.addEventListener('pagehide', write);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('input', typed); document.removeEventListener('change', typed);
      document.removeEventListener('submit', onSubmit, true);
      window.removeEventListener('form-saved', onSaved); window.removeEventListener('pagehide', write);
    };
  }, [user]);

  // Offered when the page or the panel with the same form is opened again. After a refusal FormKeeper has already filled it.
  useEffect(() => {
    setHalf(null);
    if (/(^|&)(hata|err)=/.test(qs)) return;
    const t = window.setTimeout(() => setHalf(offer(load(user, path), path, Array.from(document.forms).filter((f) => fits(f) && !touched.current.get(f)?.size).map(sigOf))), 400);
    return () => window.clearTimeout(t);
  }, [user, path, qs]);

  if (!half) return null;
  const bring = () => {
    const f = Array.from(document.forms).find((x) => sigOf(x) === half.sig);
    if (f) {
      const list = elems(f);
      half.fields.forEach(([i, name, v]) => { const e = list[i]; if (e && e.name === name && keepable(e)) setValue(e, v); });
      for (let n: HTMLElement | null = list[half.fields[0][0]] ?? f; n; n = n.parentElement) if (n instanceof HTMLDetailsElement) n.open = true;
      f.scrollIntoView({ block: 'nearest' });
    }
    setHalf(null);
  };
  const drop = () => { store(user, path, without(load(user, path), half)); setHalf(null); };
  return (
    <div role="status" className="fixed inset-x-3 bottom-20 z-[60] mx-auto flex max-w-xl flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-gold/50 bg-surface px-4 py-3 text-[13px] text-ink shadow-lg md:bottom-5">
      <span className="min-w-0 flex-1 basis-52">{tx('You left this form half filled: {title}', { title: half.title })} <span className="text-muted">· {fmtDateTime(new Date(half.at))}</span></span>
      <span className="flex shrink-0 gap-2">
        <button type="button" onClick={bring} className="btn-gold">{tx('Bring it back')}</button>
        <button type="button" onClick={drop} className="btn-ghost">{tx('Throw away')}</button>
      </span>
    </div>
  );
}
