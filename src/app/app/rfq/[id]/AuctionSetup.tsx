'use client';
import { useState, useTransition, type ReactNode } from 'react';
import Link from 'next/link';
import { unstable_rethrow } from 'next/navigation';
import { Flag, Plus } from 'lucide-react';
import DateField from '@/components/DateField';
import { Details, Pill } from '@/components/ui';
import { KINDS, kindOf, levelName, LEVELS, ready, SCOPES, span, type Kind } from '@/lib/auction';
import { advise, type AuctionBoard, type Scope } from '@/lib/auction-board';
import { fmtDay, fmtNum, fmtTime, pctText } from '@/lib/format';
import { numberInput, parseMoney, parseNumber } from '@/lib/number';
import { money } from '@/lib/supplier';
import { tx } from '@/lib/tx';
import { zonedToUtc } from '@/lib/tz';
import { saveAuction } from '../auction-actions';

export type SetupLine = { id: string; no: number; name: string; qty: number; unit: string; group: string | null };
export type SetupFirm = { vendor: string; name: string; currency: string | null; /** last unit price of each line, in its own currency */ prices: Record<string, number>; tech: string | null; quoted: boolean; /** its quote is still in a closed envelope */ shut: boolean; people: number };
type Row = { start: string; step: string; limit: string; target: string };
type Plan = {
  kind: Kind; scope: Scope; currency: string; manager: string; note: string; day: string; time: string; duration: number; ext: string; step: string; amount: string; interval: number; rounds: number; untilNone: boolean; level: number; open: string; yellow: string; drop: string; proxies: boolean;
  lot: Record<string, number>; names: Record<number, string>; rows: Record<string, Partial<Row>>; off: string[]; weight: Record<string, string>;
};
const MIN = 60, H = 3600, DAY = 86400, EXT = ['120/180/5', '300/300/5', '120/180/100', '0/0/0'], STEPS = ['1', '0.5', '2', '0'];
const LENGTH = { english: [15 * MIN, 30 * MIN, 45 * MIN, H, 90 * MIN, 2 * H], sealed: [30 * MIN, H, 2 * H, 4 * H, DAY, 2 * DAY, 3 * DAY, 5 * DAY, 7 * DAY, 14 * DAY] }, BEATS = [15, 30, 45, MIN, 2 * MIN, 5 * MIN, 10 * MIN];
const withOwn = (l: number[], v: number) => (l.includes(v) ? l : [...l, v].sort((a, b) => a - b)), days = (s: number) => (s >= DAY && s % DAY === 0 ? tx('{n} days', { n: s / DAY }) : span(s));
const Rule = ({ label, children, sub }: { label: ReactNode; children: ReactNode; sub?: ReactNode }) => <div className="grid grid-cols-1 items-center gap-x-3 gap-y-1 border-b border-border/60 py-2.5 last:border-0 sm:grid-cols-[150px_minmax(0,1fr)]"><span className="text-muted">{label}</span><div className="min-w-0">{children}{sub && <p className="mt-1 text-[12px] text-muted">{sub}</p>}</div></div>;

/** From the quotes to the auction: the kind, the rules, who takes part. Items, firms and first prices come from the RFQ and are not typed again. */
export default function AuctionSetup({ rfq, title, zone, lines, firms, rates, people, me, plan, tech, opens, start, mayStart, known }: {
  rfq: string; title: string; zone: string; lines: SetupLine[]; firms: SetupFirm[]; /** TRY for one unit of each currency */ rates: Record<string, number>; people: { id: string; name: string }[]; me: string; plan: AuctionBoard | null;
  /** a firm needs its technical result before its price counts */ tech: boolean; /** closed quotes that open at this time */ opens: string | null; start: { day: string; time: string }; /** may let it start, otherwise asks for it */ mayStart: boolean; /** the firms know an earlier plan */ known: boolean;
}) {
  const a = plan?.auction, used = [...new Set(firms.map((f) => f.currency).filter((c): c is string => !!c))], common = used.sort((x, y) => firms.filter((f) => f.currency === y).length - firms.filter((f) => f.currency === x).length)[0] ?? 'TRY';
  const sum = (f: SetupFirm, ids: string[], cur: string) => { let t = 0; for (const id of ids) { const u = f.prices[id], l = lines.find((x) => x.id === id); if (u == null || !l) return null; t += u * l.qty; } const r = (rates[f.currency ?? 'TRY'] ?? 0) / (rates[cur] || 1); return ids.length && r > 0 ? t * r : null; };
  const all = lines.map((l) => l.id), fits = (f: SetupFirm) => !tech || f.tech === 'accepted' || f.tech === 'conditional', some = firms.some((f) => f.quoted || f.shut), groups = [...new Set(lines.map((l) => l.group ?? ''))];
  const quotedN = firms.filter((f) => f.quoted).length, shutN = firms.filter((f) => f.shut).length;
  // Closed envelopes already wait for the technical result: once it is there the prices are open, and the number of firms decides.
  const advice = shutN && !quotedN ? { kind: (shutN > 2 ? 'english_rank' : 'sealed') as Kind, why: '' } : advise(firms.filter((f) => f.quoted).map((f) => ({ vendor: f.vendor, total: sum(f, all, common) })), tech && !shutN && !firms.filter((f) => f.quoted || !quotedN).every(fits));
  const [p, change] = useState<Plan>(() => {
    const k = kindOf(a?.kind ?? advice.kind), rows: Record<string, Partial<Row>> = {}, lot: Record<string, number> = {}, names: Record<number, string> = {}, n = (v?: number) => (v == null ? undefined : numberInput(v));
    for (const i of plan?.items ?? []) {
      rows[a!.scope === 'total' ? 'all' : a!.scope === 'line' ? i.lines[0] : `lot${i.no}`] = Object.fromEntries(Object.entries({ start: n(i.start), step: n(i.step), limit: n(i.limit), target: n(i.target) }).filter(([, v]) => v !== undefined));
      if (a!.scope === 'lot') { names[i.no] = i.name; for (const id of i.lines) lot[id] = i.no; }
    }
    if (a?.scope !== 'lot') lines.forEach((l) => { const g = groups.indexOf(l.group ?? '') + 1; lot[l.id] = g; if (l.group) names[g] = l.group; });
    return {
      kind: k.key, scope: a?.scope ?? 'total', currency: a?.currency ?? common, manager: a?.manager ?? (people.some((x) => x.id === me) ? me : people[0]?.id ?? ''), note: a?.note ?? '', ...start, duration: a?.duration_s ?? (k.engine === 'sealed' ? DAY : 30 * MIN),
      ext: a ? `${a.ext_window_s}/${a.ext_s}/${a.ext_max}` : EXT[0], step: a ? (a.step_kind === 'pct' ? String(a.step) : 'amount') : '1', amount: a?.step_kind === 'amount' ? numberInput(a.step) : '', interval: a?.interval_s ?? MIN, rounds: Math.max(2, a?.rounds ?? 2), untilNone: a?.until_none ?? false,
      level: a?.level ?? k.level, open: a?.target_level == null ? '' : String(a.target_level), yellow: numberInput(a?.yellow ?? 3), drop: numberInput(a?.big_drop ?? 20), proxies: a?.proxies ?? true, lot, names, rows,
      off: plan ? firms.filter((f) => !plan.firms.some((x) => x.vendor === f.vendor)).map((f) => f.vendor) : firms.filter((f) => some && !f.quoted && !f.shut).map((f) => f.vendor),
      weight: Object.fromEntries((plan?.firms ?? []).filter((f) => f.weight !== 1).map((f) => [f.vendor, numberInput(f.weight)])),
    };
  });
  const [bad, setBad] = useState(''), [busy, run] = useTransition(), [weighted, setWeighted] = useState(Object.keys(p.weight).length > 0), set = (x: Partial<Plan>) => { setBad(''); change((o) => ({ ...o, ...x })); };
  const k = kindOf(p.kind), clocked = k.engine === 'dutch' || k.engine === 'japanese', needTech = tech && p.kind !== 'two_envelope', inside = firms.filter((f) => !p.off.includes(f.vendor) && (!needTech || fits(f))), lots = [...new Set(Object.values(p.lot))].sort((x, y) => x - y);
  const items = p.scope === 'total' ? [{ key: 'all', name: title, lines: all }] : p.scope === 'line' ? lines.map((l) => ({ key: l.id, name: l.name, lines: [l.id] })) : lots.map((n) => ({ key: `lot${n}`, name: p.names[n]?.trim() || tx('Lot {n}', { n }), lines: lines.filter((l) => p.lot[l.id] === n).map((l) => l.id) }));
  const first = (ids: string[]) => inside.map((f) => sum(f, ids, p.currency)).filter((x): x is number => x != null), best = (ids: string[]) => { const v = first(ids); return v.length ? Math.min(...v) : null; };
  // Dutch: from 15 percent below the best price up to it. Japanese: down from the best price, one percent each time.
  const hint = (ids: string[]): Partial<Record<keyof Row, number>> => { const b = clocked ? best(ids) : null; return b == null ? {} : k.engine === 'dutch' ? { start: ready(b, 15), step: ready(b * 0.01, 0), limit: ready(b, 0) } : { start: ready(b, 0), step: ready(b * 0.01, 0) }; };
  const text = (i: { key: string; lines: string[] }, f: keyof Row) => { const own = p.rows[i.key]?.[f]; if (own !== undefined) return own; const h = hint(i.lines)[f]; return h == null ? '' : numberInput(h); }, num = (t: string) => (t.trim() ? parseMoney(t) ?? NaN : null);
  const put = (key: string, f: keyof Row, v: string) => set({ rows: { ...p.rows, [key]: { ...p.rows[key], [f]: v } } }), box = (i: (typeof items)[number], f: keyof Row, label: string, cls = '') => <input inputMode="decimal" autoComplete="off" aria-label={items.length > 1 ? `${label}: ${i.name}` : label} value={text(i, f)} onChange={(e) => put(i.key, f, e.target.value)} className={`input text-end tabular-nums ${Number.isNaN(num(text(i, f))) ? 'border-danger' : ''} ${cls}`} />;
  const totals = first(all), low = totals.length ? Math.min(...totals) : null, high = totals.length ? Math.max(...totals) : null, unpriced = inside.some((f) => items.some((i) => sum(f, i.lines, p.currency) == null)), begin = zonedToUtc(`${p.day}T${p.time}`, zone), finish = begin && !clocked ? new Date(Date.parse(begin) + p.duration * 1000).toISOString() : null;
  const beats = items.map((i) => { const s = num(text(i, 'start')), d = num(text(i, 'step')), l = num(text(i, 'limit')); return k.engine === 'dutch' && s && d && l ? Math.floor((l - s) / d + 1e-9) + 1 : k.engine === 'japanese' && s && d ? Math.floor((s - (l ?? d)) / d + 1e-9) + 1 : 0; }), longest = Math.max(0, ...beats) * p.interval;
  const wrong = items.flatMap((i) => (['start', 'step', 'limit', 'target'] as const).filter((f) => (clocked || f === 'target' || (f === 'start' && unpriced)) && Number.isNaN(num(text(i, f)))).map(() => i.name))[0] ?? (p.step === 'amount' && !(parseMoney(p.amount)! > 0) && k.engine === 'english' ? tx('Smallest decrease') : null) ?? (weighted ? inside.find((f) => p.weight[f.vendor]?.trim() && !(parseNumber(p.weight[f.vendor])! > 0))?.name ?? null : null);

  function pick(key: Kind) { const n = kindOf(key); set({ kind: key, level: n.level, duration: n.engine === k.engine || clocked || n.engine === 'dutch' || n.engine === 'japanese' ? (n.engine === 'english' && p.duration > 4 * H ? 30 * MIN : n.engine === 'sealed' && p.duration < H ? DAY : p.duration) : n.engine === 'sealed' ? DAY : 30 * MIN }); }
  const send = (ask: boolean) => run(async () => {
    const [w, s, m] = p.ext.split('/').map(Number);
    try {
      const r = await saveAuction(rfq, {
        kind: p.kind, scope: p.scope, currency: p.currency, manager: p.manager || null, note: p.note, day: p.day, time: p.time, duration_s: p.duration, ext_window_s: w, ext_s: s, ext_max: m, step_kind: p.step === 'amount' ? 'amount' : 'pct', step: p.step === 'amount' ? parseMoney(p.amount) : Number(p.step),
        interval_s: p.interval, rounds: p.rounds, until_none: p.untilNone, level: k.levels.includes(p.level) ? p.level : k.level, target_level: p.open, yellow: parseNumber(p.yellow) ?? 3, big_drop: parseNumber(p.drop) ?? 20, proxies: p.proxies,
        items: items.map((i) => ({ name: i.name, lines: i.lines, target: num(text(i, 'target')), start: clocked || unpriced ? num(text(i, 'start')) : null, ...(clocked ? { step: num(text(i, 'step')), limit: num(text(i, 'limit')) } : {}) })),
        firms: inside.map((f) => ({ vendor: f.vendor, weight: (weighted && parseNumber(p.weight[f.vendor])) || 1 })),
      }, ask);
      setBad(r.error);
    } catch (e) { unstable_rethrow(e); setBad(tx('The server could not be reached. Check your connection and try again; what you entered is kept.')); }
  });

  const columns = clocked ? (['start', 'step', 'limit', 'target'] as const) : unpriced ? (['start', 'target'] as const) : (['target'] as const);
  const NAME: Record<keyof Row, string> = { start: clocked ? tx('First price') : tx('Highest first price'), step: k.engine === 'dutch' ? tx('Rises by') : tx('Falls by'), limit: k.engine === 'dutch' ? tx('Upper limit (budget)') : tx('Lowest price'), target: tx('Target price') };
  return (
    <div className="space-y-4 p-4 text-[13px] sm:p-6">
      <section className="card ink flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4"><Flag size={26} aria-hidden className="shrink-0 max-sm:hidden" /><div className="min-w-0 flex-1 basis-60"><h2 className="text-[18px]">{known ? tx('Change the plan of the auction') : quotedN ? tx('{n} firms have quoted, you can go on with an auction', { n: quotedN }) : opens ? tx('The closed quotes open on {when}', { when: `${fmtDay(opens)} ${fmtTime(opens)}` }) : shutN ? tx('The prices of {n} firms are in closed envelopes', { n: shutN }) : tx('No firm has quoted yet')}</h2>
        <p className="text-muted">{[known ? tx('The firms have to accept the new rules, and they get a mail about it.') : '', low != null && high != null && !known ? (low === high ? tx('The first price is {m}.', { m: money(low, p.currency, 0) }) : tx('The first prices lie between {a} and {b}.', { a: money(low, p.currency, 0), b: money(high, p.currency, 0) })) : '', !known && quotedN ? advice.why : '', !quotedN ? (opens ? tx('You can prepare the auction now. It starts after the opening at the earliest.') : shutN ? tx('They open with the technical evaluation. Then the firms and their first prices stand here.') : tx('You can start without quotes too: every firm then gives its first price in the auction.')) : shutN ? tx('{n} more envelopes wait for the technical evaluation.', { n: shutN }) : ''].filter(Boolean).join(' ')}</p></div>
        {shutN > 0 && !opens && <Link href={`/app/rfq/${rfq}?sekme=teknik`} className="btn-ghost shrink-0">{tx('To the technical evaluation')}</Link>}</section>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <section className="card p-2.5"><h2 id="kind" className="px-2 pb-1.5 pt-1 text-[15px]">{tx('Kind of auction')}</h2>
            <div role="radiogroup" aria-labelledby="kind" className="space-y-0.5">{KINDS.map((x) => { const on = x.key === p.kind; return (
              <button key={x.key} type="button" role="radio" aria-checked={on} onClick={() => pick(x.key)} className={`flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-start ${on ? 'pressed bg-surface-2' : 'hover:bg-surface-2/60'}`}><i aria-hidden className={`mt-0.5 h-[17px] w-[17px] shrink-0 rounded-full bg-surface ${on ? 'border-[5px] border-gold' : 'border-2 border-muted/60'}`} />
                <span className="min-w-0"><b className="font-medium">{x.name}</b>{x.key === advice.kind && <span className="ms-2"><Pill tone="gold" dot={false}>{tx('Recommended')}</Pill></span>}<span className="block text-muted">{x.text}</span>{on && <span className="mt-1 block text-[12px] text-muted">{tx('When:')} {x.when}</span>}</span></button>); })}</div></section>

          <section className="card"><div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pb-1.5 pt-3.5"><h2 className="text-[15px]">{tx('Firms in the auction ({n})', { n: inside.length })}</h2><button type="button" className="text-[12px] text-muted underline" onClick={() => setWeighted(!weighted)}>{weighted ? tx('Without factors') : tx('Weigh prices with a factor')}</button></div>
            {weighted && <p className="px-4 pb-2 text-[12px] text-muted">{tx('The price times the factor is compared, for example to level out a longer delivery or other payment terms. 1,05 counts a price as 5 percent dearer. A firm sees only its own factor.')}</p>}
            <ul className="divide-y divide-border/60 border-t border-border/60">{firms.map((f) => { const v = sum(f, all, p.currency), no = needTech && !fits(f), own = f.currency && f.currency !== p.currency ? sum(f, all, f.currency) : null; return (
              <li key={f.vendor} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2"><label className={`flex min-w-0 flex-1 basis-44 items-center gap-2.5 ${no ? 'opacity-60' : ''}`}><input type="checkbox" disabled={no} checked={!no && !p.off.includes(f.vendor)} onChange={(e) => set({ off: e.target.checked ? p.off.filter((x) => x !== f.vendor) : [...p.off, f.vendor] })} /><span className="min-w-0 truncate font-medium">{f.name}</span></label>
                <span className="text-end tabular-nums">{v != null ? <>{money(v, p.currency, 0)}{own != null && <span className="block text-[12px] text-muted">{money(own, f.currency, 0)}</span>}</> : <span className="text-muted">{f.quoted ? tx('not every item priced') : f.shut ? tx('closed envelope') : tx('no quote')}</span>}</span>
                {weighted && <input inputMode="decimal" aria-label={tx('Factor of {name}', { name: f.name })} value={p.weight[f.vendor] ?? ''} placeholder="1" onChange={(e) => set({ weight: { ...p.weight, [f.vendor]: e.target.value } })} className="input w-20 text-end tabular-nums" />}
                {(no || !f.people) && <span className="basis-full ps-7 text-[12px] text-warn">{no ? tx('The technical evaluation is not finished') : tx('Nobody can sign in for this firm yet. You can enter its prices for it.')}</span>}</li>); })}{!firms.length && <li className="px-4 py-3 text-muted">{tx('Invite firms first.')}</li>}</ul></section>
        </div>

        <section className="card px-4 pb-4 pt-3.5"><h2 className="pb-1 text-[15px]">{tx('Rules')}</h2>
          {lines.length > 1 && <Rule label={tx('Scope of a price')} sub={SCOPES.find(([x]) => x === p.scope)![2]}><div className="seg flex-wrap">{SCOPES.map(([x, l]) => <button key={x} type="button" aria-pressed={p.scope === x} className={p.scope === x ? 'on' : ''} onClick={() => set({ scope: x as Scope })}>{l}</button>)}</div></Rule>}
          <Rule label={tx('Start')} sub={begin && Date.parse(begin) < Date.now() ? <span className="text-danger">{tx('This time has passed.')}</span> : opens && begin && Date.parse(begin) < Date.parse(opens) ? <span className="text-danger">{tx('The closed quotes open later than that.')}</span> : finish ? tx('Ends on {when}', { when: `${fmtDay(finish)} ${fmtTime(finish)}` }) : null}><div className="flex flex-wrap gap-2"><DateField value={p.day} onChange={(e) => set({ day: e.target.value })} className="input w-[150px]" aria-label={tx('Day of the auction')} /><input type="time" value={p.time} onChange={(e) => set({ time: e.target.value })} className="input w-[128px]" aria-label={tx('Time of the start')} /></div></Rule>
          {!clocked && <Rule label={p.kind === 'sealed_rounds' ? tx('Time for each round') : k.engine === 'sealed' ? tx('Time to answer') : tx('Length')}><select value={p.duration} onChange={(e) => set({ duration: Number(e.target.value) })} className="input w-auto" aria-label={tx('Length')}>{withOwn(LENGTH[k.engine === 'sealed' ? 'sealed' : 'english'], p.duration).map((s) => <option key={s} value={s}>{days(s)}</option>)}</select></Rule>}
          {p.kind === 'sealed_rounds' && <Rule label={tx('Number of rounds')} sub={tx('After each round you decide when the next one starts and which firms go on.')}><select value={p.rounds} onChange={(e) => set({ rounds: Number(e.target.value) })} className="input w-auto" aria-label={tx('Number of rounds')}>{withOwn([2, 3, 4, 5], p.rounds).map((n) => <option key={n}>{n}</option>)}</select></Rule>}
          {k.engine === 'english' && <Rule label={tx('Extension')}><select value={p.ext} onChange={(e) => set({ ext: e.target.value })} className="input w-auto max-w-full" aria-label={tx('Extension')}>{(EXT.includes(p.ext) ? EXT : [...EXT, p.ext]).map((x) => { const [w, s, m] = x.split('/').map(Number); return <option key={x} value={x}>{m === 0 ? tx('It is not extended') : m >= 100 ? tx('A bid in the last {a} adds {b}, without limit', { a: span(w), b: span(s) }) : tx('A bid in the last {a} adds {b}, up to {n} times', { a: span(w), b: span(s), n: m })}</option>; })}</select></Rule>}
          {k.engine === 'english' && <Rule label={p.kind === 'english_beat' ? tx('Below the best price') : tx('Smallest decrease')}><div className="flex flex-wrap items-center gap-2"><select value={p.step} onChange={(e) => set({ step: e.target.value })} className="input w-auto" aria-label={tx('Smallest decrease')}>{[...STEPS, ...(p.step !== 'amount' && !STEPS.includes(p.step) ? [p.step] : [])].map((x) => <option key={x} value={x}>{x === '0' ? tx('No limit') : pctText(fmtNum(Number(x)))}</option>)}<option value="amount">{tx('An amount')}</option></select>{p.step === 'amount' && <><input inputMode="decimal" value={p.amount} onChange={(e) => set({ amount: e.target.value })} aria-label={tx('Smallest decrease')} className="input w-32 text-end tabular-nums" /> {p.currency}</>}</div></Rule>}
          {clocked && <Rule label={k.engine === 'dutch' ? tx('The price rises every') : tx('Time to answer')} sub={longest ? (k.engine === 'dutch' ? tx('It reaches the limit after {t} at the latest.', { t: span(longest) }) : tx('Whoever does not answer in time is out.')) : null}><select value={p.interval} onChange={(e) => set({ interval: Number(e.target.value) })} className="input w-auto" aria-label={tx('Time between two prices')}>{withOwn(BEATS, p.interval).map((s) => <option key={s} value={s}>{span(s)}</option>)}</select></Rule>}
          {!clocked && <Rule label={tx('First price')}><span className="font-medium">{unpriced ? tx('The RFQ price of each firm; a firm without one gives its first price in the auction') : tx('The own RFQ price of each firm')}</span></Rule>}
          {items.length === 1 && columns.map((f) => <Rule key={f} label={NAME[f]} sub={f === 'target' ? tx('Firms do not see the amount.') : f === 'limit' && k.engine === 'japanese' ? tx('Empty: it goes on until one firm is left.') : f === 'start' && !clocked ? tx('Empty: no limit.') : null}><span className="flex items-center gap-2">{box(items[0], f, NAME[f], 'w-40')} {p.currency}</span></Rule>)}
          <Rule label={tx('What a firm sees')} sub={k.levels.length > 1 ? tx('You can change it at any moment, also during the auction.') : null}>{k.levels.length > 1 ? <select value={p.level} onChange={(e) => set({ level: Number(e.target.value) })} className="input w-auto max-w-full" aria-label={tx('What a firm sees')}>{k.levels.map((n) => <option key={n} value={n}>{`${k.engine === 'japanese' ? '' : `${n}. `}${levelName(p.kind, n)}`}</option>)}</select> : <span className="font-medium">{levelName(p.kind, 0)}</span>}</Rule>
          <Rule label={tx('Auction manager')}><select value={p.manager} onChange={(e) => set({ manager: e.target.value })} className="input w-auto max-w-full" aria-label={tx('Auction manager')}>{people.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Rule>
          <Rule label={tx('Result')}><span className="font-medium">{tx('Binding, no negotiation afterwards')}</span></Rule>

          <details className="mt-1"><summary className="cursor-pointer py-2 text-muted">{tx('More settings')}</summary>
            {(used.length > 1 || p.currency !== common) && <Rule label={tx('Compared in')} sub={tx('Each firm bids in its own currency. The rate is frozen at the start.')}><select value={p.currency} onChange={(e) => set({ currency: e.target.value })} className="input w-auto" aria-label={tx('Compared in')}>{[...new Set([p.currency, ...used, 'TRY', 'EUR', 'USD'])].filter((c) => rates[c]).map((c) => <option key={c}>{c}</option>)}</select></Rule>}
            {k.engine === 'english' && k.levels.length > 1 && <Rule label={tx('Once the target is reached')}><select value={p.open} onChange={(e) => set({ open: e.target.value })} className="input w-auto max-w-full" aria-label={tx('Once the target is reached')}><option value="">{tx('Firms see the same as before')}</option>{k.levels.filter((n) => n > p.level).map((n) => <option key={n} value={n}>{`${n}. ${LEVELS[n][0]}`}</option>)}</select></Rule>}
            {p.kind === 'traffic_light' && <Rule label={tx('Yellow up to')}><span className="flex items-center gap-2"><input inputMode="decimal" value={p.yellow} onChange={(e) => set({ yellow: e.target.value })} aria-label={tx('Yellow up to')} className="input w-20 text-end tabular-nums" /> {tx('percent above the best price')}</span></Rule>}
            {k.engine === 'english' && <Rule label={tx('Automatic bids')}><label className="flex items-center gap-2"><input type="checkbox" checked={p.proxies} onChange={(e) => set({ proxies: e.target.checked })} />{tx('A firm may leave its lowest price to the system')}</label></Rule>}
            {k.engine === 'japanese' && <Rule label={tx('The last firm')}><label className="flex items-center gap-2"><input type="checkbox" checked={p.untilNone} onChange={(e) => set({ untilNone: e.target.checked })} />{tx('Goes on alone until it stops too')}</label></Rule>}
            {!clocked && <Rule label={tx('Ask again above')}><span className="flex items-center gap-2"><input inputMode="decimal" value={p.drop} onChange={(e) => set({ drop: e.target.value })} aria-label={tx('Ask again above')} className="input w-20 text-end tabular-nums" /> {tx('percent at once: "are you sure?"')}</span></Rule>}
            <Rule label={tx('Note to the firms')}><textarea value={p.note} onChange={(e) => set({ note: e.target.value })} maxLength={2000} rows={3} className="input" aria-label={tx('Note to the firms')} /></Rule>
          </details>

          {(bad || wrong) && <p role="alert" className="mt-2 rounded-lg bg-danger/15 px-3 py-2">{bad || tx('This number cannot be read: {name}', { name: wrong! })}</p>}
          {inside.length === 1 && <p className="mt-2 text-warn">{tx('With one firm there is no competition.')}</p>}
          <div className="mt-3 flex flex-wrap gap-2.5"><button type="button" className="btn-gold min-h-[50px] px-5 text-[15px] max-sm:w-full" disabled={busy || !!wrong || !inside.length || !begin} onClick={() => send(true)}>{busy ? tx('Sending…') : mayStart ? tx('Set up the auction and tell {n} firms', { n: inside.length }) : tx('Prepare it and ask for the permission')}</button>{!known && <button type="button" className="btn-ghost min-h-[50px] max-sm:w-full" disabled={busy || !!wrong} onClick={() => send(false)}>{tx('Keep as a draft')}</button>}</div>
          <p className="mt-2 text-[12px] text-muted">{tx('Items, firms and first prices come from the RFQ and are not typed again.')}{!mayStart && ` ${tx('The firms hear of it once the start is allowed.')}`}</p>
        </section>
      </div>

      {p.scope === 'lot' && (
        <Details title={tx('Which item belongs to which lot')} open><ul className="divide-y divide-border/60">{lines.map((l) => (
          <li key={l.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-1.5 sm:grid-cols-[minmax(0,1fr)_110px_220px]"><span className="min-w-0">{l.no}. {l.name}</span><span className="text-end tabular-nums text-muted max-sm:hidden">{fmtNum(l.qty)} {l.unit}</span>
            <select value={p.lot[l.id]} aria-label={tx('Lot of {item}', { item: l.name })} onChange={(e) => set({ lot: { ...p.lot, [l.id]: Number(e.target.value) } })} className="input">{lots.map((n) => <option key={n} value={n}>{p.names[n]?.trim() || tx('Lot {n}', { n })}</option>)}{lots.length < lines.length && <option value={Math.max(...lots) + 1}>{tx('New lot')}</option>}</select></li>))}</ul>
          <p className="mt-2 flex items-center gap-1.5 text-[12px] text-muted"><Plus size={13} aria-hidden />{tx('To open a new lot, choose "New lot" at one of its items.')}</p></Details>)}
      {items.length > 1 && (
        <section className="card overflow-hidden"><div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pb-2 pt-3.5"><h2 className="text-[15px]">{p.scope === 'lot' ? tx('Lots') : tx('Items')}</h2><span className="text-[12px] text-muted">{tx('Each has its own winner. Firms do not see the targets.')}</span></div>
          <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{p.scope === 'lot' ? tx('Lot') : tx('Item')}</th><th className="text-end">{tx('Best first price')}</th>{columns.map((f) => <th key={f} className="text-end">{NAME[f]}</th>)}</tr></thead>
            <tbody>{items.map((i, n) => <tr key={i.key}><td className="min-w-[180px]">{p.scope === 'lot' ? <><input value={p.names[lots[n]] ?? ''} placeholder={tx('Lot {n}', { n: lots[n] })} onChange={(e) => set({ names: { ...p.names, [lots[n]]: e.target.value } })} aria-label={tx('Name of lot {n}', { n: lots[n] })} className="input" /><span className="text-[12px] text-muted">{tx('{n} line items', { n: i.lines.length })}</span></> : i.name}</td><td className="text-end tabular-nums">{money(best(i.lines), p.currency, 0)}</td>{columns.map((f) => <td key={f} className="text-end">{box(i, f, NAME[f], '!w-32')}</td>)}</tr>)}</tbody></table></div></section>)}
    </div>
  );
}
