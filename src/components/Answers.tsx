'use client';
// The answer to every save, in one place: refused, saved, or nothing changed. It stands in the bar on top of the page,
// or at the top of the open side panel, which would cover that bar (on the phone completely).
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { CheckCircle2, X } from 'lucide-react';
import { dbMessage } from '@/lib/db-message';
import { DID, readDid, sayOf, sendsAction, type Said } from '@/lib/did';
import { L, tx } from '@/lib/tx';
import { whyLink } from '@/lib/why';

let slots: HTMLElement[] = [];
const hear = new Set<() => void>(), moved = () => hear.forEach((f) => f());
const follow = (f: () => void) => { hear.add(f); return () => { hear.delete(f); }; };

/** A place for the answers inside a panel that lies over the page; the last one opened gets them. */
export function AnswerSlot() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current!;
    slots = [...slots, el]; moved();
    return () => { slots = slots.filter((x) => x !== el); moved(); };
  }, []);
  return <div ref={ref} className="relative z-10" />;
}

// One listener for the whole tab: which form was sent, and what its action did (lib/did.ts).
let tell: ((s: Said | null, went?: string | null) => void) | null = null, sent: { at: number; save: boolean } | null = null, listening = false;
function listen() {
  if (listening) return;
  listening = true;
  document.addEventListener('submit', (ev) => {
    if (sendsAction(ev)) sent = { at: Date.now(), save: /\bsave|kaydet/i.test((ev as SubmitEvent).submitter?.textContent ?? '') };
  }, true);
  const send = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    if (!init?.headers || !new Headers(init.headers).has('next-action')) return send(input, init);
    const form = sent && Date.now() - sent.at < 5000 ? sent : null, here = window.location.pathname;
    sent = null;
    document.cookie = `${DID}=; path=/; max-age=0`;
    tell?.(null);
    const res = await send(input, init), went = res.headers.get('x-action-redirect');
    const raw = res.ok || went ? document.cookie.match(new RegExp(`(?:^|; )${DID}=([^;]*)`))?.[1] : undefined;
    const said = raw ? sayOf(readDid(decodeURIComponent(raw)), form, went, here) : null;
    if (raw) tell?.(said, went);
    // Only a save that went through lets go of what was typed (components/HalfForms.tsx).
    if (form && (res.ok || went) && !/[?&](hata|err)=/.test(went ?? '') && (!said || said.tone === 'ok')) window.dispatchEvent(new Event('form-saved'));
    return res;
  };
}

const TEXT = L({
  saved: 'Saved.', done: 'Done.', not: 'Not saved:', part: 'One part could not be saved:',
  nothing: 'Nothing was changed. The record may have changed in the meantime, or you may not have the right to do this.',
});
const LOOK = { danger: 'border-danger/50 bg-danger/15', warn: 'border-warn/50 bg-warn/15', ok: 'border-ok/50 bg-ok/15' };

function Bar({ tone, children, close }: { tone: keyof typeof LOOK; children: ReactNode; close: () => void }) {
  return (
    <div role={tone === 'ok' ? 'status' : 'alert'} aria-live={tone === 'ok' ? 'polite' : undefined} className={`flex items-start gap-3 border-b px-4 py-3 text-sm sm:px-6 ${LOOK[tone]}`}>
      {tone === 'ok' && <CheckCircle2 size={17} aria-hidden className="mt-0.5 shrink-0 text-ok" />}
      <span className="min-w-0 flex-1 break-words text-ink">{children}</span>
      <button type="button" onClick={close} aria-label={tone === 'danger' ? tx('Close error message') : tx('Close message')} className="rounded p-1 text-muted hover:text-ink"><X size={16} aria-hidden /></button>
    </div>
  );
}
const Why = ({ href }: { href: string | null }) => href && <> <Link href={href} className="font-semibold text-gold underline">{tx('Why?')}</Link></>;

/** These pages carry a code in `?ok=` and say it in their own words. */
const OWN = ['/app/dcc', '/app/tracking/devices'], SHARED = ['/app/dcc/prints', '/app/dcc/read'];

/** An address without its messages: where the person is. */
const place = (path: string, sp: URLSearchParams) => { const p = new URLSearchParams(sp); ['hata', 'err', 'warn', 'ok'].forEach((k) => p.delete(k)); return `${path}?${p}`; };

export default function Answers() {
  const path = usePathname(), sp = useSearchParams(), router = useRouter(), here = place(path, new URLSearchParams(sp.toString()));
  const slot = useSyncExternalStore(follow, () => slots[slots.length - 1] ?? null, () => null);
  const [said, setSaid] = useState<(Said & { to?: string }) | null>(null);
  // `hata` and `ok` come from lib/fail.ts; quality, equipment and tasks also use `err` and `warn`.
  const raw = sp.get('hata') ?? sp.get('err'), warn = sp.get('warn');
  const good = OWN.some((p) => path === p || path.startsWith(p + '/')) && !SHARED.includes(path) ? null : sp.get('ok');
  const drop = (...keys: string[]) => { const p = new URLSearchParams(sp.toString()); keys.forEach((k) => p.delete(k)); router.replace(p.toString() ? `${path}?${p}` : path, { scroll: false }); };
  useEffect(() => {
    listen();
    tell = (s, went) => { const u = went ? new URL(went, window.location.href) : null; setSaid(s && { ...s, to: u ? place(u.pathname, u.searchParams) : undefined }); };
    return () => { tell = null; };
  }, []);
  // The answer goes along to the page the action leads to, and leaves with the next one the person opens.
  useEffect(() => setSaid((s) => (s?.to === here ? s : null)), [here]);
  // Good news leaves by itself; the address is cleaned, so a reload does not bring it back.
  useEffect(() => {
    if (!good) return;
    const t = window.setTimeout(() => drop('ok'), 8000);
    return () => window.clearTimeout(t);
  }, [good]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (said?.tone !== 'ok') return;
    const t = window.setTimeout(() => setSaid(null), 3500);
    return () => window.clearTimeout(t);
  }, [said]);
  const all = (
    <>
      {raw && <Bar tone="danger" close={() => drop('hata', 'err')}><span className="font-semibold text-danger">{tx('Action not completed:')}</span> {dbMessage(raw)}<Why href={whyLink(raw, path)} /></Bar>}
      {warn && <Bar tone="warn" close={() => drop('warn')}>{dbMessage(warn)}</Bar>}
      {good && said?.what !== 'nothing' && <Bar tone="ok" close={() => drop('ok')}>{good}</Bar>}
      {said && said.tone !== 'ok' && (
        <Bar tone={said.tone} close={() => setSaid(null)}><span className={said.more ? 'font-semibold' : ''}>{TEXT[said.what]}</span>{said.more && ` ${said.more}`}
          <Why href={said.more ? whyLink(said.more, path) : `/app/why?from=${encodeURIComponent(path)}`} /></Bar>)}
      {/* The short "Saved." floats: the row somebody is about to press next must not move. */}
      <div role="status" aria-live="polite" className="pointer-events-none absolute inset-x-0 top-full flex justify-center pt-2">
        {said?.tone === 'ok' && <span className="inline-flex items-center gap-2 rounded-full border border-ok/50 bg-surface px-4 py-1.5 text-[13px] font-medium text-ink shadow-lg"><CheckCircle2 size={15} aria-hidden className="text-ok" />{TEXT[said.what]}</span>}
      </div>
    </>
  );
  return slot ? createPortal(all, slot) : all;
}
