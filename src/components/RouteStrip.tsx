import Link from 'next/link';
import { fmtDate } from '@/lib/format';
import { tx } from '@/lib/tx';
import { todayIst } from '@/lib/day';

/**
 * Mini route (Board 44 leftover): voyages have no coordinates, so a schematic line — origin → ports → site.
 * Travelled part is solid layer colour, the rest dashed; the stage comes from the actual dates of the consignments (the one furthest behind counts).
 */
export default function RouteStrip({ v, cons }: { v: any; cons: any[] }) {
  const place = (a?: string | null, b?: string | null) => [a, b].filter(Boolean).join(', ') || '?';
  const mid = Array.from(new Set(cons.flatMap((c) => [c.from_place, c.to_place]).filter(Boolean))) as string[];
  const stops = [{ n: place(v.origin_city, v.origin_country), k: 'o' }, ...mid.slice(0, 3).map((n) => ({ n, k: 'p' })), { n: place(v.dest_city, v.dest_country), k: 'd' }];
  const first = (k: string) => cons.map((c) => c[k]).filter(Boolean).sort()[0];
  const all = (k: string) => cons.length > 0 && cons.every((c) => c[k]);
  // 0 preparing · 1 in transit (all ATD) · 2 at port (all port ATA) · 3 on site (all site ATA)
  const phase = all('ata') ? 3 : all('ata_port') ? 2 : all('atd') ? 1 : 0;
  const n = stops.length, pct = (i: number) => (i * 100) / (n - 1);
  const at = phase === 0 ? 0 : phase === 3 ? n - 1 : phase === 2 ? Math.max(1, n - 2) : 0.5;
  const mode = cons[0]?.transport_mode ?? '';
  const dates: [string, string | undefined][] = [['ETD', first('etd')], ['ATD', first('atd')], [tx('Port ETA'), first('eta_port')], [tx('Port ATA'), first('ata_port')], [tx('Site ETA'), first('eta')], [tx('Site ATA'), first('ata')]];
  const late = !all('ata') && first('eta') && first('eta') < todayIst();
  return (
    <section className="card overflow-hidden">
      <div className="flex items-center gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0 flex-1"><h2 className="text-[14px] font-semibold">{tx('Route')}</h2><p className="text-[12px] text-muted">{mode || tx('No transport mode entered')} · {[tx('Preparing'), tx('In transit'), tx('At port'), tx('On site')][phase]}{late ? ` · ${tx('site ETA passed')}` : ''}</p></div>
        <Link href="/app/tracking" className="text-[12px] text-gold hover:underline">{tx('Follow on the live map')} <span className="flip-rtl inline-block">→</span></Link>
      </div>
      <div className="overflow-x-auto">
        <div className="relative mx-14 h-[72px] min-w-[420px]" role="img" aria-label={tx('Route: {stops}', { stops: stops.map((st) => st.n).join(' → ') })}>
          <span aria-hidden className="absolute inset-x-0 top-[26px] border-t-[3px] border-dashed border-border" />
          <span aria-hidden className="absolute start-0 top-[26px] h-[3px] rounded-full bg-layer" style={{ width: `${pct(at)}%` }} />
          {stops.map((st, i) => {
            const done = i <= at;
            return (
              <div key={i} className="absolute top-[18px] flex w-28 -translate-x-1/2 flex-col items-center gap-1.5 rtl:translate-x-1/2" style={{ insetInlineStart: `${pct(i)}%` }}>
                <span className="flex h-[19px] items-center"><span className={`flex items-center justify-center rounded-full border-[2.5px] bg-surface ${st.k === 'p' ? 'h-3 w-3' : 'h-[19px] w-[19px]'} ${done ? 'border-layer' : 'border-muted'}`}>
                  {st.k === 'd' && <span className={`h-1.5 w-1.5 ${phase === 3 ? 'bg-ok' : 'bg-muted'}`} />}
                </span></span>
                <span className="w-full truncate text-center text-[11px] text-muted" title={st.n}>{st.n}</span>
              </div>);
          })}
          {phase > 0 && phase < 3 && <span aria-hidden className="absolute top-[17px] flex h-[22px] w-[22px] -translate-x-1/2 items-center justify-center rounded-full bg-layer/20 rtl:translate-x-1/2" style={{ insetInlineStart: `${pct(at)}%` }}><span className="h-2.5 w-2.5 rounded-full bg-layer" /></span>}
        </div>
      </div>
      <dl className="grid grid-cols-3 border-t border-border sm:grid-cols-6">
        {dates.map(([k, d]) => <div key={k} className="border-e border-border px-3 py-2 last:border-e-0"><dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted">{k}</dt><dd className={`num text-[13px] ${!d ? 'text-muted' : k.endsWith('ATA') || k === 'ATD' ? 'text-ok' : ''}`}>{d ? fmtDate(d) : '—'}</dd></div>)}
      </dl>
    </section>
  );
}

