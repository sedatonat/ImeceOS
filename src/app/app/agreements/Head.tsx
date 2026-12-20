import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { tx } from '@/lib/tx';

export default function AgreementsHead({ cur, title, kicker }: { cur: 'ba' | 'items' | 'req'; title: string; kicker?: string }) {
  const tabs = [['ba', '/app/agreements', tx('Agreements')], ['items', '/app/agreements/items', tx('Items')], ['req', '/app/agreements/requests', tx('Registration requests')]];
  return (
    <PageHead title={title} kicker={kicker}>
      <span className="seg">{tabs.map(([k, h, l]) => <Link key={k} href={h} className={cur === k ? 'on' : ''}>{l}</Link>)}</span>
      <Link href="/app/agreements/new" className="btn-gold">{tx('+ New agreement')}</Link>
    </PageHead>
  );
}
