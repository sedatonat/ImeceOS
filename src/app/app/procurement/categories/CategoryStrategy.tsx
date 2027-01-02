'use client';
import Link from 'next/link';
import { useMemo } from 'react';
import { Empty, Pill } from '@/components/ui';
import { kindOf } from '@/lib/auction';
import { FITS, gainByKind, type AuctionFact } from '@/lib/auction-links';
import { fmtNum } from '@/lib/format';
import { isWeak, kraljic, type Category, type VendorRow, type Zone } from '@/lib/procurement';
import { percent, shortUsd } from '@/lib/supply-chain';
import { L, tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { Facts, useUrlState } from '../../supply-chain/parts';

const ZONE: Record<Zone, string> = L({ strategic: 'Strategic', bottleneck: 'Bottleneck', leverage: 'Leverage', routine: 'Routine' });
const ADVICE: Record<Zone, string> = L({
  strategic: 'Long-term partnership, joint planning, a second source.', bottleneck: 'Hold safety stock and look for alternatives.',
  leverage: 'Create competition and sign a framework agreement.', routine: 'Keep it simple: buy automatically from a catalogue.',
});
const BOX: [Zone, string][] = [['bottleneck', 'bg-warn/10'], ['strategic', 'bg-gold/15'], ['routine', 'bg-surface-2'], ['leverage', 'bg-ok/10']];

/** Kraljic matrix: purchase amount to the right, supply difficulty upwards; each quarter has its own advice. */
export default function CategoryStrategy({ vendors, categories, open, auctions }: { vendors: VendorRow[]; categories: Category[]; open: Record<string, { n: number; late: number }>; /** of the last two years */ auctions: AuctionFact[] }) {
  const [code, setCode] = useUrlState('category');
  const rows = useMemo(() => kraljic(vendors, categories), [vendors, categories]);
  const sel = rows.find((r) => r.code === code) ?? [...rows].sort((a, b) => b.x + b.y - a.x - a.y)[0];
  if (!sel) return <div><PageTitle title={tx('Category strategy')} /><Empty title={tx('No category has enough deliveries yet')} text={tx('A category appears once its vendors have delivered at least five lines.')} /></div>;
  const max = Math.max(1, ...rows.map((r) => r.usd)), waiting = sel.vendors.map((v) => open[v.id]).filter(Boolean);
  const fit = FITS[sel.zone], did = gainByKind(auctions.filter((a) => a.category === sel.code));
  const n = waiting.reduce((a, o) => a + o.n, 0), late = waiting.reduce((a, o) => a + o.late, 0);
  return (
    <div>
      <PageTitle title={tx('Category strategy')} sub={tx('How should we act in each category?')} />
      <div className="grid items-start gap-5 p-4 sm:p-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(340px,1fr)]">
        <section className="card p-4" aria-label={tx('Category matrix')}>
          <p className="pb-2 text-[12px] text-muted">↑ {tx('Harder to supply')}</p>
          <div className="relative h-[480px]">
            <div aria-hidden className="grid h-full grid-cols-2 grid-rows-2 gap-1.5">{BOX.map(([z, bg]) => <div key={z} className={`flex rounded-lg p-3 text-[15px] font-semibold ${bg} ${z === 'strategic' || z === 'leverage' ? 'justify-end' : ''} ${z === 'routine' || z === 'leverage' ? 'items-end' : ''}`}>{ZONE[z]}</div>)}</div>
            {rows.map((r) => {
              const on = r === sel, left = r.x > 0.65 || (r.x > 0.15 && rows.some((o) => o !== r && o.x > r.x && o.x - r.x < 0.25 && Math.abs(o.y - r.y) < 0.075)), d = 18 + Math.sqrt(r.usd / max) * 26;
              return (
                <button key={r.code} type="button" aria-pressed={on} onClick={() => setCode(r.code)} title={`${shortUsd(r.usd)} · ${percent(r.otif)}`} className={`absolute flex translate-y-1/2 items-center gap-1.5 ${left ? 'flex-row-reverse' : ''}`} style={{ [left ? 'right' : 'left']: `calc(${left ? 94 - r.x * 88 : 6 + r.x * 88}% - ${d / 2}px)`, bottom: `${9 + r.y * 80}%` }}>
                  <span aria-hidden className={`shrink-0 rounded-full border-2 border-surface shadow ${on ? 'bg-gold' : 'bg-ink'}`} style={{ width: d, height: d }} />
                  <span className={`max-w-[110px] text-[12px] leading-tight sm:max-w-[170px] ${left ? 'text-end' : 'text-start'} ${on ? 'font-semibold' : ''}`}>{r.name}</span>
                </button>);
            })}
          </div>
          <p className="pt-2 text-end text-[12px] text-muted">{tx('Larger amount')} →</p>
          <p className="mt-2 text-[12px] text-muted">{tx('Categories are placed by rank, so neighbours are not equally far apart. Difficulty: delivery record 55%, lead time 30%, spread of the lead time 15%.')}</p>
        </section>
        <section className="card">
          <div className="p-5">
            <Pill tone={sel.zone === 'strategic' ? 'gold' : sel.zone === 'bottleneck' ? 'warn' : sel.zone === 'leverage' ? 'ok' : 'muted'}>{ZONE[sel.zone]}</Pill>
            <h2 className="mt-2 text-[20px] font-semibold tracking-[-0.01em]">{sel.name}</h2>
            <p className="mb-4 mt-1 text-[14px]">{ADVICE[sel.zone]}</p>
            <Facts rows={[
              [tx('Purchases in 12 months'), sel.usd ? shortUsd(sel.usd) : '—'],
              [tx('Share of the largest vendor'), sel.usd ? percent(((sel.vendors[0].usd ?? 0) / sel.usd) * 100) : '—'],
              [tx('On time and in full'), percent(sel.otif)],
              [tx('Average lead time'), `${tx('{n} days', { n: fmtNum(sel.lead, 0) })} (± ${fmtNum(sel.spread, 0)})`],
              [tx('Open lines'), tx('{n}, of which {m} overdue', { n, m: late })],
            ]} />
          </div>
          <div className="border-t border-border px-5 py-4 text-[13px]">
            <h3 className="text-[15px] font-semibold">{tx('Which auction fits?')}</h3>
            <p className="mt-1">{fit.kind && <b className="font-semibold">{kindOf(fit.kind).name}. </b>}{fit.why}</p>
            {did.length > 0 ? <div className="mt-3 overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Held so far')}</th><th className="text-end">{tx('Auctions')}</th><th className="text-end">{tx('Firms')}</th><th className="text-end">{tx('Gain')}</th></tr></thead><tbody>{did.map((g) => <tr key={g.kind}><td>{g.name}</td><td className="text-end tabular-nums">{g.n}</td><td className="text-end tabular-nums">{fmtNum(g.firms, 1)}</td><td className="text-end tabular-nums">{percent(g.pct, 1)}</td></tr>)}</tbody></table></div>
              : <p className="mt-2 text-muted">{tx('No auction was held in this category yet.')}</p>}
          </div>
          <h3 className="border-t border-border px-5 pb-2 pt-4 text-[15px] font-semibold">{tx('Vendors')} <span className="font-normal text-muted">{sel.vendors.length}</span></h3>
          <ul className="max-h-[360px] divide-y divide-border overflow-y-auto">
            {sel.vendors.map((v) => <li key={v.id}><Link href={`/app/vendors/${v.id}`} className="flex items-center justify-between gap-3 px-5 py-2.5 text-[13px] hover:bg-surface-2/60"><span><span className="block font-medium">{v.name}</span><span className="block text-[12px] text-muted">{shortUsd(v.usd)}</span></span><Pill tone={v.scored === false ? 'muted' : isWeak(v) ? 'danger' : v.otif < 90 ? 'warn' : 'ok'}>{percent(v.otif)}</Pill></Link></li>)}
          </ul>
        </section>
      </div>
    </div>
  );
}
