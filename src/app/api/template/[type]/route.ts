import { csvResponse, LINE_HEAD } from '@/lib/csv';
import { SHEETS } from '@/lib/sheet';
import { tx } from '@/lib/tx';
export async function GET(_: Request, props: { params: Promise<{ type: string }> }) {
  const params = await props.params;
  if (Object.prototype.hasOwnProperty.call(SHEETS, params.type)) {
    const sheet = SHEETS[params.type];
    return csvResponse([sheet.cols.map((c) => c.label)], tx('ImeceOS-{t}-template', { t: sheet.table }));
  }
  const t = params.type === 'po' ? 'po' : 'mr';
  return csvResponse([LINE_HEAD(t), [1, tx('Example: Cement CEM I 42.5 R'), 120, 'TON', 'permanent', 'CEM.CEM1-425', '03-100', '03', 3200, 'TRY', '2026-12-15', '', '', '', '']], tx('ImeceOS-{t}-template', { t }));
}
