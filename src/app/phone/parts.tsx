'use client';
import { amountInput, decimalInput } from '@/lib/format';
import type { PhoneItem, PhonePlace } from '@/lib/phone-codes';
import type { Kind } from '@/lib/phone-store';
import { amountOf as num } from '@/lib/number';
import { tx } from '@/lib/tx';

/** What the phone keeps for work without a connection. */
export type Start = {
  me: string; can: Partial<Record<Kind | 'crews', boolean>>; projects: { id: string; code: string; name: string }[];
  crews: { p: string; crew: string; trade: string | null; n: number }[]; places: PhonePlace[]; warehouses: { id: string; name: string }[]; items: PhoneItem[];
  /** The last report of each site, at most a week old (0172). */
  last?: { p: string; d: string; work: string | null; plan: string | null }[];
  /** Lists of 0147; a phone that kept its lists before that has none of them yet. */
  more?: {
    jobs: { id: string; p: string; crew: string; name: string; unit: string }[]; crews: { p: string; crew: string; n: number }[]; firms: { p: string; id: string; name: string }[]; signers: { p: string; name: string; role: string | null }[];
    topics: { id: string; tr: string; en: string; ptr: string; pen: string }[]; advice: { p: string; t: string }[];
  };
};
export const dayIst = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });

export type Part = { d: Record<string, any>; set: (x: Record<string, any>) => void; start: Start };
export const F = ({ label, children }: { label: string; children: React.ReactNode }) => <label className="block text-[13px] font-medium">{label}<span className="mt-1.5 block">{children}</span></label>;
export const INPUT = 'input w-full !min-h-[48px] !text-[16px]';
export function Choose({ label, value, rows, onChange }: { label: string; value?: string; rows: { id: string; name: string }[]; onChange: (v: string) => void }) {
  return <F label={label}><select value={value ?? ''} onChange={(e) => onChange(e.target.value)} className={INPUT}><option value="" disabled>{tx('Choose')}</option>{rows.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></F>;
}
export function Chips({ label, value, rows, onChange }: { label: string; value?: string; rows: [string, string][]; onChange: (v: string) => void }) {
  return <fieldset><legend className="mb-1.5 text-[13px] font-medium">{label}</legend><div className="flex flex-wrap gap-2">{rows.map(([k, l]) => <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)} className={value === k ? 'btn-gold min-h-[44px]' : 'btn-ghost relief-sm min-h-[44px]'}>{l}</button>)}</div></fieldset>;
}
export function Step({ name, value, onChange, big }: { name: string; value: unknown; onChange: (v: string) => void; big?: boolean }) {
  const b = 'btn-ghost relief-sm !h-12 !w-12 !px-0 text-[22px]', by = (n: number) => onChange(decimalInput(Math.max(0, Math.round((num(value) + n) * 1e6) / 1e6)));
  return (
    <span className="flex items-center gap-2">
      <button type="button" className={b} onClick={() => by(-1)} aria-label={tx('{v0}: one less', { v0: name })}>−</button>
      <input inputMode="decimal" value={typeof value === 'number' ? amountInput(value, 6) : String(value ?? '')} onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ''))} onFocus={(e) => e.target.select()} aria-label={name} placeholder="0" className={`input !min-h-[48px] text-center font-semibold tabular-nums ${big ? '!w-32 !text-[26px]' : '!w-20 !text-[18px]'}`} />
      <button type="button" className={b} onClick={() => by(1)} aria-label={tx('{v0}: one more', { v0: name })}>+</button>
    </span>
  );
}
