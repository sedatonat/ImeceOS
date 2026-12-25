import Link from 'next/link';
import { tx, L as labels, uiLocale } from '@/lib/tx';

const L: [string, string][] = labels([['/app/payroll', 'Periods'], ['/app/payroll/employees', 'Employee salary card'], ['/app/payroll/parameters', 'Parameters and calculator'], ['/app/payroll/min-labour', 'Minimum labour'], ['/app/payroll/firms', 'Subcontractor social security'], ['/app/payroll/severance', 'What we owe our people']]);

/** Payroll sub-navigation. */
export function PayNav({ at }: { at: string }) {
  return (
    <nav className="tabrow gap-1 border-b border-border px-4 sm:px-6" aria-label={tx('Payroll')}>
      {L.map(([h, l]) => <Link key={h} href={h} className={`-mb-px shrink-0 border-b-2 px-3 py-2.5 text-[13px] ${at === h ? 'border-gold font-semibold text-ink' : 'border-transparent text-muted hover:text-ink'}`}>{l}</Link>)}
    </nav>
  );
}

export const RUN_ST: Record<string, string> = labels({ draft: 'Draft', calculated: 'Calculated', approved: 'Approved' });
export const tl = (v: unknown) => (v == null ? '—' : Number(v).toLocaleString(uiLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
