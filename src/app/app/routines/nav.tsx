import Link from 'next/link';
import { tx } from '@/lib/tx';

export default function RutinNav({ at }: { at: string }) {
  const T: [string, string][] = [['/app/routines', tx('Today')], ['/app/routines/compliance', tx('Compliance rate')], ['/app/routines/templates', tx('Templates')], ['/app/routines/handover', tx('Handover (leave)')]];
  return (
    <nav className="flex gap-1 border-b border-border px-6 pt-2 text-[13px]">
      {T.map(([h, l]) => <Link key={h} href={h} className={`-mb-px border-b-2 px-3 py-2 ${at === h ? 'border-gold text-gold' : 'border-transparent text-muted hover:text-ink'}`}>{l}</Link>)}
    </nav>
  );
}
