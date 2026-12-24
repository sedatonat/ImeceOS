'use client';
import { dbMessage } from '@/lib/db-message';
import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { X } from 'lucide-react';
import { tx } from '@/lib/tx';
import { whyLink } from '@/lib/why';

export default function ErrorBanner() {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const raw = sp.get('hata'), msg = raw && dbMessage(raw);
  if (!msg) return null;
  const why = whyLink(raw, path);
  const close = () => { const p = new URLSearchParams(sp.toString()); p.delete('hata'); router.replace(p.toString() ? `${path}?${p}` : path, { scroll: false }); };
  return (
    <div role="alert" className="sticky top-0 z-30 flex items-start gap-3 border-b border-danger/50 bg-danger/15 px-4 py-3 text-sm text-danger sm:px-6">
      <span className="font-semibold">{tx('Action not completed:')}</span><span className="flex-1 text-ink">{msg}{why && <> <Link href={why} className="font-semibold text-gold underline">{tx('Why?')}</Link></>}</span>
      <button type="button" onClick={close} aria-label={tx('Close error message')} className="rounded p-1 text-muted hover:text-ink"><X size={16} aria-hidden /></button>
    </div>
  );
}

/*
 * FormKeeper: keeps the fields of a submitted form in the browser session (sessionStorage).
 * If the page returns with ?hata= the fields are refilled (folded <details> open); with ?ok= the draft is deleted
 * and the form is cleared if it carries `data-reset`. Passwords, files and hidden fields are not stored. `data-nodraft` turns it off.
 * A field marked `data-autosubmit` also submits its form on change ("pick and upload" without a client component).
 * Details: the comment at the top of src/lib/fail.ts.
 */
const KEY = 'imece:draft';
type Field = [number, string, string]; // [field index, name, value] — '1' / '' for a checkbox
type Draft = { path: string; sig: string; at: number; fields: Field[] };
type El = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const SKIP = new Set(['hidden', 'password', 'file', 'submit', 'button', 'reset', 'image']);
const elems = (f: HTMLFormElement) => Array.from(f.elements).filter((e): e is El => e instanceof HTMLInputElement || e instanceof HTMLSelectElement || e instanceof HTMLTextAreaElement);
/** Form identity: field names + hidden field values (tells apart the row forms on one page). */
const sigOf = (f: HTMLFormElement) => elems(f).map((e) => (e.type === 'hidden' ? `${e.name}=${e.value}` : e.name || e.type)).join('|');
const keepable = (e: El) => !SKIP.has(e.type) && !e.disabled && !(e.name ?? '').startsWith('$ACTION') && !(!e.name && (e.type === 'date' || e.getAttribute('aria-hidden') === 'true'));

function setValue(e: El, v: string) {
  if (e instanceof HTMLInputElement && (e.type === 'checkbox' || e.type === 'radio')) {
    e.checked = v === '1';
  } else {
    const proto = e instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : e instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(e, v);
  }
  // React-controlled fields (e.g. the date box) read the value from the event.
  e.dispatchEvent(new Event('input', { bubbles: true }));
  e.dispatchEvent(new Event('change', { bubbles: true }));
}
const read = (): Draft | null => { try { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch { return null; } };
const drop = () => { try { sessionStorage.removeItem(KEY); } catch {} };

export function FormKeeper() {
  const path = usePathname();
  const qs = useSearchParams().toString();

  useEffect(() => {
    const onSubmit = (ev: Event) => {
      const f = ev.target;
      if (!(f instanceof HTMLFormElement) || f.hasAttribute('data-nodraft')) return;
      if (f.method === 'get' && !f.getAttribute('action')?.startsWith('javascript:')) return; // search / filter forms
      const fields: Field[] = [];
      elems(f).forEach((e, i) => {
        if (!keepable(e)) return;
        const v = e instanceof HTMLInputElement && (e.type === 'checkbox' || e.type === 'radio') ? (e.checked ? '1' : '') : e.value;
        fields.push([i, e.name, v]);
      });
      if (!fields.length) return;
      const d: Draft = { path: location.pathname, sig: sigOf(f), at: Date.now(), fields };
      try { sessionStorage.setItem(KEY, JSON.stringify(d)); } catch {}
    };
    // A `data-autosubmit` field (e.g. the "add receipt" file picker in a table) submits its form once something is picked.
    const onChange = (ev: Event) => {
      const e = ev.target;
      if (e instanceof HTMLInputElement && e.hasAttribute('data-autosubmit') && e.form && (e.type !== 'file' || e.files?.length)) e.form.requestSubmit();
    };
    document.addEventListener('submit', onSubmit, true);
    document.addEventListener('change', onChange);
    return () => { document.removeEventListener('submit', onSubmit, true); document.removeEventListener('change', onChange); };
  }, []);

  useEffect(() => {
    const d = read();
    if (!d) return;
    if (Date.now() - d.at > 30 * 60_000 || d.path !== path) { drop(); return; }
    const p = new URLSearchParams(qs);
    const t = window.setTimeout(() => {
      const form = Array.from(document.forms).find((f) => sigOf(f) === d.sig);
      if (p.get('hata')) {
        if (!form) return;
        const list = elems(form);
        d.fields.forEach(([i, name, v]) => { const e = list[i]; if (e && e.name === name && keepable(e)) setValue(e, v); });
        for (let n: HTMLElement | null = form; n; n = n.parentElement) if (n instanceof HTMLDetailsElement) n.open = true;
      } else if (p.get('ok')) {
        drop();
        if (form?.hasAttribute('data-reset')) form.reset();
      } else if (Date.now() - d.at > 15_000) drop(); // some other navigation: do not keep a stale draft
    }, 0);
    return () => window.clearTimeout(t);
  }, [path, qs]);

  return null;
}
