import { fmtMoney } from '@/lib/format';
import { tx, L as labels } from '@/lib/tx';


export const RUN_ST: Record<string, string> = labels({ draft: 'Draft', calculated: 'Calculated', approved: 'Approved' });
export const tl = (v: unknown) => (v == null ? '—' : fmtMoney(v as number | string));
