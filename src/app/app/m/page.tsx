import { tx } from '@/lib/tx';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { DOMS, flat, TOTAL } from '@/lib/modules';

export default async function Alanlar() {
  const { supabase } = await requireActive();
  const { data } = await supabase.from('module_records').select('domain');
  const cnt = (c: string) => (data ?? []).filter((r) => r.domain === c).length;
  return (
    <div>
      <PageHead title={tx('Modules')} kicker={tx('{a} areas · {m} modules · every module has a record screen', { a: DOMS.length, m: TOTAL })} />
      <div className="grid gap-3 p-4 sm:p-6 sm:grid-cols-2 lg:grid-cols-4">
        {DOMS.map((d, i) => (
          <Link key={i} href={`/app/m/${i}`} className="card p-4 hover:border-layer/60">
            <p className="font-mono text-[11px] text-gold">{d.code}</p>
            <p className="mt-1 font-medium">{d.name}</p>
            <p className="mt-1 line-clamp-2 text-[12px] text-muted">{d.desc}</p>
            <p className="mt-2 text-[11px] text-muted">{tx('{n} modules', { n: flat(d).length })} · {tx('{n} records', { n: cnt(`${i}`) })}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
