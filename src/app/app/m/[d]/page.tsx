import { tx } from '@/lib/tx';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { DOMS, moduleKey, liveFor } from '@/lib/modules';

export default async function Alan(props: { params: Promise<{ d: string }> }) {
  const params = await props.params;
  const dom = DOMS[Number(params.d)];
  if (!dom) notFound();
  const { supabase } = await requireActive();
  const { data } = await supabase.from('module_records').select('module_key, status').eq('domain', params.d);
  let idx = -1;
  return (
    <div>
      <PageHead title={dom.name} kicker={`${dom.code} · ${dom.desc}`}><Link href="/app/m" className="btn-ghost">{tx('All areas')}</Link></PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        {dom.groups.map((g) => (
          <section key={g.g} className="card p-4">
            <p className="kicker">{g.g}</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {g.items.map((it) => {
                idx++;
                const k = moduleKey(dom, it);
                const rs = (data ?? []).filter((r) => r.module_key === k);
                const open = rs.filter((r) => !['done', 'cancelled'].includes(r.status)).length;
                const live = liveFor(it.n);
                return (
                  <div key={it.n} className="rounded-xl border border-border/70 p-3 hover:border-gold/50">
                    <Link href={`/app/m/${params.d}/${idx}`} className="block">
                      <p className="text-[14px] font-medium">{it.n}</p>
                      <p className="mt-1 line-clamp-2 text-[12px] text-muted">{it.d}</p>
                    </Link>
                    <p className="mt-2 flex items-center gap-2 text-[11px] text-muted">{tx('{n} records', { n: rs.length })}{open ? ` · ${tx('{n} open', { n: open })}` : ''}{live && <Link href={live} className="ms-auto pill border-ok/50 text-ok">{tx('Full screen view →')}</Link>}</p>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
