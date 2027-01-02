import { Pill } from '@/components/ui';
import { tx } from '@/lib/tx';

/** Says that firms of this request are sample records (vendors.sample): their prices are made up and nothing is sent to them. */
export default function SampleMark() {
  return <Pill tone="info" title={tx('Firms of this request are sample records: their prices are made up and nothing is ever sent to them.')}>{tx('Sample data')}</Pill>;
}
