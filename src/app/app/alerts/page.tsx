import Link from 'next/link';
import { AlertOctagon, AlertTriangle, BellRing, CheckCircle2, ChevronRight, Info } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Empty, Pill, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { alertCenter } from '@/lib/alerts';
import { fmtDay } from '@/lib/format';
import { tx } from '@/lib/tx';

/** Alert center: for the "people forget" problem, one number per process; click for the list. */
export default async function Uyarilar({ searchParams }: { searchParams: { u?: string } }) {
  const { supabase } = await requireActive();
  const A = await alertCenter(supabase);
  const sel = A.find((a) => a.key === searchParams.u) ?? A.find((a) => a.rows.length) ?? A[0];
  const groups = Array.from(new Set(A.map((a) => a.group)));
  const total = A.reduce((s, a) => s + a.rows.length, 0);
  const C = { r: 'bg-danger', a: 'bg-warn', b: 'bg-gold' } as const;
  const tone = { r: 'danger', a: 'warn', b: 'gold' } as const;
  const nBy = (l: 'r' | 'a' | 'b') => A.filter((a) => a.level === l).reduce((x, a) => x + a.rows.length, 0);
  return (
    <div>
      <PageHead title={tx('Alert center')} kicker={tx('One number per process · click for the list · owner shown')} />
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid cols={4}>
          <Stat label={tx('Total pending')} value={total} icon={BellRing} tone={total ? 'warn' : 'ok'} />
          <Stat label={tx('Red · overdue')} value={nBy('r')} icon={AlertOctagon} tone={nBy('r') ? 'danger' : 'ok'} />
          <Stat label={tx('Amber · due soon')} value={nBy('a')} icon={AlertTriangle} tone={nBy('a') ? 'warn' : 'ok'} />
          <Stat label={tx('Info')} value={nBy('b')} icon={Info} />
        </StatGrid>
        <div className="grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
          <div className="space-y-3">{groups.map((g) => (
            <div key={g} className="card p-1.5"><p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{g}</p>
              {A.filter((a) => a.group === g).map((a) => (
                <Link key={a.key} href={`?u=${a.key}`} scroll={false} className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] transition ${sel.key === a.key ? 'bg-gold/10 font-medium' : 'hover:bg-surface-2'}`}>
                  <span className={`h-2 w-2 shrink-0 rounded-full ${a.rows.length ? C[a.level] : 'bg-border'}`} /><span className="min-w-0 flex-1 truncate">{a.title}</span>
                  {a.rows.length ? <Pill tone={tone[a.level]} dot={false}>{a.rows.length}</Pill> : <span className="text-[12px] text-muted/60">0</span>}</Link>))}
            </div>))}</div>
          <section className="card h-fit overflow-hidden lg:sticky lg:top-4">
            <header className="border-b border-border px-4 py-3">
              <div className="flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-full ${sel.rows.length ? C[sel.level] : 'bg-ok'}`} /><p className="text-[16px] font-semibold">{sel.title}</p><span className="flex-1" /><span className="text-[12px] text-muted">{tx('{n} records', { n: sel.rows.length })}</span></div>
              <p className="mt-1 text-[12px] text-muted">{sel.why} · <span className="text-ink">{tx('Owner: {name}', { name: sel.owner })}</span></p>
            </header>
            {sel.rows.length ? (
              <ul className="max-h-[calc(100vh-320px)] divide-y divide-border/70 overflow-y-auto">{sel.rows.map((r, i) => (
                <li key={i}><Link href={r.href} className="flex items-center gap-3 px-4 py-2.5 transition hover:bg-surface-2/50">
                  <span className="min-w-0 flex-1"><span className="code block truncate text-gold">{r.label}</span><span className="block truncate text-[12px] text-muted">{r.sub}</span></span>
                  {r.when && <span className="shrink-0 text-[11px] text-muted">{/^\d{4}-\d{2}-\d{2}/.test(r.when) ? fmtDay(r.when) : r.when}</span>}<ChevronRight size={15} className="text-muted" />
                </Link></li>))}</ul>
            ) : <Empty compact icon={CheckCircle2} title={tx('No pending records')} text={tx('Nothing forgotten in this process.')} />}
          </section>
        </div>
      </div>
    </div>
  );
}
