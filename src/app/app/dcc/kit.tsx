import { tx } from '@/lib/tx';
import Link from 'next/link';
import { ChevronDown } from 'lucide-react';
import { toneCls } from '@/lib/dcc';
import ActionButton from '@/components/ActionButton';

// DCC screen parts (Aconex layout): title strip, drop-down tool menus, status tag.

export const Tag = ({ tone, children, title }: { tone?: string | null; children: React.ReactNode; title?: string }) => (
  <span title={title} className={`pill whitespace-nowrap ${toneCls(tone)}`}>{children}</span>
);

/** Aconex title strip: "Search - Register" + secondary buttons next to it, main action on the right. */
export function DHead({ title, sub, left, right }: { title: React.ReactNode; sub?: React.ReactNode; left?: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="antet flex flex-wrap items-center gap-3 border-b border-border bg-canvas px-4 py-3 sm:px-6">
      <div className="min-w-0 ps-1">
        <p className="kicker">{tx('Documents · DCC')}</p>
        <h1 className="text-[18px] font-semibold leading-tight tracking-[-0.01em]">{title}</h1>
        {sub && <p className="text-[12px] text-muted">{sub}</p>}
      </div>
      {left && <div className="flex flex-wrap items-center gap-2">{left}</div>}
      {right && <div className="ms-auto flex flex-wrap items-center gap-2">{right}</div>}
    </div>
  );
}

/** Drop-down menu (no JS needed): may contain links or buttons that submit the same form. */
export function Menu({ label, children, align = 'left', primary }: { label: React.ReactNode; children: React.ReactNode; align?: 'left' | 'right'; primary?: boolean }) {
  return (
    <details className="group relative">
      <summary className={`flex h-8 cursor-pointer list-none items-center gap-1 rounded-md border px-3 text-[13px] ${primary ? 'border-gold bg-gold text-on-gold' : 'border-border bg-surface hover:bg-surface-2'}`}>
        {label}<ChevronDown size={13} className="transition group-open:rotate-180" />
      </summary>
      <div className={`absolute z-30 mt-1 min-w-[230px] rounded-xl border border-border bg-surface p-1 shadow-xl ${align === 'right' ? 'end-0' : 'start-0'}`}>{children}</div>
    </details>
  );
}
export const MItem = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <Link href={href} className="block rounded-lg px-3 py-1.5 text-[13px] hover:bg-surface-2">{children}</Link>
);
/** Submits the form with the selected rows from the menu (formAction: target page or server action). */
export const MSubmit = ({ formAction, name, value, children, danger }: { formAction?: any; name?: string; value?: string; children: React.ReactNode; danger?: boolean }) => {
  const cls = `block w-full rounded-lg px-3 py-1.5 text-start text-[13px] hover:bg-surface-2 ${danger ? 'text-danger' : ''}`;
  return name ? <ActionButton formAction={formAction} name={name} value={value ?? ''} className={cls}>{children}</ActionButton> : <button formAction={formAction} className={cls}>{children}</button>;
};
export const MSep = () => <div className="my-1 border-t border-border" />;

export const Btn = ({ href, children, gold }: { href: string; children: React.ReactNode; gold?: boolean }) => (
  <Link href={href} className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-[13px] ${gold ? 'border-gold bg-gold font-medium text-on-gold hover:bg-gold-soft' : 'border-border bg-surface hover:bg-surface-2'}`}>{children}</Link>
);

/** Search result count + selection (Aconex: "8 results (0 selected)"). */
export const Count = ({ n, total, shown }: { n: number; total?: number; shown?: number }) => (
  <span className="text-[12px] text-muted">{shown && total && total > shown ? tx('{n} results', { n: `${shown} / ${total}` }) : tx('{n} results', { n })}</span>
);

export const Ok = ({ children }: { children: React.ReactNode }) => (
  <p role="status" className="mx-4 mt-3 rounded-lg border border-ok/40 bg-ok/10 px-3 py-2 text-[13px] text-ok sm:mx-6">{children}</p>
);

/** Changes URL parameters while keeping the others. */
export function qs(base: Record<string, string | string[] | undefined>, patch: Record<string, string | undefined>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...base, ...patch })) {
    if (Array.isArray(v)) v.forEach((x) => x && p.append(k, x));
    else if (v) p.set(k, v);
  }
  const s = p.toString();
  return s ? `?${s}` : '?';
}
export const arr = (v?: string | string[]) => (Array.isArray(v) ? v : v ? [v] : []);
