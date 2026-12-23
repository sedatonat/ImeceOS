import Link from 'next/link';
import { fmtNum } from '@/lib/format';
import type { Money } from '@/lib/project-360';
import { tx } from '@/lib/tx';

/** 2,300,000,000 → "2.3 billion"; below a million the full figure. */
const short = (n: number) => (n >= 1e9 ? tx('{n} billion', { n: fmtNum(n / 1e9, 2) }) : n >= 1e6 ? tx('{n} million', { n: fmtNum(n / 1e6, 1) }) : fmtNum(n, 0));
export const money = (m: Money[]) => m.map((x) => `${short(x.total)} ${x.currency}`);
export const points = (d: number) => `${d > 0 ? '+' : d < 0 ? '−' : ''}${fmtNum(Math.abs(d), 1)}`;
export const pct = (n: number) => tx('{n}%', { n: fmtNum(n, 1) });

/** One project / all projects: the same switch on both pages. `one` = the project the first tab opens. */
export const ViewTabs = ({ one, all }: { one: string; all: boolean }) => (
  <>
    <Link href={`/app/projects/${one}`} aria-current={!all ? 'page' : undefined} className={!all ? 'btn-gold' : 'btn-ghost'}>{tx('One project')}</Link>
    <Link href="/app/projects/compare" aria-current={all ? 'page' : undefined} className={all ? 'btn-gold' : 'btn-ghost'}>{tx('All projects')}</Link>
  </>
);
