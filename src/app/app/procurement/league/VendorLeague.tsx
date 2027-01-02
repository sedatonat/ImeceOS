'use client';
import Link from 'next/link';
import { Empty, Pill } from '@/components/ui';
import { answerTime, quoteRate, type InviteFact } from '@/lib/auction-links';
import { fmtNum } from '@/lib/format';
import { isWeak, median, toMeet, type Category, type VendorRow } from '@/lib/procurement';
import { percent, shortUsd } from '@/lib/supply-chain';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { useUrlState } from '../../supply-chain/parts';

const MAX = 3;

/** Every vendor is a dot: higher is more reliable, further right means more purchases. Up to three are compared side by side. */
export default function VendorLeague({ vendors, categories, asked }: { vendors: VendorRow[]; categories: Category[]; /** how the firms answer invitations */ asked: Record<string, InviteFact> }) {
  const [cat, setCat] = useUrlState('category');
  const [raw, setRaw] = useUrlState('compare');
  const rows = vendors.filter((v) => !cat || v.category === cat), priced = rows.filter((v) => (v.usd ?? 0) > 0);
  const used = categories.filter((c) => vendors.some((v) => v.category === c.code));
  const picked = raw.split(',').filter(Boolean).map((id) => vendors.find((v) => v.id === id)).filter((v): v is VendorRow => !!v).slice(0, MAX);
  const toggle = (id: string) => { const ids = picked.map((v) => v.id); setRaw((ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id].slice(-MAX)).join(',')); }; // a fourth choice replaces the oldest
  const top = Math.max(1, ...priced.map((v) => v.usd!)) * 1.05, x = (u: number) => Math.sqrt(u / top) * 100, mid = median(priced.map((v) => v.usd!));
  const meet = toMeet(priced);
  const days = (n: number | null) => (n === null ? '—' : tx('{n} days', { n: fmtNum(n, 0) }));
  const facts: { label: string; value: (v: VendorRow) => number | null; text: (n: number | null, v: VendorRow) => string; best: 'max' | 'min' | null }[] = [
    { label: tx('Delivered in full and on time'), value: (v) => v.otif, text: (n) => percent(n), best: 'max' },
    { label: tx('Average lead time'), value: (v) => v.lead, text: days, best: 'min' },
    { label: tx('Spread of the lead time'), value: (v) => v.spread, text: (n) => `± ${days(n)}`, best: 'min' },
    { label: tx('Rejected, per million'), value: (v) => v.ppm, text: (n) => (n === null ? '—' : fmtNum(n, 0)), best: 'min' },
    { label: tx('Purchases in 12 months'), value: (v) => v.usd, text: shortUsd, best: null },
    { label: tx('Open orders'), value: (v) => v.open, text: (n) => fmtNum(n ?? 0, 0), best: null },
    { label: tx('Invitations answered with a price'), value: (v) => quoteRate(asked[v.id]), text: (n, v) => (n === null ? '—' : tx('{p} of {n} invitations', { p: percent(n), n: asked[v.id].asked })), best: 'max' },
    { label: tx('Time to the first answer'), value: (v) => asked[v.id]?.hours ?? null, text: answerTime, best: 'min' },
    { label: tx('Auctions won'), value: (v) => asked[v.id]?.won ?? null, text: (n, v) => (asked[v.id]?.auctions ? `${n} / ${asked[v.id].auctions}` : '—'), best: null },
  ];
  return (
    <div>
      <PageTitle title={tx('Vendor league')} sub={tx('{n} active vendors, last 12 months', { n: rows.length })}>
        <select className="input w-auto min-w-[200px]" value={cat} onChange={(e) => setCat(e.target.value)} aria-label={tx('Category')}><option value="">{tx('All categories')}</option>{used.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select>
      </PageTitle>
      <div className="space-y-5 p-4 sm:p-6">
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.9fr)_minmax(320px,1fr)]">
          <section className="card p-4" aria-label={tx('Purchases against delivery record')}>
            {!priced.length ? <Empty compact title={tx('No purchase amounts to show')} text={tx('Amounts are visible only with the price permission.')} /> : (
              <>
                <div className="relative ms-11 h-[430px] text-[12px]">
                  <span aria-hidden className="absolute bottom-0 end-0 rounded-md bg-gold/10" style={{ insetInlineStart: `${x(mid)}%`, height: '50%' }} />
                  <span className="absolute end-2 top-[calc(50%+6px)] font-semibold">{tx('A lot of work, little trust')}</span>
                  <span className="absolute end-2 top-1 text-muted">{tx('Give more work')}</span>
                  {[0, 25, 50, 75, 100].map((v) => <span key={v} aria-hidden className="absolute inset-x-0 border-t border-border" style={{ bottom: `${v}%` }}><span className="absolute -top-2 w-10 text-end text-muted" style={{ insetInlineStart: -48 }}>{percent(v)}</span></span>)}
                  {priced.map((v) => {
                    const on = picked.includes(v), px = x(v.usd!);
                    return (
                      <button key={v.id} type="button" aria-pressed={on} onClick={() => toggle(v.id)} aria-label={`${v.name}, ${percent(v.otif)}, ${shortUsd(v.usd)}`} title={`${v.name}\n${tx('Delivered in full and on time')}: ${percent(v.otif)}\n${tx('Purchases in 12 months')}: ${shortUsd(v.usd)}`}
                        className={`absolute -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-surface shadow hover:scale-125 ${on ? 'z-10 h-[18px] w-[18px] bg-gold' : `h-3.5 w-3.5 ${isWeak(v) ? 'bg-danger/70' : 'bg-ink/70'}`}`} style={{ left: `${px}%`, bottom: `${v.otif}%` }}>
                        {on && <span className={`absolute top-1/2 hidden -translate-y-1/2 whitespace-nowrap rounded bg-surface/90 px-1 text-[12px] font-semibold text-ink sm:block ${px > 60 ? 'end-5' : 'start-5'}`}>{v.name}</span>}
                      </button>);
                  })}
                </div>
                <div className="relative ms-11 mt-2 h-5 text-[12px] text-muted"><span className="absolute start-0">{tx('Purchases in 12 months')} →</span>{[3e6, 6e6, 12e6, 25e6].filter((u) => u < top && x(u) > 30).map((u) => <span key={u} className="absolute hidden -translate-x-1/2 sm:block" style={{ left: `${x(u)}%` }}>{shortUsd(u)}</span>)}</div>
              </>)}
          </section>
          <section className="card flex flex-col">
            <div className="border-b border-border p-4"><h2 className="text-[16px] font-semibold">{tx('Vendors to meet')}</h2><p className="text-[12px] text-muted">{tx('Large vendors that deliver less than half on time')}</p></div>
            <ul className="max-h-[410px] divide-y divide-border overflow-y-auto">
              {meet.map((v) => <li key={v.id}><button type="button" aria-pressed={picked.includes(v)} onClick={() => toggle(v.id)} className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-start text-[13px] ${picked.includes(v) ? 'pressed' : 'hover:bg-surface-2/60'}`}><span><span className="block font-medium">{v.name}</span><span className="block text-[12px] text-muted">{shortUsd(v.usd)}, {tx('{n} open orders', { n: v.open })}</span></span><b className="font-semibold text-danger">{percent(v.otif)}</b></button></li>)}
              {!meet.length && <li className="px-4 py-8 text-center text-[13px] text-muted">{tx('None in this category')}</li>}
            </ul>
          </section>
        </div>
        <section className="card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-4"><h2 className="text-[16px] font-semibold">{tx('Side by side')}</h2>{picked.length > 0 && <button type="button" className="btn-ghost" onClick={() => setRaw('')}>{tx('Clear the choice')}</button>}</div>
          {picked.length ? (
            <div className="overflow-x-auto"><table className="tbl min-w-full">
              <thead><tr><th /> {picked.map((v) => <th key={v.id}><Link href={`/app/vendors/${v.id}`} className="text-[14px] font-semibold text-gold hover:underline">{v.name}</Link></th>)}</tr></thead>
              <tbody>{facts.map((f) => {
                const vals = picked.map(f.value).filter((n): n is number => n !== null), best = f.best && picked.length > 1 && vals.length ? Math[f.best](...vals) : null;
                return <tr key={f.label}><td className="text-muted">{f.label}</td>{picked.map((v) => { const win = best !== null && f.value(v) === best; return <td key={v.id}><span className={`me-2 text-[15px] tabular-nums ${win ? 'font-semibold' : ''}`}>{f.text(f.value(v), v)}</span>{win && <Pill tone="ok">{tx('best')}</Pill>}</td>; })}</tr>;
              })}</tbody>
            </table></div>
          ) : <p className="p-6 text-center text-[13px] text-muted">{tx('Choose up to three vendors from the chart or the list.')}</p>}
        </section>
        <p className="text-[12px] text-muted">{tx('Vendors with fewer than five delivered lines in the last 12 months are not shown.')}</p>
      </div>
    </div>
  );
}
