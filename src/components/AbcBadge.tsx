import { tx } from '@/lib/tx';

/** ABC class badge (annual consumption value 80/15/5). */
export function AbcBadge({ cls }: { cls?: string | null }) {
  if (!cls) return null;
  const tone = cls === 'A' ? 'border-danger text-danger' : cls === 'B' ? 'border-warn text-warn' : 'border-border text-muted';
  return <span className={`pill ${tone} !px-1.5 font-mono text-[10px]`} title={tx('ABC class by annual consumption value')}>{cls}</span>;
}
