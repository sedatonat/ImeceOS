import { csvResponse, LINE_HEAD } from '@/lib/csv';
import { tx } from '@/lib/tx';
export function GET(_: Request, { params }: { params: { type: string } }) {
  const t = params.type === 'po' ? 'po' : 'mr';
  return csvResponse([LINE_HEAD(t), [1, tx('Example: Cement CEM I 42.5 R'), 120, 'TON', 'permanent', 'CEM.CEM1-425', '03-100', '03', 3200, 'TRY', '2026-12-15', '', '', '', '']], tx('ImeceOS-{t}-template', { t }));
}
