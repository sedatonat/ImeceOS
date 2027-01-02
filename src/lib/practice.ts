// A trial auction in the browser of a firm: three invented firms bid against it for three minutes. Nothing is sent and nothing is kept.
import type { BidAnswer, Bid, Item, Live } from './auction';

type Firm = { amount: number; at: number; floor: number; next: number; bids: Bid[] };
const START = 100_000, LENGTH = 180, WINDOW = 30, ADDS = 30, MAX = 2, cent = (v: number) => Math.round(v * 100) / 100, down = (v: number) => Math.floor(v * 100 + 1e-6) / 100;

/** `time` in seconds and `dice` (0..1) come from outside, so that a test can play it. */
export function trial(a: Live, time: () => number = () => Date.now() / 1000, dice: () => number = Math.random) {
  const t0 = time(), iso = (t: number) => new Date(t * 1000).toISOString(), step = a.rules.step_kind === 'pct' ? a.rules.step : 1;
  let end = t0 + LENGTH, longer = 0, no = 0;
  const bid = (f: Firm, amount: number, at: number, by: Bid['by']) => { f.amount = amount; f.at = ++no; f.bids.push({ id: no, at: iso(at), amount, by, stage: 1 }); if (by !== 'start' && end - at <= WINDOW && longer < MAX) { end += ADDS; longer++; } };
  const firms: Firm[] = [[1, 0], [0.985, 0.9], [1.01, 0.93], [1.03, 0.955]].map(([p, floor], i) => { const f: Firm = { amount: 0, at: 0, floor: floor * START, next: t0 + 6 + i * 4, bids: [] }; bid(f, cent(p * START), t0, 'start'); return f; });
  const me = firms[0], order = () => [...firms].sort((x, y) => x.amount - y.amount || x.at - y.at);
  const top = (f: Firm) => { const best = order()[0], own = down(f.amount * (1 - step / 100)); return a.kind === 'english_beat' && best !== f ? Math.min(own, down(best.amount * (1 - step / 100))) : Math.min(own, cent(f.amount - 0.01)); };

  /** The invented firms bid at their own times until now. */
  function play(now: number) {
    for (let k = 0; k < 500; k++) {
      const f = firms.slice(1).sort((x, y) => x.next - y.next)[0], t = f.next;
      if (t > Math.min(now, end)) return;
      f.next = t + 6 + dice() * 12;
      const v = down(top(f) * (1 - (dice() * step) / 100));
      if (order()[0] !== f && v >= f.floor) bid(f, v, t, 'firm');
    }
  }
  function read(): Live {
    const now = time(); play(now);
    const over = now >= end, o = order(), place = o.indexOf(me) + 1, lead = place === 1, lv = a.level, i: Item = { id: 'trial', no: 1, name: a.items[0]?.name ?? '', lines: [], start: START, last: me.amount, bids: me.bids, lead: lv > 0 ? lead : undefined };
    if (!over && (a.kind !== 'english_beat' || lead || lv >= 5)) i.max = top(me);
    if (a.kind === 'traffic_light') i.light = lead ? 'green' : me.amount <= o[0].amount * 1.03 ? 'yellow' : 'red';
    if ([2, 3, 4, 6, 7].includes(lv)) i.place = place;
    if (lv === 3 || lv === 7) i.firms = o.length;
    if (lv === 4 && !lead) i.gap = cent(me.amount - o[place - 2].amount);
    if (lv >= 5) { i.best = o[0].amount; if (!lead && !over) i.first = Math.min(i.max ?? Infinity, cent(o[0].amount - 0.01)); }
    if (lv === 7) { i.all = o.map((f) => ({ amount: f.amount, mine: f === me })); i.history = firms.flatMap((f) => f.bids).sort((x, y) => x.id - y.id).map((b) => ({ at: b.at, amount: b.amount! })); }
    if (over) i.won = lead;
    return { ...a, phase: over ? 'ended' : 'live', now: iso(now), starts_at: iso(t0), ends_at: iso(end), ended_at: over ? iso(end) : undefined, left: Math.max(0, end - now), due: false, looking: false, state: 'in', accepted_at: iso(t0), weight: undefined, items: [i],
      rules: { ...a.rules, duration_s: LENGTH, ext_window_s: WINDOW, ext_s: ADDS, ext_max: MAX, ext_count: longer, step_kind: 'pct', step, proxies: false, note: undefined } };
  }
  function put(amount: number | null): BidAnswer {
    const now = time(); play(now);
    if (now >= end) return { state: 'no', why: 'closing' };
    if (!amount || amount <= 0) return { state: 'no', why: 'empty' };
    const m = top(me);
    if (amount > m) return { state: 'no', why: a.kind === 'english_beat' && order()[0] !== me ? 'lead' : 'high', max: m };
    bid(me, cent(amount), now, 'firm');
    return { state: 'ok' };
  }
  return { read, put };
}
