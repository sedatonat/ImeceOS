'use client';
import { useEffect } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { X } from 'lucide-react';

export default function ErrorBanner() {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const msg = sp.get('hata');
  if (!msg) return null;
  const close = () => { const p = new URLSearchParams(sp.toString()); p.delete('hata'); router.replace(p.toString() ? `${path}?${p}` : path, { scroll: false }); };
  return (
    <div role="alert" className="sticky top-0 z-30 flex items-start gap-3 border-b border-danger/50 bg-danger/15 px-4 py-3 text-sm text-danger sm:px-6">
      <span className="font-semibold">İşlem yapılmadı:</span><span className="flex-1 text-ink">{msg}</span>
      <button type="button" onClick={close} aria-label="Hata mesajını kapat" className="rounded p-1 text-muted hover:text-ink"><X size={16} aria-hidden /></button>
    </div>
  );
}

/*
 * FormKeeper: gönderilen formun alanlarını tarayıcı oturumunda (sessionStorage) tutar.
 * Sayfa ?hata= ile dönerse alanlar geri dolar (katlı <details> açılır); ?ok= ile dönerse taslak silinir
 * ve form `data-reset` taşıyorsa boşaltılır. Parola, dosya ve gizli alanlar saklanmaz. `data-nodraft` ile kapatılır.
 * Ek olarak `data-autosubmit` işaretli alan değişince formunu gönderir (istemci bileşeni yazmadan "seç ve yükle").
 * Ayrıntı: src/lib/fail.ts başındaki açıklama.
 */
const KEY = 'imece:draft';
type Field = [number, string, string]; // [alan sırası, ad, değer] — onay kutusu için '1' / ''
type Draft = { path: string; sig: string; at: number; fields: Field[] };
type El = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const SKIP = new Set(['hidden', 'password', 'file', 'submit', 'button', 'reset', 'image']);
const elems = (f: HTMLFormElement) => Array.from(f.elements).filter((e): e is El => e instanceof HTMLInputElement || e instanceof HTMLSelectElement || e instanceof HTMLTextAreaElement);
/** Formun kimliği: alan adları + gizli alan değerleri (aynı sayfadaki satır formlarını birbirinden ayırır). */
const sigOf = (f: HTMLFormElement) => elems(f).map((e) => (e.type === 'hidden' ? `${e.name}=${e.value}` : e.name || e.type)).join('|');
const keepable = (e: El) => !SKIP.has(e.type) && !e.disabled && !(e.name ?? '').startsWith('$ACTION') && !(!e.name && (e.type === 'date' || e.getAttribute('aria-hidden') === 'true'));

function setValue(e: El, v: string) {
  if (e instanceof HTMLInputElement && (e.type === 'checkbox' || e.type === 'radio')) {
    e.checked = v === '1';
  } else {
    const proto = e instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : e instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(e, v);
  }
  // React'in denetlediği alanlar (ör. tarih kutusu) değeri olaydan okur.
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
      if (f.method === 'get' && !f.getAttribute('action')?.startsWith('javascript:')) return; // arama / süzgeç formları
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
    // `data-autosubmit` alanı (ör. tablodaki "Fiş ekle" dosya seçicisi) seçim yapılınca formunu gönderir.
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
      } else if (Date.now() - d.at > 15_000) drop(); // başka bir gezinme: eski taslak kalmasın
    }, 0);
    return () => window.clearTimeout(t);
  }, [path, qs]);

  return null;
}
