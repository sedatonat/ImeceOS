import Link from 'next/link';

const L: [string, string][] = [['/app/payroll', 'Dönemler'], ['/app/payroll/employees', 'Personel ücret kartı'], ['/app/payroll/parameters', 'Parametreler ve hesap']];

/** Bordro alt gezinmesi. */
export function PayNav({ at }: { at: string }) {
  return (
    <nav className="flex gap-1 overflow-x-auto border-b border-border px-4 sm:px-6" aria-label="Bordro">
      {L.map(([h, l]) => <Link key={h} href={h} className={`-mb-px shrink-0 border-b-2 px-3 py-2.5 text-[13px] ${at === h ? 'border-gold font-semibold text-ink' : 'border-transparent text-muted hover:text-ink'}`}>{l}</Link>)}
    </nav>
  );
}

export const RUN_ST: Record<string, string> = { draft: 'Taslak', calculated: 'Hesaplandı', approved: 'Onaylı' };
export const tl = (v: unknown) => (v == null ? '—' : Number(v).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
