import { tx, L as labels, uiLocale } from '@/lib/tx';


export const RUN_ST: Record<string, string> = labels({ draft: 'Draft', calculated: 'Calculated', approved: 'Approved' });
export const tl = (v: unknown) => (v == null ? '—' : Number(v).toLocaleString(uiLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
