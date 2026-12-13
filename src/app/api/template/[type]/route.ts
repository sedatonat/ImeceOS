import { csvResponse, LINE_HEAD } from '@/lib/csv';
export function GET(_: Request, { params }: { params: { type: string } }) {
  const t = params.type === 'po' ? 'po' : 'mr';
  return csvResponse([LINE_HEAD(t), [1, 'Örnek: Çimento CEM I 42.5 R', 120, 'TON', 'permanent', 'CEM.CEM1-425', '03-100', '03', 3200, 'TRY', '2026-12-15', '', '', '', '']], `ImeceOS-${t}-sablon`);
}
