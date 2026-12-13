import Link from 'next/link';
import type { ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { Empty } from '@/components/ui';
import DateField from '@/components/DateField';

const L: [string, string][] = [
  ['/app/accounting', 'Özet'], ['/app/accounting/entries', 'Fişler'], ['/app/accounting/ledger', 'Büyük defter'], ['/app/accounting/trial-balance', 'Mizan'],
  ['/app/accounting/accounts', 'Cariler'], ['/app/accounting/sales', 'Satış faturaları'], ['/app/accounting/collections', 'Tahsilat'],
  ['/app/accounting/bank', 'Banka · kasa'], ['/app/accounting/reports', 'Bilanço · gelir tablosu'], ['/app/accounting/chart-of-accounts', 'Hesap planı'],
  ['/app/accounting/periods', 'Dönemler'],
];

/** Muhasebe alt gezinmesi: alt çizgili sekme, telefonda yatay kayar. */
export function AccNav({ at }: { at: string }) {
  return (
    <nav className="flex gap-1 overflow-x-auto border-b border-border px-4 sm:px-6">
      {L.map(([h, l]) => <Link key={h} href={h} className={`-mb-px shrink-0 border-b-2 px-3 py-2.5 text-[13px] transition ${at === h ? 'border-gold font-semibold text-ink' : 'border-transparent text-muted hover:text-ink'}`}>{l}</Link>)}
    </nav>
  );
}

/** Yetki yoksa ne olduğunu ve kimden isteneceğini söyler. */
export function NoAccess({ what = 'muhasebe kayıtlarını görme' }: { what?: string }) {
  return <div className="p-4 sm:p-6"><Empty icon={Lock} title="Bu ekran için yetkiniz yok" text={<>Gereken yetki: {what}. Kuruluş yöneticiniz size <b>Muhasebe</b> profilini verebilir.</>} /></div>;
}

/** Tarih aralığı süzgeci (GET formu). */
export function RangeBar({ from, to, children }: { from: string; to: string; children?: ReactNode }) {
  return (
    <form className="flex flex-wrap items-end gap-2">
      <label className="text-[11px] text-muted">Başlangıç<DateField name="bas" defaultValue={from} className="input !w-40" /></label>
      <label className="text-[11px] text-muted">Bitiş<DateField name="bit" defaultValue={to} className="input !w-40" /></label>
      {children}
      <button className="btn-ghost">Göster</button>
    </form>
  );
}
