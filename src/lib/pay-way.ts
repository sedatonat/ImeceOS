import { tx } from './tx';

/** How a line of an order's payment plan is paid: imported plans carry a code, the form stores the words that were chosen. */
export function payWay(v: string | null | undefined): string {
  switch (v) {
    case 'advance': return tx('Advance');
    case 'delivery': return tx('On delivery');
    case 'retention': return tx('Retention');
    default: return v || '—';
  }
}
