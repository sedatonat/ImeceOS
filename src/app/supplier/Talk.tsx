import RfqTalk from '@/components/RfqTalk';
import type { OneRfq } from '@/lib/supplier';
import { tx } from '@/lib/tx';

/** The talk of the firm with its buyer. */
export default function Talk({ rfq: r, tall }: { rfq: OneRfq; tall?: boolean }) {
  return r.talk ? <RfqTalk key={r.id} rfq={r.id} vendor={r.firm.id} start={r.talk} readAt={r.read_at} may={!r.looking} to={r.buyer || tx('the buyer')} tall={tall} /> : null;
}
