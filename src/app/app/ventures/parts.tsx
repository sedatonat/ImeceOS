import Link from 'next/link';
import { Empty, Pill, type Tone } from '@/components/ui';
import { fmtMoney, fmtNum, pctText } from '@/lib/format';
import { tx } from '@/lib/tx';
import type { Account, Partner, Venture } from '@/lib/ventures';

export { short, sums } from '../property/parts';
export { money, Until } from '../financing/parts';
export const NoSight = () => <div className="card"><Empty title={tx('Partners and their accounts are not shown to you')} text={tx('That needs the permission “Joint ventures: see partners, accounts and decisions”.')} action={<Link href="/app" className="btn-ghost">{tx('Home')}</Link>} /></div>;
export const share = (n: number) => pctText(fmtNum(n, Number.isInteger(n) ? 0 : Number.isInteger(n * 10) ? 1 : 2));
/** What sort of partner it is, in two short words. */
export const role = (p: Partner) => [p.ours ? tx('that is us') : null, p.lead ? tx('leads, keeps the account') : null, p.does].filter(Boolean).join(' · ');

/** One venture out of several. */
export function VenturePick({ list, cur, keep = {} }: { list: Venture[]; cur?: string; keep?: Record<string, string | undefined> }) {
  return (
    <form className="flex flex-wrap items-center gap-2" data-nodraft>
      {Object.entries(keep).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
      <select name="v" defaultValue={cur ?? ''} aria-label={tx('Venture')} className="input !w-56"><option value="">{tx('All ventures')}</option>{list.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
      <button className="btn-ghost">{tx('Show')}</button>
    </form>);
}

/** Who has given how much: the bar is what counts so far, the line is where the partner should stand. */
export function Standing({ a, cur, href, sel }: { a: Account; cur: string; href: (partner: string) => string; sel?: string }) {
  const max = Math.max(1, ...a.rows.flatMap((r) => [r.net, r.should])) * 1.03, at = (n: number) => `${Math.max(0, Math.min(100, (n / max) * 100))}%`;
  return (
    <ul className="divide-y divide-border/60">{a.rows.map((r) => { const even = Math.abs(r.diff) <= Math.max(1, a.total * 0.005), tone: Tone = r.late ? 'danger' : even || r.diff > 0 ? 'ok' : 'gold', fill = { danger: 'bg-danger', ok: 'bg-ok', gold: 'bg-gold' }[tone as 'danger' | 'ok' | 'gold']; return (
      <li key={r.p.id} className={sel === r.p.id ? 'bg-gold/10' : ''}><Link href={href(r.p.id)} scroll={false} className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 py-3 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1.5fr)_150px_150px]">
        <span className="min-w-0"><span className="block truncate text-[13px] font-medium group-hover:text-gold">{r.p.name} <span className="font-normal text-muted">{share(r.p.share)}</span></span><span className="block truncate text-[11px] text-muted">{role(r.p) || tx('partner')}</span></span>
        <span className="relative order-last col-span-2 block h-[14px] lg:order-none lg:col-span-1" aria-hidden><span className="track absolute inset-y-[2px] start-0 end-0 overflow-hidden rounded-full"><span className={`block h-full ${fill}`} style={{ width: at(r.net) }} /></span><span className="absolute inset-y-[-2px] w-[2px] bg-ink" style={{ insetInlineStart: at(r.should) }} /></span>
        <span className="hidden text-end lg:block"><span className="block whitespace-nowrap text-[13px] tabular-nums">{fmtMoney(r.net, 0)} {cur}</span><span className="block whitespace-nowrap text-[11px] tabular-nums text-muted">{tx('should be {n}', { n: fmtMoney(r.should, 0) })}</span></span>
        <span className="text-end">{even ? <Pill tone="ok">{tx('level')}</Pill> : <span className={`block whitespace-nowrap text-[13px] font-medium tabular-nums ${r.diff > 0 ? '' : r.late ? 'text-danger' : 'text-gold'}`}>{r.diff > 0 ? '+' : '−'}{fmtMoney(Math.abs(r.diff), 0)} {cur}</span>}{r.late > 0 && <span className="block whitespace-nowrap text-[11px] text-danger">{tx('{n} late', { n: fmtMoney(r.late, 0) })}</span>}</span>
      </Link></li>); })}</ul>);
}
/** The sentence below the bars: which payment brings everybody back to his share. */
export function LevelText({ a, cur }: { a: Account; cur: string }) {
  const list = a.level.filter((l) => l.amount > Math.max(1, a.total * 0.005));
  if (a.total <= 0) return <p className="text-[13px] text-muted">{tx('Nobody has given anything yet.')}</p>;
  if (!list.length) return <p className="text-[13px] text-muted">{tx('Every partner has given his share.')}</p>;
  return <ul className="space-y-1 text-[13px]">{list.map((l) => <li key={`${l.from.id}${l.to.id}`}>{l.from.ours ? tx('To be level, we would pay {to} {n}.', { to: l.to.name, n: `${fmtMoney(l.amount, 0)} ${cur}` }) : l.to.ours ? tx('To be level, {from} would pay us {n}.', { from: l.from.name, n: `${fmtMoney(l.amount, 0)} ${cur}` }) : tx('To be level, {from} would pay {to} {n}.', { from: l.from.name, to: l.to.name, n: `${fmtMoney(l.amount, 0)} ${cur}` })}</li>)}</ul>;
}
